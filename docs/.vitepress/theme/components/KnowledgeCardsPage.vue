<script setup lang="ts">
import { computed } from "vue";
import { useData, withBase } from "vitepress";
import { useKnowledgeCards } from "../composables/useKnowledgeCards";
import { UNFILED_TITLE } from "../../plugins/knowledgeCardsCore.js";

const { frontmatter } = useData();
const { groups } = useKnowledgeCards();

const pageTitle = computed(() => {
  const title = frontmatter.value.title;
  return typeof title === "string" && title.trim() ? title.trim() : "知识卡片";
});

const desc = computed(() => {
  const fm = frontmatter.value as { desc?: string; description?: string };
  return fm.desc || fm.description || "一题一卡：先自己回答，再展开参考答案与易错点。";
});

const cardHref = (url: string) => withBase(`/${url}`);
</script>

<template>
  <div class="kc-page" data-pagefind-body>
    <header class="kc-hero" aria-labelledby="kc-title">
      <p class="kc-kicker">KNOWLEDGE CARDS · 知识卡片</p>
      <h1 id="kc-title" class="kc-title">{{ pageTitle }}<span class="kc-title__dot">.</span></h1>
      <p class="kc-hero__desc">{{ desc }}</p>
    </header>

    <div v-if="groups.length" class="kc-layout">
      <!-- 手机端目录折叠；桌面端由左侧 sticky 目录承担 -->
      <details class="kc-toc-mobile">
        <summary>目录</summary>
        <ol class="kc-toc__list">
          <li v-for="group in groups" :key="`m-${group.id}`">
            <a :href="`#${group.id}`">
              {{ group.title }}
              <span class="kc-toc__count">{{ group.cards.length }}</span>
            </a>
          </li>
        </ol>
      </details>

      <nav class="kc-toc" aria-label="题目分组目录">
        <p class="kc-toc__heading">目录</p>
        <ol class="kc-toc__list">
          <li v-for="group in groups" :key="group.id">
            <a :href="`#${group.id}`">
              {{ group.title }}
              <span class="kc-toc__count">{{ group.cards.length }}</span>
            </a>
          </li>
        </ol>
      </nav>

      <main class="kc-main">
        <section
          v-for="group in groups"
          :id="group.id"
          :key="group.id"
          class="kc-group"
          :class="{ 'kc-group--unfiled': group.title === UNFILED_TITLE }"
          :aria-labelledby="`${group.id}-title`"
        >
          <header class="kc-group__head">
            <h2 :id="`${group.id}-title`" class="kc-group__title">
              {{ group.title }}
              <span class="kc-group__count">{{ group.cards.length }} 题</span>
            </h2>
            <p v-if="group.desc" class="kc-group__desc">{{ group.desc }}</p>
          </header>

          <details
            v-for="(card, i) in group.cards"
            :id="card.anchor"
            :key="`${card.relPath}-${i}`"
            class="kc-qa"
            :class="{ 'kc-qa--code': card.kind === 'code' }"
          >
            <summary class="kc-qa__summary">
              <span class="kc-qa__meta">
                <span v-if="card.level" class="kc-lv" :class="`kc-lv--${card.level.toLowerCase()}`">
                  {{ card.level }}
                </span>
                <span v-if="card.freqLabel" class="kc-freq">{{ card.freqLabel }}</span>
                <span v-if="card.kind === 'code'" class="kc-kind">手撕</span>
                <b class="kc-qa__id">{{ card.qid }}</b>
              </span>
              <span class="kc-qa__title">{{ card.alias || card.title }}</span>
              <span class="kc-qa__toggle" aria-hidden="true"></span>
            </summary>

            <div class="kc-qa__body">
              <div class="vp-doc kc-answer">
                <component :is="card.component" v-if="card.component" />
                <p v-else class="kc-qa__missing-render">这张卡片的渲染内容没有找到。</p>
              </div>
              <footer class="kc-qa__foot">
                <ul v-if="card.tags.length" class="kc-tags" data-pagefind-ignore>
                  <li v-for="tag in card.tags" :key="tag">#{{ tag }}</li>
                </ul>
                <a class="kc-open" :href="cardHref(card.url)">独立页面查看 ↗</a>
              </footer>
            </div>
          </details>

          <div
            v-for="(item, i) in group.missing"
            :key="`missing-${item.target}-${i}`"
            class="kc-qa kc-qa--missing"
          >
            <p class="kc-qa__missing">
              知识地图里引用了 <code>{{ item.target }}</code>，但没有对应的 md 文件。
            </p>
          </div>
        </section>
      </main>
    </div>

    <p v-else class="kc-empty">
      还没有题目。在 <code>docs/06.知识卡片/</code> 下新建一个 md 就是一道题，
      再在 <code>知识地图.md</code> 里用 <code>[[卡片名]]</code> 把它排进分组。
    </p>
  </div>
</template>

<style scoped>
.kc-page {
  --kc-ink: var(--vp-c-text-1);
  --kc-muted: var(--vp-c-text-2);
  --kc-faint: var(--vp-c-text-3);
  --kc-line: var(--vp-c-divider);
  --kc-soft: var(--vp-c-bg-soft);
  --kc-brand: var(--vp-c-brand-1);
  max-width: 1160px;
  margin: 0 auto;
  padding: 12px 20px 56px;
  color: var(--kc-ink);
}

.kc-hero {
  padding: 28px 0 30px;
  border-bottom: 1px solid var(--kc-line);
}

.kc-kicker {
  margin: 0 0 12px;
  color: var(--kc-brand);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.kc-title {
  margin: 0;
  font-size: clamp(30px, 4.4vw, 46px);
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.01em;
}

.kc-title__dot {
  color: var(--kc-brand);
}

.kc-hero__desc {
  max-width: 680px;
  margin: 16px 0 0;
  color: var(--kc-muted);
  font-size: 15px;
  line-height: 1.75;
}

.kc-layout {
  display: grid;
  grid-template-columns: 210px minmax(0, 1fr);
  gap: 40px;
  align-items: start;
  margin-top: 30px;
}

.kc-toc {
  position: sticky;
  top: 96px;
}

.kc-toc__heading {
  margin: 0 0 10px;
  color: var(--kc-faint);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.kc-toc__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.kc-toc__list li {
  margin: 4px 0;
}

.kc-toc__list a {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 6px;
  color: var(--kc-muted);
  font-size: 13px;
  line-height: 1.5;
  text-decoration: none;
  transition: background-color 0.2s ease, color 0.2s ease;
}

.kc-toc__list a:hover {
  background-color: var(--vp-c-brand-soft);
  color: var(--kc-brand);
}

.kc-toc__count {
  color: var(--kc-faint);
  font-size: 12px;
}

.kc-toc__hint {
  margin: 14px 0 0;
  padding-left: 8px;
  color: var(--kc-faint);
  font-size: 12px;
  line-height: 1.6;
}

.kc-toc-mobile {
  display: none;
  margin-bottom: 20px;
  border: 1px solid var(--kc-line);
  border-radius: 10px;
  background-color: var(--kc-soft);
}

.kc-toc-mobile summary {
  padding: 12px 16px;
  color: var(--kc-ink);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.kc-toc-mobile .kc-toc__list {
  padding: 0 12px 12px;
}

.kc-group + .kc-group {
  margin-top: 44px;
}

.kc-group__head {
  margin-bottom: 14px;
}

.kc-group__title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  border: 0;
  padding: 0;
  font-size: 21px;
  font-weight: 700;
  line-height: 1.4;
}

.kc-group__count {
  color: var(--kc-faint);
  font-size: 13px;
  font-weight: 500;
}

.kc-group__desc {
  margin: 6px 0 0;
  color: var(--kc-muted);
  font-size: 13px;
  line-height: 1.7;
}

.kc-qa {
  margin-bottom: 10px;
  border: 1px solid var(--kc-line);
  border-radius: 12px;
  background-color: var(--kc-soft);
  transition: border-color 0.2s ease, background-color 0.2s ease;
}

.kc-qa__summary {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 14px 18px;
  cursor: pointer;
  list-style: none;
  user-select: none;
}

.kc-qa__summary::-webkit-details-marker {
  display: none;
}

.kc-qa__summary:hover .kc-qa__title {
  color: var(--kc-brand);
}

.kc-qa__meta {
  display: inline-flex;
  flex: none;
  align-items: baseline;
  gap: 6px;
}

.kc-lv,
.kc-freq,
.kc-kind {
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.7;
  white-space: nowrap;
}

.kc-lv--l1 {
  background-color: rgba(5, 150, 105, 0.14);
  color: #047857;
}

.kc-lv--l2 {
  background-color: rgba(37, 99, 235, 0.14);
  color: #1d4ed8;
}

.kc-lv--l3 {
  background-color: rgba(217, 119, 6, 0.16);
  color: #b45309;
}

.dark .kc-lv--l1 {
  background-color: rgba(16, 185, 129, 0.2);
  color: #6ee7b7;
}

.dark .kc-lv--l2 {
  background-color: rgba(96, 165, 250, 0.2);
  color: #93c5fd;
}

.dark .kc-lv--l3 {
  background-color: rgba(251, 191, 36, 0.2);
  color: #fcd34d;
}

.kc-freq {
  background-color: rgba(217, 119, 6, 0.1);
  color: #b45309;
}

.dark .kc-freq {
  background-color: rgba(251, 191, 36, 0.14);
  color: #fcd34d;
}

.kc-kind {
  background-color: rgba(113, 102, 240, 0.14);
  color: var(--kc-brand);
}

.kc-qa__id {
  color: var(--kc-brand);
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.kc-qa__title {
  flex: 1;
  color: var(--kc-ink);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.6;
  transition: color 0.2s ease;
}

.kc-qa__toggle {
  position: relative;
  flex: none;
  width: 14px;
  height: 14px;
  align-self: center;
  color: var(--kc-faint);
}

.kc-qa__toggle::before,
.kc-qa__toggle::after {
  position: absolute;
  top: 50%;
  left: 0;
  width: 14px;
  height: 1.5px;
  border-radius: 1px;
  background-color: currentColor;
  content: "";
  transition: transform 0.2s ease;
}

.kc-qa__toggle::after {
  transform: rotate(90deg);
}

.kc-qa[open] .kc-qa__toggle::after {
  transform: rotate(0deg);
}

.kc-qa[open] {
  border-color: var(--kc-brand);
  background-color: var(--vp-c-bg);
}

.kc-qa__body {
  padding: 4px 18px 16px;
  border-top: 1px solid var(--kc-line);
}

.kc-answer {
  padding-top: 4px;
}

/* 题干已经在上面的 summary 里，答案里重复的 H1 不显示 */
.kc-answer :deep(h1) {
  display: none;
}

.kc-answer :deep(h2) {
  margin: 20px 0 8px;
  border-top: 0;
  padding-top: 0;
  font-size: 17px;
  line-height: 1.5;
}

.kc-answer :deep(h3) {
  margin: 16px 0 6px;
  font-size: 15px;
}

.kc-answer :deep(p),
.kc-answer :deep(li) {
  font-size: 14.5px;
  line-height: 1.85;
}

.kc-answer :deep(p) {
  margin: 10px 0;
}

.kc-answer :deep(ul),
.kc-answer :deep(ol) {
  margin: 8px 0;
  padding-left: 20px;
}

.kc-qa__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed var(--kc-line);
}

.kc-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.kc-tags li {
  padding: 2px 8px;
  border-radius: 6px;
  background-color: var(--vp-c-brand-soft);
  color: var(--kc-brand);
  font-size: 11px;
  line-height: 1.7;
}

.kc-open {
  color: var(--kc-muted);
  font-size: 12px;
  text-decoration: none;
  transition: color 0.2s ease;
}

.kc-open:hover {
  color: var(--kc-brand);
}

.kc-qa__missing-render,
.kc-qa__missing {
  margin: 0;
  padding: 14px 18px;
  color: var(--kc-faint);
  font-size: 13px;
}

.kc-qa--missing {
  border-style: dashed;
  background-color: transparent;
}

.kc-group--unfiled .kc-group__title {
  color: var(--kc-muted);
}

.kc-empty {
  margin: 40px 0 0;
  padding: 28px;
  border: 1px dashed var(--kc-line);
  border-radius: 14px;
  color: var(--kc-muted);
  font-size: 14px;
  line-height: 1.8;
}

@media (max-width: 1023px) {
  .kc-layout {
    grid-template-columns: 1fr;
    gap: 0;
  }

  .kc-toc {
    display: none;
  }

  .kc-toc-mobile {
    display: block;
  }
}

@media (max-width: 768px) {
  .kc-page {
    padding: 8px 16px 44px;
  }

  .kc-hero {
    padding: 18px 0 24px;
  }

  .kc-qa__summary {
    flex-wrap: wrap;
    gap: 6px 10px;
    padding: 12px 14px;
  }

  .kc-qa__title {
    flex: 1 1 100%;
    order: 3;
    font-size: 14.5px;
  }

  .kc-qa__body {
    padding: 4px 14px 14px;
  }
}
</style>
