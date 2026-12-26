<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useData, withBase } from "vitepress";
import { AuthApiError } from "../auth/client";
import { useAuth } from "../auth/useAuth";
import {
  fetchSecretDoc,
  fetchSecretDocs,
  fetchSecretSession,
  lockSecret,
  unlockSecret,
  type SecretDocDetail,
  type SecretDocSummary,
} from "../secret/client";

/**
 * 私密文档页面（/secret）：输入全局密码解锁，左侧列出全部 secret: true 的文档，
 * 点击后展示由 auth-gateway 渲染好的 HTML（markdown-it + KaTeX，html: false 已防注入）。
 * 文档本身在站点构建时被排除（见 docs/.vitepress/plugins/secretDocs.js）。
 */
// 桌面窗口里渲染时由 DesktopOS 传 heading/desc；作为独立页面（/secret）时回退到 frontmatter
const props = defineProps<{ heading?: string; desc?: string }>();
const { frontmatter } = useData();
const { user } = useAuth();

const loading = ref(true);
const configured = ref(true);
const unlocked = ref(false);
const password = ref("");
const unlocking = ref(false);
const error = ref("");

const docs = ref<SecretDocSummary[]>([]);
const currentPath = ref("");
const current = ref<SecretDocDetail | null>(null);
const docLoading = ref(false);
const docError = ref("");

const isAdmin = computed(() => Boolean(user.value?.isAdmin));
const pageTitle = computed(() => {
  if (props.heading) return props.heading;
  const title = frontmatter.value.title;
  return typeof title === "string" && title.trim() ? title.trim() : "私密文档";
});
const desc = computed(() => {
  if (props.desc) return props.desc;
  const fm = frontmatter.value as { desc?: string; description?: string };
  return fm.desc || fm.description || "带密码保护的私密笔记。";
});
const editHref = computed(() =>
  current.value ? `${withBase("/write")}?path=${encodeURIComponent(current.value.path)}` : withBase("/write"),
);

function messageOf(e: unknown, fallback: string): string {
  return e instanceof AuthApiError || e instanceof Error ? e.message || fallback : fallback;
}

async function bootstrap() {
  loading.value = true;
  error.value = "";
  try {
    const session = await fetchSecretSession();
    configured.value = session.configured;
    unlocked.value = session.unlocked;
    if (session.unlocked) await loadDocs();
  } catch (e) {
    error.value = messageOf(e, "读取解锁状态失败，请稍后再试");
  } finally {
    loading.value = false;
  }
}

async function loadDocs() {
  const { docs: list } = await fetchSecretDocs();
  docs.value = list;
  if (list.length && !currentPath.value) await openDoc(list[0]!.path);
}

async function openDoc(path: string) {
  currentPath.value = path;
  docLoading.value = true;
  docError.value = "";
  try {
    current.value = await fetchSecretDoc(path);
  } catch (e) {
    current.value = null;
    docError.value = messageOf(e, "读取文档失败");
  } finally {
    docLoading.value = false;
  }
}

async function submitUnlock() {
  if (unlocking.value || !password.value) return;
  unlocking.value = true;
  error.value = "";
  try {
    await unlockSecret(password.value);
    unlocked.value = true;
    password.value = "";
    await loadDocs();
  } catch (e) {
    error.value = messageOf(e, "解锁失败，请重试");
  } finally {
    unlocking.value = false;
  }
}

async function lock() {
  try {
    await lockSecret();
  } catch {
    // 清 cookie 失败也照样把界面锁回去
  }
  unlocked.value = false;
  docs.value = [];
  current.value = null;
  currentPath.value = "";
}

onMounted(() => void bootstrap());
</script>

<template>
  <div class="secret-page" data-pagefind-ignore>
    <header class="secret-hero">
      <p class="secret-kicker">PRIVATE DOCS · 私密文档</p>
      <h1 class="secret-title">{{ pageTitle }}<span class="secret-title__dot">.</span></h1>
      <p class="secret-hero__desc">{{ desc }}</p>
    </header>

    <p v-if="loading" class="secret-card">正在读取解锁状态…</p>

    <p v-else-if="!configured" class="secret-card">
      服务端还没有配置私密文档密码（<code>SECRET_DOC_PASSWORD</code>），暂时无法解锁。
    </p>

    <section v-else-if="!unlocked" class="secret-card secret-lock">
      <h2>输入访问密码</h2>
      <form class="secret-form" @submit.prevent="submitUnlock">
        <input
          v-model="password"
          class="secret-input"
          type="password"
          placeholder="访问密码"
          autocomplete="current-password"
          aria-label="访问密码"
        />
        <button class="secret-btn" type="submit" :disabled="unlocking || !password">
          {{ unlocking ? "解锁中…" : "解锁" }}
        </button>
      </form>
      <p v-if="error" class="secret-alert" role="alert">{{ error }}</p>
    </section>

    <div v-else class="secret-layout">
      <aside class="secret-list" aria-label="私密文档列表">
        <div class="secret-list__head">
          <span>{{ docs.length }} 篇私密文档</span>
          <button class="secret-link-btn" type="button" @click="lock">锁定</button>
        </div>
        <ul v-if="docs.length">
          <li v-for="doc in docs" :key="doc.path">
            <button
              type="button"
              class="secret-list__item"
              :class="{ 'is-active': doc.path === currentPath }"
              @click="openDoc(doc.path)"
            >
              {{ doc.title }}
            </button>
          </li>
        </ul>
        <p v-else class="secret-list__empty">
          还没有私密文档：在任意 md 的 frontmatter 里写 <code>secret: true</code> 即可。
        </p>
      </aside>

      <main class="secret-content">
        <p v-if="docLoading" class="secret-card">正在读取文档…</p>
        <p v-else-if="docError" class="secret-alert" role="alert">{{ docError }}</p>
        <template v-else-if="current">
          <div class="secret-content__head">
            <span class="secret-path">{{ current.path }}</span>
            <a v-if="isAdmin" class="secret-edit" :href="editHref">编辑 ↗</a>
          </div>
          <!-- eslint-disable-next-line vue/no-v-html -- gateway 侧 markdown-it 用 html:false，无注入 -->
          <div class="vp-doc secret-body" v-html="current.html"></div>
        </template>
        <p v-else class="secret-card">从左侧选一篇私密文档开始阅读。</p>
      </main>
    </div>
  </div>
</template>

<style scoped>
.secret-page {
  max-width: 1100px;
  margin: 0 auto;
  padding: 8px 16px 48px;
  color: var(--vp-c-text-1);
}

.secret-hero {
  padding: 18px 0 22px;
  border-bottom: 1px solid var(--vp-c-divider);
}

.secret-kicker {
  margin: 0 0 10px;
  color: var(--vp-c-brand-1);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.secret-title {
  margin: 0;
  font-size: clamp(28px, 4vw, 40px);
  font-weight: 800;
  line-height: 1.15;
}

.secret-title__dot {
  color: var(--vp-c-brand-1);
}

.secret-hero__desc {
  max-width: 640px;
  margin: 14px 0 0;
  color: var(--vp-c-text-2);
  font-size: 15px;
  line-height: 1.75;
}

.secret-card {
  margin: 24px 0 0;
  padding: 22px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 14px;
  background-color: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.8;
}

.secret-lock h2 {
  margin: 0 0 14px;
  border: 0;
  font-size: 18px;
  color: var(--vp-c-text-1);
}

.secret-form {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.secret-input {
  flex: 1 1 220px;
  height: 42px;
  padding: 0 14px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background-color: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 15px;
}

.secret-input:focus {
  border-color: var(--vp-c-brand-1);
  outline: none;
}

.secret-btn {
  flex: none;
  height: 42px;
  padding: 0 22px;
  border: 0;
  border-radius: 10px;
  background-color: var(--vp-c-brand-1);
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}

.secret-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.secret-alert {
  margin: 12px 0 0;
  padding: 10px 14px;
  border-radius: 10px;
  background-color: var(--vp-c-danger-soft);
  color: var(--vp-c-danger-1);
  font-size: 13px;
  line-height: 1.6;
}

.secret-layout {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: 28px;
  align-items: start;
  margin-top: 22px;
}

.secret-list {
  position: sticky;
  top: calc(var(--vp-nav-height, 64px) + 16px);
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background-color: var(--vp-c-bg-soft);
  padding: 10px;
}

.secret-list__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 6px 10px;
  color: var(--vp-c-text-3);
  font-size: 12px;
}

.secret-link-btn {
  padding: 2px 8px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  background-color: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: 12px;
  cursor: pointer;
}

.secret-link-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.secret-list ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.secret-list__item {
  display: block;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.5;
  text-align: left;
  cursor: pointer;
}

.secret-list__item:hover {
  background-color: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.secret-list__item.is-active {
  background-color: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-weight: 600;
}

.secret-list__empty {
  margin: 6px;
  color: var(--vp-c-text-3);
  font-size: 13px;
  line-height: 1.7;
}

.secret-content {
  min-width: 0;
}

.secret-content__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}

.secret-path {
  color: var(--vp-c-text-3);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  word-break: break-all;
}

.secret-edit {
  flex: none;
  color: var(--vp-c-brand-1);
  font-size: 13px;
  text-decoration: none;
}

.secret-body {
  border-top: 1px solid var(--vp-c-divider);
  padding-top: 6px;
}

@media (max-width: 900px) {
  .secret-layout {
    grid-template-columns: 1fr;
    gap: 16px;
  }

  .secret-list {
    position: static;
  }
}
</style>
