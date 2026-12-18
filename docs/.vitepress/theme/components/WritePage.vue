<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { withBase } from "vitepress";
import { AuthApiError } from "../auth/client";
import { useAuth } from "../auth/useAuth";
import {
  fetchAdminFile,
  fetchAdminStatus,
  fetchAdminTree,
  saveAdminFile,
  type AdminTree,
} from "../admin/client";
import { applyMarkdownAction, countWords, renderMarkdown, type MarkdownAction } from "../admin/markdown";

/**
 * 站长在线编辑器（/write）：移动端可用的「新建 / 编辑文章」页面。
 *
 * - 入口：文章页顶部「编辑」按钮（仅管理员可见，带 ?path=docs/xxx.md）、个人中心「写文章」
 * - 鉴权完全由后端 /api/admin/* 判定（401/403/409/503 都会转成可读提示）
 * - 保存走 GitHub Contents API，提交到 main 后由 CI 重新构建发布，所以保存成功 ≠ 站点立刻更新
 */

const { user, ready, openLogin } = useAuth();

type Mode = "new" | "edit";
type TemplateKind = "blank" | "article" | "question" | "code";

const mode = ref<Mode>("new");
const path = ref("");
const sha = ref("");
const content = ref("");
const loading = ref(false);
const saving = ref(false);
const error = ref("");
const notice = ref("");
const commitUrl = ref("");
/** 本地模式的发布进度（保存后轮询 /api/admin/status：推送到仓库等 CI 构建） */
const publishMessage = ref("");
let pollTimer: ReturnType<typeof setInterval> | undefined;
const previewMode = ref(false);
const tree = ref<AdminTree | null>(null);
const dir = ref("docs");
const fileName = ref("");
const template = ref<TemplateKind>("article");
const editor = ref<HTMLTextAreaElement | null>(null);

/** 最近一次由模板生成的内容：用于判断用户是否已经手改过，避免切模板时覆盖手写内容 */
let lastGenerated = "";
/** 载入时的内容：用于「未保存」提示与离开提醒 */
let initialContent = "";

const isAdmin = computed(() => Boolean(user.value?.isAdmin));
const words = computed(() => countWords(content.value));
const previewHtml = computed(() => renderMarkdown(content.value));
const dirty = computed(() => content.value !== initialContent);

const dirOptions = computed(() => {
  const root = tree.value?.root ?? "docs";
  const dirs = tree.value?.dirs ?? [];
  return [root, ...dirs.filter((item) => item !== root)];
});

const newPath = computed(() => {
  const name = fileName.value.trim().replace(/\.md$/i, "");
  if (!name) return "";
  const base = dir.value.replace(/\/+$/, "");
  return `${base}/${name}.md`;
});

const currentPath = computed(() => (mode.value === "edit" ? path.value : newPath.value));

function stamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(
    now.getMinutes(),
  )}:${pad(now.getSeconds())}`;
}

function buildTemplate(kind: TemplateKind, name: string): string {
  const title = name.trim() || "未命名文章";
  switch (kind) {
    case "article":
      return `---\ntitle: ${title}\ndate: ${stamp()}\n---\n\n# ${title}\n\n`;
    case "question":
      return `---\ntitle: ${title}\nlevel: L1\nfreq: 1\ntags:\n  - \n---\n\n# ${title}\n\n**答**：\n\n**易错**：\n`;
    case "code":
      return `---\ntitle: ${title}\nlevel: L1\nfreq: 1\ntype: code\ntags:\n  - 手撕代码\n---\n\n# ${title}\n\n\`\`\`python\n\n\`\`\`\n\n## 复杂度\n\n`;
    default:
      return "";
  }
}

function applyTemplate() {
  if (mode.value !== "new") return;
  // 内容为空或仍等于上次模板生成的内容时才覆盖，避免冲掉用户手写的内容
  if (content.value && content.value !== lastGenerated) return;
  const next = buildTemplate(template.value, fileName.value);
  content.value = next;
  lastGenerated = next;
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = undefined;
  }
}

async function pollBuild() {
  try {
    const status = await fetchAdminStatus();
    const build = status?.build;
    if (!build) {
      stopPolling();
      return;
    }
    if (build.building) {
      publishMessage.value = "正在推送到仓库…";
      return;
    }
    stopPolling();
    if (build.lastOk) {
      publishMessage.value = "已推送，CI 构建完成后站点更新（约 1–2 分钟）";
    } else {
      publishMessage.value = build.lastMessage || "推送失败，请稍后重试";
    }
  } catch {
    // 单次状态查询失败不打断轮询
  }
}

function startPolling() {
  stopPolling();
  publishMessage.value = "正在推送到仓库…";
  let ticks = 0;
  pollTimer = setInterval(() => {
    ticks += 1;
    if (ticks > 120) {
      stopPolling();
      publishMessage.value = "推送仍在进行，稍后刷新站点查看";
      return;
    }
    void pollBuild();
  }, 3000);
  void pollBuild();
}

function syncUrl(nextPath: string) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.set("path", nextPath);
  window.history.replaceState({}, "", url);
}

async function loadFile(target: string) {
  loading.value = true;
  error.value = "";
  try {
    const file = await fetchAdminFile(target);
    path.value = file.path;
    sha.value = file.sha;
    content.value = file.content;
    initialContent = file.content;
    lastGenerated = file.content;
    mode.value = "edit";
  } catch (e) {
    error.value = e instanceof Error ? e.message : "读取文件失败";
  } finally {
    loading.value = false;
  }
}

let bootstrapped = false;
async function bootstrap() {
  if (bootstrapped || !isAdmin.value) return;
  bootstrapped = true;

  try {
    tree.value = await fetchAdminTree();
    const root = tree.value.root;
    if (!dirOptions.value.includes(dir.value)) dir.value = root;
  } catch {
    // 目录清单拉不到不阻断编辑：新建时仍可用默认 docs 目录
  }

  if (mode.value === "edit" && path.value) {
    await loadFile(path.value);
  } else {
    content.value = buildTemplate(template.value, fileName.value);
    lastGenerated = content.value;
    initialContent = "";
  }
}

watch(
  () => [ready.value, isAdmin.value] as const,
  ([isReady, admin]) => {
    if (!isReady || !admin) return;
    void bootstrap();
  },
  { immediate: true },
);

watch(fileName, () => {
  // 文件名变化时同步模板里的标题（仅当内容还没被手改过）
  applyTemplate();
});

async function runAction(action: MarkdownAction) {
  if (previewMode.value) {
    previewMode.value = false;
    await nextTick();
  }
  const el = editor.value;
  if (!el) return;
  const next = applyMarkdownAction(
    { value: content.value, start: el.selectionStart, end: el.selectionEnd },
    action,
  );
  content.value = next.value;
  await nextTick();
  el.focus();
  el.setSelectionRange(next.start, next.end);
}

async function save() {
  error.value = "";
  notice.value = "";
  commitUrl.value = "";
  publishMessage.value = "";
  stopPolling();

  const target = currentPath.value;
  if (!target) {
    error.value = "先填写文件名";
    return;
  }
  if (!content.value.trim()) {
    error.value = "内容不能为空";
    return;
  }

  saving.value = true;
  try {
    const result = await saveAdminFile({
      path: target,
      content: content.value,
      ...(mode.value === "edit" && sha.value ? { sha: sha.value } : {}),
    });
    sha.value = result.sha;
    path.value = result.path;
    commitUrl.value = result.commitUrl;
    initialContent = content.value;
    lastGenerated = content.value;
    mode.value = "edit";
    syncUrl(result.path);
    if (result.commitUrl || result.commitSha) {
      // github 模式：提交到仓库，等 CI 构建
      notice.value = `已提交到仓库（${result.commitSha.slice(0, 7) || "commit"}），CI 构建完成后站点更新，约 1–2 分钟。`;
    } else {
      // local 模式：文件已写到服务器，后台正在 git push 触发 CI
      notice.value = "已保存到服务器";
      startPolling();
    }
  } catch (e) {
    if (e instanceof AuthApiError) {
      if (e.status === 409) {
        error.value = "文件已在别处被修改，或这个文件名已存在。刷新页面重新载入后再保存。";
      } else if (e.status === 401) {
        error.value = "登录状态已失效，请重新登录后再保存。";
      } else {
        error.value = e.message;
      }
    } else {
      error.value = e instanceof Error ? e.message : "保存失败，请稍后重试";
    }
  } finally {
    saving.value = false;
  }
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (!dirty.value) return;
  event.preventDefault();
  event.returnValue = "";
}

onMounted(() => {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  const target = params.get("path") ?? "";
  if (target) {
    mode.value = "edit";
    path.value = target;
  }
  window.addEventListener("beforeunload", handleBeforeUnload);
});

onBeforeUnmount(() => {
  stopPolling();
  if (typeof window !== "undefined") {
    window.removeEventListener("beforeunload", handleBeforeUnload);
  }
});
</script>

<template>
  <div class="write-page" data-pagefind-ignore>
    <header class="write-bar">
      <a class="write-bar__back" :href="withBase('/')">← 返回</a>
      <h1 class="write-bar__title">{{ mode === "edit" ? "编辑文章" : "新建文章" }}</h1>
      <button
        v-if="isAdmin"
        class="write-bar__save"
        type="button"
        :disabled="saving || loading"
        @click="save"
      >
        {{ saving ? "保存中…" : mode === "edit" ? "保存" : "创建" }}
      </button>
    </header>

    <section v-if="!ready" class="write-card">正在读取登录状态…</section>

    <section v-else-if="!isAdmin" class="write-card">
      <h2>需要站长账号</h2>
      <p v-if="user">当前账号（{{ user.nick }}）没有编辑权限，请用管理员账号登录。</p>
      <p v-else>在线编辑只对管理员开放，登录后即可编辑与新建文章。</p>
      <button class="write-btn write-btn--primary" type="button" @click="openLogin('登录后即可编辑文章')">
        登录
      </button>
    </section>

    <template v-else>
      <section v-if="mode === 'new'" class="write-meta">
        <label class="write-field">
          <span>目录</span>
          <select v-model="dir">
            <option v-for="item in dirOptions" :key="item" :value="item">{{ item }}</option>
          </select>
        </label>
        <label class="write-field">
          <span>文件名</span>
          <input v-model="fileName" type="text" placeholder="例如：PPO与TRPO的区别" autocomplete="off" />
        </label>
        <label class="write-field">
          <span>模板</span>
          <select v-model="template" @change="applyTemplate">
            <option value="blank">空白</option>
            <option value="article">文章（title / date）</option>
            <option value="question">知识卡片 · 面试题（level / freq）</option>
            <option value="code">知识卡片 · 手撕代码（type: code）</option>
          </select>
        </label>
      </section>

      <p class="write-path">{{ currentPath || "docs/…" }}</p>

      <p v-if="error" class="write-alert" role="alert">{{ error }}</p>
      <p v-if="notice" class="write-notice" role="status">
        {{ notice }}
        <a v-if="commitUrl" :href="commitUrl" target="_blank" rel="noopener">查看 commit ↗</a>
      </p>
      <p v-if="publishMessage" class="write-notice" role="status">{{ publishMessage }}</p>

      <div class="write-toolbar" role="toolbar" aria-label="Markdown 工具栏">
        <button type="button" title="二级标题" @click="runAction('h2')">H2</button>
        <button type="button" title="三级标题" @click="runAction('h3')">H3</button>
        <button type="button" title="加粗" @click="runAction('bold')"><b>B</b></button>
        <button type="button" title="斜体" @click="runAction('italic')"><i>I</i></button>
        <button type="button" title="行内代码" @click="runAction('code')">`代码`</button>
        <button type="button" title="行内公式" @click="runAction('math')">$公式</button>
        <button type="button" title="引用" @click="runAction('quote')">引用</button>
        <button type="button" title="无序列表" @click="runAction('ul')">列表</button>
        <button type="button" title="有序列表" @click="runAction('ol')">1.</button>
        <button type="button" title="链接" @click="runAction('link')">链接</button>
        <button type="button" title="代码块" @click="runAction('codeblock')">代码块</button>
        <button type="button" title="表格" @click="runAction('table')">表格</button>
        <button type="button" title="分割线" @click="runAction('divider')">—</button>
      </div>

      <textarea
        v-if="!previewMode"
        ref="editor"
        v-model="content"
        class="write-editor"
        spellcheck="false"
        autocapitalize="off"
        placeholder="在这里写 Markdown…"
      ></textarea>
      <div v-else class="write-preview vp-doc" v-html="previewHtml"></div>

      <footer class="write-foot">
        <span class="write-foot__count">{{ words }} 字</span>
        <span v-if="dirty" class="write-foot__dirty">未保存</span>
        <button class="write-toggle" type="button" @click="previewMode = !previewMode">
          {{ previewMode ? "继续编辑" : "预览" }}
        </button>
      </footer>
    </template>
  </div>
</template>

<style scoped>
.write-page {
  max-width: 1040px;
  margin: 0 auto;
  padding: 4px 16px 48px;
  color: var(--vp-c-text-1);
}

.write-bar {
  position: sticky;
  top: var(--vp-nav-height, 64px);
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
  padding: 12px 0;
  border-bottom: 1px solid var(--vp-c-divider);
  background-color: var(--vp-c-bg);
}

.write-bar__back {
  flex: none;
  color: var(--vp-c-text-2);
  font-size: 13px;
  text-decoration: none;
}

.write-bar__back:hover {
  color: var(--vp-c-brand-1);
}

.write-bar__title {
  flex: 1;
  margin: 0;
  border: 0;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.4;
}

.write-bar__save {
  flex: none;
  padding: 7px 16px;
  border: 0;
  border-radius: 999px;
  background-color: var(--vp-c-brand-1);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.2s ease;
}

.write-bar__save:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.write-card {
  padding: 24px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 14px;
  background-color: var(--vp-c-bg-soft);
  font-size: 14px;
  line-height: 1.8;
}

.write-card h2 {
  margin: 0 0 8px;
  border: 0;
  font-size: 17px;
}

.write-card p {
  margin: 0 0 14px;
  color: var(--vp-c-text-2);
}

.write-btn {
  padding: 8px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  background-color: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 14px;
  cursor: pointer;
}

.write-btn--primary {
  border-color: transparent;
  background-color: var(--vp-c-brand-1);
  color: #fff;
  font-weight: 600;
}

.write-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px;
  margin-bottom: 10px;
}

.write-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--vp-c-text-2);
}

.write-field select,
.write-field input {
  width: 100%;
  height: 38px;
  padding: 0 10px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background-color: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-size: 14px;
}

.write-path {
  margin: 0 0 10px;
  color: var(--vp-c-text-3);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  word-break: break-all;
}

.write-alert {
  margin: 0 0 10px;
  padding: 10px 14px;
  border-radius: 10px;
  background-color: var(--vp-c-danger-soft);
  color: var(--vp-c-danger-1);
  font-size: 13px;
  line-height: 1.6;
}

.write-notice {
  margin: 0 0 10px;
  padding: 10px 14px;
  border-radius: 10px;
  background-color: var(--vp-c-brand-soft);
  color: var(--vp-c-text-1);
  font-size: 13px;
  line-height: 1.6;
}

.write-notice a {
  color: var(--vp-c-brand-1);
  font-weight: 600;
}

.write-toolbar {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 8px 0;
  -webkit-overflow-scrolling: touch;
}

.write-toolbar button {
  flex: none;
  min-width: 40px;
  padding: 6px 10px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background-color: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
}

.write-toolbar button:active {
  background-color: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.write-editor {
  display: block;
  width: 100%;
  min-height: 60dvh;
  padding: 14px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background-color: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 14.5px;
  line-height: 1.75;
  resize: vertical;
  tab-size: 2;
}

.write-editor:focus {
  border-color: var(--vp-c-brand-1);
  outline: none;
}

.write-preview {
  min-height: 60dvh;
  padding: 8px 4px;
}

.write-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0 0;
  color: var(--vp-c-text-3);
  font-size: 12px;
}

.write-foot__dirty {
  color: var(--vp-c-warning-1);
}

.write-toggle {
  margin-left: auto;
  padding: 6px 14px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  background-color: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 13px;
  cursor: pointer;
}

.write-toggle:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

@media (max-width: 768px) {
  .write-page {
    padding: 0 12px 40px;
  }

  .write-bar {
    top: var(--vp-nav-height-mobile, 48px);
  }

  .write-editor {
    min-height: 55dvh;
    font-size: 16px;
  }

  .write-preview {
    min-height: 55dvh;
  }
}
</style>
