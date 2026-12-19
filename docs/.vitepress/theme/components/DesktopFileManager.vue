<script setup lang="ts">
import { computed, ref } from "vue";
import { usePosts } from "vitepress-theme-teek";
import { toList } from "../../plugins/knowledgeCardsCore.js";
import { desktopRelPath } from "../desktop/paths";

/**
 * 文件管理器（GNOME Files / Nautilus 风格）：
 * 把博客文章组织成目录树——文章按磁盘分区、知识卡片按 categories、静态页单独一栏；
 * 目录用文件夹图标、文章用文档图标呈现，点击文章 → emit open-article 由桌面打开「阅读器」窗口。
 */

interface FsFile {
  kind: "file";
  /** 文件名（slug.md） */
  name: string;
  /** 展示名（文章标题） */
  label: string;
  relPath: string;
  title: string;
  date: string;
}
interface FsDir {
  kind: "dir";
  name: string;
  children: FsEntry[];
}
type FsEntry = FsDir | FsFile;

type Post = {
  title?: string;
  url?: string;
  date?: string;
  relativePath?: string;
  frontmatter?: { categories?: string[] | string; tags?: string[] | string };
};

const emit = defineEmits<{
  (e: "open-article", payload: { relPath: string; title: string }): void;
}>();

const posts = usePosts();

const SECTION_MAP: Record<string, string> = {
  "01.组会材料": "组会材料",
  "02.学习笔记": "学习笔记",
  "03.工具与资源": "工具与资源",
  "04.随笔": "随笔",
  "05.项目实践": "项目实践",
};
const EXCLUDED_PREFIXES = ["@pages/", "06.知识卡片/", "superpowers/", "404.private/", "public/", ".vitepress/"];

const relOf = (post: Post) => desktopRelPath(post.relativePath);
const isArticle = (post: Post) => {
  const rel = relOf(post);
  if (!rel || rel === "index.md" || rel === "home.md" || rel.endsWith("README.md")) return false;
  return !EXCLUDED_PREFIXES.some((prefix) => rel.startsWith(prefix));
};
const slugOf = (post: Post): string => {
  const base = (post.url || relOf(post)).split("/").filter(Boolean).pop() || "file";
  return `${base.replace(/[:#?\s]+/g, "-").replace(/\.html$/i, "")}.md`;
};
const pushUnique = (children: FsEntry[], name: string, make: (unique: string) => FsFile): void => {
  const used = new Set(children.map((c) => c.name));
  let unique = name;
  if (used.has(unique)) {
    const stem = name.replace(/\.md$/, "");
    let index = 2;
    while (used.has(`${stem}-${index}.md`)) index += 1;
    unique = `${stem}-${index}.md`;
  }
  children.push(make(unique));
};

/** 目录树：根是 ~，下面 articles / cards / pages 三个文件夹 */
const tree = computed<FsDir>(() => {
  const list = (posts.value?.sortPostsByDate ?? []) as Post[];

  const articles: FsDir = { kind: "dir", name: "articles", children: [] };
  const sections = new Map<string, FsDir>();
  for (const post of list.filter(isArticle)) {
    const rel = relOf(post);
    const section = SECTION_MAP[rel.split("/")[0] ?? ""] ?? "其他";
    let target = sections.get(section);
    if (!target) {
      target = { kind: "dir", name: section, children: [] };
      sections.set(section, target);
      articles.children.push(target);
    }
    pushUnique(target.children, slugOf(post), (name) => ({
      kind: "file",
      name,
      label: post.title || name,
      relPath: rel,
      title: post.title || name,
      date: String(post.date ?? "").slice(0, 10),
    }));
  }
  articles.children.sort((a, b) => a.name.localeCompare(b.name, "zh"));

  const cards: FsDir = { kind: "dir", name: "cards", children: [] };
  const categories = new Map<string, FsDir>();
  for (const post of list) {
    const rel = relOf(post);
    if (!rel.startsWith("06.知识卡片/") || rel.endsWith("README.md")) continue;
    const category = toList(post.frontmatter?.categories)[0] ?? "未分类";
    let target = categories.get(category);
    if (!target) {
      target = { kind: "dir", name: category, children: [] };
      categories.set(category, target);
      cards.children.push(target);
    }
    pushUnique(target.children, slugOf(post), (name) => ({
      kind: "file",
      name,
      label: post.title || name,
      relPath: rel,
      title: post.title || name,
      date: String(post.date ?? "").slice(0, 10),
    }));
  }
  cards.children.sort((a, b) => a.name.localeCompare(b.name, "zh"));

  const pages: FsDir = { kind: "dir", name: "pages", children: [] };
  for (const [name, label, date] of [
    ["about", "关于本站", "2026-12-01"],
    ["author", "关于作者", "2026-12-01"],
    ["privacy", "隐私政策", "2026-12-01"],
    ["disclaimer", "免责声明", "2026-12-01"],
    ["donate", "欢迎打赏", "2026-12-01"],
  ] as const) {
    pages.children.push({
      kind: "file",
      name: `${name}.md`,
      label,
      relPath: `@pages/${name}.md`,
      title: label,
      date,
    });
  }

  return {
    kind: "dir",
    name: "~",
    children: [articles, { ...cards, name: "知识卡片" }, pages],
  };
});

/** 当前路径（面包屑段）：空数组表示根 */
const path = ref<string[]>(["articles"]);
const backStack = ref<string[][]>([]);
const forwardStack = ref<string[][]>([]);
const query = ref("");
const selected = ref("");

const currentDir = computed<FsDir | null>(() => {
  let node: FsDir = tree.value;
  for (const segment of path.value) {
    const next = node.children.find((child): child is FsDir => child.kind === "dir" && child.name === segment);
    if (!next) return null;
    node = next;
  }
  return node;
});

const items = computed<FsEntry[]>(() => {
  const children = currentDir.value?.children ?? [];
  const q = query.value.trim().toLowerCase();
  const filtered = q
    ? children.filter((child) => {
        if (child.kind === "dir") return child.name.toLowerCase().includes(q);
        return child.label.toLowerCase().includes(q) || child.name.toLowerCase().includes(q);
      })
    : [...children];
  // 文件夹在前、文件在后
  return filtered.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
    const aLabel = a.kind === "file" ? a.label : a.name;
    const bLabel = b.kind === "file" ? b.label : b.name;
    return aLabel.localeCompare(bLabel, "zh");
  });
});

const crumbs = computed(() => {
  const list = [{ label: "~", target: [] as string[] }];
  const acc: string[] = [];
  for (const segment of path.value) {
    acc.push(segment);
    list.push({ label: segment, target: [...acc] });
  }
  return list;
});

function navigate(target: string[]): void {
  backStack.value.push([...path.value]);
  forwardStack.value = [];
  path.value = target;
  query.value = "";
  selected.value = "";
}

function goBack(): void {
  const prev = backStack.value.pop();
  if (!prev) return;
  forwardStack.value.push([...path.value]);
  path.value = prev;
  selected.value = "";
}

function goForward(): void {
  const next = forwardStack.value.pop();
  if (!next) return;
  backStack.value.push([...path.value]);
  path.value = next;
  selected.value = "";
}

function goUp(): void {
  if (!path.value.length) return;
  navigate(path.value.slice(0, -1));
}

function activate(entry: FsEntry): void {
  selected.value = entry.name;
  if (entry.kind === "dir") {
    navigate([...path.value, entry.name]);
    return;
  }
  emit("open-article", { relPath: entry.relPath, title: entry.title });
}

const places = computed(() => [
  { label: "文章", icon: "folder", target: ["articles"] },
  { label: "知识卡片", icon: "folder", target: ["知识卡片"] },
  { label: "静态页", icon: "folder", target: ["pages"] },
  { label: "组会材料", icon: "folder", target: ["articles", "组会材料"] },
  { label: "学习笔记", icon: "folder", target: ["articles", "学习笔记"] },
  { label: "工具与资源", icon: "folder", target: ["articles", "工具与资源"] },
  { label: "随笔", icon: "folder", target: ["articles", "随笔"] },
  { label: "项目实践", icon: "folder", target: ["articles", "项目实践"] },
]);

function isPlaceActive(target: string[]): boolean {
  return path.value.length === target.length && path.value.every((segment, index) => segment === target[index]);
}
</script>

<template>
  <div class="fm">
    <!-- 工具条 -->
    <div class="fm__toolbar">
      <button class="fm__nav" type="button" title="后退" :disabled="!backStack.length" @click="goBack">←</button>
      <button class="fm__nav" type="button" title="前进" :disabled="!forwardStack.length" @click="goForward">→</button>
      <button class="fm__nav" type="button" title="上一级" :disabled="!path.length" @click="goUp">↑</button>

      <nav class="fm__crumbs" aria-label="路径">
        <template v-for="(crumb, index) in crumbs" :key="crumb.label + index">
          <span v-if="index > 0" class="fm__sep" aria-hidden="true">/</span>
          <button
            class="fm__crumb"
            :class="{ 'is-current': index === crumbs.length - 1 }"
            type="button"
            @click="navigate(crumb.target)"
          >
            {{ crumb.label }}
          </button>
        </template>
      </nav>

      <input v-model="query" class="fm__search" type="search" placeholder="搜索当前目录" aria-label="搜索当前目录" />
    </div>

    <div class="fm__layout">
      <!-- 侧栏：位置 -->
      <aside class="fm__sidebar" aria-label="位置">
        <p class="fm__sidebar-title">位置</p>
        <button
          v-for="place in places"
          :key="place.label"
          class="fm__place"
          :class="{ 'is-active': isPlaceActive(place.target) }"
          type="button"
          @click="navigate(place.target)"
        >
          <svg class="fm__place-icon" viewBox="0 0 48 48" aria-hidden="true">
            <path
              d="M4 12a4 4 0 0 1 4-4h10l4 5h18a4 4 0 0 1 4 4v19a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"
              fill="#62a0ea"
            />
            <path d="M4 17h40v19a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#99c1f1" />
          </svg>
          <span>{{ place.label }}</span>
        </button>
      </aside>

      <!-- 内容区：网格文件图标 -->
      <div class="fm__main">
        <div v-if="items.length" class="fm__grid">
          <button
            v-for="item in items"
            :key="item.name"
            class="fm__item"
            :class="{ 'is-selected': selected === item.name }"
            type="button"
            :title="item.kind === 'dir' ? item.name : `${item.label}（${item.name}）`"
            @click="activate(item)"
          >
            <span class="fm__glyph" aria-hidden="true">
              <!-- 文件夹 -->
              <svg v-if="item.kind === 'dir'" viewBox="0 0 48 48">
                <path
                  d="M4 12a4 4 0 0 1 4-4h10l4 5h18a4 4 0 0 1 4 4v19a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"
                  fill="#62a0ea"
                />
                <path d="M4 17h40v19a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#99c1f1" />
              </svg>
              <!-- 文档 -->
              <svg v-else viewBox="0 0 48 48">
                <path
                  d="M11 6h17l9 9v27a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3z"
                  fill="#fafafa"
                  stroke="#c0bfbc"
                  stroke-width="1.6"
                />
                <path d="M28 6v9h9" fill="none" stroke="#c0bfbc" stroke-width="1.6" />
                <g stroke="#3584e4" stroke-width="2" stroke-linecap="round">
                  <path d="M17 23h14M17 28h14M17 33h9" />
                </g>
              </svg>
            </span>
            <span class="fm__name">{{ item.kind === "dir" ? item.name : item.label }}</span>
            <span v-if="item.kind === 'file'" class="fm__sub">{{ item.name }}</span>
          </button>
        </div>
        <p v-else class="fm__empty">这个文件夹是空的</p>
      </div>
    </div>

    <footer class="fm__status">
      <span>{{ items.length }} 个项目</span>
      <span v-if="selected" class="fm__status-selected">已选中：{{ selected }}</span>
    </footer>
  </div>
</template>

<style scoped>
.fm {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #fff;
  color: #1f1f1f;
  font-family: "Ubuntu", "Cantarell", var(--vp-font-family-base, system-ui, sans-serif);
  font-size: 13.5px;
}

.fm__toolbar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  background: #f6f5f4;
  border-bottom: 1px solid #dcdbdf;
}

.fm__nav {
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #3d3846;
  font-size: 14px;
  cursor: pointer;
}

.fm__nav:hover:not(:disabled) {
  background: #e3e2e6;
}

.fm__nav:disabled {
  opacity: 0.35;
  cursor: default;
}

.fm__crumbs {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 2px;
  min-width: 0;
  height: 28px;
  padding: 0 6px;
  overflow-x: auto;
  border-radius: 8px;
  background: #e8e7eb;
  scrollbar-width: none;
}

.fm__crumbs::-webkit-scrollbar {
  display: none;
}

.fm__sep {
  color: #92919a;
}

.fm__crumb {
  flex: none;
  padding: 2px 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #3d3846;
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}

.fm__crumb:hover {
  background: #d9d8dd;
}

.fm__crumb.is-current {
  color: #1f1f1f;
  font-weight: 700;
}

.fm__search {
  width: 170px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid #d6d5da;
  border-radius: 8px;
  background: #fff;
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  outline: none;
}

.fm__search:focus {
  border-color: #3584e4;
  box-shadow: 0 0 0 2px rgba(53, 132, 228, 0.22);
}

.fm__layout {
  display: flex;
  flex: 1;
  min-height: 0;
}

.fm__sidebar {
  flex: none;
  width: 168px;
  padding: 10px 8px;
  overflow-y: auto;
  background: #f6f5f4;
  border-right: 1px solid #dcdbdf;
}

.fm__sidebar-title {
  margin: 2px 8px 8px;
  color: #92919a;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
}

.fm__place {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #3d3846;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.fm__place:hover {
  background: #e8e7eb;
}

.fm__place.is-active {
  background: #3584e4;
  color: #fff;
  font-weight: 600;
}

.fm__place-icon {
  flex: none;
  width: 16px;
  height: 16px;
}

.fm__main {
  flex: 1;
  min-width: 0;
  padding: 12px;
  overflow-y: auto;
}

.fm__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 6px;
}

.fm__item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 12px 8px 10px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.fm__item:hover {
  background: #eef2f8;
}

.fm__item.is-selected {
  background: #e3f1fb;
  box-shadow: inset 0 0 0 1px #3584e4;
}

.fm__glyph svg {
  display: block;
  width: 56px;
  height: 56px;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.14));
}

.fm__name {
  display: -webkit-box;
  max-width: 100%;
  overflow: hidden;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.35;
  text-align: center;
  word-break: break-word;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.fm__sub {
  max-width: 100%;
  overflow: hidden;
  color: #92919a;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fm__empty {
  margin: 40px 0;
  color: #92919a;
  font-size: 13px;
  text-align: center;
}

.fm__status {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 12px;
  background: #f6f5f4;
  border-top: 1px solid #dcdbdf;
  color: #77767b;
  font-size: 12px;
}

.fm__status-selected {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 700px) {
  .fm__sidebar {
    display: none;
  }

  .fm__search {
    width: 110px;
  }
}
</style>
