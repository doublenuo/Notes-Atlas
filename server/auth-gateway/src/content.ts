import type { AppConfig } from './config.js';
import { AppError, ValidationError } from './errors.js';

/**
 * GitHub Contents API 客户端：让站长在网页端编辑 / 新建文章。
 *
 * 走 Contents API 直接向仓库提交 commit（不需要服务器挂仓库或 SSH key），
 * push 到 main 后由 .github/workflows/deploy.yml 重新构建发布。
 * 路径校验（normalizeContentPath）是安全边界：只允许 docs 下的 .md，
 * 站点配置、静态资源、历史计划文档、片段目录一律拒绝。
 */

const GITHUB_API = 'https://api.github.com';
const USER_AGENT = 'Notes-Atlas-Admin/1.0';
const REQUEST_TIMEOUT_MS = 20_000;
const TREE_CACHE_MS = 60_000;
const MAX_PATH_LENGTH = 256;
export const MAX_CONTENT_BYTES = 512 * 1024;

/** 不允许在线编辑的目录段：站点配置、静态资源、历史计划文档、片段目录 */
const EXCLUDED_SEGMENTS = new Set(['.vitepress', 'public', 'superpowers', '@fragment']);

export interface ContentFile {
  path: string;
  content: string;
  sha: string;
}

export interface ContentTree {
  root: string;
  dirs: string[];
  files: string[];
}

export interface ContentCommit {
  path: string;
  sha: string;
  commitSha: string;
  commitUrl: string;
}

/**
 * 文章存储的统一接口：/api/admin/* 只依赖这三个方法，
 * 具体是 GitHub Contents API（github）还是服务器本地仓库（local，见 local-content.ts）由 CONTENT_STORE 决定。
 */
export interface ContentStore {
  listTree(): Promise<ContentTree>;
  readFile(path: unknown): Promise<ContentFile>;
  writeFile(input: {
    path: unknown;
    content: unknown;
    sha?: unknown;
    message?: unknown;
  }): Promise<ContentCommit>;
}

interface ContentsResponse {
  content?: string;
  encoding?: string;
  sha?: string;
}

interface TreeResponse {
  tree?: Array<{ path?: string; type?: string }>;
}

interface PutResponse {
  content?: { sha?: string };
  commit?: { sha?: string; html_url?: string };
}

/**
 * 把任意输入收敛成可提交的文章路径（`docs/xxx.md`）。
 * 只做校验与规范化，不做任何补全：不合规一律抛 400，绝不猜测用户的意图。
 */
export function normalizeContentPath(input: unknown, root = 'docs'): string {
  if (typeof input !== 'string') throw new ValidationError('path 必须是字符串');
  const raw = input.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!raw) throw new ValidationError('path 不能为空');
  if (raw.length > MAX_PATH_LENGTH) throw new ValidationError('path 过长');
  if (/[\u0000-\u001f\u007f]/.test(raw)) throw new ValidationError('path 含非法字符');

  const segments = raw.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new ValidationError('path 不能包含空段、. 或 ..');
  }

  const prefix = `${root}/`;
  if (!raw.startsWith(prefix)) throw new ValidationError(`只能编辑 ${prefix} 下的文件`);
  if (!raw.toLowerCase().endsWith('.md')) throw new ValidationError('只能编辑 Markdown（.md）文件');

  const inner = segments.slice(root.split('/').length);
  if (inner.some((segment) => EXCLUDED_SEGMENTS.has(segment))) {
    throw new ValidationError('这个目录不允许在线编辑');
  }

  return raw;
}

export function isExcludedPath(path: string, root: string): boolean {
  if (!path.startsWith(`${root}/`)) return true;
  return path
    .slice(root.length + 1)
    .split('/')
    .some((segment) => EXCLUDED_SEGMENTS.has(segment));
}

/** 逐段编码仓库路径：保留 `/`，中文与空格转义 */
function encodeRepoPath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

export class GithubContentClient implements ContentStore {
  private readonly config: AppConfig;
  private readonly fetchImpl: typeof fetch;
  private treeCache: { at: number; value: ContentTree } | null = null;

  constructor(config: AppConfig, fetchImpl: typeof fetch = fetch) {
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  get configured(): boolean {
    return Boolean(this.config.contentToken) && this.config.contentRepo.includes('/');
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.configured) {
      throw new AppError(503, 'content_not_configured', '未配置 GITHUB_CONTENT_TOKEN，在线编辑不可用');
    }
    const response = await this.fetchImpl(`${GITHUB_API}${path}`, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': USER_AGENT,
        'X-GitHub-Api-Version': '2022-11-28',
        Authorization: `Bearer ${this.config.contentToken}`,
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (response.status === 404) {
      throw new AppError(404, 'content_not_found', '文件不存在（或仓库/分支不可访问）');
    }
    if (response.status === 409 || response.status === 422) {
      // 409：sha 不匹配（别人刚改过）；422：已存在却没带 sha
      throw new AppError(409, 'content_conflict', '文件已在别处被修改或已存在，请重新载入后再保存');
    }
    if (response.status === 401 || response.status === 403) {
      const detail = await response.text().catch(() => '');
      throw new AppError(
        502,
        'content_auth_failed',
        `GitHub 拒绝写入（${response.status}），请检查 GITHUB_CONTENT_TOKEN 是否有 contents 写权限${
          detail ? `：${detail.slice(0, 160)}` : ''
        }`,
      );
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new AppError(
        502,
        'content_api_failed',
        `GitHub API 请求失败（${response.status}）${detail ? `：${detail.slice(0, 160)}` : ''}`,
      );
    }
    return (await response.json()) as T;
  }

  /** docs 下的目录与 md 清单（新建文章选目录、查重名用），60 秒缓存 */
  async listTree(): Promise<ContentTree> {
    const cached = this.treeCache;
    if (cached && Date.now() - cached.at < TREE_CACHE_MS) return cached.value;

    const root = this.config.contentRoot;
    const data = await this.request<TreeResponse>(
      `/repos/${this.config.contentRepo}/git/trees/${encodeURIComponent(this.config.contentBranch)}?recursive=1`,
    );

    const dirs = new Set<string>();
    const files: string[] = [];
    for (const item of data.tree ?? []) {
      const path = item?.path;
      if (typeof path !== 'string' || !path.startsWith(`${root}/`)) continue;
      if (item.type === 'tree') {
        if (!isExcludedPath(path, root)) dirs.add(path);
        continue;
      }
      if (item.type !== 'blob' || !path.toLowerCase().endsWith('.md')) continue;
      if (isExcludedPath(path, root)) continue;
      files.push(path);
      let dir = path.slice(0, path.lastIndexOf('/'));
      while (dir.includes('/') && dir.startsWith(root) && !isExcludedPath(dir, root)) {
        dirs.add(dir);
        dir = dir.slice(0, dir.lastIndexOf('/'));
      }
    }

    const value: ContentTree = { root, dirs: [...dirs].sort(), files: files.sort() };
    this.treeCache = { at: Date.now(), value };
    return value;
  }

  async readFile(path: unknown): Promise<ContentFile> {
    const normalized = normalizeContentPath(path, this.config.contentRoot);
    const data = await this.request<ContentsResponse>(
      `/repos/${this.config.contentRepo}/contents/${encodeRepoPath(normalized)}?ref=${encodeURIComponent(
        this.config.contentBranch,
      )}`,
    );
    if (typeof data.content !== 'string') {
      throw new AppError(502, 'content_api_failed', 'GitHub 返回的文件内容无法解析');
    }
    const content = Buffer.from(
      data.content,
      data.encoding === 'base64' ? 'base64' : 'utf8',
    ).toString('utf8');
    return { path: normalized, content, sha: typeof data.sha === 'string' ? data.sha : '' };
  }

  /**
   * 新建（不带 sha）或更新（带 sha，GitHub 用它做乐观锁）文件，提交到配置的分支。
   * message 缺省沿用历史 admin 面板的提交风格：`admin(write): <path>`。
   */
  async writeFile(input: {
    path: unknown;
    content: unknown;
    sha?: unknown;
    message?: unknown;
  }): Promise<ContentCommit> {
    const normalized = normalizeContentPath(input.path, this.config.contentRoot);

    if (typeof input.content !== 'string') throw new ValidationError('content 必须是字符串');
    if (Buffer.byteLength(input.content, 'utf8') > MAX_CONTENT_BYTES) {
      throw new ValidationError('内容过大（上限 512KB）');
    }

    const sha = typeof input.sha === 'string' ? input.sha.trim() : '';
    if (input.sha !== undefined && input.sha !== '' && !sha) {
      throw new ValidationError('sha 不合法');
    }

    const rawMessage = typeof input.message === 'string' ? input.message.trim() : '';
    const message = (rawMessage || `admin(write): ${normalized}`).slice(0, 200);

    const body: Record<string, unknown> = {
      message,
      content: Buffer.from(input.content, 'utf8').toString('base64'),
      branch: this.config.contentBranch,
    };
    if (sha) body.sha = sha;

    const data = await this.request<PutResponse>(
      `/repos/${this.config.contentRepo}/contents/${encodeRepoPath(normalized)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );

    return {
      path: normalized,
      sha: typeof data.content?.sha === 'string' ? data.content.sha : '',
      commitSha: typeof data.commit?.sha === 'string' ? data.commit.sha : '',
      commitUrl: typeof data.commit?.html_url === 'string' ? data.commit.html_url : '',
    };
  }
}
