import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { AuthDb } from '../src/db.js';
import { EmailService, type Mailer } from '../src/email.js';
import { GithubClient } from '../src/github.js';
import { SecretDocService, isSecretMarkdown, splitFrontmatter } from '../src/secret-docs.js';
import { SessionService } from '../src/session.js';

const BASE_CONFIG: AppConfig = {
  nodeEnv: 'test',
  port: 8787,
  host: '127.0.0.1',
  publicOrigin: 'http://localhost:5173',
  allowedOrigins: ['http://localhost:5173'],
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
  secretDocPassword: 'open-sesame',
  secretDocTtlSeconds: 3600,
};

const ORIGIN = 'http://localhost:5173';
const JSON_HEADERS = { 'content-type': 'application/json', origin: ORIGIN };

const cleanups: string[] = [];

afterEach(async () => {
  while (cleanups.length) {
    await rm(cleanups.pop()!, { recursive: true, force: true });
  }
});

class MemoryMailer implements Mailer {
  async sendVerificationCode(): Promise<void> {}
}

async function makeRepo(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'na-secret-'));
  cleanups.push(root);
  await mkdir(join(root, 'docs/02.学习笔记'), { recursive: true });
  await writeFile(
    join(root, 'docs/02.学习笔记/私密.md'),
    `---
title: 私密笔记
secret: true
---

# 私密笔记

这是**私密**内容，公式 $x^2$。
`,
    'utf8',
  );
  await writeFile(
    join(root, 'docs/02.学习笔记/公开.md'),
    `---
title: 公开笔记
---

公开内容
`,
    'utf8',
  );
  return root;
}

function makeApp(root: string, overrides: Partial<AppConfig> = {}) {
  const config: AppConfig = { ...BASE_CONFIG, contentRepoRoot: root, ...overrides };
  const db = new AuthDb(':memory:');
  const emailService = new EmailService(db, config, new MemoryMailer());
  const sessions = new SessionService(db, config);
  const github = new GithubClient(config, async () => new Response('not found', { status: 404 }));
  const app = createApp({
    db,
    config,
    sessions,
    emailService,
    github,
    secretDocs: new SecretDocService(config),
    fetchImpl: async () => Response.json({ ok: true }),
  });
  return { app, db, config };
}

function cookieFrom(response: Response, name: string): string {
  const setCookie = response.headers.get('set-cookie') ?? '';
  const match = setCookie.split(/,(?=[^;]+=)/).find((item) => item.trim().startsWith(`${name}=`));
  if (!match) throw new Error(`missing cookie ${name}: ${setCookie}`);
  return match.split(';')[0]!.trim();
}

async function unlock(app: ReturnType<typeof createApp>, password = 'open-sesame'): Promise<string> {
  const response = await app.request('/api/secret/unlock', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ password }),
  });
  expect(response.status).toBe(200);
  return cookieFrom(response, 'na_secret');
}

describe('secret docs', () => {
  it('parses secret frontmatter and splits body', () => {
    expect(isSecretMarkdown('---\nsecret: true\n---\n正文')).toBe(true);
    expect(isSecretMarkdown('---\nsecret: "true"\n---\n正文')).toBe(true);
    expect(isSecretMarkdown('---\ntitle: x\n---\n正文里写 secret: true')).toBe(false);
    expect(splitFrontmatter('---\ntitle: x\n---\n正文').body).toBe('正文');
  });

  it('stays locked until the global password is verified', async () => {
    const root = await makeRepo();
    const { app, db } = makeApp(root);
    try {
      const session = await app.request('/api/secret/session');
      await expect(session.json()).resolves.toEqual({ configured: true, unlocked: false });

      const locked = await app.request('/api/secret/docs');
      expect(locked.status).toBe(401);
      await expect(locked.json()).resolves.toMatchObject({ error: 'secret_locked' });

      const wrong = await app.request('/api/secret/unlock', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ password: 'nope' }),
      });
      expect(wrong.status).toBe(401);
      await expect(wrong.json()).resolves.toMatchObject({ error: 'invalid_password' });

      const cookie = await unlock(app);
      const list = await app.request('/api/secret/docs', { headers: { cookie } });
      expect(list.status).toBe(200);
      const body = (await list.json()) as { docs: Array<{ path: string; title: string }> };
      expect(body.docs).toEqual([{ path: 'docs/02.学习笔记/私密.md', title: '私密笔记' }]);

      const unlockedSession = await app.request('/api/secret/session', { headers: { cookie } });
      await expect(unlockedSession.json()).resolves.toEqual({ configured: true, unlocked: true });
    } finally {
      db.close();
    }
  });

  it('renders only secret markdown and rejects non-secret or invalid paths', async () => {
    const root = await makeRepo();
    const { app, db } = makeApp(root);
    try {
      const cookie = await unlock(app);

      const doc = await app.request(
        `/api/secret/doc?path=${encodeURIComponent('docs/02.学习笔记/私密.md')}`,
        { headers: { cookie } },
      );
      expect(doc.status).toBe(200);
      const body = (await doc.json()) as { html: string; title: string };
      expect(body.title).toBe('私密笔记');
      expect(body.html).toContain('<strong>私密</strong>');
      expect(body.html).toContain('class="katex"');
      expect(body.html).not.toContain('secret: true');

      const plain = await app.request(
        `/api/secret/doc?path=${encodeURIComponent('docs/02.学习笔记/公开.md')}`,
        { headers: { cookie } },
      );
      expect(plain.status).toBe(404);

      const invalid = await app.request(
        `/api/secret/doc?path=${encodeURIComponent('docs/../secret.md')}`,
        { headers: { cookie } },
      );
      expect(invalid.status).toBe(400);

      const missingParam = await app.request('/api/secret/doc', { headers: { cookie } });
      expect(missingParam.status).toBe(400);
    } finally {
      db.close();
    }
  });

  it('locks again and reports not configured without a password', async () => {
    const root = await makeRepo();
    const { app, db } = makeApp(root);
    try {
      const cookie = await unlock(app);
      const locked = await app.request('/api/secret/lock', {
        method: 'POST',
        headers: { ...JSON_HEADERS, cookie },
      });
      expect(locked.status).toBe(204);
      // /lock 只负责让浏览器清掉 cookie；服务端 token 无状态，靠 TTL 与「换密码即失效」兜底
      expect(locked.headers.get('set-cookie') ?? '').toContain('na_secret=;');
    } finally {
      db.close();
    }

    const unconfigured = makeApp(root, { secretDocPassword: undefined });
    try {
      const session = await unconfigured.app.request('/api/secret/session');
      await expect(session.json()).resolves.toEqual({ configured: false, unlocked: false });
      const unlockTry = await unconfigured.app.request('/api/secret/unlock', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ password: 'x' }),
      });
      expect(unlockTry.status).toBe(503);
      await expect(unlockTry.json()).resolves.toMatchObject({ error: 'secret_not_configured' });
    } finally {
      unconfigured.db.close();
    }
  });

  it('rate limits repeated wrong passwords', async () => {
    const root = await makeRepo();
    const { app, db } = makeApp(root);
    try {
      for (let i = 0; i < 5; i += 1) {
        const response = await app.request('/api/secret/unlock', {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify({ password: 'wrong' }),
        });
        expect(response.status).toBe(401);
      }
      const blocked = await app.request('/api/secret/unlock', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ password: 'open-sesame' }),
      });
      expect(blocked.status).toBe(429);
    } finally {
      db.close();
    }
  });

  it('invalidates old cookies when the password changes', () => {
    const before = new SecretDocService({ ...BASE_CONFIG, secretDocPassword: 'old-password' });
    const after = new SecretDocService({ ...BASE_CONFIG, secretDocPassword: 'new-password' });
    const token = before.issueToken(Date.now());
    expect(before.verifyToken(token)).toBe(true);
    expect(after.verifyToken(token)).toBe(false);
  });

  it('expires tokens after the configured ttl', () => {
    const service = new SecretDocService({ ...BASE_CONFIG, secretDocTtlSeconds: 60 });
    const issued = Date.now();
    const token = service.issueToken(issued);
    expect(service.verifyToken(token, issued + 1000)).toBe(true);
    expect(service.verifyToken(token, issued + 61_000)).toBe(false);
    expect(service.verifyToken(`${token.slice(0, -2)}xx`, issued + 1000)).toBe(false);
    expect(service.verifyToken('', issued)).toBe(false);
  });
});
