<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import type { Component } from "vue";
import { withBase } from "vitepress";
import { useAuth } from "../auth/useAuth";
import OsAppIcon from "./OsAppIcon.vue";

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

function windowContent(win: OSWindow): WindowContent {
  return APP_WINDOWS[win.id] ?? APP_WINDOWS.home!;
}

function windowProps(win: OSWindow): Record<string, unknown> {
  const props: Record<string, unknown> = { ...(windowContent(win).props ?? {}) };
  if (win.id === "terminal") {
    // 终端里 ps / kill / open 要用到的桌面能力
    props.windowId = win.id;
    props.listWindows = () =>
      windows.value.map((item) => ({ id: item.id, title: item.title, minimized: item.minimized }));
  }
  if (win.id === "reader") {
    props.relPath = win.payload?.relPath ?? "";
  }
  return props;
}

function windowListeners(win: OSWindow): Record<string, unknown> {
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
  }
  if (win.id === "terminal") {
    listeners.openApp = (id: string) => openById(id);
    listeners.closeWindow = (id: string) => {
      const target = windows.value.find((item) => item.id === id);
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

/** 顶部面板高度（窗口层的坐标原点在它下方） */
const TOPBAR_H = 32;

interface OSWindow {
  id: string;
  title: string;
  icon: string;
  /** 阅读器窗口携带的文章路径（relPath） */
  payload?: { relPath?: string };
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
  prev: { x: number; y: number; w: number; h: number } | null;
}

const viewport = reactive({ w: 1280, h: 800 });
const isMobile = computed(() => viewport.w <= 820);
const workW = computed(() => viewport.w);
const workH = computed(() => Math.max(240, viewport.h - TOPBAR_H));

const windows = ref<OSWindow[]>([]);
const zTop = ref(100);
const spawnIndex = ref(0);
const drag = reactive({ id: "", mode: "" as "" | "move" | "resize", startX: 0, startY: 0, fromX: 0, fromY: 0 });

const clockText = ref("");
const dateText = ref("");
const wallpaperIndex = ref(0);
const wallpaperStyle = computed(() => ({ background: WALLPAPERS[wallpaperIndex.value]!.background }));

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

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const isExternal = (app: OSApp) => Boolean(app.external) && /^https?:/i.test(app.url);
const appSrc = (app: OSApp) => (isExternal(app) ? app.url : withBase(app.url));

function isRunning(appId: string): boolean {
  return windows.value.some((win) => win.id === appId);
}

/** 打开阅读器窗口并加载指定文章；已有阅读器窗口时复用它切换到新文章 */
function openReader(relPath: string, title: string): void {
  const existing = windows.value.find((win) => win.id === "reader");
  if (existing) {
    existing.payload = { relPath };
    existing.title = title || "阅读器";
    existing.minimized = false;
    focusWindow(existing);
    return;
  }
  const availW = Math.max(360, workW.value);
  const w = isMobile.value ? workW.value : Math.min(920, Math.max(520, Math.round(availW * 0.68)));
  const h = isMobile.value ? workH.value : Math.min(760, Math.max(380, workH.value - 84));
  const step = spawnIndex.value % 6;
  spawnIndex.value += 1;
  zTop.value += 1;
  windows.value.push({
    id: "reader",
    title: title || "阅读器",
    icon: "📖",
    payload: { relPath },
    x: isMobile.value
      ? 0
      : clamp(Math.round((availW - w) / 2) + step * 26 - 40, 10, Math.max(10, viewport.w - w - 10)),
    y: isMobile.value ? 0 : clamp(18 + step * 22, 6, Math.max(6, workH.value - h - 10)),
    w,
    h,
    z: zTop.value,
    minimized: false,
    maximized: false,
    prev: null,
  });
}

/** 当前聚焦窗口：z 最大的未最小化窗口 */
const focusedWindow = computed<OSWindow | null>(() => {
  const open = windows.value.filter((win) => !win.minimized);
  if (!open.length) return null;
  return open.reduce((top, win) => (win.z > top.z ? win : top), open[0]!);
});

/** 窗口切换（GNOME：Super+Tab / Super+`）——把最底层窗口提到最前 */
function cycleWindow(): void {
  const open = windows.value.filter((win) => !win.minimized).sort((a, b) => a.z - b.z);
  if (open.length < 2) return;
  focusWindow(open[0]!);
}

/** Dock 点击 / Super+数字：GNOME 行为 —— 未打开则启动，已打开则聚焦，已聚焦则最小化 */
function activateApp(app: OSApp): void {
  if (isExternal(app)) {
    window.open(appSrc(app), "_blank", "noopener,noreferrer");
    return;
  }
  const existing = windows.value.find((win) => win.id === app.id);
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

function focusWindow(win: OSWindow): void {
  if (win.minimized) win.minimized = false;
  zTop.value += 1;
  win.z = zTop.value;
}

function openApp(app: OSApp): void {
  if (isExternal(app)) {
    window.open(appSrc(app), "_blank", "noopener,noreferrer");
    return;
  }
  const existing = windows.value.find((win) => win.id === app.id);
  if (existing) {
    focusWindow(existing);
    return;
  }

  const availW = Math.max(360, workW.value);
  const w = isMobile.value ? workW.value : Math.min(1040, Math.max(560, Math.round(availW * 0.8)));
  // 底部 Dock 约占 70px，窗口默认高度给它留出来
  const h = isMobile.value ? workH.value : Math.min(760, Math.max(380, workH.value - 84));
  const step = spawnIndex.value % 6;
  spawnIndex.value += 1;
  const x = isMobile.value
    ? 0
    : clamp(Math.round((availW - w) / 2) + step * 26 - 52, 10, Math.max(10, viewport.w - w - 10));
  const y = isMobile.value ? 0 : clamp(18 + step * 22, 6, Math.max(6, workH.value - h - 10));

  zTop.value += 1;
  windows.value.push({
    id: app.id,
    title: app.name,
    icon: app.icon,
    x,
    y,
    w,
    h,
    z: zTop.value,
    minimized: false,
    maximized: false,
    prev: null,
  });
}

function openById(id: string): void {
  const app = appById(id);
  if (app) openApp(app);
}

function closeWindow(win: OSWindow): void {
  windows.value = windows.value.filter((item) => item.id !== win.id);
}

function minimizeWindow(win: OSWindow): void {
  win.minimized = true;
}

function toggleMaximize(win: OSWindow): void {
  if (isMobile.value) return;
  if (win.maximized && win.prev) {
    win.x = win.prev.x;
    win.y = win.prev.y;
    win.w = win.prev.w;
    win.h = win.prev.h;
    win.maximized = false;
    win.prev = null;
    return;
  }
  win.prev = { x: win.x, y: win.y, w: win.w, h: win.h };
  win.x = 0;
  win.y = 0;
  win.w = workW.value;
  win.h = Math.max(200, workH.value - 6);
  win.maximized = true;
}

function windowStyle(win: OSWindow) {
  return {
    left: `${win.x}px`,
    top: `${win.y}px`,
    width: `${win.w}px`,
    height: `${win.h}px`,
    zIndex: win.z,
  };
}

function startDrag(event: PointerEvent, win: OSWindow): void {
  if (isMobile.value || event.button !== 0) return;
  focusWindow(win);
  drag.id = win.id;
  drag.mode = "move";
  drag.startX = event.clientX;
  drag.startY = event.clientY;
  drag.fromX = win.x;
  drag.fromY = win.y;
  (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
}

function startResize(event: PointerEvent, win: OSWindow): void {
  if (isMobile.value || win.maximized) return;
  focusWindow(win);
  drag.id = win.id;
  drag.mode = "resize";
  drag.startX = event.clientX;
  drag.startY = event.clientY;
  drag.fromX = win.w;
  drag.fromY = win.h;
  (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
}

function onPointerMove(event: PointerEvent): void {
  if (!drag.id) return;
  const win = windows.value.find((item) => item.id === drag.id);
  if (!win) return;
  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;
  if (drag.mode === "move" && !win.maximized) {
    win.x = clamp(drag.fromX + dx, -win.w + 140, workW.value - 140);
    win.y = clamp(drag.fromY + dy, 0, Math.max(0, workH.value - 52));
  } else if (drag.mode === "resize") {
    win.w = clamp(drag.fromX + dx, 360, Math.max(360, workW.value - win.x));
    win.h = clamp(drag.fromY + dy, 260, Math.max(260, workH.value - win.y - 8));
  }
}

function onPointerUp(): void {
  drag.id = "";
  drag.mode = "";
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
    if (overviewOpen.value) closeOverview();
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
  // Super/Alt + `（或 Tab）切换窗口
  if ((meta || alt) && (key === "`" || key === "Tab")) {
    event.preventDefault();
    cycleWindow();
  }
}

let clockTimer: ReturnType<typeof setInterval> | undefined;

function syncViewport(): void {
  viewport.w = window.innerWidth;
  viewport.h = window.innerHeight;
  for (const win of windows.value) {
    if (win.maximized) continue;
    win.x = clamp(win.x, -win.w + 140, Math.max(0, workW.value - 140));
    win.y = clamp(win.y, 0, Math.max(0, workH.value - 52));
  }
}

onMounted(() => {
  syncViewport();
  tick();
  window.addEventListener("resize", syncViewport);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("keydown", onKeydown);
  clockTimer = setInterval(tick, 15_000);
});

onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer);
  window.removeEventListener("resize", syncViewport);
  window.removeEventListener("pointermove", onPointerMove);
  window.removeEventListener("pointerup", onPointerUp);
  window.removeEventListener("pointercancel", onPointerUp);
  window.removeEventListener("keydown", onKeydown);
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

    <!-- 窗口层 -->
    <div class="os-windows">
      <section
        v-for="win in windows"
        v-show="!win.minimized"
        :key="win.id"
        class="os-window"
        :class="{ 'is-max': win.maximized, 'is-dragging': drag.id === win.id, 'is-active': focusedWindow?.id === win.id }"
        :style="windowStyle(win)"
        @pointerdown="focusWindow(win)"
      >
        <header class="os-window__bar" @pointerdown="startDrag($event, win)" @dblclick="toggleMaximize(win)">
          <span class="os-window__slot" aria-hidden="true"></span>
          <h2 class="os-window__title">
            <OsAppIcon class="os-window__icon" :name="win.id" :size="17" aria-hidden="true" />
            {{ win.title }}
          </h2>
          <div class="os-window__controls">
            <button
              class="os-win-btn"
              type="button"
              title="最小化"
              aria-label="最小化"
              @pointerdown.stop
              @click.stop="minimizeWindow(win)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9" /></svg>
            </button>
            <button
              class="os-win-btn"
              type="button"
              :title="win.maximized ? '还原' : '最大化'"
              :aria-label="win.maximized ? '还原' : '最大化'"
              @pointerdown.stop
              @click.stop="toggleMaximize(win)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <rect x="3.5" y="3.5" width="9" height="9" rx="1.4" />
              </svg>
            </button>
            <button
              class="os-win-btn os-win-btn--close"
              type="button"
              title="关闭"
              aria-label="关闭"
              @pointerdown.stop
              @click.stop="closeWindow(win)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
            </button>
          </div>
        </header>
        <div class="os-window__body">
          <component
            :is="windowContent(win).component"
            v-bind="windowProps(win)"
            v-on="windowListeners(win)"
          />
        </div>
        <span
          v-if="!isMobile && !win.maximized"
          class="os-resize"
          aria-hidden="true"
          @pointerdown="startResize($event, win)"
        ></span>
      </section>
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

.os-window {
  position: absolute;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 12px;
  background: #fff;
  box-shadow:
    0 24px 60px -18px rgba(0, 0, 0, 0.5),
    0 0 0 1px rgba(0, 0, 0, 0.08);
  color: #1f1f1f;
  pointer-events: auto;
  animation: os-window-in 0.16s ease-out;
}

.os-window.is-dragging {
  box-shadow:
    0 34px 80px -18px rgba(0, 0, 0, 0.58),
    0 0 0 1px rgba(0, 0, 0, 0.12);
}

/* Adwaita 失焦窗口：标题栏更浅、标题变灰 */
.os-window:not(.is-active) {
  box-shadow:
    0 12px 30px -16px rgba(0, 0, 0, 0.42),
    0 0 0 1px rgba(0, 0, 0, 0.07);
}

.os-window:not(.is-active) .os-window__bar {
  background: #f3f3f5;
}

.os-window:not(.is-active) .os-window__title {
  color: #5e5c64;
}

@keyframes os-window-in {
  from {
    opacity: 0;
    transform: scale(0.98) translateY(8px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

.os-window__bar {
  display: grid;
  flex: none;
  grid-template-columns: 86px minmax(0, 1fr) 86px;
  align-items: center;
  height: 46px;
  padding: 0 8px;
  background: #ebebed;
  border-bottom: 1px solid #d8d7dc;
  cursor: grab;
  touch-action: none;
}

.os-window.is-max .os-window__bar {
  cursor: default;
}

.os-window__slot {
  height: 100%;
}

.os-window__title {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.3;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.os-window__icon {
  flex: none;
  border-radius: 5px;
}

.os-window__controls {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}

.os-win-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #dcdcdf;
  color: #3d3846;
  cursor: pointer;
  transition:
    background 0.12s ease,
    color 0.12s ease;
}

.os-win-btn svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.7;
}

.os-win-btn:hover {
  background: #c8c7cc;
  color: #1f1f1f;
}

.os-win-btn--close:hover {
  background: #e01b24;
  color: #fff;
}

.os-window__body {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  background: #fff;
  /* 窗口里没有站点顶栏：归零后页面组件里的 sticky（写文章顶栏、卡片目录）会贴窗口顶部 */
  --vp-nav-height: 0px;
}

.os-resize {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 18px;
  height: 18px;
  cursor: nwse-resize;
  touch-action: none;
}

.os-resize::after {
  position: absolute;
  right: 4px;
  bottom: 4px;
  width: 8px;
  height: 8px;
  border-right: 2px solid #a3a2a8;
  border-bottom: 2px solid #a3a2a8;
  border-bottom-right-radius: 3px;
  content: "";
  opacity: 0.7;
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

  .os-window {
    border-radius: 0;
  }

  .os-window__bar {
    height: 44px;
    cursor: default;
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
