import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { AppConfig } from './config.js';
import type { ContentPublisher } from './publish.js';
import type { ContentStore } from './content.js';
import { ValidationError } from './errors.js';
import { parse, readJson } from './http.js';
import { isAdminEmail } from './nick.js';
import { originGuard } from './origin.js';
import type { SessionService } from './session.js';

/**
 * 站长在线编辑文章接口（移动端也能用）。
 *
 * 鉴权：必须是已登录用户，且邮箱在 ADMIN_EMAILS 白名单里（/api/auth/me 的 isAdmin）。
 * 写入通道：GithubContentClient（GitHub Contents API 提交 commit），
 * 提交到 main 后由 CI 重新构建发布，因此保存接口返回成功 ≠ 站点立刻更新。
 */
export interface AdminDeps {
  config: AppConfig;
  sessions: SessionService;
  content: ContentStore;
  /** 本地模式的构建发布器（github 模式为 undefined） */
  publisher?: ContentPublisher;
}

const saveSchema = z.object({
  path: z.string().min(1).max(256),
  content: z.string(),
  sha: z.string().optional(),
  message: z.string().max(200).optional(),
});

export function createAdminRouter(deps: AdminDeps): Hono {
  const { config, sessions, content } = deps;
  const app = new Hono();

  // 写请求来源校验（与 /api/auth 共用同一实现）
  app.use('*', originGuard(config));
  app.use(
    '*',
    bodyLimit({
      maxSize: 2 * 1024 * 1024,
      onError: (c) => c.json({ error: 'payload_too_large', message: '内容过大（上限 2MB）' }, 413),
    }),
  );

  app.use('*', async (c, next) => {
    const user = sessions.currentUser(c);
    if (!user) return c.json({ error: 'unauthorized', message: '请先登录' }, 401);
    if (!isAdminEmail(user.email, config.adminEmails)) {
      return c.json({ error: 'forbidden', message: '只有管理员可以编辑文章' }, 403);
    }
    await next();
  });

  // 可编辑目录与文件清单：新建文章选目录、查重名
  app.get('/tree', async (c) => {
    return c.json(await content.listTree());
  });

  // 读取文件（编辑已有文章时载入，同时拿 sha 做乐观锁）
  app.get('/file', async (c) => {
    const path = c.req.query('path');
    if (!path) throw new ValidationError('缺少 path 参数');
    return c.json(await content.readFile(path));
  });

  // 保存：不带 sha 是新建，带 sha 是更新；sha 不匹配返回 409 content_conflict
  app.put('/file', async (c) => {
    const body = parse(saveSchema, await readJson(c));
    return c.json(await content.writeFile(body));
  });

  // 构建发布状态：本地模式保存后前端轮询它（github 模式 build 为 null）
  app.get('/status', (c) => {
    return c.json({
      store: config.contentStore,
      build: deps.publisher?.status() ?? null,
    });
  });

  return app;
}
