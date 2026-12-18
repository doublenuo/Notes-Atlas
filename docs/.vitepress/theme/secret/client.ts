import { AuthApiError } from "../auth/client";

/**
 * 私密文档接口（/api/secret/*，见 server/auth-gateway/src/secret.ts）。
 * 与登录会话无关：输入全局密码后下发独立的 na_secret cookie。
 */

export interface SecretSession {
  /** 服务端是否配置了 SECRET_DOC_PASSWORD */
  configured: boolean;
  unlocked: boolean;
}

export interface SecretDocSummary {
  path: string;
  title: string;
}

export interface SecretDocDetail extends SecretDocSummary {
  html: string;
}

const API_BASE = "/api/secret";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json");

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "same-origin",
    signal: init.signal ?? AbortSignal.timeout(15_000),
  });

  if (response.status === 204) return undefined as T;

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // 网关异常时可能返回空 body
  }

  if (!response.ok) {
    throw new AuthApiError(response.status, (body || {}) as { error?: string; message?: string });
  }

  return body as T;
}

export function fetchSecretSession(): Promise<SecretSession> {
  return request<SecretSession>("/session");
}

export function unlockSecret(password: string): Promise<{ unlocked: boolean }> {
  return request<{ unlocked: boolean }>("/unlock", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

export function lockSecret(): Promise<void> {
  return request<void>("/lock", { method: "POST" });
}

export function fetchSecretDocs(): Promise<{ docs: SecretDocSummary[] }> {
  return request<{ docs: SecretDocSummary[] }>("/docs");
}

export function fetchSecretDoc(path: string): Promise<SecretDocDetail> {
  return request<SecretDocDetail>(`/doc?path=${encodeURIComponent(path)}`);
}
