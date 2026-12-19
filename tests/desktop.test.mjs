import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DOCS } from "./helpers.mjs";
import { collectPages } from "../docs/.vitepress/permalinks.ts";

const read = (rel) => readFileSync(join(DOCS, rel), "utf8");

test("首页是 Web 桌面，旧首页搬到 /home", () => {
  const index = read("index.md");
  assert.match(index, /^desktop:\s*true$/m, "index.md 应标记 desktop: true");
  assert.match(index, /^layout:\s*page$/m);
  assert.ok(!index.includes("layout: home"), "首页不再是 VitePress home 布局");

  const home = read("home.md");
  assert.match(home, /^layout:\s*home$/m, "home.md 保留原首页的 home 布局");
  assert.match(home, /^permalink:\s*\/home$/m);
  assert.ok(home.includes("Hi，I'm Weno"), "home.md 应保留原首页 hero 内容");
});

test("路由：/ 仍是首页，/home 是新页面，且 URL 不冲突", () => {
  const pages = collectPages(DOCS);
  const byRel = new Map(pages.map((page) => [page.rel, page.url]));
  assert.equal(byRel.get("index.md"), "index");
  assert.equal(byRel.get("home.md"), "home");
  const urls = pages.map((page) => page.url);
  assert.equal(new Set(urls).size, urls.length, "全站 URL 不应撞车");
});

test("主题接线：DesktopOS 挂到 page-top，os-embed 样式被引入", () => {
  const theme = read(".vitepress/theme/index.ts");
  assert.ok(theme.includes('import DesktopOS from "./components/DesktopOS.vue"'));
  assert.ok(theme.includes("isDesktopPage"), "应有桌面页判定");
  assert.ok(theme.includes("h(DesktopOS)"), "桌面页应渲染 DesktopOS");
  assert.ok(theme.includes('"./styles/os-embed.scss"'), "应引入 iframe 内嵌样式");
  assert.ok(theme.includes('layout === "home"'), "/home 也要被当成首页（ribbon / 书摘标题等）");
});

test("iframe 内嵌模式：head 内联脚本 + os-embed 隐藏站点外壳", () => {
  const config = read(".vitepress/config.ts");
  assert.ok(config.includes("os-embed"), "config head 应注入 os-embed 检测脚本");
  assert.ok(config.includes("window.self!==window.top"), "按同源 iframe 判定内嵌");

  const css = read(".vitepress/theme/styles/os-embed.scss");
  for (const selector of [".VPNav", ".VPSidebar", ".VPDocAside", ".VPDocFooter", ".tk-article-share"]) {
    assert.ok(css.includes(selector), `应隐藏 ${selector}`);
  }
  assert.ok(css.includes("--vp-nav-height: 0px"), "顶栏高度归零，避免内容被留白挤偏");
  assert.ok(css.includes(".VPContent"), "内容区应铺满窗口");
});

test("DesktopOS：GNOME / Ubuntu 风格桌面（顶栏 + 左侧 Dock + Adwaita 窗口 + 应用概览）", () => {
  const os = read(".vitepress/theme/components/DesktopOS.vue");
  for (const token of [
    "os-topbar",
    "os-topbar__activities",
    "os-dock",
    "os-desktop",
    "os-window",
    "os-win-btn",
    "os-frame",
    "<iframe",
    "startDrag",
    "startResize",
    "pointermove",
    "toggleMaximize",
    "minimizeWindow",
    "closeWindow",
    "wallpaper",
    "isMobile",
    // 全屏应用概览 + 搜索
    "os-overview",
    "os-overview__input",
    "filteredApps",
    "searchInput",
    "显示应用程序",
  ]) {
    assert.ok(os.includes(token), `组件应包含 ${token}`);
  }

  assert.ok(os.includes("活动"), "顶栏应有「活动」入口（GNOME Top Bar）");
  assert.ok(!os.includes("os-menubar"), "旧的 macOS 式顶部菜单栏应已移除");
  assert.ok(os.includes("Meta"), "支持按 Super/Meta 键切换应用概览");
  assert.ok(os.includes("Adwaita"), "窗口为 Adwaita 浅色风格");

  // Dock 覆盖主要入口
  for (const url of [
    '"/articles"',
    '"/cards"',
    '"/secret"',
    '"/moments"',
    '"/projects"',
    '"/write"',
    '"/profile"',
    '"/home"',
    '"/reading-notes"',
    '"/year-review"',
    '"/guestbook"',
    '"/contact"',
    '"/tags"',
    '"/archives"',
    '"/categories"',
  ]) {
    assert.ok(os.includes(url), `Dock 应包含 ${url}`);
  }

  assert.ok(os.includes("withBase"), "应用 URL 需经 withBase（兼容子路径部署）");
  assert.ok(os.includes('"_blank"'), "外链应新开标签而不是塞进 iframe");
});
