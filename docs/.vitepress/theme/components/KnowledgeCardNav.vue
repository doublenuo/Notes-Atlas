<script setup lang="ts">
import { computed } from "vue";
import { useData, withBase } from "vitepress";
import { useKnowledgeCards } from "../composables/useKnowledgeCards";
import { UNCATEGORIZED_TITLE } from "../../plugins/knowledgeCardsCore.js";

/**
 * 题目页顶部导航：返回题目列表 + 题号/难度/频率 + 被哪些分组收录。
 * 题目页没有侧边栏（cards 不在 permalinks.ts 的 SECTION_SCOPE 里），
 * 靠这条导航回到卡片墙；只在题目页渲染，其他页面 v-if 直接不输出。
 */
const { page } = useData();
const { findCard, groupsOf } = useKnowledgeCards();

// rewrites 之后 page.relativePath 已是 URL 路径（cards/xxx.md），
// 卡片按源文件路径认：page.filePath（06.知识卡片/xxx.md）
const card = computed(() =>
  findCard(String(page.value.filePath ?? page.value.relativePath ?? "")),
);
const groups = computed(() => {
  if (!card.value) return [];
  // 「未分类」只是兜底分组，不必在题目页上强调
  return groupsOf(card.value.relPath).filter((title) => title !== UNCATEGORIZED_TITLE);
});
</script>

<template>
  <nav v-if="card" class="kc-nav" aria-label="知识卡片导航">
    <a class="kc-nav__back" :href="withBase('/cards')">
      <span class="kc-nav__icon" aria-hidden="true">🗂️</span>
      <span>知识卡片</span>
    </a>

    <span class="kc-nav__qid">{{ card.qid }}</span>
    <span v-if="card.level" class="kc-nav__lv" :class="`kc-nav__lv--${card.level.toLowerCase()}`">
      {{ card.level }}
    </span>
    <span v-if="card.freqLabel" class="kc-nav__freq">{{ card.freqLabel }}</span>
    <span v-if="card.kind === 'code'" class="kc-nav__kind">手撕</span>

    <template v-if="groups.length">
      <span class="kc-nav__sep" aria-hidden="true">/</span>
      <ul class="kc-nav__groups">
        <li v-for="group in groups" :key="group">{{ group }}</li>
      </ul>
    </template>
    <span v-else class="kc-nav__hint">未设置 categories</span>
  </nav>
</template>

<style scoped>
.kc-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
  color: var(--vp-c-text-2);
  font-size: 13px;
}

.kc-nav__back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  background-color: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-weight: 500;
  text-decoration: none;
  transition: border-color 0.2s ease, color 0.2s ease;
}

.kc-nav__back:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.kc-nav__icon {
  font-size: 13px;
  line-height: 1;
}

.kc-nav__qid {
  color: var(--vp-c-brand-1);
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.kc-nav__lv,
.kc-nav__freq,
.kc-nav__kind {
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.7;
}

.kc-nav__lv--l1 {
  background-color: rgba(5, 150, 105, 0.14);
  color: #047857;
}

.kc-nav__lv--l2 {
  background-color: rgba(37, 99, 235, 0.14);
  color: #1d4ed8;
}

.kc-nav__lv--l3 {
  background-color: rgba(217, 119, 6, 0.16);
  color: #b45309;
}

.dark .kc-nav__lv--l1 {
  background-color: rgba(16, 185, 129, 0.2);
  color: #6ee7b7;
}

.dark .kc-nav__lv--l2 {
  background-color: rgba(96, 165, 250, 0.2);
  color: #93c5fd;
}

.dark .kc-nav__lv--l3 {
  background-color: rgba(251, 191, 36, 0.2);
  color: #fcd34d;
}

.kc-nav__freq {
  background-color: rgba(217, 119, 6, 0.1);
  color: #b45309;
}

.dark .kc-nav__freq {
  background-color: rgba(251, 191, 36, 0.14);
  color: #fcd34d;
}

.kc-nav__kind {
  background-color: rgba(113, 102, 240, 0.14);
  color: var(--vp-c-brand-1);
}

.kc-nav__sep {
  color: var(--vp-c-text-3);
}

.kc-nav__groups {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.kc-nav__groups li {
  padding: 2px 8px;
  border-radius: 6px;
  background-color: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: 12px;
  line-height: 1.7;
}

.kc-nav__hint {
  color: var(--vp-c-text-3);
  font-size: 12px;
}
</style>
