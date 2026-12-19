import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DOCS } from "./helpers.mjs";
import { collectPages } from "../docs/.vitepress/permalinks.ts";
import { desktopRelPath } from "../docs/.vitepress/theme/desktop/paths.ts";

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

test("主题接线：DesktopOS 挂到 page-top，/home 也当成首页", () => {
  const theme = read(".vitepress/theme/index.ts");
  assert.ok(theme.includes('import DesktopOS from "./components/DesktopOS.vue"'));
  assert.ok(theme.includes("isDesktopPage"), "应有桌面页判定");
  assert.ok(theme.includes("h(DesktopOS)"), "桌面页应渲染 DesktopOS");
  assert.ok(!theme.includes("os-embed"), "桌面不再用 iframe，嵌入样式应已移除");
  assert.ok(theme.includes('layout === "home"'), "/home 也要被当成首页（ribbon / 书摘标题等）");
});

test("窗口内容是原生组件，不再使用 iframe", () => {
  const os = read(".vitepress/theme/components/DesktopOS.vue");
  assert.ok(!os.includes("<iframe"), "DesktopOS 不应再包含 iframe");
  assert.ok(!os.includes("os-frame"), "旧的 iframe 样式应已移除");
  assert.ok(!os.includes("onFrameLoad"), "iframe 载入回调应已移除");

  for (const token of ["APP_WINDOWS", "windowContent", "defineAsyncComponent", "windowListeners"]) {
    assert.ok(os.includes(token), `应通过 ${token} 解析窗口组件`);
  }
  for (const component of [
    "DesktopArticleWindow.vue",
    "DesktopPageWindow.vue",
    "DesktopWelcomeWindow.vue",
    "KnowledgeCardsPage.vue",
    "SecretDocsPage.vue",
    "WritePage.vue",
    "ProfilePage.vue",
    "MomentsTimeline.vue",
    "ProjectsPage.vue",
    "ReadingNotesPage.vue",
    "YearReviewPage.vue",
    "GuestbookPage.vue",
    "FriendLinksPage.vue",
  ]) {
    assert.ok(os.includes(component), `APP_WINDOWS 应接入 ${component}`);
    assert.ok(
      existsSync(join(DOCS, ".vitepress/theme/components", component)),
      `${component} 文件应存在`,
    );
  }

  const config = read(".vitepress/config.ts");
  assert.ok(!config.includes("os-embed"), "config 不应再注入 os-embed 脚本");
  assert.ok(
    !existsSync(join(DOCS, ".vitepress/theme/styles/os-embed.scss")),
    "iframe 内嵌样式文件应已删除",
  );
});

test("文章窗口：列表 + 阅读（渲染文章 md 组件，不用 iframe）", () => {
  const article = read(".vitepress/theme/components/DesktopArticleWindow.vue");
  for (const token of ["usePosts", "import.meta.glob", "openPost", "backToList", "reading", "filtered"]) {
    assert.ok(article.includes(token), `文章窗口应包含 ${token}`);
  }
  assert.ok(!article.includes("<iframe"), "文章窗口不应使用 iframe");
  assert.ok(article.includes("component :is"), "阅读视图应直接渲染文章组件");

  const page = read(".vitepress/theme/components/DesktopPageWindow.vue");
  assert.ok(page.includes('import.meta.glob("/@pages/*.md"'), "静态页面窗口应懒加载 @pages 的 md 组件");
  assert.ok(!page.includes("<iframe"));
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
    assert.ok(os.includes(url), `应用清单应包含 ${url}`);
  }

  assert.ok(os.includes("withBase"), "站内链接需经 withBase（兼容子路径部署）");
  assert.ok(os.includes('"_blank"'), "外链应新开标签");
});

test("Dock 默认在底部居中（横向排列）", () => {
  const os = read(".vitepress/theme/components/DesktopOS.vue");
  const dockBlock = os.slice(os.indexOf(".os-dock {"), os.indexOf(".os-dock::-webkit-scrollbar"));
  assert.ok(dockBlock.includes("bottom: 10px"), "Dock 应贴在底部");
  assert.ok(dockBlock.includes("left: 50%") && dockBlock.includes("translateX(-50%)"), "Dock 应水平居中");
  assert.ok(dockBlock.includes("flex-direction: row"), "Dock 应为横向排列");
  assert.ok(!dockBlock.includes("translateY(-50%)"), "不再是左侧竖向 Dock");
  assert.ok(!os.includes("dockOffset"), "窗口默认位置不再为左侧 Dock 让位");
});

test("图标：统一用 Yaru/Adwaita 风格的 SVG（OsAppIcon），不再依赖 emoji", () => {
  const icon = read(".vitepress/theme/components/OsAppIcon.vue");
  for (const token of ["viewBox=\"0 0 48 48\"", "ICONS", "articles", "cards", "secret", "github", "write"]) {
    assert.ok(icon.includes(token), `图标组件应包含 ${token}`);
  }
  const os = read(".vitepress/theme/components/DesktopOS.vue");
  assert.ok(os.includes('import OsAppIcon from "./OsAppIcon.vue"'), "桌面应引入图标组件");
  for (const slot of ["os-desktop__glyph", "os-dock__glyph", "os-app__glyph", "os-window__icon"]) {
    const re = new RegExp(`<OsAppIcon class="${slot}"`);
    assert.ok(re.test(os), `${slot} 应换成 OsAppIcon`);
  }
  assert.ok(!os.includes("{{ app.icon }}"), "Dock/桌面/概览不应再用 emoji 字段");
  assert.ok(!os.includes("🔊") && !os.includes("🔋"), "顶栏托盘应换成 SVG 图标");
});

test("快捷键与窗口行为：GNOME 风格", () => {
  const os = read(".vitepress/theme/components/DesktopOS.vue");
  for (const token of [
    "activateApp",
    "focusedWindow",
    "cycleWindow",
    "/^[1-9]$/",
    "Super+",
    "F4",
    'key === "`"',
    "ArrowUp",
    "ArrowDown",
    'key.toLowerCase() === "h"',
    "is-active",
  ]) {
    assert.ok(os.includes(token), `应实现 ${token}`);
  }
  // Adwaita 失焦窗口样式
  assert.ok(os.includes(".os-window:not(.is-active)"), "失焦窗口标题栏应变浅");
  // Dock 点击行为：已聚焦则最小化
  assert.ok(os.includes("focusedWindow.value?.id === existing.id"), "点击已聚焦的 Dock 应用应最小化");
});

test("终端：内置命令系统（help / ls / cat / open / clear 等），不是假终端", () => {
  const term = read(".vitepress/theme/components/TerminalWindow.vue");
  for (const cmd of [
    'name: "help"',
    'name: "ls"',
    'name: "ll"',
    'name: "cd"',
    'name: "cat"',
    'name: "open"',
    'name: "clear"',
    'name: "tree"',
    'name: "find"',
    'name: "grep"',
    'name: "ps"',
    'name: "kill"',
    'name: "neofetch"',
    'name: "man"',
    'name: "history"',
    'name: "sudo"',
  ]) {
    assert.ok(term.includes(cmd), `终端应实现 ${cmd}`);
  }
  // 虚拟文件系统来自站点内容：文章 / 卡片 / 静态页目录
  for (const token of [
    "usePosts",
    'query: "?raw"',
    "/home/weno",
    'dir("articles"',
    'dir("cards"',
    'dir("pages"',
    'dir("secret"',
    "/etc",
    "/proc",
    "normalizePath",
    "lookup",
    'event.key === "Tab"',
    'event.key === "ArrowUp"',
    'event.key === "Control"'.replace('Control', 'ArrowDown'),
    "command not found",
  ]) {
    assert.ok(term.includes(token), `终端应包含 ${token}`);
  }
  assert.ok(term.includes("is-cmd") && term.includes("#300a24"), "Ubuntu 终端深紫配色与提示符样式");
  assert.ok(!term.includes("<iframe"), "终端不依赖 iframe");
});

test("桌面接入终端：Dock / 概览 / Ctrl+Alt+T / 图标 / 桌面能力注入", () => {
  const os = read(".vitepress/theme/components/DesktopOS.vue");
  assert.ok(os.includes('id: "terminal", name: "终端"'), "应用清单应含终端");
  assert.ok(os.includes('"terminal",'), "Dock 应放终端图标");
  assert.ok(os.includes("TerminalWindow.vue"), "APP_WINDOWS 应接入 TerminalWindow");
  assert.ok(os.includes('key.toLowerCase() === "t"'), "Ctrl+Alt+T 应打开终端");
  assert.ok(os.includes("listWindows"), "终端应拿到窗口列表（ps / kill）");
  assert.ok(os.includes("openApp"), "终端应能打开桌面应用");
  assert.ok(os.includes("cycleWallpaper"), "终端应能切换壁纸");

  const icon = read(".vitepress/theme/components/OsAppIcon.vue");
  assert.ok(icon.includes("terminal:"), "图标表应含终端图标");
});

test("文件管理器：文章用文件夹/文档图标呈现，点击打开阅读器窗口", () => {
  const fm = read(".vitepress/theme/components/DesktopFileManager.vue");
  for (const token of [
    "usePosts",
    'kind: "dir"',
    'kind: "file"',
    "fm__grid",
    "fm__glyph",
    "crumbs",
    "fm__crumb",
    "fm__sidebar",
    "fm__search",
    "navigate",
    "goBack",
    "goUp",
    "open-article",
    'emit("open-article"',
    "SECTION_MAP",
    "知识卡片",
    "pages",
  ]) {
    assert.ok(fm.includes(token), `文件管理器应包含 ${token}`);
  }
  // 文件夹图标 + 文档图标（内联 SVG）
  assert.ok(fm.includes('viewBox="0 0 48 48"'), "应用 48px 图标");
  assert.ok(fm.includes("#62a0ea") && fm.includes("#99c1f1"), "文件夹图标用 Adwaita 蓝");
  assert.ok(fm.includes("stroke=\"#3584e4\""), "文档图标带蓝色文字线");
  assert.ok(!fm.includes("<iframe"), "文件管理器不使用 iframe");

  const reader = read(".vitepress/theme/components/DesktopReaderWindow.vue");
  for (const token of [
    "import.meta.glob",
    "component :is",
    "在页面中打开",
    "toList",
    "frontmatter?.categories",
    "usePosts",
  ]) {
    assert.ok(reader.includes(token), `阅读器应包含 ${token}`);
  }
  assert.ok(!reader.includes("<iframe"), "阅读器不使用 iframe");

  const os = read(".vitepress/theme/components/DesktopOS.vue");
  assert.ok(os.includes('id: "files", name: "文件"'), "应用清单应含「文件」");
  assert.ok(os.includes("DesktopFileManager.vue"), "APP_WINDOWS 应接入文件管理器");
  assert.ok(os.includes("DesktopReaderWindow.vue"), "APP_WINDOWS 应接入阅读器");
  assert.ok(os.includes("function openReader("), "应有 openReader 打开阅读器窗口");
  assert.ok(os.includes("payload?: { relPath?: string }"), "窗口应携带阅读文章路径");
  assert.ok(os.includes("openArticle"), "文件管理器点击文章应转到阅读器");

  const icon = read(".vitepress/theme/components/OsAppIcon.vue");
  assert.ok(icon.includes("files:") && icon.includes("reader:"), "图标表应含文件与阅读器图标");
});

test("desktopRelPath：Teek 的 relativePath（带前导斜杠、缺 .md）能对上 glob key", () => {
  // Teek posts 里真实形态：/01.组会材料/0000.目录（无 .md）
  assert.equal(desktopRelPath("/01.组会材料/0000.目录"), "01.组会材料/0000.目录.md");
  assert.equal(desktopRelPath("01.组会材料/0000.目录.md"), "01.组会材料/0000.目录.md");
  assert.equal(desktopRelPath("@pages/about"), "@pages/about.md");
  assert.equal(desktopRelPath("@pages/about.md"), "@pages/about.md");
  assert.equal(desktopRelPath(""), "");
  assert.equal(desktopRelPath(undefined), "");

  // 四个读文章的桌面组件都必须走它，否则 /${relativePath} 对不上 import.meta.glob 的 key
  for (const file of [
    "DesktopFileManager.vue",
    "DesktopReaderWindow.vue",
    "DesktopArticleWindow.vue",
    "TerminalWindow.vue",
  ]) {
    const src = read(`.vitepress/theme/components/${file}`);
    assert.ok(src.includes("desktopRelPath"), `${file} 应使用 desktopRelPath 归一化路径`);
  }
  const reader = read(".vitepress/theme/components/DesktopReaderWindow.vue");
  assert.ok(reader.includes("pageModules[`/${rel}`]"), "阅读器按归一化路径查 md 组件");
  assert.ok(reader.includes("desktopRelPath(item.relativePath) === relPath.value"), "post 匹配也走归一化");
});

test("桌面复用组件支持 props 覆盖标题/描述（独立页面仍走 frontmatter）", () => {
  for (const file of ["KnowledgeCardsPage.vue", "SecretDocsPage.vue"]) {
    const src = read(`.vitepress/theme/components/${file}`);
    assert.ok(src.includes("defineProps<{ heading?: string; desc?: string }>()"), `${file} 应接收 heading/desc`);
  }
});
