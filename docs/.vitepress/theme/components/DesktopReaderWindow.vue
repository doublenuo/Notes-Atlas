<script setup lang="ts">
import { computed, ref, watch, type Component } from "vue";
import { withBase } from "vitepress";
import { usePosts } from "vitepress-theme-teek";
import { toList } from "../../plugins/knowledgeCardsCore.js";
import { desktopRelPath } from "../desktop/paths";

/**
 * 阅读器窗口（GNOME 阅读器 / 文档查看器风格）：
 * 由「文件」管理器或文章清单里点击文章后打开，直接把该文编译好的 md 组件渲染在窗口里
 * （公式、代码高亮、自定义组件与独立页面一致），不用 iframe。
 */

interface Post {
  title?: string;
  url?: string;
  date?: string;
  relativePath?: string;
  frontmatter?: { description?: string; categories?: string[] | string; tags?: string[] | string };
}

const props = defineProps<{ relPath?: string }>();

const posts = usePosts();
// 与文件管理器同一套排除规则：只认站点内容 md（不含 .vitepress / public / superpowers / 私密目录）
const pageModules = import.meta.glob(
  ["/**/*.md", "!/.vitepress/**", "!/public/**", "!/superpowers/**", "!/404.private/**"],
  { eager: false },
) as Record<string, () => Promise<{ default: Component }>>;

const component = ref<Component | null>(null);
const error = ref("");
const loading = ref(false);

const relPath = computed(() => desktopRelPath(props.relPath));
const post = computed<Post | undefined>(() => {
  const list = (posts.value?.sortPostsByDate ?? []) as Post[];
  return list.find((item) => desktopRelPath(item.relativePath) === relPath.value);
});

const title = computed(() => post.value?.title || relPath.value.split("/").pop() || "阅读器");

watch(
  relPath,
  async (rel) => {
    component.value = null;
    error.value = "";
    if (!rel) return;
    const loader = pageModules[`/${rel}`];
    if (!loader) {
      error.value = `找不到这篇文章：${rel}`;
      return;
    }
    loading.value = true;
    try {
      const mod = await loader();
      component.value = mod.default;
    } catch {
      error.value = "文章内容加载失败";
    } finally {
      loading.value = false;
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="reader">
    <header class="reader__head">
      <h1 class="reader__title">{{ title }}</h1>
      <div v-if="post" class="reader__meta">
        <span v-if="post.date" class="reader__date">{{ String(post.date).slice(0, 10) }}</span>
        <span v-for="cat in toList(post.frontmatter?.categories)" :key="cat" class="reader__chip">{{ cat }}</span>
        <span v-for="tag in toList(post.frontmatter?.tags)" :key="tag" class="reader__chip reader__chip--tag">
          #{{ tag }}
        </span>
        <a
          v-if="post.url"
          class="reader__open"
          :href="withBase('/' + post.url)"
          target="_blank"
          rel="noopener"
        >
          在页面中打开 ↗
        </a>
      </div>
    </header>

    <article class="reader__body vp-doc">
      <component :is="component" v-if="component" />
      <p v-else-if="error" class="reader__empty reader__empty--err">{{ error }}</p>
      <p v-else-if="loading" class="reader__empty">正在加载…</p>
      <p v-else class="reader__empty">从「文件」里点一篇文章开始阅读吧。</p>
    </article>
  </div>
</template>

<style scoped>
.reader {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #fff;
  color: #1f1f1f;
}

.reader__head {
  flex: none;
  padding: 22px 28px 14px;
  border-bottom: 1px solid #e8e7eb;
  background: #fafafb;
}

.reader__title {
  margin: 0;
  font-size: clamp(20px, 2.4vw, 26px);
  font-weight: 800;
  line-height: 1.3;
}

.reader__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  font-size: 12px;
}

.reader__date {
  color: #77767b;
  font-variant-numeric: tabular-nums;
}

.reader__chip {
  padding: 1px 8px;
  border-radius: 6px;
  background: #e3f1fb;
  color: #1c71d8;
  line-height: 1.7;
}

.reader__chip--tag {
  background: #f3f1f7;
  color: #613583;
}

.reader__open {
  margin-left: auto;
  color: #1c71d8;
  font-weight: 600;
  text-decoration: none;
}

.reader__open:hover {
  text-decoration: underline;
}

.reader__body {
  flex: 1;
  min-height: 0;
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
  padding: 6px 28px 36px;
  overflow-y: auto;
}

.reader__body :deep(h1) {
  font-size: 24px;
}

.reader__empty {
  margin: 40px 0;
  color: #77767b;
  font-size: 13px;
  text-align: center;
}

.reader__empty--err {
  color: #c01c28;
}

@media (max-width: 700px) {
  .reader__head {
    padding: 16px 16px 12px;
  }

  .reader__body {
    padding: 6px 16px 28px;
  }
}
</style>
