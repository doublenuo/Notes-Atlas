import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import type { AppConfig } from './config.js';
import {
  MAX_CONTENT_BYTES,
  isExcludedPath,
  normalizeContentPath,
  type ContentCommit,
  type ContentFile,
  type ContentStore,
  type ContentTree,
} from './content.js';
import { AppError, ValidationError } from './errors.js';

/**
 * 本地仓库版文章存储：直接读写服务器上 clone 的 docs 源码，不再调用 GitHub API。
 *
 * - 读：遍历 / 读取 CONTENT_REPO_ROOT（默认 /repo）下 CONTENT_ROOT（默认 docs）
 * - 写：写文件（先写临时文件再 rename，避免构建读到半截内容），写成功后通过 onWrite 触发构建发布
 * - sha：用内容的 sha256 充当乐观锁（语义与 GitHub Contents API 的 sha 一致：不带 sha 只能新建，
 *   带 sha 必须与当前内容一致，否则 409 content_conflict）
 *
 * 路径安全边界与 GitHub 实现共用 normalizeContentPath / isExcludedPath。
 */
export class LocalContentStore implements ContentStore {
  private readonly config: AppConfig;
  private readonly onWrite?: () => void;

  constructor(config: AppConfig, onWrite?: () => void) {
    this.config = config;
    this.onWrite = onWrite;
  }

  private get repoRoot(): string {
    return this.config.contentRepoRoot;
  }

  private get root(): string {
    return this.config.contentRoot;
  }

  private abs(normalized: string): string {
    return join(this.repoRoot, normalized);
  }

  /** docs 下目录与 md 清单（新建文章选目录、查重名用），每次实时遍历（本地很快） */
  async listTree(): Promise<ContentTree> {
    const dirs = new Set<string>();
    const files: string[] = [];

    const walk = async (dir: string): Promise<void> => {
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        const full = join(dir, entry.name);
        const rel = relative(this.repoRoot, full).split(sep).join('/');
        if (isExcludedPath(rel, this.root)) continue;
        if (entry.isDirectory()) {
          dirs.add(rel);
          await walk(full);
          continue;
        }
        if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) files.push(rel);
      }
    };

    await walk(join(this.repoRoot, this.root));
    return { root: this.root, dirs: [...dirs].sort(), files: files.sort() };
  }

  async readFile(input: unknown): Promise<ContentFile> {
    const normalized = normalizeContentPath(input, this.root);
    let content: string;
    try {
      content = await readFile(this.abs(normalized), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new AppError(404, 'content_not_found', '文件不存在');
      }
      throw new AppError(500, 'content_read_failed', '读取文件失败');
    }
    return { path: normalized, content, sha: sha256(content) };
  }

  async writeFile(input: {
    path: unknown;
    content: unknown;
    sha?: unknown;
    message?: unknown;
  }): Promise<ContentCommit> {
    const normalized = normalizeContentPath(input.path, this.root);

    if (typeof input.content !== 'string') throw new ValidationError('content 必须是字符串');
    if (Buffer.byteLength(input.content, 'utf8') > MAX_CONTENT_BYTES) {
      throw new ValidationError('内容过大（上限 512KB）');
    }

    const sha = typeof input.sha === 'string' ? input.sha.trim() : '';
    if (input.sha !== undefined && input.sha !== '' && !sha) {
      throw new ValidationError('sha 不合法');
    }

    const abs = this.abs(normalized);
    let existing: string | null = null;
    try {
      existing = await readFile(abs, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new AppError(500, 'content_write_failed', '读取原文件失败');
      }
    }

    const existingSha = existing === null ? null : sha256(existing);
    if (existingSha !== null && !sha) {
      throw new AppError(409, 'content_conflict', '文件已存在，请重新载入后再保存');
    }
    if (sha && existingSha !== sha) {
      throw new AppError(409, 'content_conflict', '文件已在别处被修改，请重新载入后再保存');
    }

    // 先写临时文件再 rename：构建或读取不会看到半截内容
    const tmp = `${abs}.tmp-${process.pid}-${Date.now()}`;
    try {
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(tmp, input.content, 'utf8');
      await rename(tmp, abs);
    } catch {
      throw new AppError(500, 'content_write_failed', '写入文件失败，请检查仓库目录权限');
    }

    this.onWrite?.();
    // 本地模式没有 commit：commitSha / commitUrl 留空，构建状态由 /api/admin/status 提供
    return { path: normalized, sha: sha256(input.content), commitSha: '', commitUrl: '' };
  }
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
