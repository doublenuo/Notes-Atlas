<script setup lang="ts">
import { computed } from "vue";
import { useData, withBase } from "vitepress";

/**
 * 文章页顶部的「编辑」入口（仅管理员可见，显隐由 theme/index.ts 按 isAdmin 判断）。
 * 点进 /write?path=docs/xxx.md —— 源文件路径取 page.filePath（rewrites 前的 docs 相对路径），
 * 首页 / 自定义页面同样适用（如 @pages/cardsPage.md）。
 */
const { page } = useData();

const filePath = computed(() => String(page.value.filePath ?? "").replace(/^\/+/, ""));
const editable = computed(() => filePath.value.toLowerCase().endsWith(".md"));
const href = computed(() => `${withBase("/write")}?path=${encodeURIComponent(`docs/${filePath.value}`)}`);
</script>

<template>
  <a
    v-if="editable"
    class="na-edit-link"
    :href="href"
    title="编辑这篇文章"
    aria-label="编辑这篇文章"
  >
    <svg
      class="na-edit-link__icon"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3Z" />
      <path d="m13.5 6.5 4 4" />
    </svg>
    <span>编辑</span>
  </a>
</template>
