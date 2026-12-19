<script setup lang="ts">
import { computed } from "vue";
import { withBase } from "vitepress";
import { useAuth } from "../auth/useAuth";

/**
 * 桌面「欢迎」应用：替代原来的站点首页（hero + 书摘），给出问候与快捷入口。
 */
const emit = defineEmits<{ (e: "open", id: string): void }>();

const { user } = useAuth();

const greeting = computed(() => {
  const hour = new Date().getHours();
  if (hour < 6) return "夜深了";
  if (hour < 12) return "早上好";
  if (hour < 14) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
});

const shortcuts = [
  { id: "articles", label: "文章清单", icon: "📄" },
  { id: "cards", label: "知识卡片", icon: "🃏" },
  { id: "secret", label: "私密文档", icon: "🔒" },
  { id: "moments", label: "朋友圈", icon: "💭" },
  { id: "projects", label: "项目实践", icon: "🚀" },
  { id: "write", label: "写文章", icon: "✍️" },
];
</script>

<template>
  <div class="ww">
    <div class="ww__hero">
      <p class="ww__kicker">WELCOME · 欢迎</p>
      <h1 class="ww__title">{{ greeting }}，{{ user ? user.nick : "陌生人" }}<span>.</span></h1>
      <p class="ww__desc">
        这里是 Weno 的个人 Web 桌面：文章、知识卡片、私密笔记、朋友圈和项目都在左边 Dock 和「活动」应用菜单里，
        窗口可以随意拖动、缩放、最大化。
      </p>
    </div>

    <div class="ww__grid">
      <button v-for="item in shortcuts" :key="item.id" class="ww__card" type="button" @click="emit('open', item.id)">
        <span class="ww__icon" aria-hidden="true">{{ item.icon }}</span>
        <span class="ww__label">{{ item.label }}</span>
      </button>
    </div>

    <div class="ww__foot">
      <span>想按传统网页方式浏览？</span>
      <a class="ww__link" :href="withBase('/home')">旧版首页</a>
      <a class="ww__link" :href="withBase('/articles')">经典视图 ↗</a>
    </div>
  </div>
</template>

<style scoped>
.ww {
  display: flex;
  flex-direction: column;
  justify-content: center;
  height: 100%;
  padding: 28px 30px;
  overflow-y: auto;
  background:
    radial-gradient(700px 320px at 88% -10%, rgba(154, 74, 140, 0.18), transparent 70%),
    #fafafb;
  color: #1f1f1f;
}

.ww__kicker {
  margin: 0 0 10px;
  color: #77216f;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.16em;
}

.ww__title {
  margin: 0;
  font-size: clamp(26px, 4vw, 36px);
  font-weight: 800;
  line-height: 1.2;
}

.ww__title span {
  color: #77216f;
}

.ww__desc {
  max-width: 620px;
  margin: 14px 0 0;
  color: #5e5c64;
  font-size: 14px;
  line-height: 1.8;
}

.ww__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  gap: 10px;
  margin-top: 24px;
}

.ww__card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid #e3e2e6;
  border-radius: 12px;
  background: #fff;
  color: inherit;
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    transform 0.15s ease,
    box-shadow 0.15s ease;
}

.ww__card:hover {
  border-color: #3584e4;
  box-shadow: 0 8px 18px -10px rgba(53, 132, 228, 0.5);
  transform: translateY(-1px);
}

.ww__icon {
  font-size: 19px;
  line-height: 1;
}

.ww__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 26px;
  color: #77767b;
  font-size: 12.5px;
}

.ww__link {
  color: #1c71d8;
  font-weight: 600;
  text-decoration: none;
}

.ww__link:hover {
  text-decoration: underline;
}
</style>
