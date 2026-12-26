<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";

/**
 * 设置（GNOME Control Center / Ubuntu 设置风格）
 * 外观（壁纸 + 亮度遮罩）、Dock（图标大小 / 运行指示）、快捷键一览、关于本机。
 * 所有设置项都即时生效并同步回桌面（通过 emit 通知 DesktopOS）。
 */

interface Wallpaper {
  name: string;
  background: string;
}

const props = defineProps<{
  wallpapers: Wallpaper[];
  wallpaperIndex: number;
  /** 壁纸暗度遮罩：0–60（%） */
  dim: number;
  /** Dock 图标尺寸：34–56 */
  dockSize: number;
  showIndicator: boolean;
}>();

const emit = defineEmits<{
  (e: "select-wallpaper", index: number): void;
  (e: "dim-change", value: number): void;
  (e: "dock-size-change", value: number): void;
  (e: "indicator-change", value: boolean): void;
  (e: "lock"): void;
}>();

type Section = "appearance" | "dock" | "shortcuts" | "about";

const NAV: Array<{ id: Section; label: string; glyph: string }> = [
  { id: "appearance", label: "外观", glyph: "🎨" },
  { id: "dock", label: "Dock", glyph: "🧩" },
  { id: "shortcuts", label: "快捷键", glyph: "⌨️" },
  { id: "about", label: "关于本机", glyph: "💻" },
];
const section = ref<Section>("appearance");

const SHORTCUTS: Array<{ keys: string; desc: string }> = [
  { keys: "Super", desc: "打开 / 关闭应用概览（活动）" },
  { keys: "Super + 1…9", desc: "启动或聚焦 Dock 上第 N 个应用" },
  { keys: "Super + ` / Tab", desc: "窗口切换器（按住循环，松手确认）" },
  { keys: "Super + H", desc: "最小化当前窗口" },
  { keys: "Super + ↑ / ↓", desc: "最大化 / 还原当前窗口" },
  { keys: "Super + ← / →", desc: "贴靠到屏幕左 / 右半屏" },
  { keys: "Super + W", desc: "关闭当前窗口" },
  { keys: "Super + D", desc: "显示桌面（最小化全部 / 恢复）" },
  { keys: "Super + L", desc: "锁屏" },
  { keys: "Alt + F4", desc: "关闭当前窗口" },
  { keys: "Ctrl + Alt + T", desc: "打开终端" },
  { keys: "Esc", desc: "关闭概览 / 面板 / 菜单 / 切换器" },
];

const hw = reactive({
  memory: "—",
  cores: "—",
  screen: "—",
  language: "—",
  timezone: "—",
  userAgent: "—",
});

onMounted(() => {
  const nav = navigator as Navigator & { deviceMemory?: number };
  hw.memory = nav.deviceMemory ? `${nav.deviceMemory} GB` : "—";
  hw.cores = nav.hardwareConcurrency ? `${nav.hardwareConcurrency} 核` : "—";
  hw.screen = `${window.screen.width} × ${window.screen.height}`;
  hw.language = navigator.language || "—";
  try {
    hw.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "—";
  } catch {
    hw.timezone = "—";
  }
  hw.userAgent = navigator.userAgent;
});

function emitDim(event: Event): void {
  const el = event.target as HTMLInputElement | null;
  if (el) emit("dim-change", Number(el.value));
}

function emitDockSize(event: Event): void {
  const el = event.target as HTMLInputElement | null;
  if (el) emit("dock-size-change", Number(el.value));
}

function emitIndicator(event: Event): void {
  const el = event.target as HTMLInputElement | null;
  if (el) emit("indicator-change", el.checked);
}

const ABOUT: Array<{ label: string; value: string }> = [
  { label: "系统", value: "Weno's OS 24.04 LTS" },
  { label: "桌面环境", value: "GNOME 47 风格 · Yaru（Web）" },
  { label: "主机名", value: "notes-atlas" },
  { label: "内核", value: "GNU/Linux 6.8.0-os x86_64" },
  { label: "窗口管理器", value: "Notes Atlas WM（自研状态机）" },
];
</script>

<template>
  <div class="st">
    <nav class="st__nav" aria-label="设置分类">
      <button
        v-for="item in NAV"
        :key="item.id"
        class="st__nav-item"
        :class="{ 'is-active': section === item.id }"
        type="button"
        @click="section = item.id"
      >
        <span class="st__nav-glyph" aria-hidden="true">{{ item.glyph }}</span>
        <span>{{ item.label }}</span>
      </button>
    </nav>

    <div class="st__main">
      <!-- 外观 -->
      <section v-if="section === 'appearance'" class="st__pane">
        <h2 class="st__title">外观</h2>

        <h3 class="st__sub">壁纸</h3>
        <div class="st__wallpapers">
          <button
            v-for="(item, index) in props.wallpapers"
            :key="item.name"
            class="st__wallpaper"
            :class="{ 'is-active': index === props.wallpaperIndex }"
            type="button"
            :title="item.name"
            @click="emit('select-wallpaper', index)"
          >
            <span class="st__wallpaper-thumb" :style="{ background: item.background }" aria-hidden="true"></span>
            <span class="st__wallpaper-name">{{ item.name }}</span>
          </button>
        </div>

        <h3 class="st__sub">壁纸亮度</h3>
        <label class="st__slider">
          <input
            type="range"
            min="0"
            max="60"
            step="5"
            :value="props.dim"
            @input="emitDim"
          />
          <span class="st__slider-value">{{ props.dim }}%</span>
        </label>

        <h3 class="st__sub">颜色模式</h3>
        <p class="st__note">浅色（Yaru / Adwaita）—— 与站点正文保持一致，深色模式留给站点主题自己切。</p>
      </section>

      <!-- Dock -->
      <section v-else-if="section === 'dock'" class="st__pane">
        <h2 class="st__title">Dock</h2>

        <h3 class="st__sub">图标大小</h3>
        <label class="st__slider">
          <input
            type="range"
            min="34"
            max="56"
            step="2"
            :value="props.dockSize"
            @input="emitDockSize"
          />
          <span class="st__slider-value">{{ props.dockSize }} px</span>
        </label>

        <h3 class="st__sub">运行指示</h3>
        <label class="st__switch">
          <input
            type="checkbox"
            :checked="props.showIndicator"
            @change="emitIndicator"
          />
          <span>Dock 图标下方显示「正在运行」小圆点</span>
        </label>

        <p class="st__note">Dock 位置固定为屏幕底部居中（Ubuntu Dock 的默认式样），点击已聚焦的应用会最小化它。</p>
      </section>

      <!-- 快捷键 -->
      <section v-else-if="section === 'shortcuts'" class="st__pane">
        <h2 class="st__title">键盘快捷键</h2>
        <ul class="st__keys">
          <li v-for="item in SHORTCUTS" :key="item.keys" class="st__key-row">
            <kbd class="st__kbd">{{ item.keys }}</kbd>
            <span>{{ item.desc }}</span>
          </li>
        </ul>
        <p class="st__note">浏览器会拦下 Alt+Tab / Super+Tab 等系统级组合键，所以窗口切换另外提供了 Super + `。</p>
      </section>

      <!-- 关于本机 -->
      <section v-else class="st__pane">
        <h2 class="st__title">关于本机</h2>
        <div class="st__hero">
          <span class="st__hero-logo" aria-hidden="true">W</span>
          <div>
            <p class="st__hero-name">Weno's OS 24.04 LTS</p>
            <p class="st__hero-sub">笔记、文章与项目，都装进这扇浏览器里</p>
          </div>
        </div>

        <dl class="st__props">
          <template v-for="row in ABOUT" :key="row.label">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </template>
          <dt>内存</dt>
          <dd>{{ hw.memory }}</dd>
          <dt>处理器</dt>
          <dd>{{ hw.cores }}</dd>
          <dt>屏幕</dt>
          <dd>{{ hw.screen }}</dd>
          <dt>语言 / 时区</dt>
          <dd>{{ hw.language }} · {{ hw.timezone }}</dd>
          <dt>浏览器</dt>
          <dd class="st__ua">{{ hw.userAgent }}</dd>
        </dl>

        <div class="st__actions">
          <button class="st__btn" type="button" @click="emit('lock')">锁定屏幕</button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.st {
  display: flex;
  height: 100%;
  background: #fff;
  color: #1f1f1f;
}

.st__nav {
  flex: none;
  width: 176px;
  padding: 12px 8px;
  overflow-y: auto;
  background: #f6f5f4;
  border-right: 1px solid #dcdbdf;
}

.st__nav-item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: #3d3846;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.st__nav-item:hover {
  background: #e8e7eb;
}

.st__nav-item.is-active {
  background: var(--os-accent, #e95420);
  color: #fff;
  font-weight: 600;
}

.st__nav-glyph {
  font-size: 14px;
}

.st__main {
  flex: 1;
  min-width: 0;
  padding: 20px 24px 28px;
  overflow-y: auto;
}

.st__pane {
  max-width: 620px;
}

.st__title {
  margin: 0 0 16px;
  font-size: 20px;
  font-weight: 800;
}

.st__sub {
  margin: 18px 0 8px;
  color: #77767b;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
}

.st__wallpapers {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  gap: 12px;
}

.st__wallpaper {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.st__wallpaper-thumb {
  height: 78px;
  border-radius: 10px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.12);
  transition: box-shadow 0.14s ease;
}

.st__wallpaper:hover .st__wallpaper-thumb {
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.18),
    0 8px 18px -8px rgba(0, 0, 0, 0.45);
}

.st__wallpaper.is-active .st__wallpaper-thumb {
  box-shadow:
    0 0 0 3px var(--os-accent, #e95420),
    0 8px 18px -8px rgba(0, 0, 0, 0.4);
}

.st__wallpaper-name {
  color: #3d3846;
  font-size: 12px;
  font-weight: 600;
}

.st__slider {
  display: flex;
  align-items: center;
  gap: 12px;
}

.st__slider input {
  flex: 1;
  accent-color: var(--os-accent, #e95420);
}

.st__slider-value {
  width: 58px;
  color: #3d3846;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.st__switch {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  cursor: pointer;
}

.st__switch input {
  width: 16px;
  height: 16px;
  accent-color: var(--os-accent, #e95420);
}

.st__note {
  margin: 14px 0 0;
  color: #77767b;
  font-size: 12.5px;
  line-height: 1.7;
}

.st__keys {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.st__key-row {
  display: grid;
  grid-template-columns: 168px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
  font-size: 13px;
}

.st__kbd {
  padding: 3px 8px;
  border: 1px solid #d6d5da;
  border-radius: 7px;
  background: #f6f5f4;
  box-shadow: inset 0 -1px 0 rgba(0, 0, 0, 0.08);
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  text-align: center;
}

.st__hero {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px;
  border-radius: 12px;
  background: linear-gradient(135deg, #2c001e 0%, #77216f 100%);
  color: #fff;
}

.st__hero-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.22);
  font-size: 24px;
  font-weight: 800;
}

.st__hero-name {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
}

.st__hero-sub {
  margin: 2px 0 0;
  color: rgba(255, 255, 255, 0.78);
  font-size: 12.5px;
}

.st__props {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 8px 18px;
  margin: 16px 0 0;
  font-size: 13px;
}

.st__props dt {
  color: #77767b;
}

.st__props dd {
  margin: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.st__ua {
  color: #77767b;
  font-size: 11.5px;
  font-weight: 500;
}

.st__actions {
  margin-top: 18px;
}

.st__btn {
  padding: 7px 16px;
  border: 1px solid #d6d5da;
  border-radius: 9px;
  background: #fff;
  color: #1f1f1f;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.st__btn:hover {
  background: #f3f2f4;
}

@media (max-width: 620px) {
  .st__nav {
    width: 62px;
    padding: 8px 6px;
  }

  .st__nav-item {
    justify-content: center;
    padding: 8px 4px;
  }

  .st__nav-item span:last-child {
    display: none;
  }

  .st__key-row {
    grid-template-columns: 128px minmax(0, 1fr);
  }
}
</style>
