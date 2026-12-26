import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DOCS } from "./helpers.mjs";
import { collectPages } from "../docs/.vitepress/permalinks.ts";
import { desktopRelPath } from "../docs/.vitepress/theme/desktop/paths.ts";
import { createWindowManager } from "../docs/.vitepress/theme/desktop/windowManager.ts";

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
    "startDrag",
    "startResize",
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

  // 窗口外观与窗口管理已拆到独立文件（wmkit 式三层拆分）
  const frame = read(".vitepress/theme/components/OsWindowFrame.vue");
  for (const token of [
    "os-window",
    "os-window__bar",
    "os-win-btn",
    "os-window__body",
    "is-active",
    "is-max",
    "is-tiled",
    "pointerdown",
  ]) {
    assert.ok(frame.includes(token), `OsWindowFrame 应包含 ${token}`);
  }
  assert.ok(os.includes("OsWindowFrame"), "DesktopOS 应使用 OsWindowFrame 渲染窗口");
  const controller = read(".vitepress/theme/desktop/useWindowManager.ts");
  for (const token of ["pointermove", "detectSnap", "startDrag", "startResize", "snapRect"]) {
    assert.ok(controller.includes(token), `DOM 控制器应包含 ${token}`);
  }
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
  for (const slot of ["os-desktop__glyph", "os-dock__glyph", "os-app__glyph"]) {
    const re = new RegExp(`<OsAppIcon class="${slot}"`);
    assert.ok(re.test(os), `${slot} 应换成 OsAppIcon`);
  }
  const frame = read(".vitepress/theme/components/OsWindowFrame.vue");
  assert.ok(frame.includes('class="os-window__icon"'), "os-window__icon 应换成 OsAppIcon（窗口标题栏）");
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
  ]) {
    assert.ok(os.includes(token), `应实现 ${token}`);
  }
  // Yaru / Adwaita 失焦窗口样式（在 OsWindowFrame 里）
  const frame = read(".vitepress/theme/components/OsWindowFrame.vue");
  assert.ok(frame.includes(":not(.is-active)"), "失焦窗口标题栏应变浅");
  assert.ok(frame.includes("is-active"), "活动窗口要有 is-active 状态");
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
  // ~/docs：与「文件」管理器同源的真实 docs 目录树 + 「在终端中打开」的 cwd
  for (const token of ["DOCS_KEYS", "buildDocsTree", 'dir("docs", HOME)', "applyCwd", "props.cwd", "desktopRelPath"]) {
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
    // 目录树来自 docs/ 的真实磁盘结构
    "import.meta.glob",
    '"/**/*.md"',
    '"!/.vitepress/**"',
    '"!/public/**"',
    "desktopRelPath",
    "numeric: true",
    "buildTree",
    "stemOf",
    "itemHint",
  ]) {
    assert.ok(fm.includes(token), `文件管理器应包含 ${token}`);
  }
  // 不再自造站点分区：目录名/文件名直接取磁盘（没有 SECTION_MAP 这类重命名表，也不硬编码目录名）
  assert.ok(!fm.includes("SECTION_MAP"), "目录名应来自磁盘结构，而不是映射表");
  assert.ok(!fm.includes("组会材料"), "目录名不硬编码，跟着磁盘走");
  assert.ok(!fm.includes('slugOf'), "文件名保留真实 slug，不再改写");
  // 右键菜单（Nautilus 风格）：文件 / 文件夹 / 空白 / 侧栏
  for (const token of [
    "contextmenu",
    "entryMenu",
    "blankMenu",
    "placeMenu",
    "fm__menu",
    "fm__menu-item",
    "openMenu",
    "closeMenu",
    "runItem",
    "在终端中打开",
    "复制路径",
    "复制文件名",
    "在页面中打开",
    "刷新",
    "属性",
    "navigator.clipboard",
    "fm__toast",
    "Escape",
  ]) {
    assert.ok(fm.includes(token), `右键菜单应包含 ${token}`);
  }
  // 属性对话框（GNOME 属性窗）+ 懒加载字节大小
  for (const token of ["fm__dialog", "fm__props", "showProperties", "rawLoaders", "TextEncoder", "formatBytes", "只读"]) {
    assert.ok(fm.includes(token), `属性对话框应包含 ${token}`);
  }
  // Linux 路径语义：/home/weno/docs/<真实目录>
  assert.ok(fm.includes('const DOCS_ROOT = "/home/weno/docs"'), "根目录应是 /home/weno/docs");
  assert.ok(fm.includes("absOf") && fm.includes("parentOf"), "属性/复制路径要给出 Linux 绝对路径");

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
  const wmSrc = read(".vitepress/theme/desktop/windowManager.ts");
  assert.ok(wmSrc.includes("relPath?: string") && wmSrc.includes("cwd?: string"), "窗口 payload 应携带文章路径 / 终端目录");
  assert.ok(os.includes("openTerminal"), "文件管理器应能「在终端中打开」");
  assert.ok(os.includes("listeners.openTerminal"), "在终端中打开要接到桌面");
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

test("窗口管理器：wmkit 式三层拆分（纯状态机 / DOM 控制器 / 窗口外观）", () => {
  const machine = read(".vitepress/theme/desktop/windowManager.ts");
  // 状态机不碰 DOM，可以在 Node 里直接跑
  assert.ok(!/document\.|window\.(addEventListener|innerWidth)/.test(machine), "状态机不应碰 DOM");
  for (const token of [
    "createWindowManager",
    "WmWindow",
    "WmRect",
    "WM_MIN_W",
    "WM_EDGE_X",
    "export function createWindowManager",
    "focus(",
    "minimize(",
    "maximize(",
    "restoreDown(",
    "toggleMaximize(",
    "tile(",
    "detach(",
    "snapRect(",
    "clampInto(",
    "setBounds(",
    "cascade(",
    "cycleOrder(",
  ]) {
    assert.ok(machine.includes(token), `状态机应包含 ${token}`);
  }

  const controller = read(".vitepress/theme/desktop/useWindowManager.ts");
  for (const token of [
    "useDesktopWindows",
    "TOPBAR_H",
    "WmResizeDir",
    "pointermove",
    "detectSnap",
    "startDrag",
    "startResize",
    "onPointerMove",
    "onPointerUp",
    "SNAP_EDGE",
    "switcher",
    "cycleSwitcher",
    "commitSwitcher",
    "attach()",
  ]) {
    assert.ok(controller.includes(token), `DOM 控制器应包含 ${token}`);
  }

  // 窗口外观：Yaru 浅色 —— 圆角 + 分层阴影 + headerbar 渐变 + 居中粗体标题 + 圆形按钮
  const frame = read(".vitepress/theme/components/OsWindowFrame.vue");
  for (const token of [
    "border-radius: 12px",
    "background: #f6f5f4",
    "border-bottom: 1px solid #cdc7c2",
    "grid-template-columns: 84px minmax(0, 1fr) 84px",
    "font-weight: 800",
    "border-radius: 50%",
    "#e01b24",
    "rgba(0, 0, 0, 0.1)",
    "os-window__grip",
    "ns-resize",
    "ew-resize",
    "nwse-resize",
    "nesw-resize",
    "os-window-in",
  ]) {
    assert.ok(frame.includes(token), `窗口外观应包含 ${token}`);
  }
  assert.ok(frame.includes('dir: "n"') && frame.includes('dir: "se"'), "应有 8 向缩放把手");

  // 回归：父层 .os-windows 是 pointer-events: none（桌面空白处要能被点到），
  // 窗口这一层必须显式 pointer-events: auto，否则整扇窗口点不动、拖不动（"窗口卡住"）
  const osSrc = read(".vitepress/theme/components/DesktopOS.vue");
  const layer = osSrc.slice(osSrc.indexOf(".os-windows {"), osSrc.indexOf(".os-windows {") + 200);
  assert.ok(layer.includes("pointer-events: none"), "窗口层容器不应拦截桌面点击");
  assert.ok(/\.os-window \{[^}]*pointer-events: auto/s.test(frame), "窗口必须显式 pointer-events: auto");
  // 指针捕获在视图层（标题栏 / 缩放手柄），拖动移出窗口也不丢事件
  assert.ok(frame.includes("setPointerCapture"), "拖动/缩放应做指针捕获");

  assert.ok(frame.includes('v-if="!win.maximized"'), "最大化后按钮要变还原图标");
  assert.ok(!frame.includes("<iframe"), "窗口外观不依赖 iframe");

  // 桌面壳里接上贴靠预览与窗口切换器 UI
  const os = read(".vitepress/theme/components/DesktopOS.vue");
  assert.ok(os.includes("os-snap"), "应有贴靠预览层");
  assert.ok(os.includes("os-switcher"), "应有窗口切换器 UI");
  assert.ok(os.includes("switcherList"), "切换器列出窗口");
  assert.ok(os.includes("commitSwitcher"), "松手确认切换");
  assert.ok(os.includes("onKeyup"), "需要有 keyup 来确认切换");
});

test("窗口状态机行为：聚焦历史 / 最大化 / Ubuntu 半屏贴靠 / 边界约束", () => {
  const wm = createWindowManager();
  wm.setBounds({ w: 1280, h: 800, topbar: 32 }); // 工作区 1280 × 768

  const a = wm.open({ id: "articles", title: "文章清单", icon: "📄", w: 800, h: 600 });
  assert.equal(wm.active.value.id, "articles", "新窗口自动聚焦");
  assert.ok(a.x > 0 && a.y > 0, "默认位置不贴边（居中 + 阶梯）");

  wm.open({ id: "terminal", title: "终端", icon: "💻", w: 700, h: 500 });
  const term = wm.find("terminal");
  assert.equal(wm.active.value.id, "terminal", "后开的窗口在上面");
  assert.ok(term.z > a.z, "z 递增");

  // 聚焦历史 = GNOME 的切换顺序
  wm.focus("articles");
  assert.equal(wm.active.value.id, "articles");
  assert.equal(wm.cycleOrder()[0].id, "articles", "最近聚焦的排在最前");
  assert.equal(wm.cycleOrder()[1].id, "terminal");

  // 最大化 / 还原
  wm.maximize("articles");
  assert.deepEqual([a.maximized, a.x, a.y, a.w, a.h], [true, 0, 0, 1280, 768], "最大化铺满工作区");
  wm.toggleMaximize("articles");
  assert.deepEqual([a.maximized, a.w, a.h], [false, 800, 600], "还原回原几何");

  // Ubuntu 半屏贴靠
  wm.tile("articles", "left");
  assert.deepEqual([a.tiled, a.x, a.w, a.h], ["left", 0, 640, 768]);
  wm.tile("articles", "right");
  assert.deepEqual([a.tiled, a.x, a.w], ["right", 640, 640]);
  wm.tile("articles", "right");
  assert.deepEqual([a.tiled, a.w, a.h], ["", 800, 600], "同侧再贴一次还原");

  // 拖动贴靠的窗口 → detach 恢复自由尺寸
  wm.tile("articles", "left");
  const detached = wm.detach("articles");
  assert.equal(detached.w, 800, "detach 拿回原宽度");
  assert.equal(a.tiled, "");

  // 边界约束：不能把窗口拖出屏幕（标题栏始终抓得到）
  wm.moveTo("articles", -9999, -9999);
  assert.equal(a.y, 0, "上边界夹回 0");
  assert.ok(a.x > -a.w + 100, "左边界保留标题栏可抓宽度");
  wm.moveTo("articles", 99999, 99999);
  assert.ok(a.x <= 1280 - 140, "右边界同理");
  assert.ok(a.y <= 768 - 52, "下边界同理");

  // 缩放有最小尺寸
  wm.resizeTo("articles", { x: 10, y: 10, w: 50, h: 20 });
  assert.deepEqual([a.w, a.h], [360, 240], "缩到最小尺寸为止");

  // 最小化后焦点交给其它窗口
  wm.minimize("articles");
  assert.equal(a.minimized, true);
  assert.notEqual(wm.active.value?.id, "articles");
  wm.focus("articles");
  assert.equal(a.minimized, false, "聚焦会还原最小化窗口");

  // 视口变化：最大化 / 贴靠窗口重排，浮动窗口夹回屏内
  wm.maximize("terminal");
  wm.tile("articles", "left");
  wm.setBounds({ w: 1000, h: 700, topbar: 32 });
  assert.deepEqual([term.w, term.h], [1000, 668], "最大化窗口跟随视口");
  assert.deepEqual([a.w, a.h], [500, 668], "贴靠窗口重算半屏");

  // 关闭
  wm.close("terminal");
  assert.equal(wm.find("terminal"), undefined);
  wm.close("articles");
  assert.equal(wm.active.value, null, "全关掉后没有活动窗口");
});

test("操作系统化：锁屏 / 通知中心 / 日历 / 快速设置 / 右键菜单 / 设置应用", () => {
  const os = read(".vitepress/theme/components/DesktopOS.vue");

  // 锁屏（Super+L、空闲自动锁屏）
  for (const token of [
    "DesktopLockScreen.vue",
    "DesktopLockScreenComp",
    "const locked = ref(false)",
    "lockScreen",
    "unlockScreen",
    "autoLock",
    "IDLE_LOCK_MS",
    "os-lock",
    "markActivity",
  ]) {
    assert.ok(os.includes(token), `桌面应包含锁屏能力 ${token}`);
  }
  const lock = read(".vitepress/theme/components/DesktopLockScreen.vue");
  for (const token of [
    "lock__clock",
    "lock__date",
    "lock__avatar",
    "解锁",
    'emit("unlock")',
    // 两步解锁：点击/回车 → 密码框（GNOME 锁屏手感）
    "const step = ref",
    "openAuth",
    "lock__input",
    "lock__form",
    'step === "auth"',
    "type=\"password\"",
  ]) {
    assert.ok(lock.includes(token), `锁屏组件应包含 ${token}`);
  }

  // 通知中心 + toast
  for (const token of ["notify(", "notifications", "dismissNotice", "clearNotices", "toasts", "dnd", "os-toast"]) {
    assert.ok(os.includes(token), `应有通知系统 ${token}`);
  }

  // 日历（时钟面板）
  for (const token of ["calDays", "shiftMonth", "calTitle", "WEEKDAYS", "os-cal__day", "is-today", "os-cal__grid"]) {
    assert.ok(os.includes(token), `时钟面板应有日历 ${token}`);
  }

  // 快速设置面板（勿扰 / 自动锁屏 / 壁纸 / 运行指示 / 全屏 / 设置 + 两个滑块）
  for (const token of [
    "os-qs__tile",
    "os-qs__slider",
    "勿扰模式",
    "自动锁屏",
    "toggleFullscreen",
    "showIndicator",
    "setDimFrom",
    "setDockSizeFrom",
    "os-topbar__quick",
    "os-topbar__layout",
  ]) {
    assert.ok(os.includes(token), `快速设置应包含 ${token}`);
  }

  // 右键菜单：桌面 / 图标 / Dock / 窗口标题栏
  for (const token of [
    "os-ctx",
    "openCtx",
    "closeCtx",
    "runCtx",
    "desktopMenu",
    "appMenu",
    "dockMenu",
    "windowMenu",
    "contextmenu",
    "锁定屏幕",
    "显示桌面",
  ]) {
    assert.ok(os.includes(token), `右键菜单应包含 ${token}`);
  }
  const frame = read(".vitepress/theme/components/OsWindowFrame.vue");
  assert.ok(frame.includes('emit(\'menu\', $event)'), "窗口标题栏要能右键");

  // 设置应用
  assert.ok(os.includes('id: "settings", name: "设置"'), "应用清单应含设置");
  assert.ok(os.includes("DesktopSettingsWindow.vue"), "APP_WINDOWS 应接入设置");
  assert.ok(os.includes("selectWallpaper") && os.includes("dockSizeChange"), "设置要能同步回桌面");
  const settings = read(".vitepress/theme/components/DesktopSettingsWindow.vue");
  for (const token of ["外观", "Dock", "快捷键", "关于本机", "dim-change", "dock-size-change", "indicator-change", "hardwareConcurrency"]) {
    assert.ok(settings.includes(token), `设置应用应包含 ${token}`);
  }
  const icon = read(".vitepress/theme/components/OsAppIcon.vue");
  assert.ok(icon.includes("settings:"), "图标表应含设置图标");

  // Ubuntu / Yaru 还原度：橙色强调、黑色顶栏 + 当前应用名、概览窗口缩略
  assert.ok(os.includes("--os-accent: #e95420"), "Yaru 强调色是 Ubuntu 橙");
  assert.ok(os.includes("os-topbar__appname"), "顶栏左侧要显示当前聚焦应用名");
  assert.ok(os.includes("background: rgba(0, 0, 0, 0.9)"), "顶栏是纯黑（Ubuntu 顶栏）");
  assert.ok(os.includes("os-topbar__moon"), "勿扰模式开启时顶栏显示月亮图标");
  assert.ok(os.includes("os-overview__windows") && os.includes("openWindowList"), "概览上方要有窗口缩略");
  assert.ok(os.includes("os-overview__win"), "窗口缩略卡片");
  assert.ok(os.includes("focusFromOverview"), "点缩略聚焦窗口");
  assert.ok(os.includes("Ubuntu 24.04"), "默认壁纸是 Ubuntu 24.04 风格");
  assert.ok(os.includes("os-dock__dot") && os.includes("is-active"), "活动窗口的 Dock 指示点是橙色长条");
  const frameStyles = read(".vitepress/theme/components/OsWindowFrame.vue");
  assert.ok(frameStyles.includes("var(--os-accent"), "窗口按钮焦点环用 Yaru 橙");
  const settingsStyles = read(".vitepress/theme/components/DesktopSettingsWindow.vue");
  assert.ok(settingsStyles.includes("var(--os-accent"), "设置里的选中态也用 Yaru 橙");

  // 快捷键：Super+L / W / D / ←→ 贴靠
  for (const token of [
    'key.toLowerCase() === "l"',
    'key.toLowerCase() === "w"',
    'key.toLowerCase() === "d"',
    'key === "ArrowLeft" || key === "ArrowRight"',
    'key === "ArrowLeft" ? "left" : "right"',
  ]) {
    assert.ok(os.includes(token), `快捷键应包含 ${token}`);
  }
});

test("vue API 必须显式 import（漏 import 会让整个桌面 setup 抛错 → 页面打不开）", () => {
  const apis = [
    "computed",
    "reactive",
    "ref",
    "shallowRef",
    "onMounted",
    "onBeforeUnmount",
    "onUnmounted",
    "nextTick",
    "watch",
    "watchEffect",
    "defineAsyncComponent",
    "toRaw",
    "markRaw",
  ];
  const dir = join(DOCS, ".vitepress/theme/components");
  const files = readdirSync(dir).filter((name) => name.endsWith(".vue"));
  assert.ok(files.length > 10, "应扫描到组件目录下的 .vue 文件");
  for (const name of files) {
    const src = readFileSync(join(dir, name), "utf8");
    const script = src.split("</script>")[0] ?? "";
    if (!script.includes("<script")) continue;
    const imported = new Set();
    const match = script.match(/import\s*\{([^}]*)\}\s*from\s*"vue"/);
    if (match) {
      for (const item of match[1].split(",")) imported.add(item.trim());
    }
    for (const api of apis) {
      const re = new RegExp(`(?<![\\w.])${api}\\s*\\(`);
      if (!re.test(script)) continue;
      assert.ok(
        imported.has(api) || script.includes(`import { ${api}`) || script.includes(`, ${api}`),
        `${name} 用了 ${api}() 但没从 vue import`,
      );
    }
  }
});

test("桌面复用组件支持 props 覆盖标题/描述（独立页面仍走 frontmatter）", () => {
  for (const file of ["KnowledgeCardsPage.vue", "SecretDocsPage.vue"]) {
    const src = read(`.vitepress/theme/components/${file}`);
    assert.ok(src.includes("defineProps<{ heading?: string; desc?: string }>()"), `${file} 应接收 heading/desc`);
  }
});
