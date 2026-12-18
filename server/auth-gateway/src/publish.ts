import { execFile } from 'node:child_process';
import type { AppConfig } from './config.js';

/**
 * 本地模式的发布：把 docs 目录下的改动用 git 提交并 push 到远端分支，
 * 由仓库的 GitHub Actions（deploy.yml）完成构建并发布到 /opt/blogs。
 *
 * 选这条路而不是「服务器本地构建」的原因：这台机器内存 1.8G、可用 ~500M，
 * 而 VitePress 全量构建实测峰值 3.3G，会被 OOM killer 直接杀掉。
 *
 * 同一时间只跑一次发布；发布期间的多次保存合并成一次（pending）。
 */

export interface BuildStatus {
  building: boolean;
  pending: boolean;
  lastOk: boolean | null;
  lastMessage: string;
  lastFinishedAt: number | null;
  lastDurationMs: number | null;
}

export type BuildRunner = () => Promise<void>;

export class ContentPublisher {
  private readonly config: AppConfig;
  private readonly runner: BuildRunner;
  private building = false;
  private pending = false;
  private state: Omit<BuildStatus, 'building' | 'pending'> = {
    lastOk: null,
    lastMessage: '',
    lastFinishedAt: null,
    lastDurationMs: null,
  };

  constructor(config: AppConfig, runner?: BuildRunner) {
    this.config = config;
    this.runner = runner ?? (() => publishRepo(config));
  }

  /** 保存成功后调用：立即开始发布，或合并到正在进行的发布之后 */
  request(): void {
    if (this.building) {
      this.pending = true;
      return;
    }
    void this.run();
  }

  status(): BuildStatus {
    return { building: this.building, pending: this.pending, ...this.state };
  }

  /** 错误消息里可能带远端 URL（含 token），对外一律脱敏 */
  private redact(message: string): string {
    const token = this.config.contentToken;
    return token && message.includes(token) ? message.split(token).join('***') : message;
  }

  private async run(): Promise<void> {
    this.building = true;
    const started = Date.now();
    try {
      await this.runner();
      this.state = {
        lastOk: true,
        lastMessage: '已推送到仓库，等待 CI 构建发布',
        lastFinishedAt: Date.now(),
        lastDurationMs: Date.now() - started,
      };
    } catch (error) {
      this.state = {
        lastOk: false,
        lastMessage: this.redact(error instanceof Error ? error.message : '推送失败'),
        lastFinishedAt: Date.now(),
        lastDurationMs: Date.now() - started,
      };
      console.error('[publish] 推送失败', this.state.lastMessage);
    } finally {
      this.building = false;
      if (this.pending) {
        this.pending = false;
        void this.run();
      }
    }
  }
}

/** 单引号包裹 + 转义，用于拼 sh 脚本 */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * 提交并推送本地 docs 改动到远端分支。
 * 远端用 HTTPS + token（容器里没有 SSH 密钥）；token 只出现在命令行参数里，不进仓库配置。
 */
export async function publishRepo(config: AppConfig): Promise<void> {
  const token = config.contentToken;
  if (!token) throw new Error('未配置 GITHUB_CONTENT_TOKEN，无法推送');
  if (!config.contentRepo.includes('/')) throw new Error('GITHUB_CONTENT_REPO 需为 owner/repo 格式');

  const repo = config.contentRepoRoot;
  const branch = config.contentBranch;
  const remote = `https://x-access-token:${token}@github.com/${config.contentRepo}.git`;
  const timeout = config.contentPushTimeoutMs;
  const message = config.contentCommitMessage;

  // 1) 提交 docs 下的改动；没有改动就跳过 commit（git commit 无变更会退出非 0）
  const commitScript = [
    'set -e',
    'git add -A -- docs',
    'if git diff --cached --quiet; then echo "no changes to commit"; exit 0; fi',
    `git -c user.name="Notes Atlas Bot" -c user.email="bot@notes-atlas.local" commit -m ${shellQuote(message)}`,
  ].join('\n');
  await runCommand(commitScript, repo, timeout);

  // 2) 推送到远端分支（触发 CI 构建发布）
  await runCommand(`git push ${shellQuote(remote)} HEAD:${shellQuote(branch)}`, repo, timeout);
}

/** 跑 shell 命令（sh -c），失败时把输出末尾带进错误消息 */
export function runCommand(command: string, cwd: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      '/bin/sh',
      ['-c', command],
      { cwd, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) {
          resolve();
          return;
        }
        const killed = Boolean((error as NodeJS.ErrnoException & { killed?: boolean }).killed);
        const tail = `${stderr ?? ''}\n${stdout ?? ''}`
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(-6)
          .join(' | ');
        reject(
          new Error(
            killed
              ? `发布超时（${Math.round(timeoutMs / 1000)} 秒）`
              : `发布失败：${tail || error.message}`,
          ),
        );
      },
    );
  });
}
