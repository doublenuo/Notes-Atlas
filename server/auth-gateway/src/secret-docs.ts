import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import MarkdownIt from 'markdown-it';
import { katex } from '@mdit/plugin-katex';
import type { AppConfig } from './config.js';
import { isExcludedPath, normalizeContentPath } from './content.js';
import { AppError } from './errors.js';

/**
 * 私密文档（frontmatter `secret: true`）服务。
 *
 * 这些文档在站点构建时被 srcExclude 排除（见 docs/.vitepress/plugins/secretDocs.js），
 * 公开产物里没有任何副本；只能经 /api/secret（全局密码，.env 的 SECRET_DOC_PASSWORD）
 * 解锁后由这里读取服务器本地仓库并渲染返回。
 *
 * - 解锁成功下发独立 cookie（na_secret），值 = `<过期时间戳>.<HMAC(sessionSecret)>`，与登录会话无关
 * - 渲染用 markdown-it + KaTeX（与站点同一套宏），html: false 防止文档里注入 HTML
 */

export const SECRET_COOKIE = 'na_secret';

/** 渲染私密文档正文：与站点同一套 KaTeX 宏；不渲染 HTML（防注入） */
const renderer = new MarkdownIt({ html: false, linkify: true }).use(katex, {
  throwOnError: false,
  output: 'htmlAndMathml',
  macros: { '\\*': '\\ast' },
});

export interface SecretDocSummary {
  path: string;
  title: string;
}

export interface SecretDocDetail extends SecretDocSummary {
  html: string;
}

/** 拆出 frontmatter 块与正文（自己解析，不引 yaml 依赖；只需要 secret / title 两个字段） */
export function splitFrontmatter(raw: string): { frontmatter: string; body: string } {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n');
  const match = text.match(/^\uFEFF?---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!match) return { frontmatter: '', body: text };
  return { frontmatter: match[1] ?? '', body: text.slice(match[0].length) };
}

export function isSecretMarkdown(raw: string): boolean {
  return /^[ \t]*secret:[ \t]*(true|"true"|'true')[ \t]*$/m.test(splitFrontmatter(raw).frontmatter);
}

function docTitle(raw: string, fallback: string): string {
  const { frontmatter, body } = splitFrontmatter(raw);
  const fromFrontmatter = frontmatter.match(/^[ \t]*title:[ \t]*(.+)$/m)?.[1]?.trim();
  if (fromFrontmatter) return fromFrontmatter.replace(/^['"]|['"]$/g, '').trim() || fallback;
  const h1 = body.match(/^#\s+(.+)$/m)?.[1]?.trim();
  return h1 || fallback;
}

function safeEqualString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export class SecretDocService {
  private readonly config: AppConfig;

  constructor(config: AppConfig) {
    this.config = config;
  }

  get configured(): boolean {
    return Boolean(this.config.secretDocPassword);
  }

  /** 校验全局密码（sha256 后 timingSafeEqual，避免长度差泄露） */
  verifyPassword(input: string): boolean {
    const expected = this.config.secretDocPassword;
    if (!expected) {
      throw new AppError(503, 'secret_not_configured', '未配置 SECRET_DOC_PASSWORD，私密文档不可用');
    }
    const a = createHash('sha256').update(input, 'utf8').digest();
    const b = createHash('sha256').update(expected, 'utf8').digest();
    return timingSafeEqual(a, b);
  }

  issueToken(nowMs: number = Date.now()): string {
    const exp = Math.floor(nowMs / 1000) + this.config.secretDocTtlSeconds;
    const sig = this.sign(exp);
    return `${exp}.${sig}`;
  }

  verifyToken(token: string | undefined, nowMs: number = Date.now()): boolean {
    if (!token) return false;
    const [expPart, sig] = token.split('.');
    if (!expPart || !sig) return false;
    const exp = Number(expPart);
    if (!Number.isFinite(exp) || exp * 1000 <= nowMs) return false;
    return safeEqualString(sig, this.sign(exp));
  }

  private sign(exp: number): string {
    // 把当前密码的哈希掺进签名：一旦在 .env 里换了密码，之前发出去的 cookie 立刻失效
    const passwordHash = createHash('sha256')
      .update(this.config.secretDocPassword ?? '', 'utf8')
      .digest('hex')
      .slice(0, 16);
    return createHmac('sha256', this.config.sessionSecret)
      .update(`secret-doc:${exp}:${passwordHash}`)
      .digest('base64url');
  }

  private docsDir(): string {
    return join(this.config.contentRepoRoot, this.config.contentRoot);
  }

  /** 私密文档清单（只含 secret: true 的 md） */
  async listDocs(): Promise<SecretDocSummary[]> {
    const root = this.config.contentRoot;
    const repoRoot = this.config.contentRepoRoot;
    const out: SecretDocSummary[] = [];

    const walk = async (dir: string): Promise<void> => {
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        const full = join(dir, entry.name);
        const rel = relative(repoRoot, full).split(sep).join('/');
        if (isExcludedPath(rel, root)) continue;
        if (entry.isDirectory()) {
          await walk(full);
          continue;
        }
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue;
        const raw = await readFile(full, 'utf8').catch(() => '');
        if (!isSecretMarkdown(raw)) continue;
        out.push({ path: rel, title: docTitle(raw, entry.name.replace(/\.md$/i, '')) });
      }
    };

    await walk(this.docsDir());
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }

  /** 读取并渲染一篇私密文档（非私密文档一律 404，不泄露它是不是「存在但非私密」） */
  async readDoc(input: unknown): Promise<SecretDocDetail> {
    const normalized = normalizeContentPath(input, this.config.contentRoot);
    const abs = join(this.config.contentRepoRoot, normalized);
    let raw: string;
    try {
      raw = await readFile(abs, 'utf8');
    } catch {
      throw new AppError(404, 'secret_not_found', '私密文档不存在');
    }
    if (!isSecretMarkdown(raw)) {
      throw new AppError(404, 'secret_not_found', '私密文档不存在');
    }
    const { body } = splitFrontmatter(raw);
    const file = normalized.split('/').pop() ?? normalized;
    return {
      path: normalized,
      title: docTitle(raw, file.replace(/\.md$/i, '')),
      html: renderer.render(body),
    };
  }
}
