import type { MiddlewareHandler } from 'hono';
import type { AppConfig } from './config.js';

/**
 * 写请求的来源校验（CSRF 防护）：只允许白名单 Origin 与同站请求。
 * /api/auth 与 /api/admin 共用同一份实现，避免两处规则漂移。
 */
export function originGuard(config: AppConfig): MiddlewareHandler {
  return async (c, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(c.req.method)) {
      const origin = c.req.header('origin');
      if (origin && !config.allowedOrigins.includes(origin)) {
        return c.json({ error: 'forbidden_origin', message: '请求来源不被允许' }, 403);
      }
      if (c.req.header('sec-fetch-site') === 'cross-site') {
        return c.json({ error: 'forbidden_origin', message: '请求来源不被允许' }, 403);
      }
    }
    await next();
  };
}
