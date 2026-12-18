import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import type { AppConfig } from './config.js';
import { ValidationError } from './errors.js';
import { parse, readJson } from './http.js';
import { originGuard } from './origin.js';
import { SECRET_COOKIE, type SecretDocService } from './secret-docs.js';

/**
 * 私密文档接口（/api/secret）：全局密码解锁 + 文档清单 + 渲染内容。
 * 与登录会话无关：只要密码正确就下发独立的 na_secret cookie（有效期内免重复输入）。
 */
export interface SecretDeps {
  config: AppConfig;
  secretDocs: SecretDocService;
}

const unlockSchema = z.object({ password: z.string().min(1).max(200) });
const UNLOCK_MAX_FAILURES = 5;
const UNLOCK_WINDOW_MS = 60_000;

export function createSecretRouter(deps: SecretDeps): Hono {
  const { config, secretDocs } = deps;
  const app = new Hono();
  // 解锁失败限流：同一 IP 一分钟内最多 5 次失败（内存计数，重启清零）
  const failures = new Map<string, { count: number; resetAt: number }>();

  app.use('*', originGuard(config));
  app.use(
    '*',
    bodyLimit({
      maxSize: 8 * 1024,
      onError: (c) => c.json({ error: 'payload_too_large', message: '请求体过大' }, 413),
    }),
  );

  const clientIp = (c: Context): string =>
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    c.req.header('x-real-ip') ||
    'unknown';

  const requireUnlocked: MiddlewareHandler = async (c, next) => {
    if (!secretDocs.configured) {
      return c.json(
        { error: 'secret_not_configured', message: '未配置 SECRET_DOC_PASSWORD，私密文档不可用' },
        503,
      );
    }
    if (!secretDocs.verifyToken(getCookie(c, SECRET_COOKIE))) {
      return c.json({ error: 'secret_locked', message: '需要输入密码解锁私密文档' }, 401);
    }
    await next();
  };

  app.get('/session', (c) =>
    c.json({
      configured: secretDocs.configured,
      unlocked: secretDocs.configured && secretDocs.verifyToken(getCookie(c, SECRET_COOKIE)),
    }),
  );

  app.post('/unlock', async (c) => {
    const ip = clientIp(c);
    const now = Date.now();
    const bucket = failures.get(ip);
    if (bucket && bucket.resetAt > now && bucket.count >= UNLOCK_MAX_FAILURES) {
      return c.json({ error: 'rate_limited', message: '尝试次数过多，请稍后再试' }, 429);
    }

    const body = parse(unlockSchema, await readJson(c));
    if (!secretDocs.verifyPassword(body.password)) {
      failures.set(
        ip,
        bucket && bucket.resetAt > now
          ? { count: bucket.count + 1, resetAt: bucket.resetAt }
          : { count: 1, resetAt: now + UNLOCK_WINDOW_MS },
      );
      return c.json({ error: 'invalid_password', message: '密码不正确' }, 401);
    }

    failures.delete(ip);
    setCookie(c, SECRET_COOKIE, secretDocs.issueToken(), {
      path: '/',
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: 'Lax',
      ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
      maxAge: config.secretDocTtlSeconds,
    });
    return c.json({ unlocked: true });
  });

  app.post('/lock', (c) => {
    deleteCookie(c, SECRET_COOKIE, {
      path: '/',
      secure: config.cookieSecure,
      ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
    });
    return c.body(null, 204);
  });

  app.get('/docs', requireUnlocked, async (c) => c.json({ docs: await secretDocs.listDocs() }));

  app.get('/doc', requireUnlocked, async (c) => {
    const path = c.req.query('path');
    if (!path) throw new ValidationError('缺少 path 参数');
    return c.json(await secretDocs.readDoc(path));
  });

  return app;
}
