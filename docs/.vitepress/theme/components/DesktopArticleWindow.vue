<script setup lang="ts">
import { computed, ref, type Component } from "vue";
import { withBase } from "vitepress";
import { usePosts } from "vitepress-theme-teek";
import { toList } from "../../plugins/knowledgeCardsCore.js";
import { desktopRelPath } from "../desktop/paths";

/**
 * 桌面窗口里的「文章」应用（文章清单 / 组会材料 / 学习笔记 / 工具与资源 / 归档 / 分类 / 标签）：
 * 数据来自 Teek 的 usePosts()，点击文章后直接把该文章编译好的 md 组件渲染在窗口里（不用 iframe）。
 */

type Post = {
  title?: string;
  url?: string;
  date?: string;
  capture?: string;
  relativePath?: string;
  frontmatter?: {
    description?: string;
    categories?: string[] | string;
    tags?: string[] | string;
  };
};

type Scope = "all" | "materials" | "study" | "tools" | "archives" | "categories" | "tags";

const props = withDefaults(defineProps<{ scope?: Scope }>(), { scope: "all" });
const emit = defineEmits<{ (e: "title", title: string): void }>();

const posts = usePosts();

/** 文章 md 组件（阅读视图里直接渲染：公式 / 代码高亮 / 自定义组件都是构建期编译好的） */
const pageModules = import.meta.glob(
  ["/**/*.md", "!/06.知识卡片/**", "!/@pages/**", "!/superpowers/**", "!/404.private/**"],
  { eager: false },
) as Record<string, () => Promise<{ default: Component }>>;

const EXCLUDED_PREFIXES = ["06.知识卡片/", "@pages/", "superpowers/", "404.private/", "public/", ".vitepress/"];
const relOf = (post: Post) => desktopRelPath(post.relativePath);

const isArticle = (post: Post) => {
  const rel = relOf(post);
  if (!rel || rel === "index.md" || rel === "home.md" || rel.endsWith("README.md")) return false;
  return !EXCLUDED_PREFIXES.some((prefix) => rel.startsWith(prefix));
};

const SCOPE_PREFIX: Record<string, string> = {
  materials: "01.组会材料/",
  study: "02.学习笔记/",
  tools: "03.工具与资源/",
};

const SCOPE_TITLE: Record<Scope, string> = {
  all: "文章清单",
  materials: "组会材料",
  study: "学习笔记",
  tools: "工具与资源",
  archives: "归档资源",
  categories: "文章分类",
  tags: "标签云",
};

const query = ref("");
const activeCategory = ref("");
const activeTag = ref("");
const reading = ref<{ title: string; url: string; component: Component } | null>(null);
const loadingRead = ref(false);

const scopedPosts = computed<Post[]>(() => {
  const list = ((posts.value?.sortPostsByDate ?? []) as Post[]).filter(isArticle);
  const prefix = SCOPE_PREFIX[props.scope];
  return prefix ? list.filter((post) => relOf(post).startsWith(prefix)) : list;
});

const categories = computed(() => {
  const counter = new Map<string, number>();
  for (const post of scopedPosts.value) {
    for (const name of toList(post.frontmatter?.categories)) counter.set(name, (counter.get(name) ?? 0) + 1);
  }
  return [...counter.entries()].sort((a, b) => b[1] - a[1]);
});

const tags = computed(() => {
  const counter = new Map<string, number>();
  for (const post of scopedPosts.value) {
    for (const name of toList(post.frontmatter?.tags)) counter.set(name, (counter.get(name) ?? 0) + 1);
  }
  return [...counter.entries()].sort((a, b) => b[1] - a[1]);
});

const filtered = computed<Post[]>(() => {
  const q = query.value.trim().toLowerCase();
  return scopedPosts.value.filter((post) => {
    if (activeCategory.value && !toList(post.frontmatter?.categories).includes(activeCategory.value)) return false;
    if (activeTag.value && !toList(post.frontmatter?.tags).includes(activeTag.value)) return false;
    if (!q) return true;
    const haystack = `${post.title ?? ""} ${post.capture ?? ""} ${relOf(post)}`.toLowerCase();
    return haystack.includes(q);
  });
});

const groupedByMonth = computed(() => {
  const map = new Map<string, Post[]>();
  for (const post of filtered.value) {
    const month = String(post.date ?? "").slice(0, 7) || "未标注日期";
    const bucket = map.get(month);
    if (bucket) bucket.push(post);
    else map.set(month, [post]);
  }
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
});

function toggleCategory(name: string): void {
  activeCategory.value = activeCategory.value === name ? "" : name;
}

function toggleTag(name: string): void {
  activeTag.value = activeTag.value === name ? "" : name;
}

async function openPost(post: Post): Promise<void> {
  const rel = relOf(post);
  const loader = pageModules[`/${rel}`];
  if (!loader) return;
  loadingRead.value = true;
  try {
    const mod = await loader();
    reading.value = { title: post.title || rel, url: post.url ?? "", component: mod.default };
    emit("title", reading.value.title);
  } finally {
    loadingRead.value = false;
  }
}

function backToList(): void {
  reading.value = null;
  emit("title", SCOPE_TITLE[props.scope]);
}

function onReaderClick(event: MouseEvent): void {
  // 文章里的站内链接：点了会离开桌面，这里不拦截（保持原行为）
  event.stopPropagation();
}
</script>

<template>
  <div class="aw">
    <!-- 阅读视图 -->
    <template v-if="reading">
      <div class="aw__bar">
        <button class="aw__btn" type="button" @click="backToList">← 返回列表</button>
        <span class="aw__crumb">{{ reading.title }}</span>
        <a
          v-if="reading.url"
          class="aw__btn aw__btn--link"
          :href="withBase('/' + reading.url)"
          target="_blank"
          rel="noopener"
        >
          在页面中打开 ↗
        </a>
      </div>
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="aw__reader vp-doc" @click="onReaderClick">
        <component :is="reading.component" />
      </div>
    </template>

    <!-- 列表视图 -->
    <template v-else>
      <div class="aw__bar">
        <input v-model="query" class="aw__search" type="search" placeholder="搜索标题 / 摘要 / 路径" />
        <span class="aw__count">{{ filtered.length }} 篇</span>
      </div>

      <div v-if="props.scope === 'categories' && categories.length" class="aw__chips">
        <button
          v-for="[name, count] in categories"
          :key="name"
          class="aw__chip"
          :class="{ 'is-active': activeCategory === name }"
          type="button"
          @click="toggleCategory(name)"
        >
          {{ name }}<span>{{ count }}</span>
        </button>
      </div>

      <div v-if="props.scope === 'tags' && tags.length" class="aw__chips">
        <button
          v-for="[name, count] in tags"
          :key="name"
          class="aw__chip"
          :class="{ 'is-active': activeTag === name }"
          type="button"
          @click="toggleTag(name)"
        >
          {{ name }}<span>{{ count }}</span>
        </button>
      </div>

      <!-- 归档：按月分组 -->
      <div v-if="props.scope === 'archives'" class="aw__months">
        <section v-for="[month, items] in groupedByMonth" :key="month" class="aw__month">
          <h3 class="aw__month-title">{{ month }}<span>{{ items.length }}</span></h3>
          <ul class="aw__month-list">
            <li v-for="post in items" :key="post.relativePath">
              <button class="aw__mini" type="button" @click="openPost(post)">
                <span class="aw__mini-title">{{ post.title || "未命名" }}</span>
                <time class="aw__mini-date">{{ (post.date || "").slice(5, 10) }}</time>
              </button>
            </li>
          </ul>
        </section>
      </div>

      <ul v-else class="aw__list">
        <li v-for="post in filtered" :key="post.relativePath">
          <button class="aw__item" type="button" @click="openPost(post)">
            <span class="aw__item-head">
              <span class="aw__title">{{ post.title || "未命名" }}</span>
              <time class="aw__date">{{ (post.date || "").slice(0, 10) }}</time>
            </span>
            <span v-if="post.frontmatter?.description || post.capture" class="aw__excerpt">
              {{ post.frontmatter?.description || post.capture }}
            </span>
            <span v-if="toList(post.frontmatter?.categories).length" class="aw__meta">
              <span v-for="cat in toList(post.frontmatter?.categories)" :key="cat" class="aw__badge">{{ cat }}</span>
            </span>
          </button>
        </li>
      </ul>

      <p v-if="!filtered.length && !loadingRead" class="aw__empty">没有匹配的文章</p>
    </template>
  </div>
</template>

<style scoped>
.aw {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #fafafb;
  color: #1f1f1f;
  font-size: 14px;
}

.aw__bar {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: #fafafb;
  border-bottom: 1px solid #e3e2e6;
}

.aw__search {
  flex: 1;
  height: 32px;
  padding: 0 12px;
  border: 1px solid #d6d5da;
  border-radius: 8px;
  background: #fff;
  color: inherit;
  font: inherit;
  font-size: 13px;
  outline: none;
}

.aw__search:focus {
  border-color: #3584e4;
  box-shadow: 0 0 0 2px rgba(53, 132, 228, 0.22);
}

.aw__count {
  flex: none;
  color: #77767b;
  font-size: 12px;
  white-space: nowrap;
}

.aw__btn {
  flex: none;
  padding: 5px 10px;
  border: 0;
  border-radius: 8px;
  background: #e8e7eb;
  color: #1f1f1f;
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}

.aw__btn:hover {
  background: #dcdbe0;
}

.aw__btn--link {
  margin-left: auto;
  text-decoration: none;
}

.aw__crumb {
  flex: 1;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.aw__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 14px 0;
}

.aw__chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border: 1px solid #d6d5da;
  border-radius: 999px;
  background: #fff;
  color: #3d3846;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.aw__chip span {
  color: #92919a;
  font-size: 11px;
}

.aw__chip:hover {
  border-color: #3584e4;
  color: #1c71d8;
}

.aw__chip.is-active {
  border-color: #3584e4;
  background: #e3f1fb;
  color: #1c71d8;
}

.aw__list {
  margin: 0;
  padding: 8px 10px 16px;
  list-style: none;
}

.aw__item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.aw__item:hover {
  background: #e9e8ec;
}

.aw__item-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.aw__title {
  flex: 1;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
}

.aw__date {
  flex: none;
  color: #92919a;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.aw__excerpt {
  display: -webkit-box;
  overflow: hidden;
  color: #5e5c64;
  font-size: 12.5px;
  line-height: 1.5;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.aw__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.aw__badge {
  padding: 1px 7px;
  border-radius: 6px;
  background: #e3f1fb;
  color: #1c71d8;
  font-size: 11px;
}

.aw__months {
  padding: 8px 10px 16px;
  overflow-y: auto;
}

.aw__month-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 14px 4px 6px;
  font-size: 13px;
  font-weight: 700;
}

.aw__month-title span {
  color: #92919a;
  font-size: 11.5px;
  font-weight: 500;
}

.aw__month-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.aw__mini {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.aw__mini:hover {
  background: #e9e8ec;
}

.aw__mini-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.aw__mini-date {
  flex: none;
  color: #92919a;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.aw__reader {
  flex: 1;
  padding: 7px 22px 28px;
  overflow-y: auto;
  background: #fff;
}

.aw__reader :deep(h1) {
  font-size: 26px;
}

.aw__empty {
  margin: 30px 0;
  color: #77767b;
  font-size: 13px;
  text-align: center;
}
</style>
