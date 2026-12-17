import type { Context } from 'hono';
import type { z } from 'zod';
import { AppError, ValidationError } from './errors.js';

/** 只接受 application/json，避免表单/纯文本请求绕过校验 */
export async function readJson(c: Context): Promise<unknown> {
  const contentType = c.req.header('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new AppError(415, 'unsupported_media_type', '请求必须使用 application/json');
  }
  try {
    return await c.req.json();
  } catch {
    throw new ValidationError('请求格式错误');
  }
}

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ValidationError(result.error.issues[0]?.message ?? '参数不合法');
  }
  return result.data;
}
