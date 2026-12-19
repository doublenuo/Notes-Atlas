<script setup lang="ts">
import { computed, defineAsyncComponent, type Component } from "vue";

/**
 * 桌面窗口里的「静态页面」应用：把 @pages 下的 markdown 页面组件直接渲染出来
 * （关于 / 作者 / 隐私 / 免责声明 / 打赏），不需要 iframe，也不用离开桌面。
 */
const props = defineProps<{ path: string }>();

const modules = import.meta.glob("/@pages/*.md", { eager: false }) as Record<
  string,
  () => Promise<{ default: Component }>
>;

const cache = new Map<string, Component>();

const component = computed<Component | null>(() => {
  const loader = modules[props.path];
  if (!loader) return null;
  const hit = cache.get(props.path);
  if (hit) return hit;
  const asyncComponent = defineAsyncComponent(loader);
  cache.set(props.path, asyncComponent);
  return asyncComponent;
});
</script>

<template>
  <div class="pw vp-doc">
    <component :is="component" v-if="component" />
    <p v-else class="pw__empty">页面不存在：{{ path }}</p>
  </div>
</template>

<style scoped>
.pw {
  height: 100%;
  padding: 6px 22px 28px;
  overflow-y: auto;
  background: #fff;
  color: #1f1f1f;
}

.pw__empty {
  margin: 30px 0;
  color: #77767b;
  font-size: 13px;
  text-align: center;
}
</style>
