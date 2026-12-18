/**
 * 私密文档（frontmatter `secret: true`）的构建期扫描。
 *
 * 站点构建（config.ts 的 srcExclude、teekConfig.ts 的 fileContentLoaderIgnore）与
 * tests/ 共用这一份实现，避免三处口径漂移：
 *   - srcExclude               → 不生成公开 HTML（不进搜索/sitemap/RSS）
 *   - permalinks.collectPages  → 不进 rewrites / 侧边栏 / sitemap / RSS
 *   - fileContentLoaderIgnore  → 不进归档 / 标签 / 最近更新 / 目录页
 *
 * 私密文档只能通过 auth-gateway 的 /api/secret（全局密码）查看，见 server/auth-gateway/src/secret-docs.ts。
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** 不参与扫描的目录：站点配置、静态资源、片段、历史计划文档 */
const SKIP_DIRS = new Set([".vitepress", "node_modules", "public", "superpowers", "@fragment"]);

/** 从 markdown 原文里取 frontmatter 文本块（没有则返回空串） */
export function frontmatterBlock(raw) {
  const text = String(raw ?? "").replace(/\r\n?/g, "\n");
  const match = text.match(/^\uFEFF?---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  return match ? match[1] : "";
}

/** 是否是私密文档：只认 frontmatter 里的 `secret: true`（YAML 布尔或字符串都认） */
export function isSecretMarkdown(raw) {
  return /^[ \t]*secret:[ \t]*(true|"true"|'true')[ \t]*$/m.test(frontmatterBlock(raw));
}

/** 扫描 docsRoot 下全部私密文档，返回相对 docs 根的 posix 路径（已排序） */
export function collectSecretDocs(docsRoot) {
  const out = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(join(dir, entry.name));
        continue;
      }
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".md")) continue;
      const abs = join(dir, entry.name);
      try {
        if (isSecretMarkdown(readFileSync(abs, "utf8"))) {
          out.push(relative(docsRoot, abs).split(sep).join("/"));
        }
      } catch {
        // 单文件读失败不影响扫描
      }
    }
  };
  walk(docsRoot);
  return out.sort();
}
