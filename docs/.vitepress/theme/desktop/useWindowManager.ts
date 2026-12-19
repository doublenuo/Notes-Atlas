import { computed, reactive, ref } from "vue";
import {
  createWindowManager,
  type WmRect,
  type WmSnapSide,
  type WmTileSide,
  type WmWindow,
} from "./windowManager";

/**
 * 窗口管理器 · DOM 控制器（对应 wmkit 的 attachDesktop 层）
 *
 * 指针拖拽、8 向缩放、拖到屏幕边缘的 Ubuntu 式贴靠预览（顶部最大化 / 左右半屏）、
 * 以及 Alt+Tab 风格的窗口切换器状态。窗口几何与层叠全部交给 windowManager.ts 的状态机，
 * 这一层只把 DOM 事件翻译成状态机调用。
 */

/** 顶部面板高度（窗口层坐标原点在它下方） */
export const TOPBAR_H = 32;

export type WmResizeDir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** 贴到屏幕边缘的判定范围（px） */
const SNAP_EDGE = 8;
const SWITCHER_TIMEOUT = 2500;

export function useDesktopWindows() {
  const wm = createWindowManager();

  const viewport = reactive({ w: 1280, h: 800 });
  const isMobile = computed(() => viewport.w <= 820);
  const workW = computed(() => wm.work.value.w);
  const workH = computed(() => wm.work.value.h);

  const drag = reactive({
    id: "",
    mode: "" as "" | "move" | "resize",
    dir: "se" as WmResizeDir,
    startX: 0,
    startY: 0,
    from: { x: 0, y: 0, w: 0, h: 0 } as WmRect,
  });

  /** 拖动时的贴靠预览：top（最大化）/ left、right（半屏） */
  const snap = ref<"" | WmSnapSide>("");
  const snapRect = computed<WmRect | null>(() => (snap.value ? wm.snapRect(snap.value) : null));

  /** 窗口切换器（Super/Alt + ` 或 Tab）：按住高亮、松手切换 */
  const switcher = reactive({ open: false, index: 0 });
  const switcherList = computed<WmWindow[]>(() => wm.cycleOrder());
  let switcherTimer: ReturnType<typeof setTimeout> | undefined;

  function cycleSwitcher(): void {
    const list = switcherList.value;
    if (list.length < 2) return;
    if (!switcher.open) {
      switcher.open = true;
      switcher.index = 1 % list.length;
    } else {
      switcher.index = (switcher.index + 1) % list.length;
    }
    if (switcherTimer) clearTimeout(switcherTimer);
    switcherTimer = setTimeout(commitSwitcher, SWITCHER_TIMEOUT);
  }

  function commitSwitcher(): void {
    if (switcherTimer) {
      clearTimeout(switcherTimer);
      switcherTimer = undefined;
    }
    if (!switcher.open) return;
    const win = switcherList.value[switcher.index];
    switcher.open = false;
    switcher.index = 0;
    if (win) wm.focus(win.id);
  }

  function cancelSwitcher(): void {
    if (switcherTimer) {
      clearTimeout(switcherTimer);
      switcherTimer = undefined;
    }
    switcher.open = false;
    switcher.index = 0;
  }

  function setViewport(w: number, h: number): void {
    viewport.w = Math.max(320, w);
    viewport.h = Math.max(320, h);
    wm.setBounds({ w: viewport.w, h: viewport.h, topbar: TOPBAR_H });
  }

  /** 指针贴到屏幕哪条边（拖动中判定） */
  function detectSnap(event: PointerEvent): "" | WmSnapSide {
    if (isMobile.value) return "";
    if (event.clientY <= TOPBAR_H + 4) return "top";
    if (event.clientX <= SNAP_EDGE) return "left";
    if (event.clientX >= viewport.w - SNAP_EDGE) return "right";
    return "";
  }

  function startDrag(event: PointerEvent, win: WmWindow): void {
    if (isMobile.value || event.button !== 0) return;
    wm.focus(win.id);
    // 拖动最大化 / 贴靠的窗口：先解除，再让标题栏跟着光标走（GNOME 行为）
    const detached = wm.detach(win.id);
    if (detached) {
      wm.moveTo(
        win.id,
        Math.round(event.clientX - win.w * 0.5),
        Math.round(event.clientY - TOPBAR_H - 22),
      );
    }
    drag.id = win.id;
    drag.mode = "move";
    drag.startX = event.clientX;
    drag.startY = event.clientY;
    drag.from = { x: win.x, y: win.y, w: win.w, h: win.h };
    snap.value = "";
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  function startResize(event: PointerEvent, win: WmWindow, dir: WmResizeDir): void {
    if (isMobile.value || event.button !== 0 || win.maximized || win.tiled) return;
    wm.focus(win.id);
    drag.id = win.id;
    drag.mode = "resize";
    drag.dir = dir;
    drag.startX = event.clientX;
    drag.startY = event.clientY;
    drag.from = { x: win.x, y: win.y, w: win.w, h: win.h };
    snap.value = "";
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: PointerEvent): void {
    if (!drag.id) return;
    const win = wm.find(drag.id);
    if (!win) {
      endDrag();
      return;
    }
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (drag.mode === "move") {
      wm.moveTo(win.id, drag.from.x + dx, drag.from.y + dy);
      snap.value = detectSnap(event);
      return;
    }
    const next: WmRect = { ...drag.from };
    if (drag.dir.includes("e")) next.w = drag.from.w + dx;
    if (drag.dir.includes("s")) next.h = drag.from.h + dy;
    if (drag.dir.includes("w")) {
      next.w = drag.from.w - dx;
      next.x = drag.from.x + (drag.from.w - next.w);
    }
    if (drag.dir.includes("n")) {
      next.h = drag.from.h - dy;
      next.y = drag.from.y + (drag.from.h - next.h);
    }
    wm.resizeTo(win.id, next);
  }

  function endDrag(): void {
    drag.id = "";
    drag.mode = "";
    snap.value = "";
  }

  function onPointerUp(): void {
    const side = snap.value;
    const id = drag.id;
    endDrag();
    if (!id || !side) return;
    // 松手落位：贴顶 = 最大化，贴左右 = 半屏贴靠（Ubuntu 的窗口平铺）
    if (side === "top") wm.maximize(id);
    else wm.tile(id, side as WmTileSide);
  }

  /** 挂上 window 级指针 / 视口事件，返回解绑函数 */
  function attach(): () => void {
    const onResize = (): void => setViewport(window.innerWidth, window.innerHeight);
    onResize();
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", endDrag);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", endDrag);
    };
  }

  return {
    wm,
    viewport,
    isMobile,
    workW,
    workH,
    drag,
    snap,
    snapRect,
    switcher,
    switcherList,
    cycleSwitcher,
    commitSwitcher,
    cancelSwitcher,
    setViewport,
    startDrag,
    startResize,
    onPointerMove,
    onPointerUp,
    endDrag,
    attach,
  };
}
