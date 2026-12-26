<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, reactive, ref } from "vue";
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
  { id: "settings", name: "设置", icon: "⚙️", url: "", group: "system" },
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
const DesktopSettingsWindowComp = defineAsyncComponent(() => import("./DesktopSettingsWindow.vue"));
const DesktopLockScreenComp = defineAsyncComponent(() => import("./DesktopLockScreen.vue"));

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
  settings: { component: DesktopSettingsWindowComp },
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
  if (win.id === "settings") {
    props.wallpapers = WALLPAPERS;
    props.wallpaperIndex = wallpaperIndex.value;
    props.dim = dim.value;
    props.dockSize = dockSize.value;
    props.showIndicator = showIndicator.value;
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
  if (win.id === "settings") {
    listeners.selectWallpaper = (index: number) => {
      setWallpaper(index);
    };
    listeners.dimChange = (value: number) => {
      dim.value = value;
    };
    listeners.dockSizeChange = (value: number) => {
      dockSize.value = value;
    };
    listeners.indicatorChange = (value: boolean) => {
      showIndicator.value = value;
    };
    listeners.lock = () => lockScreen();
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
    name: "Ubuntu 24.04",
    background:
      "radial-gradient(760px 520px at 78% 14%, #b14bc4 0%, rgba(177, 75, 196, 0) 62%), radial-gradient(680px 460px at 16% 26%, #e95420 0%, rgba(233, 84, 32, 0) 58%), radial-gradient(900px 640px at 62% 92%, #6d1f63 0%, rgba(109, 31, 99, 0) 62%), linear-gradient(140deg, #2c001e 0%, #4a1345 52%, #7d2a63 100%)",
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

/* ---------- 通知中心 ---------- */
interface Notice {
  id: number;
  icon: string;
  title: string;
  body?: string;
  time: string;
}

const notifications = ref<Notice[]>([]);
/** 勿扰模式：不弹右上角 toast，但仍然记进通知中心 */
const dnd = ref(false);
let noticeSeq = 0;

function notify(title: string, body?: string, icon = "🔔"): void {
  noticeSeq += 1;
  const time = new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  notifications.value = [{ id: noticeSeq, icon, title, body, time }, ...notifications.value].slice(0, 20);
}

function dismissNotice(id: number): void {
  notifications.value = notifications.value.filter((item) => item.id !== id);
}

function clearNotices(): void {
  notifications.value = [];
}

/** 右上角可见的 toast（勿扰时全部隐藏） */
const toasts = computed<Notice[]>(() => (dnd.value ? [] : notifications.value.slice(0, 3)));

/* ---------- 锁屏 ---------- */
const locked = ref(false);
/** 自动锁屏（空闲 10 分钟） */
const autoLock = ref(true);
const IDLE_LOCK_MS = 10 * 60 * 1000;
let lastActivity = Date.now();

function markActivity(): void {
  lastActivity = Date.now();
}

function lockScreen(): void {
  panel.value = "";
  overviewOpen.value = false;
  closeCtx();
  locked.value = true;
}

function unlockScreen(): void {
  if (!locked.value) return;
  locked.value = false;
  markActivity();
  notify("已解锁", `欢迎回来，${userLabel.value}`, "🔓");
}

/* ---------- 外观：壁纸亮度 / Dock 尺寸 / 运行指示 ---------- */
const dim = ref(20);
const dockSize = ref(42);
const showIndicator = ref(true);
const dimStyle = computed(() => ({ background: `rgba(8, 6, 14, ${dim.value / 100})` }));

function setWallpaper(index: number): void {
  const next = ((index % WALLPAPERS.length) + WALLPAPERS.length) % WALLPAPERS.length;
  wallpaperIndex.value = next;
  notify("已更换壁纸", WALLPAPERS[next]?.name ?? "", "🖼️");
}

function setDimFrom(event: Event): void {
  const el = event.target as HTMLInputElement | null;
  if (el) dim.value = Number(el.value);
}

function setDockSizeFrom(event: Event): void {
  const el = event.target as HTMLInputElement | null;
  if (el) dockSize.value = Number(el.value);
}

/* ---------- 日历（时钟面板） ---------- */
const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const calCursor = ref(new Date());
const calTitle = computed(() =>
  new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long" }).format(calCursor.value),
);
const calDays = computed(() => {
  const year = calCursor.value.getFullYear();
  const month = calCursor.value.getMonth();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7; // 周一开头
  const total = new Date(year, month + 1, 0).getDate();
  const today = new Date();
  const cells: Array<{ day: number; today: boolean; blank: boolean }> = [];
  for (let i = 0; i < offset; i += 1) cells.push({ day: 0, today: false, blank: true });
  for (let day = 1; day <= total; day += 1) {
    cells.push({
      day,
      today: today.getFullYear() === year && today.getMonth() === month && today.getDate() === day,
      blank: false,
    });
  }
  return cells;
});

function shiftMonth(delta: number): void {
  const next = new Date(calCursor.value);
  next.setDate(1);
  next.setMonth(next.getMonth() + delta);
  calCursor.value = next;
}

/* ---------- 桌面右键菜单（桌面 / 图标 / Dock / 窗口标题栏） ---------- */
interface CtxItem {
  label: string;
  run: () => void;
}

const ctx = reactive({ open: false, x: 0, y: 0, items: [] as CtxItem[] });

function openCtx(event: MouseEvent, items: CtxItem[]): void {
  event.preventDefault();
  event.stopPropagation();
  const width = 224;
  const height = items.length * 32 + 16;
  ctx.items = items;
  ctx.x = Math.min(event.clientX, Math.max(8, window.innerWidth - width - 8));
  ctx.y = Math.min(event.clientY, Math.max(8, window.innerHeight - height - 8));
  ctx.open = true;
}

function closeCtx(): void {
  ctx.open = false;
}

function runCtx(item: CtxItem): void {
  closeCtx();
  item.run();
}

function desktopMenu(event: MouseEvent): void {
  openCtx(event, [
    { label: "更换壁纸", run: () => cycleWallpaper() },
    { label: "打开终端", run: () => openTerminal() },
    { label: "打开设置", run: () => launchSetting() },
    { label: "显示桌面", run: () => showDesktop() },
    { label: "锁定屏幕", run: () => lockScreen() },
    { label: "经典视图", run: () => window.open(withBase("/articles"), "_self") },
  ]);
}

function appMenu(event: MouseEvent, app: OSApp): void {
  openCtx(event, [
    { label: `打开 ${app.name}`, run: () => openApp(app) },
    { label: "关闭窗口", run: () => closeApp(app.id) },
  ]);
}

function dockMenu(event: MouseEvent, app: OSApp): void {
  const items: CtxItem[] = [{ label: `打开 ${app.name}`, run: () => openApp(app) }];
  if (wm.find(app.id)) {
    items.push({ label: "最小化 / 聚焦", run: () => activateApp(app) });
    items.push({ label: "关闭窗口", run: () => closeApp(app.id) });
  }
  openCtx(event, items);
}

function windowMenu(event: MouseEvent, win: WmWindow): void {
  openCtx(event, [
    { label: win.maximized ? "还原" : "最大化", run: () => toggleMaximize(win) },
    { label: "最小化", run: () => minimizeWindow(win) },
    { label: "贴靠到左半屏", run: () => wm.tile(win.id, "left") },
    { label: "贴靠到右半屏", run: () => wm.tile(win.id, "right") },
    { label: "关闭", run: () => closeWindow(win) },
  ]);
}

function closeApp(appId: string): void {
  const win = wm.find(appId);
  if (win) wm.close(win.id);
}

function launchSetting(): void {
  panel.value = "";
  const app = appById("settings");
  if (app) openApp(app);
}

/** 显示桌面：有窗口就全部最小化 */
function showDesktop(): void {
  const open = wm.openWindows();
  for (const win of open) wm.minimize(win.id);
}

/** 全屏 / 退出全屏（浏览器 Fullscreen API） */
function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen?.();
  else void document.documentElement.requestFullscreen?.();
}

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

/** 概览上方的窗口缩略（GNOME 概览里那排正在运行的窗口） */
const openWindowList = computed<WmWindow[]>(() => wm.openWindows());

function focusFromOverview(win: WmWindow): void {
  closeOverview();
  wm.focus(win.id);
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
  setWallpaper(wallpaperIndex.value + 1);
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

  // 锁屏状态：屏蔽桌面快捷键（解锁交互由 DesktopLockScreen 自己处理）
  if (locked.value) return;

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
    // Super+L 锁屏 / Super+W 关闭窗口 / Super+D 显示桌面
    if (key.toLowerCase() === "l") {
      event.preventDefault();
      lockScreen();
      return;
    }
    if (key.toLowerCase() === "w") {
      if (win) {
        event.preventDefault();
        closeWindow(win);
      }
      return;
    }
    if (key.toLowerCase() === "d") {
      event.preventDefault();
      showDesktop();
      return;
    }
    // Super+←/→ 半屏贴靠（GNOME 的窗口平铺）
    if (key === "ArrowLeft" || key === "ArrowRight") {
      if (win) {
        event.preventDefault();
        wm.tile(win.id, key === "ArrowLeft" ? "left" : "right");
      }
      return;
    }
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

let idleTimer: ReturnType<typeof setInterval> | undefined;

onMounted(() => {
  detachPointer = attach();
  tick();
  window.addEventListener("keydown", onKeydown);
  window.addEventListener("keyup", onKeyup);
  window.addEventListener("pointerdown", markActivity);
  window.addEventListener("pointermove", markActivity);
  window.addEventListener("wheel", markActivity, { passive: true });
  clockTimer = setInterval(tick, 15_000);
  // 空闲 10 分钟自动锁屏（gnome-screensaver 的默认行为）
  idleTimer = setInterval(() => {
    if (autoLock.value && !locked.value && Date.now() - lastActivity > IDLE_LOCK_MS) lockScreen();
  }, 30_000);
});

onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer);
  if (idleTimer) clearInterval(idleTimer);
  detachPointer?.();
  window.removeEventListener("keydown", onKeydown);
  window.removeEventListener("keyup", onKeyup);
  window.removeEventListener("pointerdown", markActivity);
  window.removeEventListener("pointermove", markActivity);
  window.removeEventListener("wheel", markActivity);
});
</script>

<template>
  <div class="os-root" data-pagefind-ignore @pointerdown="closeCtx">
    <div class="os-wallpaper" :style="wallpaperStyle" aria-hidden="true"></div>
    <div class="os-dim" :style="dimStyle" aria-hidden="true"></div>

    <!-- 桌面快捷方式 -->
    <div class="os-desktop" aria-label="桌面快捷方式" @contextmenu.prevent="desktopMenu($event)">
      <button
        v-for="app in desktopApps"
        :key="app.id"
        class="os-desktop__icon"
        type="button"
        :title="`打开 ${app.name}`"
        @click="openApp(app)"
        @contextmenu.prevent.stop="appMenu($event, app)"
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
        @menu="windowMenu($event, win)"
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
        :class="{ 'is-running': isRunning(app.id), 'is-focused': focusedWindow?.id === app.id }"
        :style="{ width: `${dockSize + 8}px`, height: `${dockSize + 8}px` }"
        type="button"
        :title="app.name"
        :aria-label="app.name"
        @click="activateApp(app)"
        @contextmenu.prevent.stop="dockMenu($event, app)"
      >
        <OsAppIcon class="os-dock__glyph" :name="app.id" :size="dockSize" aria-hidden="true" />
        <span
          v-if="showIndicator && isRunning(app.id)"
          class="os-dock__dot"
          :class="{ 'is-active': focusedWindow?.id === app.id }"
          aria-hidden="true"
        ></span>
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
        @contextmenu.prevent="desktopMenu($event)"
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
      <div class="os-topbar__left">
        <button class="os-topbar__item os-topbar__activities" type="button" @click="openOverview()">
          活动
        </button>
        <span v-if="focusedWindow && !overviewOpen" class="os-topbar__appname">{{ focusedWindow.title }}</span>
      </div>
      <button class="os-topbar__item os-topbar__clock" type="button" @click="togglePanel('clock')">
        {{ clockText }}
      </button>
      <div class="os-topbar__tray">
        <span v-if="dnd" class="os-topbar__moon" title="勿扰模式" aria-hidden="true">
          <svg viewBox="0 0 16 16">
            <path d="M10.6 2.4a5.6 5.6 0 1 0 3 7.4 6.4 6.4 0 0 1-3-7.4z" fill="currentColor" />
          </svg>
        </span>
        <span class="os-topbar__layout" aria-hidden="true">zh</span>
        <button
          class="os-topbar__quick"
          type="button"
          title="快速设置"
          aria-label="快速设置"
          @click="togglePanel('system')"
        >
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
        </button>
        <button class="os-topbar__item os-topbar__user" type="button" @click="togglePanel('system')">
          <span class="os-topbar__name">{{ userLabel }}</span>
          <span aria-hidden="true">▾</span>
        </button>
      </div>
    </header>

    <!-- 顶部面板的下拉面板 -->
    <div v-if="panel" class="os-panel-backdrop" @click="panel = ''"></div>

    <!-- 时钟面板：大时钟 + 月历 + 通知中心 -->
    <div v-if="panel === 'clock'" class="os-panel os-panel--clock">
      <div class="os-clock">
        <div class="os-clock__date">{{ dateText }}</div>
        <div class="os-clock__time">{{ clockText }}</div>
      </div>

      <section class="os-cal" aria-label="日历">
        <header class="os-cal__head">
          <button class="os-cal__nav" type="button" aria-label="上个月" @click="shiftMonth(-1)">‹</button>
          <p class="os-cal__title">{{ calTitle }}</p>
          <button class="os-cal__nav" type="button" aria-label="下个月" @click="shiftMonth(1)">›</button>
        </header>
        <div class="os-cal__grid">
          <span v-for="day in WEEKDAYS" :key="day" class="os-cal__weekday">{{ day }}</span>
          <span
            v-for="(cell, index) in calDays"
            :key="`d${index}`"
            class="os-cal__day"
            :class="{ 'is-today': cell.today, 'is-blank': cell.blank }"
          >
            {{ cell.blank ? "" : cell.day }}
          </span>
        </div>
      </section>

      <section class="os-notices" aria-label="通知">
        <header class="os-notices__head">
          <p class="os-notices__title">通知</p>
          <button v-if="notifications.length" class="os-notices__clear" type="button" @click="clearNotices()">
            清空
          </button>
        </header>
        <ul v-if="notifications.length" class="os-notices__list">
          <li v-for="item in notifications" :key="item.id" class="os-notice">
            <span class="os-notice__icon" aria-hidden="true">{{ item.icon }}</span>
            <div class="os-notice__body">
              <p class="os-notice__title">{{ item.title }}</p>
              <p v-if="item.body" class="os-notice__text">{{ item.body }}</p>
              <p class="os-notice__time">{{ item.time }}</p>
            </div>
            <button class="os-notice__x" type="button" aria-label="关闭通知" @click="dismissNotice(item.id)">×</button>
          </li>
        </ul>
        <p v-else class="os-notices__empty">没有通知</p>
      </section>
    </div>

    <!-- 快速设置面板（GNOME Quick Settings / Ubuntu 风格） -->
    <div v-if="panel === 'system'" class="os-panel os-panel--system">
      <div class="os-qs__grid">
        <button class="os-qs__tile" :class="{ 'is-on': dnd }" type="button" @click="dnd = !dnd">
          <span class="os-qs__glyph" aria-hidden="true">{{ dnd ? "🔕" : "🔔" }}</span>
          <span class="os-qs__label">勿扰模式</span>
          <span class="os-qs__state">{{ dnd ? "开启" : "关闭" }}</span>
        </button>
        <button class="os-qs__tile" :class="{ 'is-on': autoLock }" type="button" @click="autoLock = !autoLock">
          <span class="os-qs__glyph" aria-hidden="true">🔒</span>
          <span class="os-qs__label">自动锁屏</span>
          <span class="os-qs__state">{{ autoLock ? "空闲 10 分钟" : "关闭" }}</span>
        </button>
        <button class="os-qs__tile" type="button" @click="cycleWallpaper()">
          <span class="os-qs__glyph" aria-hidden="true">🖼️</span>
          <span class="os-qs__label">更换壁纸</span>
          <span class="os-qs__state">{{ WALLPAPERS[wallpaperIndex]?.name }}</span>
        </button>
        <button
          class="os-qs__tile"
          :class="{ 'is-on': showIndicator }"
          type="button"
          @click="showIndicator = !showIndicator"
        >
          <span class="os-qs__glyph" aria-hidden="true">🧩</span>
          <span class="os-qs__label">运行指示</span>
          <span class="os-qs__state">{{ showIndicator ? "开启" : "关闭" }}</span>
        </button>
        <button class="os-qs__tile" type="button" @click="toggleFullscreen()">
          <span class="os-qs__glyph" aria-hidden="true">⛶</span>
          <span class="os-qs__label">全屏</span>
          <span class="os-qs__state">浏览器 Fullscreen</span>
        </button>
        <button class="os-qs__tile" type="button" @click="launchSetting()">
          <span class="os-qs__glyph" aria-hidden="true">⚙️</span>
          <span class="os-qs__label">设置</span>
          <span class="os-qs__state">外观 · Dock · 关于</span>
        </button>
      </div>

      <div class="os-qs__sliders">
        <label class="os-qs__slider">
          <span aria-hidden="true">☀</span>
          <input
            type="range"
            min="0"
            max="60"
            step="5"
            :value="dim"
            aria-label="壁纸亮度"
            @input="setDimFrom($event)"
          />
        </label>
        <label class="os-qs__slider">
          <span aria-hidden="true">🧩</span>
          <input
            type="range"
            min="34"
            max="56"
            step="2"
            :value="dockSize"
            aria-label="Dock 图标大小"
            @input="setDockSizeFrom($event)"
          />
        </label>
      </div>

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
        <button class="os-system__btn" type="button" @click="lockScreen()">锁定屏幕</button>
        <button class="os-system__btn" type="button" @click="launchSetting()">设置</button>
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
        <div v-if="openWindowList.length" class="os-overview__windows" aria-label="打开的窗口">
          <button
            v-for="win in openWindowList"
            :key="win.id"
            class="os-overview__win"
            :class="{ 'is-active': focusedWindow?.id === win.id }"
            type="button"
            @click="focusFromOverview(win)"
          >
            <span class="os-overview__win-bar" aria-hidden="true">
              <OsAppIcon :name="win.id" :size="14" aria-hidden="true" />
              <span class="os-overview__win-title">{{ win.title }}</span>
            </span>
            <span class="os-overview__win-body" :style="{ background: WALLPAPERS[wallpaperIndex]?.background ?? '' }">
              <span class="os-overview__win-kicker">{{ win.tiled ? `已贴靠：${win.tiled === "left" ? "左" : "右"}半屏` : win.maximized ? "已最大化" : "窗口" }}</span>
            </span>
          </button>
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

    <!-- 通知 toast（右上角，勿扰模式时隐藏） -->
    <div v-if="toasts.length" class="os-toasts" aria-live="polite">
      <div v-for="item in toasts" :key="item.id" class="os-toast">
        <span class="os-toast__icon" aria-hidden="true">{{ item.icon }}</span>
        <div class="os-toast__body">
          <p class="os-toast__title">{{ item.title }}</p>
          <p v-if="item.body" class="os-toast__text">{{ item.body }}</p>
        </div>
        <button class="os-toast__x" type="button" aria-label="关闭通知" @click="dismissNotice(item.id)">×</button>
      </div>
    </div>

    <!-- 右键菜单（桌面 / 图标 / Dock / 窗口标题栏） -->
    <div
      v-if="ctx.open"
      class="os-ctx"
      :style="{ left: `${ctx.x}px`, top: `${ctx.y}px` }"
      role="menu"
      @pointerdown.stop
      @contextmenu.prevent
    >
      <button
        v-for="item in ctx.items"
        :key="item.label"
        class="os-ctx__item"
        type="button"
        role="menuitem"
        @click="runCtx(item)"
      >
        {{ item.label }}
      </button>
    </div>

    <!-- 锁屏 -->
    <Transition name="os-lock">
      <DesktopLockScreenComp
        v-if="locked"
        :wallpaper="WALLPAPERS[wallpaperIndex]?.background ?? ''"
        :user="user"
        @unlock="unlockScreen()"
      />
    </Transition>
  </div>
</template>

<style scoped>
.os-root {
  /* Yaru 的强调色是 Ubuntu 橙（不是 GNOME 蓝） */
  --os-accent: #e95420;
  --os-accent-hover: #c7461a;
  --os-accent-soft: #fdeae1;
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
  transition: background 0.14s ease;
}

/* Ubuntu 桌面图标（desktop-icons-ng 风格）：悬停橙色描边底、文字带阴影 */
.os-desktop__icon:hover {
  background: rgba(255, 255, 255, 0.14);
  box-shadow: inset 0 0 0 1px rgba(233, 84, 32, 0.55);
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
  background: rgba(0, 0, 0, 0.9);
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  backdrop-filter: blur(12px);
}

.os-topbar__left {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.os-topbar__appname {
  max-width: 240px;
  overflow: hidden;
  padding-left: 2px;
  color: rgba(255, 255, 255, 0.92);
  font-size: 12.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.os-topbar__moon {
  display: inline-flex;
  align-items: center;
  padding: 0 4px;
  color: rgba(255, 255, 255, 0.86);
}

.os-topbar__moon svg {
  width: 13px;
  height: 13px;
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
  margin-left: auto;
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
  max-height: calc(100vh - 56px);
  overflow-y: auto;
  border-radius: 12px;
  background: #fafafb;
  box-shadow:
    0 18px 46px -12px rgba(0, 0, 0, 0.45),
    0 0 0 1px rgba(0, 0, 0, 0.08);
  color: #1f1f1f;
}

.os-panel--clock {
  left: 50%;
  width: 328px;
  padding: 16px;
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
  width: 344px;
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
  background: var(--os-accent, #e95420);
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

/* ---------- 壁纸亮度遮罩 ---------- */
.os-dim {
  position: absolute;
  inset: 0;
  pointer-events: none;
  transition: background 0.2s ease;
}

/* ---------- 顶栏：键盘布局 / 快速设置按钮 ---------- */
.os-topbar__layout {
  padding: 0 6px;
  color: rgba(255, 255, 255, 0.72);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.os-topbar__quick {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 22px;
  padding: 0 8px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: rgba(255, 255, 255, 0.9);
  cursor: pointer;
}

.os-topbar__quick:hover {
  background: rgba(255, 255, 255, 0.16);
}

/* ---------- 时钟面板：大时钟 + 月历 + 通知中心 ---------- */
.os-panel--clock .os-clock {
  text-align: center;
}

.os-cal {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid #e3e2e6;
}

.os-cal__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.os-cal__title {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
}

.os-cal__nav {
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #3d3846;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}

.os-cal__nav:hover {
  background: #e3e2e6;
}

.os-cal__grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 3px;
  margin-top: 10px;
}

.os-cal__weekday {
  color: #92919a;
  font-size: 11px;
  padding-bottom: 2px;
  text-align: center;
}

.os-cal__day {
  display: grid;
  place-items: center;
  height: 30px;
  border-radius: 8px;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}

.os-cal__day.is-blank {
  visibility: hidden;
}

.os-cal__day.is-today {
  background: var(--os-accent, #e95420);
  color: #fff;
  font-weight: 700;
}

.os-notices {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid #e3e2e6;
}

.os-notices__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.os-notices__title {
  margin: 0;
  color: #77767b;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
}

.os-notices__clear {
  border: 0;
  border-radius: 7px;
  padding: 3px 8px;
  background: transparent;
  color: var(--os-accent, #e95420);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.os-notices__clear:hover {
  background: var(--os-accent-soft, #fdeae1);
}

.os-notices__list {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.os-notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  background: #f2f1f3;
}

.os-notice__icon {
  font-size: 14px;
  line-height: 1.4;
}

.os-notice__body {
  flex: 1;
  min-width: 0;
}

.os-notice__title {
  margin: 0;
  font-size: 12.5px;
  font-weight: 700;
}

.os-notice__text {
  margin: 2px 0 0;
  overflow: hidden;
  color: #5e5c64;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.os-notice__time {
  margin: 2px 0 0;
  color: #92919a;
  font-size: 10.5px;
}

.os-notice__x {
  flex: none;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #77767b;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

.os-notice__x:hover {
  background: #dedde1;
  color: #1f1f1f;
}

.os-notices__empty {
  margin: 2px 0 4px;
  color: #92919a;
  font-size: 12px;
  text-align: center;
}

/* ---------- 快速设置（GNOME Quick Settings） ---------- */
.os-qs__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.os-qs__tile {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-areas:
    "glyph label"
    "state state";
  gap: 2px 8px;
  align-items: center;
  padding: 9px 10px;
  border: 0;
  border-radius: 11px;
  background: #edecf0;
  color: #1f1f1f;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s ease;
}

.os-qs__tile:hover {
  background: #e3e2e6;
}

.os-qs__tile.is-on {
  background: var(--os-accent, #e95420);
  color: #fff;
}

.os-qs__tile.is-on:hover {
  background: var(--os-accent-hover, #c7461a);
}

.os-qs__glyph {
  grid-area: glyph;
  font-size: 14px;
}

.os-qs__label {
  grid-area: label;
  overflow: hidden;
  font-size: 12.5px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.os-qs__state {
  grid-area: state;
  overflow: hidden;
  color: #77767b;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.os-qs__tile.is-on .os-qs__state {
  color: rgba(255, 255, 255, 0.86);
}

.os-qs__sliders {
  display: grid;
  gap: 6px;
  margin: 10px 0 4px;
}

.os-qs__slider {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 4px 10px;
  border-radius: 11px;
  background: #edecf0;
  color: #5e5c64;
  font-size: 13px;
}

.os-qs__slider input {
  flex: 1;
  accent-color: var(--os-accent, #e95420);
}

/* ---------- 通知 toast ---------- */
.os-toasts {
  position: absolute;
  top: 46px;
  right: 12px;
  z-index: 640;
  display: grid;
  gap: 8px;
  width: min(320px, calc(100vw - 24px));
}

.os-toast {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 11px 12px;
  border-radius: 13px;
  background: rgba(250, 250, 251, 0.96);
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.08),
    0 14px 34px -14px rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(14px);
  color: #1f1f1f;
  animation: os-toast-in 0.18s ease-out;
}

.os-toast__icon {
  font-size: 15px;
  line-height: 1.4;
}

.os-toast__body {
  flex: 1;
  min-width: 0;
}

.os-toast__title {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
}

.os-toast__text {
  margin: 2px 0 0;
  overflow: hidden;
  color: #5e5c64;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.os-toast__x {
  flex: none;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #77767b;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

.os-toast__x:hover {
  background: #e3e2e6;
  color: #1f1f1f;
}

@keyframes os-toast-in {
  from {
    opacity: 0;
    transform: translateY(-8px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

/* ---------- 右键菜单 ---------- */
.os-ctx {
  position: absolute;
  z-index: 900;
  min-width: 212px;
  padding: 6px;
  border-radius: 12px;
  background: rgba(250, 250, 251, 0.98);
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.1),
    0 16px 40px -12px rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(14px);
}

.os-ctx__item {
  display: block;
  width: 100%;
  padding: 7px 12px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #1f1f1f;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.os-ctx__item:hover {
  background: var(--os-accent, #e95420);
  color: #fff;
}

/* ---------- 锁屏过渡 ---------- */
.os-lock-enter-active,
.os-lock-leave-active {
  transition:
    opacity 0.24s ease,
    transform 0.24s ease;
}

.os-lock-enter-from,
.os-lock-leave-to {
  opacity: 0;
  transform: scale(1.03);
}

/* ---------- Dock 运行指示点 ---------- */
.os-dock__dot {
  position: absolute;
  bottom: -3px;
  left: 50%;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.18);
  transform: translateX(-50%);
}

.os-dock__item.is-focused {
  background: rgba(255, 255, 255, 0.2);
}

/* ---------- 概览：窗口缩略（GNOME 概览上方那排） ---------- */
.os-overview__windows {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  justify-content: center;
  width: min(880px, 92vw);
  margin-top: 22px;
  padding: 4px;
}

.os-overview__win {
  width: 176px;
  overflow: hidden;
  padding: 0;
  border: 0;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.1);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.14),
    0 14px 30px -14px rgba(0, 0, 0, 0.6);
  color: #fff;
  text-align: left;
  cursor: pointer;
  transition:
    transform 0.14s ease,
    box-shadow 0.14s ease;
}

.os-overview__win:hover {
  transform: translateY(-3px);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.24),
    0 18px 36px -14px rgba(0, 0, 0, 0.7);
}

.os-overview__win.is-active {
  box-shadow:
    0 0 0 2px var(--os-accent, #e95420),
    0 18px 36px -14px rgba(0, 0, 0, 0.7);
}

.os-overview__win-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 9px;
  background: rgba(24, 22, 30, 0.72);
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  font-size: 11.5px;
  font-weight: 600;
}

.os-overview__win-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.os-overview__win-body {
  display: flex;
  align-items: flex-end;
  height: 94px;
  padding: 8px;
  background-size: cover;
  background-position: center;
}

.os-overview__win-kicker {
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.5);
  color: rgba(255, 255, 255, 0.9);
  font-size: 10.5px;
}

/* 活动窗口的指示点是橙色长条（GNOME / Ubuntu 的活动态） */
.os-dock__dot.is-active {
  width: 14px;
  border-radius: 3px;
  background: var(--os-accent, #e95420);
  box-shadow: none;
}

.os-dock__item:hover .os-dock__glyph {
  transform: scale(1.1);
}

.os-dock__glyph {
  transition: transform 0.14s ease;
}
</style>