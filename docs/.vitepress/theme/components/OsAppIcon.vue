<script setup lang="ts">
import { computed } from "vue";

/**
 * Yaru / Adwaita 风格的应用图标：圆角方块底色 + 白色字形（内联 SVG，不再用 emoji）。
 * 每个应用一套配色与符号，Dock / 桌面快捷方式 / 应用概览 / 窗口标题栏共用。
 */
const props = withDefaults(defineProps<{ name: string; size?: number; mono?: boolean }>(), {
  size: 44,
  mono: false,
});

interface IconSpec {
  bg: string;
  body: string;
}

const ICONS: Record<string, IconSpec> = {
  articles: {
    bg: "#3584e4",
    body: `
      <rect x="15" y="11" width="18" height="26" rx="2.6" fill="#fff"/>
      <rect x="18.5" y="16.5" width="11" height="2.2" rx="1.1" fill="#3584e4"/>
      <rect x="18.5" y="21.5" width="11" height="2.2" rx="1.1" fill="#3584e4"/>
      <rect x="18.5" y="26.5" width="7" height="2.2" rx="1.1" fill="#3584e4"/>`,
  },
  cards: {
    bg: "#9141ac",
    body: `
      <rect x="12" y="15" width="22" height="19" rx="3.2" fill="#fff" opacity=".55"/>
      <rect x="15" y="13" width="22" height="19" rx="3.2" fill="#fff"/>
      <rect x="19" y="18" width="14" height="2.3" rx="1.1" fill="#9141ac"/>
      <rect x="19" y="23" width="9" height="2.3" rx="1.1" fill="#9141ac"/>`,
  },
  materials: {
    bg: "#2190a4",
    body: `
      <circle cx="19" cy="19" r="4.2" fill="#fff"/>
      <path d="M10.5 35.5c0-4.6 3.8-7.7 8.5-7.7s8.5 3.1 8.5 7.7z" fill="#fff"/>
      <circle cx="30" cy="20.2" r="3.6" fill="#fff" opacity=".65"/>
      <path d="M26 35.5c.4-3.7 3-6.1 6.2-6.1 3 0 5.4 2.4 5.8 6.1z" fill="#fff" opacity=".65"/>`,
  },
  study: {
    bg: "#26a269",
    body: `
      <rect x="13" y="11" width="22" height="26" rx="2.6" fill="#fff"/>
      <rect x="13" y="11" width="4.4" height="26" fill="#26a269" opacity=".32"/>
      <rect x="21" y="17" width="10" height="2.2" rx="1.1" fill="#26a269"/>
      <rect x="21" y="22" width="10" height="2.2" rx="1.1" fill="#26a269"/>
      <rect x="21" y="27" width="6" height="2.2" rx="1.1" fill="#26a269"/>`,
  },
  tools: {
    bg: "#5e5c64",
    body: `
      <path d="M14.5 33.5l10.5-10.5" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/>
      <circle cx="30.5" cy="17.5" r="5.2" fill="none" stroke="#fff" stroke-width="3.4"/>`,
  },
  archives: {
    bg: "#865e3c",
    body: `
      <rect x="11" y="14" width="26" height="6.4" rx="2" fill="#fff" opacity=".72"/>
      <rect x="12.5" y="21" width="23" height="13.5" rx="2.6" fill="#fff"/>
      <rect x="21" y="24.5" width="6" height="2.4" rx="1.2" fill="#865e3c"/>`,
  },
  categories: {
    bg: "#ff7800",
    body: `
      <path d="M11 18.5A2.5 2.5 0 0 1 13.5 16h6l3 3.5h12A2.5 2.5 0 0 1 37 22v10.5a2.5 2.5 0 0 1-2.5 2.5h-21A2.5 2.5 0 0 1 11 32.5z" fill="#fff"/>`,
  },
  tags: {
    bg: "#e5a50a",
    body: `
      <path d="M11 23.5L21.5 13H34.5V26L24 36.5z" fill="#fff"/>
      <circle cx="29.5" cy="19.5" r="2.7" fill="#e5a50a"/>`,
  },
  moments: {
    bg: "#c64600",
    body: `
      <path d="M11.5 17A4.5 4.5 0 0 1 16 12.5h16a4.5 4.5 0 0 1 4.5 4.5v9.5A4.5 4.5 0 0 1 32 31H23l-7.5 5.2V31A4.2 4.2 0 0 1 11.5 26.5z" fill="#fff"/>
      <circle cx="18.5" cy="21.5" r="1.7" fill="#c64600"/>
      <circle cx="24" cy="21.5" r="1.7" fill="#c64600"/>
      <circle cx="29.5" cy="21.5" r="1.7" fill="#c64600"/>`,
  },
  projects: {
    bg: "#613583",
    body: `
      <path d="M24 11.5l12 6.4v12.2L24 36.5l-12-6.4V17.9z" fill="#fff"/>
      <path d="M24 24l12-6.1v12.2L24 36.5z" fill="#613583" opacity=".35"/>`,
  },
  reading: {
    bg: "#a51d2d",
    body: `
      <path d="M11.5 14.5c4-2.2 8.2-2.2 12.5 0 4.3-2.2 8.5-2.2 12.5 0v19c-4-2.2-8.2-2.2-12.5 0-4.3-2.2-8.5-2.2-12.5 0z" fill="#fff"/>
      <path d="M24 14.5v19" stroke="#a51d2d" stroke-width="2"/>`,
  },
  review: {
    bg: "#b58300",
    body: `
      <rect x="12" y="15" width="24" height="21" rx="3" fill="#fff"/>
      <rect x="12" y="15" width="24" height="6.2" rx="3" fill="#b58300" opacity=".38"/>
      <circle cx="19" cy="26" r="1.9" fill="#b58300"/>
      <circle cx="24" cy="26" r="1.9" fill="#b58300"/>
      <circle cx="29" cy="26" r="1.9" fill="#b58300"/>`,
  },
  guestbook: {
    bg: "#1b8553",
    body: `
      <rect x="13" y="12.5" width="22" height="23" rx="3.2" fill="#fff"/>
      <path d="M24 19.5v9M19.5 24h9" stroke="#1b8553" stroke-width="2.6" stroke-linecap="round"/>`,
  },
  contact: {
    bg: "#1c71d8",
    body: `
      <circle cx="19" cy="24" r="6.4" fill="none" stroke="#fff" stroke-width="3.2"/>
      <circle cx="29" cy="24" r="6.4" fill="none" stroke="#fff" stroke-width="3.2" opacity=".65"/>`,
  },
  home: {
    bg: "#77216f",
    body: `
      <circle cx="24" cy="24" r="10.5" fill="#fff"/>
      <ellipse cx="24" cy="24" rx="15" ry="4.6" fill="none" stroke="#fff" stroke-width="2.4" opacity=".75" transform="rotate(-20 24 24)"/>`,
  },
  about: {
    bg: "#3d3846",
    body: `
      <circle cx="24" cy="24" r="11" fill="none" stroke="#fff" stroke-width="3"/>
      <circle cx="24" cy="18.6" r="2" fill="#fff"/>
      <rect x="22.6" y="22" width="2.8" height="8.6" rx="1.4" fill="#fff"/>`,
  },
  author: {
    bg: "#241f31",
    body: `
      <circle cx="24" cy="19" r="5.6" fill="#fff"/>
      <path d="M12.5 36.5c0-5.6 5-9.2 11.5-9.2s11.5 3.6 11.5 9.2z" fill="#fff"/>`,
  },
  secret: {
    bg: "#241f31",
    body: `
      <rect x="13.5" y="22.5" width="21" height="15" rx="3.2" fill="#fff"/>
      <path d="M18.5 22.5v-4.6a5.5 5.5 0 0 1 11 0v4.6" fill="none" stroke="#fff" stroke-width="3"/>
      <circle cx="24" cy="29.5" r="2.2" fill="#241f31"/>`,
  },
  profile: {
    bg: "#3584e4",
    body: `
      <rect x="10.5" y="14.5" width="27" height="19" rx="3.6" fill="#fff"/>
      <circle cx="19" cy="24" r="3.6" fill="#3584e4"/>
      <rect x="25" y="21.6" width="8.5" height="2.2" rx="1.1" fill="#3584e4"/>
      <rect x="25" y="25.6" width="6" height="2.2" rx="1.1" fill="#3584e4"/>`,
  },
  write: {
    bg: "#26a269",
    body: `
      <path d="M13.5 34.5l2.6-8.2L29 13.4a3.3 3.3 0 0 1 4.6 4.6L20.7 30.9z" fill="#fff"/>
      <rect x="12.5" y="34" width="9.5" height="3" rx="1.5" fill="#fff" opacity=".7"/>`,
  },
  donate: {
    bg: "#c64600",
    body: `
      <path d="M14 20h18v8.5a7 7 0 0 1-7 7h-4a7 7 0 0 1-7-7z" fill="#fff"/>
      <path d="M32 22.2h2.4a3.6 3.6 0 0 1 0 7.2H32" fill="none" stroke="#fff" stroke-width="2.6"/>`,
  },
  privacy: {
    bg: "#5e5c64",
    body: `
      <path d="M24 11l11 4.2V24c0 6.8-4.6 11.4-11 13.8-6.4-2.4-11-7-11-13.8v-8.8z" fill="#fff"/>`,
  },
  disclaimer: {
    bg: "#e66100",
    body: `
      <path d="M24 11.5L37.5 34.5h-27z" fill="#fff"/>
      <rect x="22.6" y="19" width="2.8" height="9" rx="1.4" fill="#e66100"/>
      <circle cx="24" cy="31" r="1.8" fill="#e66100"/>`,
  },
  rss: {
    bg: "#e66100",
    body: `
      <circle cx="16" cy="32" r="3" fill="#fff"/>
      <path d="M15 21a12 12 0 0 1 12 12M15 12.5a20.5 20.5 0 0 1 20.5 20.5" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>`,
  },
  settings: {
    bg: "#5e5c64",
    body: `
      <circle cx="24" cy="24" r="7.4" fill="none" stroke="#fff" stroke-width="3.2"/>
      <path d="M24 8.6v4.6M24 34.8v4.6M8.6 24h4.6M34.8 24h4.6M13.1 13.1l3.2 3.2M31.7 31.7l3.2 3.2M34.9 13.1l-3.2 3.2M16.3 31.7l-3.2 3.2" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>`,
  },
  files: {
    bg: "#3584e4",
    body: `
      <path d="M11 17.6A2.6 2.6 0 0 1 13.6 15h6.6l2.8 3.2h11.4A2.6 2.6 0 0 1 37 20.8V32a2.6 2.6 0 0 1-2.6 2.6H13.6A2.6 2.6 0 0 1 11 32z" fill="#fff"/>`,
  },
  reader: {
    bg: "#2190a4",
    body: `
      <path d="M8 24c4.5-7 10-10.5 16-10.5S35.5 17 40 24c-4.5 7-10 10.5-16 10.5S12.5 31 8 24z" fill="#fff"/>
      <circle cx="24" cy="24" r="4.8" fill="#2190a4"/>`,
  },
  terminal: {
    bg: "#300a24",
    body: `
      <path d="M14 17l8 7-8 7" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="25" y="29" width="10" height="3" rx="1.5" fill="#fff"/>`,
  },
  github: {
    bg: "#24292f",
    body: `
      <g transform="translate(11.5 11.5) scale(1.08)">
        <path fill="#fff" d="M12 2C6.48 2 2 6.58 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49 0-.24-.01-1.05-.01-1.9-2.78.62-3.37-1.21-3.37-1.21-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.62.07-.62 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.35 1.12 2.92.85.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.3 9.3 0 0 1 12 6.84c.85 0 1.71.12 2.51.36 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.06.36.32.68.95.68 1.92 0 1.39-.01 2.51-.01 2.85 0 .27.18.6.69.49A10.02 10.02 0 0 0 22 12.25C22 6.58 17.52 2 12 2Z"/>
      </g>`,
  },
};

/** 没有专属图标时的兜底（灰色方块 + 圆点） */
const FALLBACK: IconSpec = {
  bg: "#77767b",
  body: `<circle cx="24" cy="24" r="6" fill="#fff"/>`,
};

const spec = computed<IconSpec>(() => ICONS[props.name] ?? FALLBACK);
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- 图标字形是文件内常量 -->
  <svg
    class="os-app-icon"
    :width="size"
    :height="size"
    viewBox="0 0 48 48"
    role="img"
    :aria-label="name"
  >
    <rect v-if="!mono" x="2" y="2" width="44" height="44" rx="11" :fill="spec.bg" />
    <g v-html="spec.body" />
  </svg>
</template>

<style scoped>
.os-app-icon {
  display: block;
  flex: none;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.22));
}
</style>
