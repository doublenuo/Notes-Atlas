import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DOCS } from "./helpers.mjs";
import {
  applyMarkdownAction,
  countWords,
  renderMarkdown,
} from "../docs/.vitepress/theme/admin/markdown.ts";

const selected = (result) => result.value.slice(result.start, result.end);

test("工具栏：行内包裹有/无选区都给出可用的选区", () => {
  const empty = applyMarkdownAction({ value: "hello", start: 5, end: 5 }, "bold");
  assert.equal(empty.value, "hello**加粗文字**");
  assert.equal(selected(empty), "加粗文字");

  const picked = applyMarkdownAction({ value: "hello world", start: 6, end: 11 }, "bold");
  assert.equal(picked.value, "hello **world**");
  assert.equal(selected(picked), "world");

  const math = applyMarkdownAction({ value: "公式 ", start: 3, end: 3 }, "math");
  assert.equal(math.value, "公式 $x^2$");
});

test("工具栏：行前缀动作替换已有标记而不是叠加", () => {
  assert.equal(applyMarkdownAction({ value: "标题", start: 0, end: 0 }, "h2").value, "## 标题");
  assert.equal(applyMarkdownAction({ value: "## 旧标题", start: 4, end: 4 }, "h2").value, "## 旧标题");
  assert.equal(applyMarkdownAction({ value: "- 列表项", start: 2, end: 2 }, "h2").value, "## 列表项");
  assert.equal(applyMarkdownAction({ value: "### 小节", start: 2, end: 2 }, "quote").value, "> 小节");
});

test("工具栏：列表动作对多行选区逐行加序号", () => {
  const ul = applyMarkdownAction({ value: "一\n二", start: 0, end: 3 }, "ul");
  assert.equal(ul.value, "- 一\n- 二");

  const ol = applyMarkdownAction({ value: "一\n二", start: 0, end: 3 }, "ol");
  assert.equal(ol.value, "1. 一\n2. 二");
});

test("工具栏：链接在有选区时选中 URL，无选区时选中占位文字", () => {
  const picked = applyMarkdownAction({ value: "看这里", start: 0, end: 3 }, "link");
  assert.equal(picked.value, "[看这里](https://)");
  assert.equal(selected(picked), "https://");

  const empty = applyMarkdownAction({ value: "", start: 0, end: 0 }, "link");
  assert.equal(empty.value, "[链接文字](https://)");
  assert.equal(selected(empty), "链接文字");
});

test("工具栏：代码块与表格作为块插入，光标落在块内", () => {
  const code = applyMarkdownAction({ value: "前文", start: 2, end: 2 }, "codeblock");
  assert.ok(code.value.startsWith("前文\n\n```python\n"));
  assert.ok(code.value.endsWith("\n```\n"));
  assert.equal(selected(code), "", "光标应落在代码块空行");
  assert.ok(code.value.slice(0, code.start).endsWith("```python\n"));

  const table = applyMarkdownAction({ value: "", start: 0, end: 0 }, "table");
  assert.ok(table.value.includes("| 列 1 | 列 2 |"));
  assert.ok(table.value.includes("| --- | --- |"));
});

test("预览：转义 HTML 并拦截 javascript: 链接", () => {
  assert.ok(!renderMarkdown("<script>alert(1)</script>").includes("<script>"));
  assert.ok(!renderMarkdown("[x](javascript:alert(1))").includes('href="javascript:'));
  assert.ok(renderMarkdown("**加粗**").includes("<strong>加粗</strong>"));
});

test("字数统计忽略 frontmatter，中文按字、英文按词", () => {
  assert.equal(countWords("---\ntitle: x\n---\n\n中文 abc def"), 4);
});

test("接线：/write 页面、编辑器入口与编辑按钮都在主题里", () => {
  const page = readFileSync(join(DOCS, "@pages/writePage.md"), "utf8");
  assert.match(page, /permalink: \/write/);
  assert.match(page, /writePage: true/);

  const theme = readFileSync(join(DOCS, ".vitepress/theme/index.ts"), "utf8");
  assert.ok(theme.includes('h(WritePage)'), "theme 应把 /write 交给 WritePage 组件");
  assert.ok(theme.includes('h(ArticleEditLink)'), "theme 应在文章页挂编辑入口");
  assert.ok(theme.includes("isAdmin"), "编辑入口只对管理员显示");

  const writer = readFileSync(
    join(DOCS, ".vitepress/theme/components/WritePage.vue"),
    "utf8",
  );
  assert.ok(writer.includes("saveAdminFile"), "编辑器保存走 /api/admin/file");
  assert.ok(writer.includes("fetchAdminFile"), "编辑模式载入已有文章");
  assert.ok(writer.includes("beforeunload"), "有未保存改动时离开要提醒");
});
