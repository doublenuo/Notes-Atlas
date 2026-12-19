import { computed, ref } from "vue";

/**
 * 窗口管理器 · 纯状态机（参考 wmkit 的三层拆分：状态机 / DOM 控制器 / 视图）
 *
 * 这一层不碰 DOM：只管窗口几何、层叠、聚焦历史、最大化与 Ubuntu 式的左右半屏贴靠（tiling）
 * 以及「不把窗口拖丢」的边界约束。Vue 的 ref/computed 只是响应式容器，可以在 Node 里直接测。
 * DOM 交互（指针拖拽、8 向缩放、贴靠预览、切换器）在 useWindowManager.ts。
 *
 * 坐标系：原点在顶部面板下沿（窗口层 .os-windows 的 0,0），单位 px。
 */

export interface WmRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Ubuntu / GNOME 的贴靠方向 */
export type WmSnapSide = "top" | "left" | "right";
export type WmTileSide = "left" | "right";

export interface WmWindow extends WmRect {
  id: string;
  title: string;
  icon: string;
  /** 阅读器窗口携带的文章路径（relPath）；终端窗口携带要切过去的目录（cwd） */
  payload?: { relPath?: string; cwd?: string };
  z: number;
  minimized: boolean;
  maximized: boolean;
  /** 已贴靠方向；空串表示自由浮动 */
  tiled: "" | WmTileSide;
  /** 最大化 / 贴靠前的几何，用于还原 */
  restore: WmRect | null;
}

export interface WmBounds {
  /** 视口宽 */
  w: number;
  /** 视口高 */
  h: number;
  /** 顶部面板高度（窗口层上方的固定占用） */
  topbar: number;
}

export interface WmOpenInit {
  id: string;
  title: string;
  icon: string;
  payload?: { relPath?: string; cwd?: string };
  w?: number;
  h?: number;
  x?: number;
  y?: number;
}

/** 窗口最小尺寸 */
export const WM_MIN_W = 360;
export const WM_MIN_H = 240;
/** 拖拽时至少留在屏幕内的标题栏宽度 / 高度（GNOME 也是这个手感：不会把窗口拖丢） */
export const WM_EDGE_X = 140;
export const WM_EDGE_Y = 52;
/** 新窗口相对居中位置的阶梯偏移 */
const SPAWN_STEP = 26;
/** 窗口与工作区边缘的最小留白 */
const WORK_GAP = 10;

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

export function createWindowManager() {
  const windows = ref<WmWindow[]>([]);
  const bounds = ref<WmBounds>({ w: 1280, h: 800, topbar: 32 });
  const zTop = ref(100);
  const activeId = ref("");
  /** 聚焦历史：最近聚焦在前（GNOME 的 Alt+Tab / 窗口切换器顺序） */
  const history = ref<string[]>([]);
  let spawnCount = 0;

  /** 工作区（顶栏以下、屏幕上可见的区域） */
  const work = computed(() => ({
    w: Math.max(320, bounds.value.w),
    h: Math.max(WM_MIN_H, bounds.value.h - bounds.value.topbar),
  }));

  const find = (id: string): WmWindow | undefined => windows.value.find((win) => win.id === id);
  const isOpen = (id: string): boolean => windows.value.some((win) => win.id === id);
  const openWindows = (): WmWindow[] => windows.value.filter((win) => !win.minimized);

  /** 当前活动窗口：显式聚焦的那个，否则 z 最大者 */
  const active = computed<WmWindow | null>(() => {
    const focused = find(activeId.value);
    if (focused && !focused.minimized) return focused;
    const open = openWindows();
    if (!open.length) return null;
    return open.reduce((top, win) => (win.z > top.z ? win : top), open[0]!);
  });

  /** 窗口切换顺序：聚焦历史里的（未最小化的）窗口在前，其余按打开顺序补在后面 */
  function cycleOrder(): WmWindow[] {
    const order: WmWindow[] = [];
    for (const id of history.value) {
      const win = find(id);
      if (win && !win.minimized) order.push(win);
    }
    for (const win of openWindows()) if (!order.includes(win)) order.push(win);
    return order;
  }

  function remember(id: string): void {
    history.value = [id, ...history.value.filter((item) => item !== id)].slice(0, 32);
  }

  function focus(id: string): void {
    const win = find(id);
    if (!win) return;
    if (win.minimized) win.minimized = false;
    zTop.value += 1;
    win.z = zTop.value;
    activeId.value = id;
    remember(id);
  }

  function minimize(id: string): void {
    const win = find(id);
    if (!win) return;
    win.minimized = true;
    if (activeId.value === id) {
      const next = openWindows().sort((a, b) => b.z - a.z)[0];
      activeId.value = next?.id ?? "";
    }
  }

  function close(id: string): void {
    windows.value = windows.value.filter((win) => win.id !== id);
    history.value = history.value.filter((item) => item !== id);
    if (activeId.value === id) {
      const next = openWindows().sort((a, b) => b.z - a.z)[0];
      activeId.value = next?.id ?? "";
    }
  }

  /** 把窗口几何夹回可见范围（保证标题栏抓得到） */
  function clampInto(win: WmWindow): void {
    const { w: workW, h: workH } = work.value;
    win.w = clamp(win.w, WM_MIN_W, workW);
    win.h = clamp(win.h, WM_MIN_H, workH);
    win.x = clamp(win.x, -win.w + WM_EDGE_X, Math.max(-win.w + WM_EDGE_X, workW - WM_EDGE_X));
    win.y = clamp(win.y, 0, Math.max(0, workH - WM_EDGE_Y));
  }

  /** 贴靠 / 最大化目标矩形 */
  function snapRect(side: WmSnapSide): WmRect {
    const { w: workW, h: workH } = work.value;
    if (side === "top") return { x: 0, y: 0, w: workW, h: workH };
    const half = Math.round(workW / 2);
    if (side === "left") return { x: 0, y: 0, w: half, h: workH };
    return { x: half, y: 0, w: workW - half, h: workH };
  }

  function applySnap(win: WmWindow, side: WmSnapSide): void {
    const rect = snapRect(side);
    win.x = rect.x;
    win.y = rect.y;
    win.w = rect.w;
    win.h = rect.h;
  }

  /** 进入最大化 / 贴靠之前记下当前几何（自由浮动时才记） */
  function rememberGeometry(win: WmWindow): void {
    if (!win.maximized && !win.tiled) win.restore = { x: win.x, y: win.y, w: win.w, h: win.h };
  }

  function spawnRect(w: number, h: number): WmRect {
    const { w: workW, h: workH } = work.value;
    const step = spawnCount % 6;
    spawnCount += 1;
    const width = clamp(w, WM_MIN_W, workW);
    const height = clamp(h, WM_MIN_H, workH);
    return {
      x: clamp(
        Math.round((workW - width) / 2) + step * SPAWN_STEP - 52,
        WORK_GAP,
        Math.max(WORK_GAP, workW - width - WORK_GAP),
      ),
      y: clamp(18 + step * (SPAWN_STEP - 4), WORK_GAP, Math.max(WORK_GAP, workH - height - WORK_GAP)),
      w: width,
      h: height,
    };
  }

  function open(init: WmOpenInit): WmWindow {
    const existing = find(init.id);
    if (existing) {
      focus(init.id);
      return existing;
    }
    const width = clamp(init.w ?? 720, WM_MIN_W, work.value.w);
    const height = clamp(init.h ?? 520, WM_MIN_H, work.value.h);
    const rect = spawnRect(width, height);
    zTop.value += 1;
    const win: WmWindow = {
      id: init.id,
      title: init.title,
      icon: init.icon,
      payload: init.payload,
      x: init.x ?? rect.x,
      y: init.y ?? rect.y,
      w: width,
      h: height,
      z: zTop.value,
      minimized: false,
      maximized: false,
      tiled: "",
      restore: null,
    };
    windows.value.push(win);
    activeId.value = win.id;
    remember(win.id);
    return win;
  }

  function maximize(id: string): void {
    const win = find(id);
    if (!win) return;
    rememberGeometry(win);
    win.tiled = "";
    win.maximized = true;
    applySnap(win, "top");
  }

  /** 还原（从最大化或贴靠回到之前的自由几何） */
  function restoreDown(id: string): void {
    const win = find(id);
    if (!win) return;
    const prev = win.restore;
    win.maximized = false;
    win.tiled = "";
    win.restore = null;
    if (prev) {
      win.x = prev.x;
      win.y = prev.y;
      win.w = prev.w;
      win.h = prev.h;
    }
    clampInto(win);
  }

  function toggleMaximize(id: string): void {
    const win = find(id);
    if (!win) return;
    if (win.maximized) restoreDown(id);
    else maximize(id);
  }

  /** Ubuntu 半屏贴靠：同侧再贴一次则还原 */
  function tile(id: string, side: WmTileSide): void {
    const win = find(id);
    if (!win) return;
    if (win.tiled === side && !win.maximized) {
      restoreDown(id);
      return;
    }
    rememberGeometry(win);
    win.maximized = false;
    win.tiled = side;
    applySnap(win, side);
  }

  /**
   * 解除最大化 / 贴靠并回到自由几何，返回恢复后的矩形。
   * 拖动一个最大化或贴靠的窗口时先调它（GNOME 行为：窗口跟手走动）。
   */
  function detach(id: string): WmRect | null {
    const win = find(id);
    if (!win) return null;
    if (!win.maximized && !win.tiled) return null;
    const prev = win.restore;
    win.maximized = false;
    win.tiled = "";
    win.restore = null;
    if (prev) {
      win.w = prev.w;
      win.h = prev.h;
    }
    win.w = clamp(win.w, WM_MIN_W, work.value.w);
    win.h = clamp(win.h, WM_MIN_H, work.value.h);
    return { x: win.x, y: win.y, w: win.w, h: win.h };
  }

  function moveTo(id: string, x: number, y: number): void {
    const win = find(id);
    if (!win || win.maximized || win.tiled) return;
    win.x = x;
    win.y = y;
    clampInto(win);
  }

  function resizeTo(id: string, rect: WmRect): void {
    const win = find(id);
    if (!win || win.maximized || win.tiled) return;
    const { w: workW, h: workH } = work.value;
    win.x = Math.max(0, rect.x);
    win.y = Math.max(0, rect.y);
    win.w = clamp(rect.w, WM_MIN_W, Math.max(WM_MIN_W, workW - win.x));
    win.h = clamp(rect.h, WM_MIN_H, Math.max(WM_MIN_H, workH - win.y));
  }

  function setTitle(id: string, title: string): void {
    const win = find(id);
    if (win) win.title = title;
  }

  function setPayload(id: string, payload: WmWindow["payload"]): void {
    const win = find(id);
    if (win) win.payload = payload;
  }

  /** 视口变化：最大化 / 贴靠窗口跟着重排，浮动窗口夹回屏幕内 */
  function setBounds(next: WmBounds): void {
    bounds.value = { ...next };
    for (const win of windows.value) {
      if (win.maximized) applySnap(win, "top");
      else if (win.tiled) applySnap(win, win.tiled);
      else clampInto(win);
    }
  }

  /** 把打开的窗口依次错开（GNOME 的「平铺 / 层叠」里最简单的一档） */
  function cascade(): void {
    let index = 0;
    for (const win of openWindows().sort((a, b) => a.z - b.z)) {
      const rect = spawnRect(win.w, win.h);
      win.x = clamp(rect.x + index * 8, WORK_GAP, Math.max(WORK_GAP, work.value.w - WM_EDGE_X));
      win.y = clamp(rect.y + index * 8, WORK_GAP, Math.max(WORK_GAP, work.value.h - WM_EDGE_Y));
      index += 1;
    }
  }

  return {
    windows,
    bounds,
    work,
    zTop,
    activeId,
    history,
    active,
    find,
    isOpen,
    openWindows,
    cycleOrder,
    focus,
    minimize,
    close,
    open,
    maximize,
    restoreDown,
    toggleMaximize,
    tile,
    detach,
    moveTo,
    resizeTo,
    snapRect,
    clampInto,
    setTitle,
    setPayload,
    setBounds,
    cascade,
  };
}

export type WindowManager = ReturnType<typeof createWindowManager>;
