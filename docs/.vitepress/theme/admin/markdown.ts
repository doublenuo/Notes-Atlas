import MarkdownIt from "markdown-it";

/**
 * 在线编辑器的 Markdown 工具：工具栏按钮的选区变换 + 实时预览渲染。
 * 纯字符串变换，不碰 DOM —— 组件只负责把返回值写回 textarea 并恢复选区。
 */

export interface EditorState {
  value: string;
  /** 选区起点（含） */
  start: number;
  /** 选区终点（不含） */
  end: number;
}

export type MarkdownAction =
  | "h2"
  | "h3"
  | "bold"
  | "italic"
  | "strike"
  | "code"
  | "math"
  | "quote"
  | "ul"
  | "ol"
  | "link"
  | "codeblock"
  | "table"
  | "divider";

/** 行首已有的块级标记（标题 / 引用 / 列表），行前缀类动作会先把它替换掉 */
const LINE_PREFIX_RE = /^(\s*)(?:#{1,6}\s+|>\s|[-*+]\s+|\d+\.\s+)?/;

function wrapInline(state: EditorState, before: string, after: string, placeholder: string): EditorState {
  const { value, start, end } = state;
  const selected = value.slice(start, end);
  const inner = selected || placeholder;
  const next = `${value.slice(0, start)}${before}${inner}${after}${value.slice(end)}`;
  const innerStart = start + before.length;
  return { value: next, start: innerStart, end: innerStart + inner.length };
}

function prefixLines(state: EditorState, makePrefix: (index: number) => string, placeholder: string): EditorState {
  const { value, start, end } = state;
  const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const rawEnd = value.indexOf("\n", end);
  const lineEnd = rawEnd === -1 ? value.length : rawEnd;

  const selected = value.slice(lineStart, lineEnd);
  const lines = (selected || placeholder).split("\n");
  const prefixed = lines
    .map((line, index) => `${makePrefix(index)}${line.replace(LINE_PREFIX_RE, "$1")}`)
    .join("\n");

  const next = `${value.slice(0, lineStart)}${prefixed}${value.slice(lineEnd)}`;
  return { value: next, start: lineStart, end: lineStart + prefixed.length };
}

function insertBlock(state: EditorState, text: string): EditorState {
  const { value, start, end } = state;
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = before === "" ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const tail = after.startsWith("\n") || after === "" ? "\n" : "\n\n";
  const next = `${before}${lead}${text}${tail}${after}`;
  const cursor = before.length + lead.length + text.length + 1;
  return { value: next, start: cursor, end: cursor };
}

function insertLink(state: EditorState): EditorState {
  const { value, start, end } = state;
  const selected = value.slice(start, end);
  const label = selected || "链接文字";
  const url = "https://";
  const snippet = `[${label}](${url})`;
  const next = `${value.slice(0, start)}${snippet}${value.slice(end)}`;
  if (selected) {
    // 已有文字时直接选中 URL，方便粘贴地址
    const urlStart = start + label.length + 3;
    return { value: next, start: urlStart, end: urlStart + url.length };
  }
  // 没选中时选中「链接文字」占位
  return { value: next, start: start + 1, end: start + 1 + label.length };
}

function insertCodeBlock(state: EditorState): EditorState {
  const { value, start, end } = state;
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = before === "" ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const open = "```python\n";
  const close = "\n```\n";
  const next = `${before}${lead}${open}${close}${after}`;
  const cursor = before.length + lead.length + open.length;
  return { value: next, start: cursor, end: cursor };
}

/** 把工具栏动作应用到当前选区，返回新的文本与选区 */
export function applyMarkdownAction(state: EditorState, action: MarkdownAction): EditorState {
  switch (action) {
    case "h2":
      return prefixLines(state, () => "## ", "小节标题");
    case "h3":
      return prefixLines(state, () => "### ", "小节标题");
    case "quote":
      return prefixLines(state, () => "> ", "引用内容");
    case "ul":
      return prefixLines(state, () => "- ", "列表项");
    case "ol":
      return prefixLines(state, (index) => `${index + 1}. `, "列表项");
    case "bold":
      return wrapInline(state, "**", "**", "加粗文字");
    case "italic":
      return wrapInline(state, "*", "*", "斜体文字");
    case "strike":
      return wrapInline(state, "~~", "~~", "删除线");
    case "code":
      return wrapInline(state, "`", "`", "行内代码");
    case "math":
      return wrapInline(state, "$", "$", "x^2");
    case "link":
      return insertLink(state);
    case "codeblock":
      return insertCodeBlock(state);
    case "table":
      return insertBlock(state, "| 列 1 | 列 2 |\n| --- | --- |\n|  |  |");
    case "divider":
      return insertBlock(state, "---");
    default:
      return state;
  }
}

const md = new MarkdownIt({ html: false, linkify: true });

/**
 * 预览渲染：html: false 防注入，markdown-it 自带 javascript: 链接校验。
 * 注意预览不渲染 KaTeX 公式（站点构建时才由 KaTeX 渲染），公式会以原文显示。
 */
export function renderMarkdown(source: string): string {
  return md.render(source);
}

/** 正文字数：中文按字、英文按词，与站点统计口径接近，只用于编辑器提示 */
export function countWords(source: string): number {
  const text = source.replace(/^---[\s\S]*?\n---\s*\n?/, "");
  const cn = (text.match(/[\u4E00-\u9FA5]/g) ?? []).length;
  const en = (text.replace(/[\u4E00-\u9FA5]/g, " ").match(/[A-Za-z0-9_]+/g) ?? []).length;
  return cn + en;
}
