<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { withBase } from "vitepress";
import { useAuth } from "../auth/useAuth";

/**
 * Web 桌面（/，见 docs/index.md 的 desktop: true）：
 * 全屏壁纸 + 顶部菜单栏 + 桌面快捷方式 + 底部 Dock + 可拖拽/最大化的窗口。
 * 窗口内容用 iframe 加载站内页面（页内通过 window.self !== window.top 自动进入
 * os-embed 模式，隐藏站点导航/侧栏，只显示正文，见 theme/styles/os-embed.scss）。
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
  { id: "home", name: "欢迎", icon: "🪐", url: "/home", group: "system" },
  { id: "about", name: "关于本站", icon: "🏛️", url: "/about", group: "system" },
  { id: "author", name: "关于作者", icon: "👤", url: "/author", group: "system" },
  { id: "secret", name: "私密文档", icon: "🔒", url: "/secret", group: "system" },
  { id: "profile", name: "个人中心", icon: "🪪", url: "/profile", group: "system" },
  { id: "write", name: "写文章", icon: "✍️", url: "/write", group: "system" },
  { id: "donate", name: "欢迎打赏", icon: "☕", url: "/donate", group: "system" },
  { id: "privacy", name: "隐私政策", icon: "🛡️", url: "/privacy", group: "system" },
  { id: "disclaimer", name: "免责声明", icon: "⚠️", url: "/disclaimer", group: "system" },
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

const DESKTOP_APP_IDS = ["home", "articles", "cards", "secret", "moments", "projects", "write"];
const desktopApps = DESKTOP_APP_IDS.map((id) => APPS.find((app) => app.id === id)).filter(
  (app): app is OSApp => Boolean(app),
);

const WALLPAPERS = [
  {
    name: "星云",
    background:
      'url("https://static.lovetulin.cn/images/2026/11/09/20261029123245750-1793977869-hVG2-1794221372-1qpn.webp") center / cover no-repeat',
  },
  { name: "极光", background: "linear-gradient(140deg, #0f2027 0%, #203a43 46%, #2c5364 100%)" },
  { name: "暮色", background: "linear-gradient(140deg, #1f0a3d 0%, #3c2a70 48%, #6a4c93 100%)" },
  {
    name: "深空",
    background:
      "radial-gradient(1100px 700px at 78% 18%, #2b3a67 0%, #0d1220 62%), linear-gradient(140deg, #0a0f1a, #121a2b)",
  },
];

/** 菜单栏高度（窗口层的坐标原点在它下方）与 Dock 预留高度 */
const TOPBAR_H = 44;
const DOCK_RESERVE = 96;

interface OSWindow {
  id: string;
  title: string;
  icon: string;
  url: string;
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
const frameRefs = new Map<string, HTMLIFrameElement>();
const drag = reactive({ id: "", mode: "" as "" | "move" | "resize", startX: 0, startY: 0, fromX: 0, fromY: 0 });

const clockText = ref("");
const wallpaperIndex = ref(0);
const wallpaperStyle = computed(() => ({ background: WALLPAPERS[wallpaperIndex.value]!.background }));

const { user, ready, openLogin } = useAuth();

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const isExternal = (app: OSApp) => Boolean(app.external) && /^https?:/i.test(app.url);
const appSrc = (app: OSApp) => (isExternal(app) ? app.url : withBase(app.url));

function isRunning(appId: string): boolean {
  return windows.value.some((win) => win.id === appId);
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

  const w = isMobile.value ? workW.value : Math.min(1040, Math.max(560, Math.round(viewport.w * 0.74)));
  const h = isMobile.value
    ? workH.value
    : Math.min(760, Math.max(380, viewport.h - TOPBAR_H - DOCK_RESERVE - 20));
  const step = spawnIndex.value % 6;
  spawnIndex.value += 1;
  const x = isMobile.value
    ? 0
    : clamp(Math.round((viewport.w - w) / 2) + step * 26 - 64, 10, Math.max(10, viewport.w - w - 10));
  const y = isMobile.value
    ? 0
    : clamp(26 + step * 24, 6, Math.max(6, workH.value - h - 12));

  zTop.value += 1;
  windows.value.push({
    id: app.id,
    title: app.name,
    icon: app.icon,
    url: appSrc(app),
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
  const app = APPS.find((item) => item.id === id);
  if (app) openApp(app);
}

function closeWindow(win: OSWindow): void {
  windows.value = windows.value.filter((item) => item.id !== win.id);
  frameRefs.delete(win.id);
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
  win.h = Math.max(200, workH.value - 8);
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

function setFrameRef(id: string, el: unknown): void {
  if (el instanceof HTMLIFrameElement) frameRefs.set(id, el);
  else frameRefs.delete(id);
}

/** iframe 同源：把页面标题同步到窗口标题栏 */
function onFrameLoad(win: OSWindow): void {
  try {
    const raw = frameRefs.get(win.id)?.contentDocument?.title?.trim() ?? "";
    const title = raw.replace(/\s*[|｜]\s*Weno['’]s Blog\s*$/i, "").trim();
    if (title && !/^404\b/.test(title)) win.title = title;
  } catch {
    // 读不到就保持应用名
  }
}

function cycleWallpaper(): void {
  wallpaperIndex.value = (wallpaperIndex.value + 1) % WALLPAPERS.length;
}

function tick(): void {
  const now = new Date();
  clockText.value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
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
  clockTimer = setInterval(tick, 15_000);
});

onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer);
  window.removeEventListener("resize", syncViewport);
  window.removeEventListener("pointermove", onPointerMove);
  window.removeEventListener("pointerup", onPointerUp);
  window.removeEventListener("pointercancel", onPointerUp);
});
</script>

<template>
  <div class="os-root" data-pagefind-ignore>
    <div class="os-wallpaper" :style="wallpaperStyle" aria-hidden="true"></div>

    <header class="os-menubar">
      <div class="os-menubar__left">
        <button class="os-brand" type="button" title="打开欢迎页" @click="openById('home')">
          <span class="os-brand__glyph" aria-hidden="true">🪐</span>
          <span class="os-brand__name">Weno's OS</span>
        </button>
        <button class="os-menubar__btn" type="button" @click="openById('articles')">文章</button>
        <button class="os-menubar__btn" type="button" @click="openById('cards')">卡片</button>
        <button class="os-menubar__btn" type="button" @click="openById('secret')">私密</button>
      </div>
      <div class="os-menubar__right">
        <button class="os-menubar__btn" type="button" title="切换壁纸" @click="cycleWallpaper">壁纸</button>
        <a class="os-menubar__btn" :href="withBase('/articles')">经典视图 ↗</a>
        <span class="os-clock" aria-label="当前时间">{{ clockText }}</span>
        <template v-if="ready">
          <button v-if="!user" class="os-user os-user--guest" type="button" @click="openLogin()">
            登录
          </button>
          <button v-else class="os-user" type="button" :title="`个人中心：${user.nick}`" @click="openById('profile')">
            <img
              v-if="user.avatarUrl"
              class="os-user__avatar"
              :src="user.avatarUrl"
              alt=""
              referrerpolicy="no-referrer"
            />
            <span v-else class="os-user__avatar os-user__avatar--text" aria-hidden="true">
              {{ (user.nick || "?").slice(0, 1) }}
            </span>
            <span class="os-user__name">{{ user.nick }}</span>
          </button>
        </template>
      </div>
    </header>

    <div class="os-desktop" aria-label="桌面快捷方式">
      <button
        v-for="app in desktopApps"
        :key="app.id"
        class="os-icon"
        type="button"
        :title="`打开 ${app.name}`"
        @click="openApp(app)"
      >
        <span class="os-icon__glyph" aria-hidden="true">{{ app.icon }}</span>
        <span class="os-icon__label">{{ app.name }}</span>
      </button>
    </div>

    <div class="os-windows">
      <section
        v-for="win in windows"
        v-show="!win.minimized"
        :key="win.id"
        class="os-window"
        :class="{ 'is-max': win.maximized, 'is-dragging': drag.id === win.id }"
        :style="windowStyle(win)"
        @pointerdown="focusWindow(win)"
      >
        <header class="os-window__bar" @pointerdown="startDrag($event, win)" @dblclick="toggleMaximize(win)">
          <span class="os-window__icon" aria-hidden="true">{{ win.icon }}</span>
          <h2 class="os-window__title">{{ win.title }}</h2>
          <div class="os-window__controls">
            <button
              class="os-dot os-dot--min"
              type="button"
              title="最小化"
              aria-label="最小化"
              @pointerdown.stop
              @click.stop="minimizeWindow(win)"
            ></button>
            <button
              class="os-dot os-dot--max"
              type="button"
              :title="win.maximized ? '还原' : '最大化'"
              :aria-label="win.maximized ? '还原' : '最大化'"
              @pointerdown.stop
              @click.stop="toggleMaximize(win)"
            ></button>
            <button
              class="os-dot os-dot--close"
              type="button"
              title="关闭"
              aria-label="关闭"
              @pointerdown.stop
              @click.stop="closeWindow(win)"
            ></button>
          </div>
        </header>
        <div class="os-window__body">
          <iframe
            :ref="(el) => setFrameRef(win.id, el)"
            class="os-frame"
            :src="win.url"
            :title="win.title"
            loading="eager"
            @load="onFrameLoad(win)"
          ></iframe>
        </div>
        <span
          v-if="!isMobile && !win.maximized"
          class="os-resize"
          aria-hidden="true"
          @pointerdown="startResize($event, win)"
        ></span>
      </section>
    </div>

    <nav class="os-dock" aria-label="Dock">
      <template v-for="(app, index) in APPS" :key="app.id">
        <span v-if="index > 0 && APPS[index - 1]!.group !== app.group" class="os-dock__sep" aria-hidden="true"></span>
        <button
          class="os-dock__item"
          :class="{ 'is-running': isRunning(app.id) }"
          type="button"
          :title="app.name"
          :aria-label="app.name"
          @click="openApp(app)"
        >
          <span class="os-dock__glyph" aria-hidden="true">{{ app.icon }}</span>
          <span class="os-dock__tip">{{ app.name }}</span>
        </button>
      </template>
    </nav>
  </div>
</template>

<style scoped>
.os-root {
  position: fixed;
  inset: 0;
  z-index: 40;
  overflow: hidden;
  color: #fff;
  font-family: var(--vp-font-family-base, system-ui, sans-serif);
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
  background: radial-gradient(120% 90% at 50% 0%, rgba(10, 12, 20, 0.18), rgba(8, 10, 18, 0.62));
  content: "";
}

/* 顶部菜单栏 */
.os-menubar {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: 400;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: 44px;
  padding: 0 12px;
  background: rgba(20, 22, 30, 0.55);
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(20px) saturate(1.4);
}

.os-menubar__left,
.os-menubar__right {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.os-brand {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.os-brand:hover {
  background: rgba(255, 255, 255, 0.14);
}

.os-brand__glyph {
  font-size: 15px;
}

.os-menubar__btn {
  padding: 4px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: rgba(255, 255, 255, 0.84);
  font-size: 13px;
  text-decoration: none;
  cursor: pointer;
}

.os-menubar__btn:hover {
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
}

.os-clock {
  margin: 0 4px 0 8px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.9);
}

.os-user {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 160px;
  padding: 3px 10px 3px 4px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-size: 12px;
  cursor: pointer;
}

.os-user--guest {
  padding: 4px 12px;
}

.os-user:hover {
  background: rgba(255, 255, 255, 0.18);
}

.os-user__avatar {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  object-fit: cover;
}

.os-user__avatar--text {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.24);
  font-size: 11px;
  font-weight: 700;
}

.os-user__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 桌面快捷方式 */
.os-desktop {
  position: absolute;
  top: 56px;
  left: 14px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.os-icon {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 76px;
  padding: 8px 4px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: #fff;
  cursor: pointer;
}

.os-icon:hover {
  background: rgba(255, 255, 255, 0.16);
}

.os-icon__glyph {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.18);
  font-size: 24px;
  line-height: 1;
  backdrop-filter: blur(8px);
}

.os-icon__label {
  max-width: 100%;
  overflow: hidden;
  font-size: 12px;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.65);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 窗口层 */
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
  border-radius: 14px;
  background: var(--vp-c-bg, #fff);
  box-shadow:
    0 30px 70px -20px rgba(0, 0, 0, 0.55),
    0 0 0 1px rgba(0, 0, 0, 0.08);
  color: var(--vp-c-text-1, #1f2328);
  pointer-events: auto;
  animation: os-window-in 0.18s ease-out;
  transition: box-shadow 0.15s ease;
}

.os-window.is-dragging {
  box-shadow:
    0 40px 90px -20px rgba(0, 0, 0, 0.6),
    0 0 0 1px rgba(0, 0, 0, 0.12);
}

@keyframes os-window-in {
  from {
    opacity: 0;
    transform: scale(0.97) translateY(10px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

.os-window__bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 10px 0 14px;
  background: var(--vp-c-bg-soft, #f4f4f6);
  border-bottom: 1px solid var(--vp-c-divider, #e5e5ea);
  cursor: grab;
  touch-action: none;
}

.os-window.is-max .os-window__bar {
  cursor: default;
}

.os-window__icon {
  font-size: 14px;
  line-height: 1;
}

.os-window__title {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.os-window__controls {
  display: flex;
  gap: 7px;
}

.os-dot {
  width: 12px;
  height: 12px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  cursor: pointer;
  opacity: 0.9;
}

.os-dot:hover {
  opacity: 1;
  filter: brightness(1.1);
}

.os-dot--min {
  background: #f7c948;
}

.os-dot--max {
  background: #4cd964;
}

.os-dot--close {
  background: #ff5f57;
}

.os-window__body {
  position: relative;
  flex: 1;
  min-height: 0;
  background: var(--vp-c-bg, #fff);
}

.os-frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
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
  border-right: 2px solid var(--vp-c-text-3, #999);
  border-bottom: 2px solid var(--vp-c-text-3, #999);
  border-bottom-right-radius: 3px;
  content: "";
  opacity: 0.55;
}

/* Dock */
.os-dock {
  position: absolute;
  bottom: 14px;
  left: 50%;
  z-index: 500;
  display: flex;
  align-items: flex-end;
  gap: 4px;
  max-width: calc(100vw - 24px);
  padding: 8px 10px;
  overflow-x: auto;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 22px;
  background: rgba(24, 26, 34, 0.55);
  box-shadow: 0 20px 50px -18px rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(22px) saturate(1.5);
  scrollbar-width: none;
  transform: translateX(-50%);
}

.os-dock::-webkit-scrollbar {
  display: none;
}

.os-dock__sep {
  flex: none;
  align-self: center;
  width: 1px;
  height: 30px;
  margin: 0 4px;
  background: rgba(255, 255, 255, 0.18);
}

.os-dock__item {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.1);
  cursor: pointer;
  transition:
    transform 0.16s ease,
    background 0.16s ease;
}

.os-dock__item:hover {
  background: rgba(255, 255, 255, 0.22);
  transform: translateY(-6px) scale(1.12);
}

.os-dock__item:active {
  transform: translateY(-2px) scale(1.02);
}

.os-dock__glyph {
  font-size: 20px;
  line-height: 1;
}

.os-dock__item.is-running::after {
  position: absolute;
  bottom: -6px;
  left: 50%;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #fff;
  content: "";
  transform: translateX(-50%);
}

.os-dock__tip {
  position: absolute;
  bottom: calc(100% + 10px);
  left: 50%;
  padding: 3px 8px;
  border-radius: 6px;
  background: rgba(16, 18, 24, 0.92);
  color: #fff;
  font-size: 11px;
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

/* 桌面页禁用页面滚动（桌面自带全屏容器） */
:global(body:has(.os-root)) {
  overflow: hidden;
}

@media (max-width: 820px) {
  .os-brand__name,
  .os-menubar__left .os-menubar__btn,
  .os-user__name {
    display: none;
  }

  .os-desktop {
    top: 52px;
    right: 10px;
    left: 10px;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 2px;
  }

  .os-icon {
    width: 68px;
    padding: 6px 2px;
  }

  .os-icon__glyph {
    width: 40px;
    height: 40px;
    font-size: 21px;
  }

  .os-window {
    border-radius: 0;
  }

  .os-window__bar {
    height: 44px;
    cursor: default;
  }

  .os-dock {
    bottom: 8px;
    gap: 2px;
    padding: 6px 8px;
    border-radius: 18px;
  }

  .os-dock__item {
    width: 36px;
    height: 36px;
  }

  .os-dock__glyph {
    font-size: 18px;
  }

  .os-dock__tip {
    display: none;
  }
}
</style>
