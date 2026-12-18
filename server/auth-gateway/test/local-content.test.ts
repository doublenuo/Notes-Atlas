import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ContentPublisher, publishRepo, shellQuote } from '../src/publish.js';
import type { AppConfig } from '../src/config.js';
import { AuthDb } from '../src/db.js';
import { EmailService, type Mailer } from '../src/email.js';
import { GithubClient } from '../src/github.js';
import { LocalContentStore } from '../src/local-content.js';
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
  contentStore: 'local',
  contentRepoRoot: '/repo',
  contentCommitMessage: 'admin(write): 在线编辑保存',
  contentPushTimeoutMs: 120_000,
};

const ORIGIN = 'http://localhost:5173';
const JSON_HEADERS = { 'content-type': 'application/json', origin: ORIGIN };

const cleanups: string[] = [];

afterEach(async () => {
  while (cleanups.length) {
    const dir = cleanups.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  cleanups.push(dir);
  return dir;
}

/** 造一个最小 docs 仓库：正常文章 + 应被排除的 .vitepress / public */
async function makeRepo(): Promise<string> {
  const root = await makeTempDir('na-local-');
  await mkdir(join(root, 'docs/06.知识卡片'), { recursive: true });
  await mkdir(join(root, 'docs/.vitepress'), { recursive: true });
  await mkdir(join(root, 'docs/public'), { recursive: true });
  await writeFile(join(root, 'docs/06.知识卡片/甲.md'), '# 甲\n\n正文', 'utf8');
  await writeFile(join(root, 'docs/根.md'), '# 根', 'utf8');
  await writeFile(join(root, 'docs/.vitepress/config.md'), '排除', 'utf8');
  await writeFile(join(root, 'docs/public/logo.md'), '排除', 'utf8');
  return root;
}

function localConfig(root: string, overrides: Partial<AppConfig> = {}): AppConfig {
  return { ...BASE_CONFIG, contentRepoRoot: root, ...overrides };
}

class MemoryMailer implements Mailer {
  email = '';
  code = '';

  async sendVerificationCode(email: string, code: string): Promise<void> {
    this.email = email;
    this.code = code;
  }
}

function cookieFrom(response: Response, name: string): string {
  const setCookie = response.headers.get('set-cookie') ?? '';
  const match = setCookie.split(/,(?=[^;]+=)/).find((item) => item.trim().startsWith(`${name}=`));
  if (!match) throw new Error(`missing cookie ${name}: ${setCookie}`);
  return match.split(';')[0]!.trim();
}

describe('local content store', () => {
  it('lists markdown files and skips excluded folders', async () => {
    const root = await makeRepo();
    const store = new LocalContentStore(localConfig(root));
    const tree = await store.listTree();
    expect(tree.root).toBe('docs');
    expect(tree.files).toEqual(['docs/06.知识卡片/甲.md', 'docs/根.md']);
    expect(tree.dirs).toContain('docs/06.知识卡片');
    expect(tree.dirs).not.toContain('docs/.vitepress');
    expect(tree.dirs).not.toContain('docs/public');
  });

  it('reads a file with a content sha and rejects invalid paths', async () => {
    const root = await makeRepo();
    const store = new LocalContentStore(localConfig(root));

    const file = await store.readFile('docs/06.知识卡片/甲.md');
    expect(file.content).toBe('# 甲\n\n正文');
    expect(file.sha).toMatch(/^[0-9a-f]{64}$/);

    await expect(store.readFile('docs/.vitepress/config.md')).rejects.toMatchObject({ status: 400 });
    await expect(store.readFile('docs/../secret.md')).rejects.toMatchObject({ status: 400 });
    await expect(store.readFile('README.md')).rejects.toMatchObject({ status: 400 });
    await expect(store.readFile('docs/不存在.md')).rejects.toMatchObject({ status: 404 });
  });

  it('creates, updates with sha, and rejects duplicate or stale writes', async () => {
    const root = await makeRepo();
    let writes = 0;
    const store = new LocalContentStore(localConfig(root), () => {
      writes += 1;
    });

    const created = await store.writeFile({ path: 'docs/06.知识卡片/新题.md', content: '# 新题' });
    expect(created.commitUrl).toBe('');
    expect(created.sha).toMatch(/^[0-9a-f]{64}$/);
    expect(await readFile(join(root, 'docs/06.知识卡片/新题.md'), 'utf8')).toBe('# 新题');
    expect(writes).toBe(1);

    await expect(
      store.writeFile({ path: 'docs/06.知识卡片/新题.md', content: '重复新建' }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      store.writeFile({ path: 'docs/06.知识卡片/新题.md', content: '覆盖', sha: 'stale-sha' }),
    ).rejects.toMatchObject({ status: 409 });

    const updated = await store.writeFile({
      path: 'docs/06.知识卡片/新题.md',
      content: '# 新题\n\n改过',
      sha: created.sha,
    });
    expect(updated.sha).not.toBe(created.sha);
    expect(await readFile(join(root, 'docs/06.知识卡片/新题.md'), 'utf8')).toBe('# 新题\n\n改过');
    expect(writes).toBe(2);
  });
});

describe('content publisher', () => {
  it('runs one build at a time and coalesces requests made while building', async () => {
    const root = await makeTempDir('na-pub-');
    let runs = 0;
    let release: (() => void) | null = null;
    const publisher = new ContentPublisher(localConfig(root), async () => {
      runs += 1;
      if (runs === 1) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
    });

    publisher.request();
    expect(publisher.status().building).toBe(true);
    publisher.request();
    publisher.request();
    expect(publisher.status().pending).toBe(true);

    release!();
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(runs).toBe(2);
    const status = publisher.status();
    expect(status.building).toBe(false);
    expect(status.lastOk).toBe(true);
  });

  it('records a failed build without throwing', async () => {
    const publisher = new ContentPublisher(localConfig('/tmp'), async () => {
      throw new Error('发布失败：boom');
    });
    publisher.request();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(publisher.status()).toMatchObject({
      building: false,
      lastOk: false,
      lastMessage: '发布失败：boom',
    });
  });
});

describe('admin api in local mode', () => {
  it('serves local tree/file and triggers a build after save', async () => {
    const root = await makeRepo();
    const config = localConfig(root);
    const db = new AuthDb(':memory:');
    const mailer = new MemoryMailer();
    const emailService = new EmailService(db, config, mailer);
    const sessions = new SessionService(db, config);
    const github = new GithubClient(config, async () => new Response('not found', { status: 404 }));
    let builds = 0;
    const publisher = new ContentPublisher(config, async () => {
      builds += 1;
    });
    const store = new LocalContentStore(config, () => publisher.request());
    const app = createApp({
      db,
      config,
      sessions,
      emailService,
      github,
      content: store,
      publisher,
      fetchImpl: async () => Response.json({ ok: true }),
    });

    try {
      const send = await app.request('/api/auth/email/send', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ email: 'admin@example.com' }),
      });
      expect(send.status).toBe(200);
      const verify = await app.request('/api/auth/email/verify', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ email: 'admin@example.com', code: mailer.code }),
      });
      expect(verify.status).toBe(200);
      const cookie = cookieFrom(verify, 'weno_session');

      const tree = await app.request('/api/admin/tree', { headers: { cookie } });
      expect(tree.status).toBe(200);
      const treeBody = (await tree.json()) as { files: string[] };
      expect(treeBody.files).toContain('docs/06.知识卡片/甲.md');

      const save = await app.request('/api/admin/file', {
        method: 'PUT',
        headers: { ...JSON_HEADERS, cookie },
        body: JSON.stringify({ path: 'docs/06.知识卡片/乙.md', content: '# 乙' }),
      });
      expect(save.status).toBe(200);
      expect(await readFile(join(root, 'docs/06.知识卡片/乙.md'), 'utf8')).toBe('# 乙');

      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(builds).toBe(1);
      expect(await readFile(join(root, 'docs/06.知识卡片/乙.md'), 'utf8')).toBe('# 乙');

      const status = await app.request('/api/admin/status', { headers: { cookie } });
      expect(status.status).toBe(200);
      await expect(status.json()).resolves.toMatchObject({
        store: 'local',
        build: { building: false, lastOk: true },
      });
    } finally {
      db.close();
    }
  });
});

describe('git publish', () => {
  it('requires a token and owner/repo before pushing', async () => {
    await expect(publishRepo({ ...BASE_CONFIG, contentToken: undefined })).rejects.toThrow(
      'GITHUB_CONTENT_TOKEN',
    );
    await expect(
      publishRepo({ ...BASE_CONFIG, contentRepo: 'no-slash', contentToken: 't' }),
    ).rejects.toThrow('owner/repo');
  });

  it('quotes shell arguments safely', () => {
    expect(shellQuote("a b")).toBe("'a b'");
    expect(shellQuote("it's")).toBe("'it'\\''s'");
  });
});
