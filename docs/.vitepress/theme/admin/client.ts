import { AuthApiError } from "../auth/client";

/**
 * 站长在线编辑接口（/api/admin/*，见 server/auth-gateway/src/admin.ts）。
 * 复用 auth client 的 AuthApiError 形状，调用方可以统一按 status / code 处理。
 */

export interface AdminTree {
  root: string;
  dirs: string[];
  files: string[];
}

export interface AdminFile {
  path: string;
  content: string;
  sha: string;
}

export interface AdminCommit {
  path: string;
  sha: string;
  commitSha: string;
  commitUrl: string;
}

export interface AdminBuildStatus {
  building: boolean;
  pending: boolean;
  lastOk: boolean | null;
  lastMessage: string;
  lastFinishedAt: number | null;
  lastDurationMs: number | null;
}

export interface AdminStatus {
  /** github = 提交到仓库等 CI 构建；local = 服务器本地构建发布 */
  store: "github" | "local";
  /** 只有 local 模式有构建状态；github 模式为 null */
  build: AdminBuildStatus | null;
}

const API_BASE = "/api/admin";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json");

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "same-origin",
    signal: init.signal ?? AbortSignal.timeout(20_000),
  });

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

export function fetchAdminTree(): Promise<AdminTree> {
  return request<AdminTree>("/tree");
}

export function fetchAdminFile(path: string): Promise<AdminFile> {
  return request<AdminFile>(`/file?path=${encodeURIComponent(path)}`);
}

export function fetchAdminStatus(): Promise<AdminStatus> {
  return request<AdminStatus>("/status");
}

export function saveAdminFile(input: {
  path: string;
  content: string;
  sha?: string;
  message?: string;
}): Promise<AdminCommit> {
  return request<AdminCommit>("/file", {
    method: "PUT",
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(30_000),
  });
}
