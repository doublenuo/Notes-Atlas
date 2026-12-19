<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import type { Component } from "vue";
import { withBase } from "vitepress";
import { useAuth } from "../auth/useAuth";
import OsAppIcon from "./OsAppIcon.vue";
import OsWindowFrame from "./OsWindowFrame.vue";
import { useDesktopWindows } from "../desktop/useWindowManager";
import type { WmWindow } from "../desktop/windowManager";

/**
 * Web 桌面（/，见 docs/index.md 的 desktop: true）—— GNOME / Ubuntu 风格（浅色 Adwaita）：
 *   顶部面板：左「活动」（含全屏应用概览与搜索）、中间时钟、右侧托盘/系统菜单
 *   底部 Dock：常用应用横向居中排列（薄板悬浮在桌面底部）+ 末尾「显示应用程序」
 *   窗口：Adwaita 浅色标题栏（标题居中、右上角最小化 / 最大化 / 关闭），可拖拽、缩放、双击最大化
 * 窗口内容全部是原生 Vue 组件（文章清单/阅读、知识卡片、私密文档、在线编辑器、朋友圈、静态页面…），
 * 不用 iframe —— 应用界面直接渲染在窗口里，状态与桌面共享同一份（见 APP_WINDOWS 映射表）。
 */

type AppGroup = "content" | "life" | "system" | "link";

interface OSApp {
  id: string;
  name: string;
  icon: string;
  url: string;
  group: AppGroup;
  external?: boolean;
}

const APPS: OSApp[] = [
  // 内容
  { id: "articles", name: "文章清单", icon: "📄", url: "/articles", group: "content" },
  { id: "cards", name: "知识卡片", icon: "🃏", url: "/cards", group: "content" },
  { id: "materials", name: "组会材料", icon: "👥", url: "/materials", group: "content" },
  { id: "study", name: "学习笔记", icon: "📝", url: "/study", group: "content" },
  { id: "tools", name: "工具与资源", icon: "🛠️", url: "/tools", group: "content" },
  { id: "archives", name: "归档资源", icon: "🗂️", url: "/archives", group: "content" },
  { id: "categories", name: "文章分类", icon: "🗃️", url: "/categories", group: "content" },
  { id: "tags", name: "标签云", icon: "🏷️", url: "/tags", group: "content" },
  // 生活
  { id: "moments", name: "朋友圈", icon: "💭", url: "/moments", group: "life" },
  { id: "projects", name: "项目实践", icon: "🚀", url: "/projects", group: "life" },
  { id: "reading", name: "读书笔记", icon: "📖", url: "/reading-notes", group: "life" },
  { id: "review", name: "年终总结", icon: "🗓️", url: "/year-review", group: "life" },
  { id: "guestbook", name: "留言板", icon: "💬", url: "/guestbook", group: "life" },
  { id: "contact", name: "友链", icon: "🤝", url: "/contact", group: "life" },
  // 系统
  { id: "files", name: "文件", icon: "📁", url: "", group: "system" },
  { id: "home", name: "欢迎", icon: "🪐", url: "/home", group: "system" },
  { id: "about", name: "关于本站", icon: "🏛️", url: "/about", group: "system" },
  { id: "author", name: "关于作者", icon: "👤", url: "/author", group: "system" },
  { id: "secret", name: "私密文档", icon: "🔒", url: "/secret", group: "system" },
  { id: "profile", name: "个人中心", icon: "🪪", url: "/profile", group: "system" },
  { id: "write", name: "写文章", icon: "✍️", url: "/write", group: "system" },
  { id: "donate", name: "欢迎打赏", icon: "☕", url: "/donate", group: "system" },
  { id: "privacy", name: "隐私政策", icon: "🛡️", url: "/privacy", group: "system" },
  { id: "disclaimer", name: "免责声明", icon: "⚠️", url: "/disclaimer", group: "system" },
  { id: "terminal", name: "终端", icon: "💻", url: "", group: "system" },
  // 外链
  { id: "rss", name: "RSS 订阅", icon: "📡", url: "/feed.xml", group: "link", external: true },
  {
    id: "github",
    name: "GitHub",
    icon: "🐙",
    url: "https://github.com/doublenuo/Notes-Atlas",
    group: "link",
    external: true,
  },
];

/** 桌面快捷方式（左上角） */
const DESKTOP_APP_IDS = ["files", "home", "articles", "cards", "secret", "moments", "projects"];
/** 左侧 Dock（Ubuntu Dock 风格：常用应用竖向排列，底部另有「显示应用程序」） */
const DOCK_APP_IDS = [
  "files",
  "home",
  "articles",
  "terminal",
  "cards",
  "secret",
  "moments",
  "projects",
  "reading",
  "write",
  "profile",
];

const appById = (id: string): OSApp | undefined => APPS.find((app) => app.id === id);
const desktopApps = DESKTOP_APP_IDS.map(appById).filter((app): app is OSApp => Boolean(app));
const dockApps = DOCK_APP_IDS.map(appById).filter((app): app is OSApp => Boolean(app));

/* ---------- 窗口内容：原生 Vue 组件（不用 iframe） ---------- */
const DesktopWelcomeWindow = defineAsyncComponent(() => import("./DesktopWelcomeWindow.vue"));
const DesktopArticleWindow = defineAsyncComponent(() => import("./DesktopArticleWindow.vue"));
const DesktopPageWindow = defineAsyncComponent(() => import("./DesktopPageWindow.vue"));
const KnowledgeCardsWindow = defineAsyncComponent(() => import("./KnowledgeCardsPage.vue"));
const SecretDocsWindow = defineAsyncComponent(() => import("./SecretDocsPage.vue"));
const WriteWindow = defineAsyncComponent(() => import("./WritePage.vue"));
const ProfileWindow = defineAsyncComponent(() => import("./ProfilePage.vue"));
const MomentsWindow = defineAsyncComponent(() => import("./MomentsTimeline.vue"));
const ProjectsWindow = defineAsyncComponent(() => import("./ProjectsPage.vue"));
const ReadingWindow = defineAsyncComponent(() => import("./ReadingNotesPage.vue"));
const ReviewWindow = defineAsyncComponent(() => import("./YearReviewPage.vue"));
const GuestbookWindow = defineAsyncComponent(() => import("./GuestbookPage.vue"));
const FriendLinksWindow = defineAsyncComponent(() => import("./FriendLinksPage.vue"));
const TerminalWindow = defineAsyncComponent(() => import("./TerminalWindow.vue"));
const DesktopFileManagerWindow = defineAsyncComponent(() => import("./DesktopFileManager.vue"));
const DesktopReaderWindowComp = defineAsyncComponent(() => import("./DesktopReaderWindow.vue"));

/** 朋友圈页面的封面与签名（原来写在 @pages/momentsPage.md 的 frontmatter 里） */
const MOMENTS_SIGNATURE = "零星的岛屿也能找到海";
const MOMENTS_COVER =
  "https://static.lovetulin.cn/images/2026/11/11/1bf464a3-9cde-43a4-b327-4322eb0bff8e-1794400244-jWeL.webp";

interface WindowContent {
  component: Component;
  props?: Record<string, unknown>;
  /** 组件 emit 的 title 是否同步到窗口标题栏（文章阅读时会变成文章标题） */
  syncTitle?: boolean;
}

const APP_WINDOWS: Record<string, WindowContent> = {
  home: { component: DesktopWelcomeWindow },
  articles: { component: DesktopArticleWindow, props: { scope: "all" }, syncTitle: true },
  materials: { component: DesktopArticleWindow, props: { scope: "materials" }, syncTitle: true },
  study: { component: DesktopArticleWindow, props: { scope: "study" }, syncTitle: true },
  tools: { component: DesktopArticleWindow, props: { scope: "tools" }, syncTitle: true },
  archives: { component: DesktopArticleWindow, props: { scope: "archives" }, syncTitle: true },
  categories: { component: DesktopArticleWindow, props: { scope: "categories" }, syncTitle: true },
  tags: { component: DesktopArticleWindow, props: { scope: "tags" }, syncTitle: true },
  cards: {
    component: KnowledgeCardsWindow,
    props: { heading: "知识卡片", desc: "一题一卡：先自己回答，再展开参考答案与易错点。" },
  },
  secret: {
    component: SecretDocsWindow,
    props: { heading: "私密文档", desc: "带密码保护的私密笔记。" },
  },
  write: { component: WriteWindow },
  profile: { component: ProfileWindow },
  moments: {
    component: MomentsWindow,
    props: { name: "weno", signature: MOMENTS_SIGNATURE, cover: MOMENTS_COVER, avatar: "/logo.png" },
  },
  projects: { component: ProjectsWindow },
  reading: { component: ReadingWindow },
  review: { component: ReviewWindow },
  guestbook: { component: GuestbookWindow },
  contact: { component: FriendLinksWindow },
  about: { component: DesktopPageWindow, props: { path: "/@pages/about.md" } },
  author: { component: DesktopPageWindow, props: { path: "/@pages/author.md" } },
  privacy: { component: DesktopPageWindow, props: { path: "/@pages/privacy.md" } },
  disclaimer: { component: DesktopPageWindow, props: { path: "/@pages/disclaimer.md" } },
  donate: { component: DesktopPageWindow, props: { path: "/@pages/donate.md" } },
  terminal: { component: TerminalWindow, syncTitle: true },
  files: { component: DesktopFileManagerWindow },
  // 阅读器不是 Dock 应用：由文件管理器点击文章后按需打开（窗口 id 固定为 reader，可切换文章）
  reader: { component: DesktopReaderWindowComp },
};

function windowContent(win: WmWindow): WindowContent {
  return APP_WINDOWS[win.id] ?? APP_WINDOWS.home!;
}

function windowProps(win: WmWindow): Record<string, unknown> {
  const props: Record<string, unknown> = { ...(windowContent(win).props ?? {}) };
  if (win.id === "terminal") {
    // 终端里 ps / kill / open 要用到的桌面能力
    props.windowId = win.id;
    props.listWindows = listWindows;
  }
  if (win.id === "reader") {
    props.relPath = win.payload?.relPath ?? "";
  }
  if (win.id === "terminal" && win.payload?.cwd) {
    props.cwd = win.payload.cwd;
  }
  return props;
}

function windowListeners(win: WmWindow): Record<string, unknown> {
  const listeners: Record<string, unknown> = {};
  if (windowContent(win).syncTitle) {
    listeners.title = (title: string) => {
      win.title = title;
    };
  }
  if (win.id === "home") {
    listeners.open = (id: string) => openById(id);
  }
  if (win.id === "files") {
    listeners.openArticle = (payload: { relPath: string; title: string }) =>
      openReader(payload.relPath, payload.title);
    listeners.openTerminal = (payload: { cwd: string }) => openTerminal(payload.cwd);
  }
  if (win.id === "terminal") {
    listeners.openApp = (id: string) => openById(id);
    listeners.closeWindow = (id: string) => {
      const target = wm.find(id);
      if (target) closeWindow(target);
    };
    listeners.cycleWallpaper = () => cycleWallpaper();
  }
  return listeners;
}

const WALLPAPERS = [
  {
    name: "Ubuntu 紫",
    background:
      "radial-gradient(1100px 760px at 18% 8%, #9a4a8c 0%, rgba(154, 74, 140, 0) 62%), linear-gradient(140deg, #2c001e 0%, #4d1b46 46%, #77216f 100%)",
  },
  {
    name: "星云",
    background:
      'url("https://static.lovetulin.cn/images/2026/11/09/20261029123245750-1793977869-hVG2-1794221372-1qpn.webp") center / cover no-repeat',
  },
  { name: "极光", background: "linear-gradient(140deg, #0f2027 0%, #203a43 46%, #2c5364 100%)" },
  {
    name: "深空",
    background:
      "radial-gradient(1100px 700px at 78% 18%, #2b3a67 0%, #0d1220 62%), linear-gradient(140deg, #0a0f1a, #121a2b)",
  },
];

/** 窗口管理器（状态机 + DOM 控制器，参考 wmkit 的分层：见 theme/desktop/） */
const {
  wm,
  isMobile,
  workW,
  workH,
  drag,
  snapRect,
  switcher,
  switcherList,
  cycleSwitcher,
  commitSwitcher,
  cancelSwitcher,
  startDrag,
  startResize,
  attach,
} = useDesktopWindows();

const windows = wm.windows;
/** 当前聚焦窗口（状态机的活动窗口） */
const focusedWindow = computed<WmWindow | null>(() => wm.active.value);

/** 给终端的窗口列表（ps / kill 用）：引用固定，避免拖动窗口时终端被反复重渲染 */
const listWindows = () =>
  wm.windows.value.map((item) => ({ id: item.id, title: item.title, minimized: item.minimized }));

const clockText = ref("");
const dateText = ref("");
const wallpaperIndex = ref(0);
const wallpaperStyle = computed(() => ({ background: WALLPAPERS[wallpaperIndex.value]!.background }));

/** 贴靠预览矩形（拖到顶部 → 最大化区域，左右边 → 半屏区域） */
const snapStyle = computed(() => {
  const rect = snapRect.value;
  if (!rect) return {};
  return { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` };
});

/** 全屏应用概览（GNOME「活动」/ 显示应用程序） */
const overviewOpen = ref(false);
const query = ref("");
const searchInput = ref<HTMLInputElement | null>(null);
/** 右上角下拉面板：系统菜单 / 时钟面板 */
const panel = ref<"" | "system" | "clock">("");

const { user, ready, openLogin } = useAuth();

const userLabel = computed(() => (user.value ? user.value.nick : "未登录"));
const userInitial = computed(() => (user.value?.nick || "?").trim().slice(0, 1).toUpperCase());

const filteredApps = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return APPS;
  return APPS.filter((app) => app.name.toLowerCase().includes(q) || app.id.toLowerCase().includes(q));
});

const isExternal = (app: OSApp) => Boolean(app.external) && /^https?:/i.test(app.url);
const appSrc = (app: OSApp) => (isExternal(app) ? app.url : withBase(app.url));

function isRunning(appId: string): boolean {
  return wm.isOpen(appId);
}

/** 打开终端并切到指定目录（文件管理器「在终端中打开」，Linux 绝对路径） */
function openTerminal(cwd?: string): void {
  const existing = wm.find("terminal");
  if (existing) {
    if (cwd) wm.setPayload("terminal", { ...existing.payload, cwd });
    wm.focus("terminal");
    return;
  }
  wm.open({
    id: "terminal",
    title: "终端",
    icon: "💻",
    payload: cwd ? { cwd } : undefined,
    w: isMobile.value ? workW.value : Math.min(880, Math.max(560, Math.round(workW.value * 0.62))),
    h: isMobile.value ? workH.value : Math.min(620, Math.max(360, workH.value - 120)),
    ...(isMobile.value ? { x: 0, y: 0 } : {}),
  });
}

/** 打开阅读器窗口并加载指定文章；已有阅读器窗口时复用它切换到新文章 */
function openReader(relPath: string, title: string): void {
  const existing = wm.find("reader");
  if (existing) {
    wm.setPayload("reader", { relPath });
    wm.setTitle("reader", title || "阅读器");
    wm.focus("reader");
    return;
  }
  wm.open({
    id: "reader",
    title: title || "阅读器",
    icon: "📖",
    payload: { relPath },
    w: isMobile.value ? workW.value : Math.min(920, Math.max(520, Math.round(workW.value * 0.68))),
    h: isMobile.value ? workH.value : Math.min(760, Math.max(380, workH.value - 84)),
    ...(isMobile.value ? { x: 0, y: 0 } : {}),
  });
}

/** 窗口切换（GNOME：Super+Tab / Super+`）——按住时切换器高亮，松手时聚焦 */
function cycleWindow(): void {
  cycleSwitcher();
}

/** Dock 点击 / Super+数字：GNOME 行为 —— 未打开则启动，已打开则聚焦，已聚焦则最小化 */
function activateApp(app: OSApp): void {
  if (isExternal(app)) {
    window.open(appSrc(app), "_blank", "noopener,noreferrer");
    return;
  }
  const existing = wm.find(app.id);
  if (!existing) {
    openApp(app);
    return;
  }
  if (existing.minimized) {
    focusWindow(existing);
    return;
  }
  if (focusedWindow.value?.id === existing.id) minimizeWindow(existing);
  else focusWindow(existing);
}

function focusWindow(win: WmWindow): void {
  wm.focus(win.id);
}

function openApp(app: OSApp): void {
  if (isExternal(app)) {
    window.open(appSrc(app), "_blank", "noopener,noreferrer");
    return;
  }
  if (wm.isOpen(app.id)) {
    wm.focus(app.id);
    return;
  }
  wm.open({
    id: app.id,
    title: app.name,
    icon: app.icon,
    w: isMobile.value ? workW.value : Math.min(1040, Math.max(560, Math.round(workW.value * 0.8))),
    h: isMobile.value ? workH.value : Math.min(760, Math.max(380, workH.value - 84)),
    ...(isMobile.value ? { x: 0, y: 0 } : {}),
  });
}

function openById(id: string): void {
  const app = appById(id);
  if (app) openApp(app);
}

function closeWindow(win: WmWindow): void {
  wm.close(win.id);
}

function minimizeWindow(win: WmWindow): void {
  wm.minimize(win.id);
}

function toggleMaximize(win: WmWindow): void {
  if (isMobile.value) return;
  wm.toggleMaximize(win.id);
}

function openOverview(): void {
  panel.value = "";
  overviewOpen.value = true;
  query.value = "";
  void nextTick(() => searchInput.value?.focus());
}

function closeOverview(): void {
  overviewOpen.value = false;
}

function launch(app: OSApp): void {
  closeOverview();
  openApp(app);
}

function togglePanel(name: "system" | "clock"): void {
  panel.value = panel.value === name ? "" : name;
}

function launchFromPanel(id: string): void {
  panel.value = "";
  openById(id);
}

function loginFromPanel(): void {
  panel.value = "";
  openLogin();
}

function cycleWallpaper(): void {
  wallpaperIndex.value = (wallpaperIndex.value + 1) % WALLPAPERS.length;
}

function tick(): void {
  const now = new Date();
  clockText.value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  dateText.value = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(now);
}

/** GNOME 风格快捷键（浏览器里 Alt+Tab / Super+Tab 可能被系统占用，故另支持 Super+`） */
function onKeydown(event: KeyboardEvent): void {
  const key = event.key;
  const meta = event.metaKey; // Super 键
  const alt = event.altKey;

  if (key === "Escape") {
    if (switcher.open) cancelSwitcher();
    else if (overviewOpen.value) closeOverview();
    else if (panel.value) panel.value = "";
    return;
  }
  // 单独按 Super（Meta）：切换应用概览（GNOME Activities）
  if (key === "Meta" && !event.ctrlKey && !alt && !event.shiftKey) {
    if (overviewOpen.value) closeOverview();
    else openOverview();
    return;
  }
  // Ctrl+Alt+T：打开终端（Ubuntu 默认快捷键）
  if (event.ctrlKey && alt && key.toLowerCase() === "t") {
    event.preventDefault();
    const terminalApp = appById("terminal");
    if (terminalApp) activateApp(terminalApp);
    return;
  }
  if (event.ctrlKey) return;

  // Super + 1..9：启动 / 聚焦 Dock 上第 N 个应用
  if (meta && !alt && /^[1-9]$/.test(key)) {
    const app = dockApps[Number(key) - 1];
    if (app) {
      event.preventDefault();
      activateApp(app);
    }
    return;
  }
  if (meta && !alt) {
    const win = focusedWindow.value;
    // Super+H 最小化当前窗口
    if (key.toLowerCase() === "h") {
      if (win) {
        event.preventDefault();
        minimizeWindow(win);
      }
      return;
    }
    // Super+↑ 最大化 / Super+↓ 还原
    if (key === "ArrowUp") {
      if (win) {
        event.preventDefault();
        if (!win.maximized) toggleMaximize(win);
      }
      return;
    }
    if (key === "ArrowDown") {
      if (win) {
        event.preventDefault();
        if (win.maximized) toggleMaximize(win);
      }
      return;
    }
  }
  // Alt+F4 关闭当前窗口
  if (alt && key === "F4") {
    const win = focusedWindow.value;
    if (win) {
      event.preventDefault();
      closeWindow(win);
    }
    return;
  }
  // Super/Alt + `（或 Tab）切换窗口：按住时切换器高亮，松手确认
  if ((meta || alt) && (key === "`" || key === "Tab")) {
    event.preventDefault();
    cycleWindow();
  }
}

/** 松开 Alt / Super / Shift → 确认窗口切换（GNOME 的 switcher 行为） */
function onKeyup(event: KeyboardEvent): void {
  if (event.key === "Alt" || event.key === "Meta" || event.key === "Shift") commitSwitcher();
}

let clockTimer: ReturnType<typeof setInterval> | undefined;

let detachPointer: (() => void) | undefined;

onMounted(() => {
  detachPointer = attach();
  tick();
  window.addEventListener("keydown", onKeydown);
  window.addEventListener("keyup", onKeyup);
  clockTimer = setInterval(tick, 15_000);
});

onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer);
  detachPointer?.();
  window.removeEventListener("keydown", onKeydown);
  window.removeEventListener("keyup", onKeyup);
});
</script>

<template>
  <div class="os-root" data-pagefind-ignore>
    <div class="os-wallpaper" :style="wallpaperStyle" aria-hidden="true"></div>

    <!-- 桌面快捷方式 -->
    <div class="os-desktop" aria-label="桌面快捷方式">
      <button
        v-for="app in desktopApps"
        :key="app.id"
        class="os-desktop__icon"
        type="button"
        :title="`打开 ${app.name}`"
        @click="openApp(app)"
      >
        <OsAppIcon class="os-desktop__glyph" :name="app.id" :size="40" aria-hidden="true" />
        <span class="os-desktop__label">{{ app.name }}</span>
      </button>
    </div>

    <!-- 窗口层：窗口外观见 OsWindowFrame.vue，几何/层叠由 windowManager 状态机负责 -->
    <div class="os-windows">
      <!-- 拖到屏幕边缘时的贴靠预览（Ubuntu 的平铺提示） -->
      <div v-if="snapRect" class="os-snap" :style="snapStyle" aria-hidden="true"></div>

      <OsWindowFrame
        v-for="win in windows"
        v-show="!win.minimized"
        :key="win.id"
        :win="win"
        :active="focusedWindow?.id === win.id"
        :dragging="drag.id === win.id"
        @focus="focusWindow(win)"
        @close="closeWindow(win)"
        @minimize="minimizeWindow(win)"
        @maximize="toggleMaximize(win)"
        @drag-start="startDrag($event, win)"
        @resize-start="(event, dir) => startResize(event, win, dir)"
      >
        <component
          :is="windowContent(win).component"
          v-bind="windowProps(win)"
          v-on="windowListeners(win)"
        />
      </OsWindowFrame>

      <!-- 窗口切换器（Super/Alt + ` 或 Tab）：按住高亮，松手确认 -->
      <div v-if="switcher.open" class="os-switcher" role="dialog" aria-label="切换窗口">
        <div class="os-switcher__card">
          <OsAppIcon
            v-if="switcherList[switcher.index]"
            class="os-switcher__preview"
            :name="switcherList[switcher.index]!.id"
            :size="72"
            aria-hidden="true"
          />
          <p class="os-switcher__name">{{ switcherList[switcher.index]?.title ?? "" }}</p>
          <ul class="os-switcher__list">
            <li
              v-for="(item, index) in switcherList"
              :key="item.id"
              class="os-switcher__item"
              :class="{ 'is-current': index === switcher.index }"
            >
              <OsAppIcon :name="item.id" :size="20" aria-hidden="true" />
              <span class="os-switcher__item-name">{{ item.title }}</span>
            </li>
          </ul>
        </div>
      </div>
    </div>

    <!-- 底部 Dock（水平居中） -->
    <nav class="os-dock" aria-label="Dock">
      <button
        v-for="(app, index) in dockApps"
        :key="app.id"
        class="os-dock__item"
        :class="{ 'is-running': isRunning(app.id) }"
        type="button"
        :title="app.name"
        :aria-label="app.name"
        @click="activateApp(app)"
      >
        <OsAppIcon class="os-dock__glyph" :name="app.id" :size="42" aria-hidden="true" />
        <span class="os-dock__tip">
          {{ app.name }}<template v-if="index < 9"> · Super+{{ index + 1 }}</template>
        </span>
      </button>
      <span class="os-dock__sep" aria-hidden="true"></span>
      <button
        class="os-dock__item os-dock__item--grid"
        type="button"
        title="显示应用程序"
        aria-label="显示应用程序"
        @click="openOverview()"
      >
        <span class="os-dock__glyph" aria-hidden="true">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="4" cy="4" r="1.2" />
            <circle cx="8" cy="4" r="1.2" />
            <circle cx="12" cy="4" r="1.2" />
            <circle cx="4" cy="8" r="1.2" />
            <circle cx="8" cy="8" r="1.2" />
            <circle cx="12" cy="8" r="1.2" />
            <circle cx="4" cy="12" r="1.2" />
            <circle cx="8" cy="12" r="1.2" />
            <circle cx="12" cy="12" r="1.2" />
          </svg>
        </span>
        <span class="os-dock__tip">显示应用程序</span>
      </button>
    </nav>

    <!-- 顶部面板（GNOME Top Bar） -->
    <header class="os-topbar">
      <button class="os-topbar__item os-topbar__activities" type="button" @click="openOverview()">
        活动
      </button>
      <button class="os-topbar__item os-topbar__clock" type="button" @click="togglePanel('clock')">
        {{ clockText }}
      </button>
      <div class="os-topbar__tray">
        <svg class="os-topbar__icon" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 6h2.4L8 3v10L4.4 10H2z" fill="currentColor" />
          <path
            d="M9.8 5.6a3.4 3.4 0 0 1 0 4.8M11.6 3.8a6 6 0 0 1 0 8.4"
            fill="none"
            stroke="currentColor"
            stroke-width="1.2"
            stroke-linecap="round"
          />
        </svg>
        <svg class="os-topbar__icon" viewBox="0 0 16 16" aria-hidden="true">
          <rect x="1.4" y="5" width="11" height="6" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.2" />
          <rect x="2.8" y="6.4" width="7.2" height="3.2" rx=".8" fill="currentColor" />
          <rect x="13.2" y="6.8" width="1.4" height="2.4" rx=".6" fill="currentColor" />
        </svg>
        <button class="os-topbar__item os-topbar__user" type="button" @click="togglePanel('system')">
          <span class="os-topbar__name">{{ userLabel }}</span>
          <span aria-hidden="true">▾</span>
        </button>
      </div>
    </header>

    <!-- 顶部面板的下拉面板 -->
    <div v-if="panel" class="os-panel-backdrop" @click="panel = ''"></div>
    <div v-if="panel === 'clock'" class="os-panel os-panel--clock">
      <div class="os-clock__date">{{ dateText }}</div>
      <div class="os-clock__time">{{ clockText }}</div>
    </div>
    <div v-if="panel === 'system'" class="os-panel os-panel--system">
      <div class="os-system__user">
        <img
          v-if="user?.avatarUrl"
          class="os-system__avatar"
          :src="user.avatarUrl"
          alt=""
          referrerpolicy="no-referrer"
        />
        <span v-else class="os-system__avatar os-system__avatar--text" aria-hidden="true">{{ userInitial }}</span>
        <div class="os-system__meta">
          <strong>{{ user ? user.nick : "未登录" }}</strong>
          <small>{{ user ? user.email : "登录后可评论、写文章" }}</small>
        </div>
      </div>
      <div class="os-system__actions">
        <button v-if="!user" class="os-system__btn" type="button" @click="loginFromPanel()">登录</button>
        <button v-else class="os-system__btn" type="button" @click="launchFromPanel('profile')">个人中心</button>
        <button class="os-system__btn" type="button" @click="launchFromPanel('write')">写文章</button>
        <button class="os-system__btn" type="button" @click="cycleWallpaper()">切换壁纸</button>
        <button class="os-system__btn" type="button" @click="launchFromPanel('about')">关于本站</button>
        <a class="os-system__btn" :href="withBase('/articles')">经典视图 ↗</a>
        <a class="os-system__btn" :href="withBase('/feed.xml')" target="_blank" rel="noopener">RSS 订阅 ↗</a>
        <a
          class="os-system__btn"
          href="https://github.com/doublenuo/Notes-Atlas"
          target="_blank"
          rel="noopener"
        >
          GitHub ↗
        </a>
      </div>
    </div>

    <!-- 全屏应用概览（活动 / 显示应用程序） -->
    <Transition name="os-overview">
      <div v-if="overviewOpen" class="os-overview" @click.self="closeOverview()">
        <div class="os-overview__search">
          <input
            ref="searchInput"
            v-model="query"
            class="os-overview__input"
            type="search"
            placeholder="输入以搜索应用程序"
            aria-label="搜索应用程序"
            @keydown.esc.stop="closeOverview()"
          />
        </div>
        <div v-if="filteredApps.length" class="os-overview__grid" @click.self="closeOverview()">
          <button
            v-for="app in filteredApps"
            :key="app.id"
            class="os-app"
            type="button"
            :title="app.name"
            @click="launch(app)"
          >
            <OsAppIcon class="os-app__glyph" :name="app.id" :size="56" aria-hidden="true" />
            <span class="os-app__name">{{ app.name }}</span>
            <span v-if="isRunning(app.id)" class="os-app__dot" aria-hidden="true"></span>
          </button>
        </div>
        <p v-else class="os-overview__empty">没有匹配「{{ query }}」的应用</p>
        <p class="os-overview__hint">Esc 或点击空白处关闭 · 按 Super 键可随时打开/关闭</p>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.os-root {
  position: fixed;
  inset: 0;
  z-index: 40;
  overflow: hidden;
  color: #1f1f1f;
  font-family: "Ubuntu", "Cantarell", var(--vp-font-family-base, system-ui, sans-serif);
  user-select: none;
}

.os-wallpaper {
  position: absolute;
  inset: 0;
  transition: background 0.4s ease;
}

.os-wallpaper::after {
  position: absolute;
  inset: 0;
  background: radial-gradient(120% 90% at 50% 0%, rgba(12, 8, 16, 0.12), rgba(10, 6, 14, 0.42));
  content: "";
}

/* ---------- 桌面快捷方式 ---------- */
.os-desktop {
  position: absolute;
  top: 48px;
  left: 14px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.os-desktop__icon {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 74px;
  padding: 6px 4px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: #fff;
  cursor: pointer;
}

.os-desktop__icon:hover {
  background: rgba(255, 255, 255, 0.16);
}

.os-desktop__glyph {
  border-radius: 10px;
  transition: transform 0.14s ease;
}

.os-desktop__icon:hover .os-desktop__glyph {
  transform: scale(1.06);
}

.os-desktop__label {
  max-width: 100%;
  overflow: hidden;
  font-size: 12px;
  line-height: 1.3;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ---------- 顶部面板（GNOME Top Bar） ---------- */
.os-topbar {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: 600;
  display: flex;
  align-items: center;
  height: 32px;
  padding: 0 8px;
  background: rgba(0, 0, 0, 0.78);
  color: #fff;
  font-size: 12.5px;
  backdrop-filter: blur(12px);
}

.os-topbar__item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.os-topbar__item:hover {
  background: rgba(255, 255, 255, 0.16);
}

.os-topbar__activities {
  font-weight: 600;
}

.os-topbar__clock {
  position: absolute;
  left: 50%;
  font-weight: 600;
  transform: translateX(-50%);
}

.os-topbar__tray {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}

.os-topbar__icon {
  flex: none;
  width: 14px;
  height: 14px;
  opacity: 0.92;
}

.os-topbar__name {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ---------- 顶部面板的下拉面板 ---------- */
.os-panel-backdrop {
  position: absolute;
  inset: 0;
  z-index: 590;
}

.os-panel {
  position: absolute;
  top: 36px;
  z-index: 620;
  border-radius: 12px;
  background: #fafafb;
  box-shadow:
    0 18px 46px -12px rgba(0, 0, 0, 0.45),
    0 0 0 1px rgba(0, 0, 0, 0.08);
  color: #1f1f1f;
}

.os-panel--clock {
  left: 50%;
  width: 240px;
  padding: 16px;
  text-align: center;
  transform: translateX(-50%);
}

.os-clock__date {
  color: #5e5c64;
  font-size: 13px;
}

.os-clock__time {
  margin-top: 4px;
  font-size: 34px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

.os-panel--system {
  right: 8px;
  width: 268px;
  padding: 12px;
}

.os-system__user {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 6px 12px;
  border-bottom: 1px solid #e3e2e6;
}

.os-system__avatar {
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  object-fit: cover;
}

.os-system__avatar--text {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #e3e2e6;
  color: #3d3846;
  font-size: 14px;
  font-weight: 700;
}

.os-system__meta {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.os-system__meta strong {
  font-size: 13.5px;
}

.os-system__meta small {
  overflow: hidden;
  color: #77767b;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.os-system__actions {
  display: flex;
  flex-direction: column;
  padding-top: 6px;
}

.os-system__btn {
  display: block;
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #1f1f1f;
  font: inherit;
  font-size: 13px;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.os-system__btn:hover {
  background: #e8e7eb;
}

/* ---------- 底部 Dock（水平居中） ---------- */
.os-dock {
  position: absolute;
  bottom: 10px;
  left: 50%;
  z-index: 500;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6px;
  max-width: calc(100vw - 20px);
  padding: 7px 9px;
  overflow-x: auto;
  border-radius: 16px;
  background: rgba(24, 22, 28, 0.62);
  box-shadow: 0 18px 44px -16px rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(18px) saturate(1.4);
  scrollbar-width: none;
  transform: translateX(-50%);
}

.os-dock::-webkit-scrollbar {
  display: none;
}

.os-dock__sep {
  flex: none;
  width: 1px;
  height: 26px;
  margin: 0 2px;
  background: rgba(255, 255, 255, 0.22);
}

.os-dock__item {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 12px;
  background: transparent;
  cursor: pointer;
  transition:
    transform 0.14s ease,
    background 0.14s ease;
}

.os-dock__item:hover {
  background: rgba(255, 255, 255, 0.16);
  transform: translateY(-3px);
}

.os-dock__item.is-running::before {
  position: absolute;
  bottom: -5px;
  left: 50%;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #f6d32d;
  content: "";
  transform: translateX(-50%);
}

.os-dock__glyph {
  border-radius: 11px;
}

.os-dock__item--grid .os-dock__glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.os-dock__item--grid svg {
  width: 20px;
  height: 20px;
  fill: #e8e6ea;
}

.os-dock__tip {
  position: absolute;
  bottom: calc(100% + 10px);
  left: 50%;
  padding: 4px 9px;
  border-radius: 7px;
  background: rgba(20, 18, 24, 0.92);
  color: #fff;
  font-size: 11.5px;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transform: translateX(-50%) translateY(4px);
  transition:
    opacity 0.14s ease,
    transform 0.14s ease;
}

.os-dock__item:hover .os-dock__tip,
.os-dock__item:focus-visible .os-dock__tip {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}

/* ---------- 窗口（Adwaita 浅色） ---------- */
.os-windows {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

/* 窗口外观（Yaru 浅色圆角、headerbar、窗口按钮、8 向缩放手柄）在 OsWindowFrame.vue 里 */

/* 贴靠预览：拖到顶部 / 左右边缘时提示窗口将落在哪 */
.os-snap {
  position: absolute;
  z-index: 90;
  border: 2px solid rgba(255, 255, 255, 0.6);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.2);
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.06);
  transition:
    left 0.12s ease,
    top 0.12s ease,
    width 0.12s ease,
    height 0.12s ease;
}

/* 窗口切换器（GNOME switcher）：屏幕中央的毛玻璃卡片 */
.os-switcher {
  position: absolute;
  inset: 0;
  z-index: 900;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  pointer-events: none;
}

.os-switcher__card {
  min-width: 264px;
  max-width: min(440px, 88vw);
  padding: 22px 24px 18px;
  border-radius: 20px;
  background: rgba(24, 22, 30, 0.74);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.14),
    0 26px 60px -18px rgba(0, 0, 0, 0.62);
  backdrop-filter: blur(22px) saturate(1.4);
  color: #fff;
  text-align: center;
}

.os-switcher__preview {
  border-radius: 16px;
}

.os-switcher__name {
  margin: 12px 0 14px;
  overflow: hidden;
  font-size: 15px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.os-switcher__list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: center;
  margin: 0;
  padding: 0;
  list-style: none;
}

.os-switcher__item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.09);
  color: rgba(255, 255, 255, 0.82);
  font-size: 12px;
}

.os-switcher__item.is-current {
  background: #3584e4;
  color: #fff;
  font-weight: 600;
}

.os-switcher__item-name {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ---------- 全屏应用概览（活动 / 显示应用程序） ---------- */
.os-overview {
  position: absolute;
  inset: 0;
  z-index: 700;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 56px 24px 24px;
  background: rgba(18, 16, 24, 0.76);
  backdrop-filter: blur(22px) saturate(1.3);
  color: #fff;
}

.os-overview__search {
  width: min(420px, 86vw);
}

.os-overview__input {
  width: 100%;
  height: 40px;
  padding: 0 16px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  font: inherit;
  font-size: 14px;
  outline: none;
}

.os-overview__input::placeholder {
  color: rgba(255, 255, 255, 0.62);
}

.os-overview__input:focus {
  border-color: rgba(255, 255, 255, 0.6);
  background: rgba(255, 255, 255, 0.2);
}

.os-overview__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(108px, 1fr));
  gap: 14px 12px;
  width: min(880px, 92vw);
  max-height: calc(100vh - 220px);
  margin-top: 28px;
  overflow-y: auto;
  padding: 4px;
}

.os-app {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px 6px;
  border: 0;
  border-radius: 14px;
  background: transparent;
  color: #fff;
  cursor: pointer;
}

.os-app:hover {
  background: rgba(255, 255, 255, 0.14);
}

.os-app__glyph {
  border-radius: 14px;
  transition: transform 0.14s ease;
}

.os-app:hover .os-app__glyph {
  transform: scale(1.05);
}

.os-app__name {
  max-width: 100%;
  overflow: hidden;
  font-size: 12.5px;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.os-app__dot {
  position: absolute;
  top: 8px;
  right: 14px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f6d32d;
}

.os-overview__empty {
  margin: 40px 0 0;
  color: rgba(255, 255, 255, 0.72);
  font-size: 14px;
}

.os-overview__hint {
  margin: auto 0 0;
  color: rgba(255, 255, 255, 0.55);
  font-size: 12px;
}

.os-overview-enter-active,
.os-overview-leave-active {
  transition: opacity 0.16s ease;
}

.os-overview-enter-from,
.os-overview-leave-to {
  opacity: 0;
}

/* 桌面页禁用页面滚动（桌面自带全屏容器） */
:global(body:has(.os-root)) {
  overflow: hidden;
}

/* ---------- 移动端 ---------- */
@media (max-width: 820px) {
  .os-topbar__activities,
  .os-topbar__name,
  .os-topbar__icon {
    display: none;
  }

  .os-desktop {
    top: 44px;
    right: 10px;
    left: 10px;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 2px;
  }

  .os-desktop__icon {
    width: 66px;
    padding: 5px 2px;
  }

  .os-desktop__glyph {
    width: 38px !important;
    height: 38px !important;
  }

  .os-dock {
    bottom: 6px;
    gap: 3px;
    max-width: calc(100vw - 16px);
    padding: 5px 7px;
    border-radius: 14px;
  }

  .os-dock__item {
    width: 38px;
    height: 38px;
  }

  .os-dock__glyph {
    font-size: 19px;
  }

  .os-dock__tip {
    display: none;
  }

  .os-panel--system {
    right: 6px;
    left: 6px;
    width: auto;
  }

  .os-overview {
    padding-top: 48px;
  }
}
</style>
