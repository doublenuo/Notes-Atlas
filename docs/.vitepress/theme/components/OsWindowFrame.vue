<script setup lang="ts">
import { computed } from "vue";
import OsAppIcon from "./OsAppIcon.vue";
import type { WmWindow } from "../desktop/windowManager";
import type { WmResizeDir } from "../desktop/useWindowManager";

/**
 * 窗口外观（Ubuntu / Yaru · Adwaita 浅色）
 *
 * 只管「长什么样」和「点了哪儿」：几何与 z-index 来自窗口状态机，
 * 拖拽 / 缩放 / 聚焦 / 最小化 / 最大化 / 关闭全部 emit 给桌面处理。
 * 风格要点：12px 圆角 + 分层阴影、Yaru 浅色渐变 headerbar、标题居中加粗、
 * 右上角三个圆形窗口按钮（关闭 hover 变红）、失焦窗口整体降饱和、8 向缩放热区。
 */

const props = defineProps<{
  win: WmWindow;
  active: boolean;
  dragging?: boolean;
}>();

const emit = defineEmits<{
  (e: "focus"): void;
  (e: "close"): void;
  (e: "minimize"): void;
  (e: "maximize"): void;
  (e: "drag-start", event: PointerEvent): void;
  (e: "resize-start", event: PointerEvent, dir: WmResizeDir): void;
  (e: "menu", event: MouseEvent): void;
}>();

/** 8 向缩放手柄：四边 + 四角 */
const GRIPS: Array<{ dir: WmResizeDir; cursor: string }> = [
  { dir: "n", cursor: "ns-resize" },
  { dir: "s", cursor: "ns-resize" },
  { dir: "e", cursor: "ew-resize" },
  { dir: "w", cursor: "ew-resize" },
  { dir: "ne", cursor: "nesw-resize" },
  { dir: "sw", cursor: "nesw-resize" },
  { dir: "nw", cursor: "nwse-resize" },
  { dir: "se", cursor: "nwse-resize" },
];

const frameStyle = computed(() => ({
  left: `${props.win.x}px`,
  top: `${props.win.y}px`,
  width: `${props.win.w}px`,
  height: `${props.win.h}px`,
  zIndex: props.win.z,
}));

/** 最大化 / 贴靠的窗口不允许拖边缩放（与 GNOME 一致） */
const resizable = computed(() => !props.win.maximized && !props.win.tiled);

function onBarPointerDown(event: PointerEvent): void {
  // 指针捕获挂在标题栏上：拖动中指针移出窗口也继续收到 pointermove
  (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
  emit("drag-start", event);
}

function onGripPointerDown(event: PointerEvent, dir: WmResizeDir): void {
  (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
  emit("resize-start", event, dir);
}
</script>

<template>
  <section
    class="os-window"
    :class="{
      'is-active': active,
      'is-max': win.maximized,
      'is-tiled': Boolean(win.tiled),
      'is-dragging': dragging,
    }"
    :style="frameStyle"
    :aria-label="win.title"
    @pointerdown="emit('focus')"
  >
    <header
      class="os-window__bar"
      @pointerdown="onBarPointerDown"
      @dblclick="emit('maximize')"
      @contextmenu.prevent.stop="emit('menu', $event)"
    >
      <span class="os-window__slot" aria-hidden="true"></span>
      <h2 class="os-window__title">
        <OsAppIcon class="os-window__icon" :name="win.id" :size="17" aria-hidden="true" />
        <span class="os-window__label">{{ win.title }}</span>
      </h2>
      <div class="os-window__controls">
        <button
          class="os-win-btn"
          type="button"
          title="最小化"
          aria-label="最小化"
          @pointerdown.stop
          @click.stop="emit('minimize')"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" /></svg>
        </button>
        <button
          class="os-win-btn"
          type="button"
          :title="win.maximized ? '还原' : '最大化'"
          :aria-label="win.maximized ? '还原' : '最大化'"
          @pointerdown.stop
          @click.stop="emit('maximize')"
        >
          <svg v-if="!win.maximized" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="3.6" y="3.6" width="8.8" height="8.8" rx="1.6" />
          </svg>
          <svg v-else viewBox="0 0 16 16" aria-hidden="true">
            <rect x="3" y="5.6" width="7.4" height="7.4" rx="1.5" />
            <path d="M5.8 5.6V4.7A1.7 1.7 0 0 1 7.5 3h3.2A1.7 1.7 0 0 1 12.4 4.7v3.2a1.7 1.7 0 0 1-1.7 1.7h-.9" />
          </svg>
        </button>
        <button
          class="os-win-btn os-win-btn--close"
          type="button"
          title="关闭"
          aria-label="关闭"
          @pointerdown.stop
          @click.stop="emit('close')"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 4.4l7.2 7.2M11.6 4.4l-7.2 7.2" /></svg>
        </button>
      </div>
    </header>

    <div class="os-window__body">
      <slot />
    </div>

    <template v-if="resizable">
      <span
        v-for="grip in GRIPS"
        :key="grip.dir"
        class="os-window__grip"
        :class="`os-window__grip--${grip.dir}`"
        :style="{ cursor: grip.cursor }"
        aria-hidden="true"
        @pointerdown.stop="onGripPointerDown($event, grip.dir)"
      ></span>
    </template>
  </section>
</template>

<style scoped>
/* ---------- 窗口框（Yaru 浅色） ---------- */
.os-window {
  position: absolute;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  /* 父层 .os-windows 是 pointer-events: none（桌面空白处要能被点到），
     窗口这一层必须显式打开，否则整扇窗口点不动、拖不动 */
  pointer-events: auto;
  border-radius: 12px;
  background: #fff;
  color: #1f1f1f;
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.1),
    0 6px 14px rgba(0, 0, 0, 0.16),
    0 30px 60px -22px rgba(0, 0, 0, 0.6);
  transition:
    box-shadow 0.16s ease,
    border-radius 0.16s ease;
  animation: os-window-in 0.16s cubic-bezier(0.2, 0.8, 0.3, 1);
}

.os-window.is-tiled {
  border-radius: 10px;
}

.os-window.is-max {
  border-radius: 0;
}

.os-window.is-dragging {
  transition: none;
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.12),
    0 10px 20px rgba(0, 0, 0, 0.2),
    0 40px 80px -22px rgba(0, 0, 0, 0.62);
}

/* 失焦窗口：阴影收紧、标题栏与标题降饱和（Adwaita 的 backdrop 状态） */
.os-window:not(.is-active) {
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.06),
    0 4px 10px rgba(0, 0, 0, 0.12),
    0 16px 34px -20px rgba(0, 0, 0, 0.34);
}

.os-window:not(.is-active) .os-window__bar {
  background: linear-gradient(180deg, #f7f6f8 0%, #efedf0 100%);
}

.os-window:not(.is-active) .os-window__title,
.os-window:not(.is-active) .os-win-btn {
  color: #93919a;
}

@keyframes os-window-in {
  from {
    opacity: 0;
    transform: scale(0.985) translateY(8px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

/* ---------- headerbar ---------- */
.os-window__bar {
  display: grid;
  flex: none;
  grid-template-columns: 84px minmax(0, 1fr) 84px;
  align-items: center;
  height: 46px;
  padding: 0 8px;
  background: linear-gradient(180deg, #ffffff 0%, #f3f2f4 100%);
  border-bottom: 1px solid #d8d7dc;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.85);
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.os-window__bar:active {
  cursor: grabbing;
}

.os-window.is-max .os-window__bar,
.os-window.is-tiled .os-window__bar {
  cursor: default;
}

.os-window__slot {
  height: 100%;
}

.os-window__title {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 0;
  margin: 0;
  color: #1f1f1f;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: 0.01em;
}

.os-window__label {
  overflow: hidden;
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
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.07);
  color: #3d3846;
  cursor: pointer;
  transition:
    background 0.12s ease,
    color 0.12s ease;
}

.os-window:not(.is-active) .os-win-btn {
  background: rgba(0, 0, 0, 0.04);
}

.os-win-btn svg {
  width: 12.5px;
  height: 12.5px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.75;
}

.os-win-btn:hover {
  background: rgba(0, 0, 0, 0.14);
  color: #1f1f1f;
}

.os-win-btn:focus-visible {
  outline: 2px solid #3584e4;
  outline-offset: 1px;
}

.os-win-btn--close:hover {
  background: #e01b24;
  color: #fff;
}

/* ---------- 窗口内容 ---------- */
.os-window__body {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  background: #fff;
  /* 窗口里没有站点顶栏：归零后页面组件里的 sticky（写文章顶栏、卡片目录）会贴窗口顶部 */
  --vp-nav-height: 0px;
}

/* ---------- 8 向缩放手柄 ---------- */
.os-window__grip {
  position: absolute;
  z-index: 3;
  touch-action: none;
}

.os-window__grip--n {
  top: 0;
  right: 10px;
  left: 10px;
  height: 6px;
}

.os-window__grip--s {
  right: 10px;
  bottom: 0;
  left: 10px;
  height: 6px;
}

.os-window__grip--e {
  top: 10px;
  right: 0;
  bottom: 10px;
  width: 6px;
}

.os-window__grip--w {
  top: 10px;
  bottom: 10px;
  left: 0;
  width: 6px;
}

.os-window__grip--ne,
.os-window__grip--nw,
.os-window__grip--se,
.os-window__grip--sw {
  width: 14px;
  height: 14px;
}

.os-window__grip--ne {
  top: 0;
  right: 0;
}

.os-window__grip--nw {
  top: 0;
  left: 0;
}

.os-window__grip--se {
  right: 0;
  bottom: 0;
}

.os-window__grip--sw {
  bottom: 0;
  left: 0;
}

@media (max-width: 820px) {
  .os-window {
    border-radius: 0;
  }

  .os-window__grip {
    display: none;
  }
}
</style>
