import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { GithubContentClient } from '../src/content.js';
import { AuthDb } from '../src/db.js';
import { EmailService, type Mailer } from '../src/email.js';
import { GithubClient } from '../src/github.js';
import { SessionService } from '../src/session.js';

const BASE_CONFIG: AppConfig = {
  nodeEnv: 'test',
  port: 8787,
  host: '127.0.0.1',
  publicOrigin: 'http://localhost:5173',
  allowedOrigins: ['http://localhost:5173', 'https://blogs.lovetulin.cn'],
  cookieDomain: undefined,
  cookieSecure: false,
  sessionSecret: 'test-secret-at-least-32-characters-long',
  sessionTtlSeconds: 180 * 24 * 60 * 60,
  sessionRefreshSeconds: 24 * 60 * 60,
  databasePath: ':memory:',
  githubClientId: 'github-client-id',
  githubClientSecret: 'github-client-secret',
  githubCallbackUrl: 'http://localhost:5173/api/auth/github/callback',
  smtp: null,
  smtpDryRun: true,
  adminEmails: ['admin@example.com'],
  twikooUpstream: 'http://twikoo.test',
  twikooTimeoutMs: 5000,
  maxBodyBytes: 1024 * 1024,
  emailCodeTtlSeconds: 600,
  emailCooldownSeconds: 60,
  emailHourlyLimit: 5,
  emailIpHourlyLimit: 20,
  contentRepo: 'owner/repo',
  contentBranch: 'main',
  contentRoot: 'docs',
  contentToken: 'content-token',
  contentStore: 'github',
  contentRepoRoot: '/repo',
  contentCommitMessage: 'admin(write): 在线编辑保存',
  contentPushTimeoutMs: 120_000,
};

const ORIGIN = 'http://localhost:5173';
const JSON_HEADERS = { 'content-type': 'application/json', origin: ORIGIN };

class MemoryMailer implements Mailer {
  email = '';
  code = '';

  async sendVerificationCode(email: string, code: string): Promise<void> {
    this.email = email;
    this.code = code;
  }
}

interface StoredFile {
  content: string;
  sha: string;
}

interface GithubCall {
  method: string;
  url: string;
  body?: Record<string, unknown>;
}

/** 模拟 GitHub Contents / git trees API：内存仓库 + 乐观锁（sha 不匹配返回 409） */
function makeContentFetch(store: Map<string, StoredFile>, calls: GithubCall[]) {
  return async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({
      method,
      url,
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined,
    });

    if (url.includes('/git/trees/')) {
      return Response.json({
        tree: [
          { path: 'docs', type: 'tree' },
          { path: 'docs/06.知识卡片', type: 'tree' },
          { path: 'docs/06.知识卡片/demo.md', type: 'blob' },
          { path: 'docs/.vitepress', type: 'tree' },
          { path: 'docs/.vitepress/config.ts', type: 'blob' },
          { path: 'docs/public', type: 'tree' },
          { path: 'docs/public/logo.md', type: 'blob' },
          { path: 'README.md', type: 'blob' },
        ],
      });
    }

    const contents = url.match(/\/contents\/(.+?)(?:\?|$)/);
    if (contents) {
      const path = decodeURIComponent(contents[1]!);
      const existing = store.get(path);

      if (method === 'GET') {
        if (!existing) return new Response('not found', { status: 404 });
        return Response.json({
          content: Buffer.from(existing.content, 'utf8').toString('base64'),
          encoding: 'base64',
          sha: existing.sha,
        });
      }

      if (method === 'PUT') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { content: string; sha?: string };
        if (body.sha && existing?.sha !== body.sha) {
          return Response.json({ message: "sha doesn't match" }, { status: 409 });
        }
        if (!body.sha && existing) {
          return Response.json({ message: 'Invalid request: sha was not specified' }, { status: 422 });
        }
        const next: StoredFile = {
          content: Buffer.from(body.content, 'base64').toString('utf8'),
          sha: `sha-${store.size + 1}`,
        };
        store.set(path, next);
        return Response.json({
          content: { sha: next.sha },
          commit: { sha: 'commit-sha', html_url: 'https://github.com/owner/repo/commit/commit-sha' },
        });
      }
    }

    return new Response('not found', { status: 404 });
  };
}

function cookieFrom(response: Response, name: string): string {
  const setCookie = response.headers.get('set-cookie') ?? '';
  const match = setCookie.split(/,(?=[^;]+=)/).find((item) => item.trim().startsWith(`${name}=`));
  if (!match) throw new Error(`missing cookie ${name}: ${setCookie}`);
  return match.split(';')[0]!.trim();
}

interface Harness {
  db: AuthDb;
  app: ReturnType<typeof createApp>;
  mailer: MemoryMailer;
  store: Map<string, StoredFile>;
  calls: GithubCall[];
}

function createHarness(options: { contentToken?: string | null; store?: Map<string, StoredFile> } = {}): Harness {
  const db = new AuthDb(':memory:');
  const config: AppConfig = {
    ...BASE_CONFIG,
    contentToken: options.contentToken === null ? undefined : (options.contentToken ?? 'content-token'),
  };
  const mailer = new MemoryMailer();
  const emailService = new EmailService(db, config, mailer);
  const sessions = new SessionService(db, config);
  const github = new GithubClient(config, async () => new Response('not found', { status: 404 }));
  const store = options.store ?? new Map<string, StoredFile>();
  const calls: GithubCall[] = [];
  const content = new GithubContentClient(config, makeContentFetch(store, calls) as typeof fetch);
  const app = createApp({
    db,
    config,
    sessions,
    emailService,
    github,
    content,
    fetchImpl: async () => Response.json({ ok: true }),
  });
  return { db, app, mailer, store, calls };
}

async function login(harness: Harness, email: string): Promise<string> {
  const send = await harness.app.request('/api/auth/email/send', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ email }),
  });
  expect(send.status).toBe(200);
  const verify = await harness.app.request('/api/auth/email/verify', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ email, code: harness.mailer.code }),
  });
  expect(verify.status).toBe(200);
  return cookieFrom(verify, 'weno_session');
}

function saveRequest(cookie: string, body: Record<string, unknown>, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/admin/file', {
    method: 'PUT',
    headers: { ...JSON_HEADERS, cookie, ...headers },
    body: JSON.stringify(body),
  });
}

describe('admin content api', () => {
  let current: Harness | null = null;

  afterEach(() => {
    current?.db.close();
    current = null;
  });

  it('requires login and admin email', async () => {
    current = createHarness();
    const anonymous = await current.app.request('/api/admin/tree');
    expect(anonymous.status).toBe(401);

    const cookie = await login(current, 'alice@example.com');
    const forbidden = await current.app.request('/api/admin/tree', { headers: { cookie } });
    expect(forbidden.status).toBe(403);
  });

  it('lists docs markdown for admins and skips excluded folders', async () => {
    current = createHarness();
    const cookie = await login(current, 'admin@example.com');
    const response = await current.app.request('/api/admin/tree', { headers: { cookie } });
    expect(response.status).toBe(200);
    const tree = (await response.json()) as { root: string; dirs: string[]; files: string[] };
    expect(tree.root).toBe('docs');
    expect(tree.files).toEqual(['docs/06.知识卡片/demo.md']);
    expect(tree.dirs).toContain('docs/06.知识卡片');
    expect(tree.dirs).not.toContain('docs/.vitepress');
    expect(tree.files).not.toContain('docs/public/logo.md');
    expect(tree.files).not.toContain('README.md');
  });

  it('reads a markdown file with its sha', async () => {
    const store = new Map<string, StoredFile>([
      ['docs/06.知识卡片/demo.md', { content: '# 示例\n\n正文', sha: 'sha-1' }],
    ]);
    current = createHarness({ store });
    const cookie = await login(current, 'admin@example.com');
    const response = await current.app.request('/api/admin/file?path=docs/06.知识卡片/demo.md', {
      headers: { cookie },
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      path: 'docs/06.知识卡片/demo.md',
      content: '# 示例\n\n正文',
      sha: 'sha-1',
    });
  });

  it('rejects paths outside docs, non-markdown and excluded folders', async () => {
    current = createHarness();
    const cookie = await login(current, 'admin@example.com');
    const invalid = [
      'docs/../secret.md',
      'docs/.vitepress/config.ts',
      'docs/.vitepress/guide.md',
      'docs/public/logo.md',
      'docs/superpowers/plan.md',
      'README.md',
      'docs/note.txt',
      '/etc/passwd',
      '',
    ];
    for (const path of invalid) {
      const response = await current.app.request(
        `/api/admin/file?path=${encodeURIComponent(path)}`,
        { headers: { cookie } },
      );
      expect(response.status, path || '(空路径)').toBe(400);
    }
    expect(current.calls).toHaveLength(0);
  });

  it('creates a new file without sha and updates it with the sha', async () => {
    current = createHarness();
    const cookie = await login(current, 'admin@example.com');

    const created = await current.app.request(
      saveRequest(cookie, { path: 'docs/06.知识卡片/新题.md', content: '# 新题\n\n正文' }),
    );
    expect(created.status).toBe(200);
    const createdBody = (await created.json()) as { sha: string; commitUrl: string };
    expect(createdBody.commitUrl).toContain('/commit/');
    expect(current.store.get('docs/06.知识卡片/新题.md')?.content).toBe('# 新题\n\n正文');
    expect(current.calls.at(-1)?.body?.sha).toBeUndefined();
    expect(current.calls.at(-1)?.body?.message).toBe('admin(write): docs/06.知识卡片/新题.md');

    const updated = await current.app.request(
      saveRequest(cookie, {
        path: 'docs/06.知识卡片/新题.md',
        content: '# 新题\n\n改过了',
        sha: createdBody.sha,
      }),
    );
    expect(updated.status).toBe(200);
    expect(current.store.get('docs/06.知识卡片/新题.md')?.content).toBe('# 新题\n\n改过了');
    expect(current.calls.at(-1)?.body?.sha).toBe(createdBody.sha);
  });

  it('maps stale sha and duplicate create to 409 content_conflict', async () => {
    const store = new Map<string, StoredFile>([
      ['docs/06.知识卡片/demo.md', { content: '旧内容', sha: 'sha-old' }],
    ]);
    current = createHarness({ store });
    const cookie = await login(current, 'admin@example.com');

    const stale = await current.app.request(
      saveRequest(cookie, { path: 'docs/06.知识卡片/demo.md', content: '新内容', sha: 'sha-stale' }),
    );
    expect(stale.status).toBe(409);
    await expect(stale.json()).resolves.toMatchObject({ error: 'content_conflict' });

    const duplicate = await current.app.request(
      saveRequest(cookie, { path: 'docs/06.知识卡片/demo.md', content: '新内容' }),
    );
    expect(duplicate.status).toBe(409);
    await expect(duplicate.json()).resolves.toMatchObject({ error: 'content_conflict' });
  });

  it('reports content_not_configured when no GitHub token is set', async () => {
    current = createHarness({ contentToken: null });
    const cookie = await login(current, 'admin@example.com');
    const response = await current.app.request(
      saveRequest(cookie, { path: 'docs/06.知识卡片/新题.md', content: '# 新题' }),
    );
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: 'content_not_configured' });
    expect(current.calls).toHaveLength(0);
  });

  it('rejects cross-origin writes', async () => {
    current = createHarness();
    const cookie = await login(current, 'admin@example.com');
    const response = await current.app.request(
      saveRequest(
        cookie,
        { path: 'docs/06.知识卡片/新题.md', content: '# 新题' },
        { origin: 'https://evil.example.com' },
      ),
    );
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: 'forbidden_origin' });
    expect(current.calls).toHaveLength(0);
  });
});
