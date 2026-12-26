<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { withBase } from "vitepress";
import { usePosts } from "vitepress-theme-teek";
import { desktopRelPath } from "../desktop/paths";

/**
 * 文件管理器（GNOME Files / Nautilus 风格）
 *
 * 目录树直接按 docs/ 的真实磁盘结构生成（import.meta.glob 的文件清单 + posts 里的标题/日期），
 * 路径按 Linux 语义显示（/home/weno/docs/<磁盘目录>/…）。
 * 文件/文件夹/空白处/侧栏都支持右键菜单：打开、在页面中打开、在终端中打开、复制路径、
 * 复制文件名、属性（GNOME 属性窗，含懒加载的 markdown 字节大小）。
 * 目录用 Adwaita 蓝文件夹图标，md 文件用文档图标，点击文章 → emit open-article 由桌面开「阅读器」窗口。
 */

/** 站点内容在 Linux 下的位置（终端里的 HOME 是 /home/weno） */
const DOCS_ROOT = "/home/weno/docs";

interface FsFile {
  kind: "file";
  /** 真实文件名（含 .md） */
  name: string;
  /** 文章标题（没有对应 post 时等于去掉后缀的文件名） */
  title: string;
  /** 相对 docs/ 的路径 */
  relPath: string;
  date: string;
  url?: string;
}
interface FsDir {
  kind: "dir";
  name: string;
  relPath: string;
  children: FsEntry[];
}
type FsEntry = FsDir | FsFile;

interface MenuItem {
  label: string;
  run: () => void;
}

interface PropRow {
  label: string;
  value: string;
}

type Post = {
  title?: string;
  url?: string;
  date?: string;
  relativePath?: string;
};

const emit = defineEmits<{
  (e: "open-article", payload: { relPath: string; title: string }): void;
  (e: "open-terminal", payload: { cwd: string }): void;
}>();

const posts = usePosts();

/** 磁盘上的全部 md（只排除站点内部目录；key 形如 /02.学习笔记/06.强化学习基础/000.强化学习基础.md） */
const MD_KEYS = Object.keys(
  import.meta.glob(["/**/*.md", "!/.vitepress/**", "!/public/**", "!/superpowers/**", "!/404.private/**"]),
);

/** 按需读原文：属性窗里算 markdown 的字节大小 */
const rawLoaders = import.meta.glob(
  ["/**/*.md", "!/.vitepress/**", "!/public/**", "!/superpowers/**", "!/404.private/**"],
  { query: "?raw", import: "default" },
) as Record<string, () => Promise<string>>;

/** relPath → post（取标题与日期） */
const postByRel = computed(() => {
  const map = new Map<string, Post>();
  for (const post of (posts.value?.sortPostsByDate ?? []) as Post[]) {
    map.set(desktopRelPath(post.relativePath), post);
  }
  return map;
});

const stemOf = (name: string): string => name.replace(/\.md$/i, "");

/** Linux 绝对路径（rel 为空 → docs 根） */
const absOf = (rel?: string): string => (rel ? `${DOCS_ROOT}/${rel}` : DOCS_ROOT);
const parentOf = (rel: string): string => rel.split("/").slice(0, -1).join("/");

/** 目录在前、按名字自然排序（01 < 02 < 10） */
function sortEntries(entries: FsEntry[]): void {
  entries.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name, "zh", { numeric: true });
  });
}

/** 按磁盘路径拼出目录树：根就是 docs/（/home/weno/docs） */
function buildTree(): FsDir {
  const root: FsDir = { kind: "dir", name: "docs", relPath: "", children: [] };
  for (const key of MD_KEYS) {
    const rel = key.replace(/^\/+/, "");
    const segments = rel.split("/");
    const name = segments.pop() || rel;
    let dir = root;
    for (const segment of segments) {
      let next = dir.children.find(
        (child): child is FsDir => child.kind === "dir" && child.name === segment,
      );
      if (!next) {
        next = {
          kind: "dir",
          name: segment,
          relPath: dir.relPath ? `${dir.relPath}/${segment}` : segment,
          children: [],
        };
        dir.children.push(next);
      }
      dir = next;
    }
    const post = postByRel.value.get(rel);
    const title = post?.title || stemOf(name);
    dir.children.push({
      kind: "file",
      name,
      title,
      relPath: rel,
      date: String(post?.date ?? "").slice(0, 10),
      url: post?.url,
    });
  }
  const walk = (dir: FsDir): void => {
    for (const child of dir.children) if (child.kind === "dir") walk(child);
    sortEntries(dir.children);
  };
  walk(root);
  return root;
}

const refreshKey = ref(0);
const tree = computed<FsDir>(() => {
  void refreshKey.value;
  return buildTree();
});

/** 当前路径（面包屑段）：空数组表示 docs 根 */
const path = ref<string[]>([]);
const backStack = ref<string[][]>([]);
const forwardStack = ref<string[][]>([]);
const query = ref("");
const selected = ref("");
const selectedRel = ref("");

const currentDir = computed<FsDir | null>(() => {
  let node: FsDir = tree.value;
  for (const segment of path.value) {
    const next = node.children.find(
      (child): child is FsDir => child.kind === "dir" && child.name === segment,
    );
    if (!next) return null;
    node = next;
  }
  return node;
});

const items = computed<FsEntry[]>(() => {
  const children = currentDir.value?.children ?? [];
  const q = query.value.trim().toLowerCase();
  if (!q) return [...children];
  return children.filter((child) =>
    child.kind === "dir"
      ? child.name.toLowerCase().includes(q)
      : child.name.toLowerCase().includes(q) || child.title.toLowerCase().includes(q),
  );
});

const crumbs = computed(() => {
  const list = [{ label: "docs", target: [] as string[], abs: DOCS_ROOT }];
  const acc: string[] = [];
  for (const segment of path.value) {
    acc.push(segment);
    list.push({ label: segment, target: [...acc], abs: absOf(acc.join("/")) });
  }
  return list;
});

/** 左侧「位置」：docs 根 + 磁盘一级目录（跟着目录结构实时生成） */
const places = computed(() => {
  const dirs = tree.value.children.filter((child): child is FsDir => child.kind === "dir");
  return [
    { label: "docs", target: [] as string[] },
    ...dirs.map((dir) => ({ label: dir.name, target: [dir.name] })),
  ];
});

function navigate(target: string[]): void {
  backStack.value.push([...path.value]);
  forwardStack.value = [];
  path.value = target;
  query.value = "";
  selected.value = "";
  selectedRel.value = "";
}

function goBack(): void {
  const prev = backStack.value.pop();
  if (!prev) return;
  forwardStack.value.push([...path.value]);
  path.value = prev;
  selected.value = "";
  selectedRel.value = "";
}

function goForward(): void {
  const next = forwardStack.value.pop();
  if (!next) return;
  backStack.value.push([...path.value]);
  path.value = next;
  selected.value = "";
  selectedRel.value = "";
}

function goUp(): void {
  if (!path.value.length) return;
  navigate(path.value.slice(0, -1));
}

function activate(entry: FsEntry): void {
  selected.value = entry.name;
  selectedRel.value = entry.relPath;
  if (entry.kind === "dir") {
    navigate([...path.value, entry.name]);
    return;
  }
  emit("open-article", { relPath: entry.relPath, title: entry.title });
}

function isPlaceActive(target: string[]): boolean {
  return path.value.length === target.length && path.value.every((segment, index) => segment === target[index]);
}

function itemHint(item: FsEntry): string {
  if (item.kind === "dir") return absOf(item.relPath);
  return item.title === stemOf(item.name) ? absOf(item.relPath) : `${absOf(item.relPath)} · ${item.title}`;
}

/* ---------- 右键菜单（Nautilus 风格） ---------- */
const rootEl = ref<HTMLElement | null>(null);
const menu = reactive({ open: false, x: 0, y: 0, items: [] as MenuItem[] });

function openMenu(event: MouseEvent, items: MenuItem[]): void {
  event.preventDefault();
  event.stopPropagation();
  const rect = rootEl.value?.getBoundingClientRect();
  const width = 216;
  const height = items.length * 34 + 16;
  menu.items = items;
  menu.x = Math.max(6, Math.min(event.clientX - (rect?.left ?? 0), (rect?.width ?? 800) - width - 6));
  menu.y = Math.max(6, Math.min(event.clientY - (rect?.top ?? 0), (rect?.height ?? 600) - height - 6));
  menu.open = true;
}

function closeMenu(): void {
  menu.open = false;
}

function runItem(item: MenuItem): void {
  closeMenu();
  item.run();
}

/** 复制到剪贴板 + 底部轻提示 */
const toast = ref("");
let toastTimer: ReturnType<typeof setTimeout> | undefined;

function copyText(text: string): void {
  void navigator.clipboard?.writeText(text).catch(() => undefined);
  toast.value = `已复制：${text}`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.value = "";
  }, 1800);
}

function entryMenu(event: MouseEvent, entry: FsEntry): void {
  selected.value = entry.name;
  selectedRel.value = entry.relPath;
  if (entry.kind === "dir") {
    openMenu(event, [
      { label: "打开", run: () => activate(entry) },
      { label: "在终端中打开", run: () => emit("open-terminal", { cwd: absOf(entry.relPath) }) },
      { label: "复制路径", run: () => copyText(absOf(entry.relPath)) },
      { label: "属性", run: () => void showProperties(entry) },
    ]);
    return;
  }
  const items: MenuItem[] = [{ label: "打开（阅读器）", run: () => activate(entry) }];
  if (entry.url) {
    items.push({
      label: "在页面中打开",
      run: () => window.open(withBase(`/${entry.url}`), "_blank", "noopener,noreferrer"),
    });
  }
  items.push(
    { label: "复制路径", run: () => copyText(absOf(entry.relPath)) },
    { label: "复制文件名", run: () => copyText(entry.name) },
    { label: "属性", run: () => void showProperties(entry) },
  );
  openMenu(event, items);
}

function blankMenu(event: MouseEvent): void {
  const rel = currentDir.value?.relPath ?? "";
  openMenu(event, [
    { label: "刷新", run: () => (refreshKey.value += 1) },
    { label: "在终端中打开当前目录", run: () => emit("open-terminal", { cwd: absOf(rel) }) },
    { label: "复制当前路径", run: () => copyText(absOf(rel)) },
  ]);
}

function placeMenu(event: MouseEvent, place: { label: string; target: string[] }): void {
  const rel = place.target.join("/");
  openMenu(event, [
    { label: "打开", run: () => navigate(place.target) },
    { label: "在终端中打开", run: () => emit("open-terminal", { cwd: absOf(rel) }) },
    { label: "复制路径", run: () => copyText(absOf(rel)) },
  ]);
}

/* ---------- 属性对话框 ---------- */
const info = reactive({
  open: false,
  kind: "file" as "file" | "dir",
  title: "",
  subtitle: "",
  rows: [] as PropRow[],
});
let infoToken = 0;

function countEntries(dir: FsDir): { dirs: number; files: number } {
  let dirs = 0;
  let files = 0;
  for (const child of dir.children) {
    if (child.kind === "dir") {
      dirs += 1;
      const inner = countEntries(child);
      dirs += inner.dirs;
      files += inner.files;
    } else {
      files += 1;
    }
  }
  return { dirs, files };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} 字节`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function showProperties(entry: FsEntry): Promise<void> {
  const token = ++infoToken;
  const abs = absOf(entry.relPath);
  const parent = absOf(parentOf(entry.relPath));
  if (entry.kind === "dir") {
    const { dirs, files } = countEntries(entry);
    info.kind = "dir";
    info.title = entry.name;
    info.subtitle = `${dirs} 个文件夹，${files} 个文件`;
    info.rows = [
      { label: "名称", value: entry.name },
      { label: "类型", value: "文件夹" },
      { label: "位置", value: parent },
      { label: "包含", value: `${dirs} 个文件夹、${files} 个文件` },
      { label: "路径", value: abs },
      { label: "权限", value: "只读（站点内容）" },
    ];
    info.open = true;
    return;
  }
  info.kind = "file";
  info.title = entry.name;
  info.subtitle = entry.title;
  info.rows = [
    { label: "名称", value: entry.name },
    { label: "类型", value: "Markdown 文档" },
    { label: "位置", value: parent },
    { label: "标题", value: entry.title },
    { label: "修改日期", value: entry.date || "—" },
    { label: "大小", value: "计算中…" },
    { label: "路径", value: abs },
    { label: "权限", value: "只读（站点内容）" },
  ];
  info.open = true;
  const loader = rawLoaders[`/${entry.relPath}`];
  if (!loader) {
    info.rows = info.rows.map((row) => (row.label === "大小" ? { ...row, value: "—" } : row));
    return;
  }
  try {
    const text = await loader();
    const size = formatBytes(new TextEncoder().encode(text).length);
    if (token !== infoToken) return;
    info.rows = info.rows.map((row) => (row.label === "大小" ? { ...row, value: size } : row));
  } catch {
    if (token !== infoToken) return;
    info.rows = info.rows.map((row) => (row.label === "大小" ? { ...row, value: "—" } : row));
  }
}

/* ---------- Esc 关闭菜单 / 属性窗 ---------- */
function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  if (menu.open) closeMenu();
  else if (info.open) info.open = false;
}

onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  if (toastTimer) clearTimeout(toastTimer);
});
</script>

<template>
  <div ref="rootEl" class="fm" @pointerdown="closeMenu">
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
            :title="crumb.abs"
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
          :title="place.label"
          @click="navigate(place.target)"
          @contextmenu.prevent.stop="placeMenu($event, place)"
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
      <div class="fm__main" @contextmenu.prevent.self="blankMenu($event)">
        <div v-if="items.length" class="fm__grid">
          <button
            v-for="item in items"
            :key="item.name"
            class="fm__item"
            :class="{ 'is-selected': selected === item.name }"
            type="button"
            :title="itemHint(item)"
            @click="activate(item)"
            @contextmenu.prevent.stop="entryMenu($event, item)"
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
            <span class="fm__name">{{ item.name }}</span>
            <span v-if="item.kind === 'file' && item.title !== stemOf(item.name)" class="fm__sub">
              {{ item.title }}
            </span>
          </button>
        </div>
        <p v-else class="fm__empty">这个文件夹是空的</p>
      </div>
    </div>

    <footer class="fm__status">
      <span>{{ items.length }} 个项目</span>
      <span v-if="selectedRel" class="fm__status-selected">{{ absOf(selectedRel) }}</span>
    </footer>

    <!-- 右键菜单（Nautilus 风格） -->
    <div
      v-if="menu.open"
      class="fm__menu"
      :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
      role="menu"
      @pointerdown.stop
      @contextmenu.prevent
    >
      <button
        v-for="item in menu.items"
        :key="item.label"
        class="fm__menu-item"
        type="button"
        role="menuitem"
        @click="runItem(item)"
      >
        {{ item.label }}
      </button>
    </div>

    <!-- 属性对话框（GNOME 属性窗） -->
    <div v-if="info.open" class="fm__mask" @pointerdown.self="info.open = false" @contextmenu.prevent>
      <div class="fm__dialog" role="dialog" aria-modal="true" :aria-label="`${info.title} 属性`">
        <header class="fm__dialog-head">
          <span class="fm__dialog-glyph" aria-hidden="true">
            <svg v-if="info.kind === 'dir'" viewBox="0 0 48 48">
              <path
                d="M4 12a4 4 0 0 1 4-4h10l4 5h18a4 4 0 0 1 4 4v19a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"
                fill="#62a0ea"
              />
              <path d="M4 17h40v19a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#99c1f1" />
            </svg>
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
          <div class="fm__dialog-titles">
            <p class="fm__dialog-title">{{ info.title }}</p>
            <p class="fm__dialog-sub">{{ info.subtitle }}</p>
          </div>
        </header>
        <dl class="fm__props">
          <template v-for="row in info.rows" :key="row.label">
            <dt>{{ row.label }}</dt>
            <dd :title="row.value">{{ row.value }}</dd>
          </template>
        </dl>
        <footer class="fm__dialog-foot">
          <button class="fm__btn" type="button" @click="info.open = false">关闭</button>
        </footer>
      </div>
    </div>

    <!-- 复制提示 -->
    <p v-if="toast" class="fm__toast" role="status">{{ toast }}</p>
  </div>
</template>

<style scoped>
.fm {
  position: relative;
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
  border-color: var(--os-accent, #e95420);
  box-shadow: 0 0 0 2px rgba(233, 84, 32, 0.22);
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
  background: var(--os-accent, #e95420);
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
  background: #f6f1ee;
}

.fm__item.is-selected {
  background: var(--os-accent-soft, #fdeae1);
  box-shadow: inset 0 0 0 1px var(--os-accent, #e95420);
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

/* ---------- 右侧菜单（Nautilus 风格） ---------- */
.fm__menu {
  position: absolute;
  z-index: 30;
  min-width: 208px;
  padding: 6px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.98);
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.1),
    0 14px 34px -10px rgba(0, 0, 0, 0.34);
  backdrop-filter: blur(12px);
}

.fm__menu-item {
  display: block;
  width: 100%;
  padding: 7px 12px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #1f1f1f;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.fm__menu-item:hover {
  background: var(--os-accent, #e95420);
  color: #fff;
}

/* ---------- 属性对话框 ---------- */
.fm__mask {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.34);
}

.fm__dialog {
  width: min(430px, 100%);
  overflow: hidden;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 26px 60px -18px rgba(0, 0, 0, 0.5);
  color: #1f1f1f;
}

.fm__dialog-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 18px 12px;
  background: linear-gradient(180deg, #ffffff 0%, #f3f2f4 100%);
  border-bottom: 1px solid #dcdbdf;
}

.fm__dialog-glyph svg {
  display: block;
  width: 42px;
  height: 42px;
}

.fm__dialog-titles {
  min-width: 0;
}

.fm__dialog-title {
  margin: 0;
  overflow: hidden;
  font-size: 14px;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fm__dialog-sub {
  margin: 2px 0 0;
  overflow: hidden;
  color: #77767b;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fm__props {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 7px 16px;
  margin: 0;
  padding: 14px 18px;
  font-size: 12.5px;
}

.fm__props dt {
  color: #77767b;
}

.fm__props dd {
  margin: 0;
  overflow-wrap: anywhere;
  font-weight: 600;
  text-align: right;
  user-select: text;
}

.fm__dialog-foot {
  display: flex;
  justify-content: flex-end;
  padding: 0 18px 16px;
}

.fm__btn {
  padding: 6px 16px;
  border: 1px solid #d6d5da;
  border-radius: 8px;
  background: #fff;
  color: #1f1f1f;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.fm__btn:hover {
  background: #f3f2f4;
}

/* ---------- 复制提示 ---------- */
.fm__toast {
  position: absolute;
  bottom: 46px;
  left: 50%;
  z-index: 50;
  max-width: calc(100% - 32px);
  margin: 0;
  padding: 6px 14px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.8);
  color: #fff;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
  transform: translateX(-50%);
}
</style>