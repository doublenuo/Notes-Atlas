import { Hono } from 'hono';
import type { AppConfig } from './config.js';
import type { AuthDb } from './db.js';
import type { EmailService } from './email.js';
import { AppError } from './errors.js';
import type { GithubClient } from './github.js';
import { createAdminRouter } from './admin.js';
import { createAuthRouter } from './auth.js';
import { ContentPublisher } from './publish.js';
import { GithubContentClient, type ContentStore } from './content.js';
import { LocalContentStore } from './local-content.js';
import { createSecretRouter } from './secret.js';
import { SecretDocService } from './secret-docs.js';
import type { SessionService } from './session.js';
import { createTwikooProxy } from './twikoo.js';

export interface AppDeps {
  db: AuthDb;
  config: AppConfig;
  sessions: SessionService;
  emailService: EmailService;
  github: GithubClient;
  /** 文章存储；不传时按 config.contentStore 构造（github = Contents API，local = 服务器本地仓库） */
  content?: ContentStore;
  /** 本地模式的构建发布器；不传时按 config 构造（测试可注入 mock） */
  publisher?: ContentPublisher;
  /** 私密文档服务；不传时按 config 构造 */
  secretDocs?: SecretDocService;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();

  app.get('/healthz', (c) => {
    if (!deps.db.ping()) {
      return c.json({ ok: false, error: 'database_unavailable' }, 503);
    }
    return c.json({ ok: true });
  });

  app.route('/api/auth', createAuthRouter(deps));

  const isLocal = deps.config.contentStore === 'local';
  const publisher = deps.publisher ?? (isLocal ? new ContentPublisher(deps.config) : undefined);
  const content: ContentStore =
    deps.content ??
    (isLocal
      ? new LocalContentStore(deps.config, () => publisher?.request())
      : new GithubContentClient(deps.config, deps.fetchImpl));

  app.route(
    '/api/admin',
    createAdminRouter({
      config: deps.config,
      sessions: deps.sessions,
      content,
      publisher,
    }),
  );
  app.route(
    '/api/secret',
    createSecretRouter({
      config: deps.config,
      secretDocs: deps.secretDocs ?? new SecretDocService(deps.config),
    }),
  );
  app.all('/twikoo-api/*', createTwikooProxy(deps, true));
  app.all('*', createTwikooProxy(deps, false));

  app.onError((error, c) => {
    if (error instanceof AppError) {
      if (error.retryAfter) c.header('Retry-After', String(error.retryAfter));
      return c.json({ error: error.code, message: error.message }, error.status as 400);
    }
    console.error('[gateway] 未处理错误', error instanceof Error ? error.message : error);
    return c.json({ error: 'internal_error', message: '服务器暂时不可用' }, 500);
  });

  return app;
}
