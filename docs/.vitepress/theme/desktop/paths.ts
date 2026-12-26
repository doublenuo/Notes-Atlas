/**
 * 桌面组件共用的路径工具。
 *
 * Teek 的 posts 里 `relativePath` 实际形如 `/01.组会材料/0000.目录`（带前导斜杠、**没有 .md 后缀**），
 * 而 `import.meta.glob` 的 key 是 `/01.组会材料/0000.目录.md` —— 直接拼 `/${relativePath}` 会找不到文章。
 * 这里统一成「无前导斜杠 + 带 .md」的磁盘相对路径，所有桌面组件都用它换算。
 */
export function desktopRelPath(value: unknown): string {
  let rel = String(value ?? "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
  if (rel && !rel.toLowerCase().endsWith(".md")) rel += ".md";
  return rel;
}
