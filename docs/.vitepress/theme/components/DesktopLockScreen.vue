<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";

/**
 * 锁屏（Ubuntu / GNOME 风格）：模糊壁纸 + 顶部大时钟 + 底部用户头像。
 * 点击任意处或按 Enter → 出现密码框（GNOME 的两步解锁），提交后解锁；
 * Web 桌面不校验密码（私密文档仍有自己的密码门）。
 */

const props = defineProps<{
  wallpaper: string;
  user?: { nick?: string; avatarUrl?: string } | null;
}>();

const emit = defineEmits<{ (e: "unlock"): void }>();

const now = ref(new Date());
const step = ref<"clock" | "auth">("clock");
const password = ref("");
const inputEl = ref<HTMLInputElement | null>(null);
let timer: ReturnType<typeof setInterval> | undefined;

function openAuth(): void {
  step.value = "auth";
  void nextTick(() => inputEl.value?.focus());
}

function cancelAuth(): void {
  step.value = "clock";
  password.value = "";
}

function submit(): void {
  emit("unlock");
}

function onBackdropClick(): void {
  if (step.value === "clock") openAuth();
  else cancelAuth();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    if (step.value === "auth") cancelAuth();
    else emit("unlock");
    return;
  }
  if (step.value === "clock" && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    openAuth();
  }
}

onMounted(() => {
  timer = setInterval(() => {
    now.value = new Date();
  }, 1000);
  window.addEventListener("keydown", onKeydown);
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
  window.removeEventListener("keydown", onKeydown);
});

const clock = computed(
  () => `${String(now.value.getHours()).padStart(2, "0")}:${String(now.value.getMinutes()).padStart(2, "0")}`,
);
const date = computed(() =>
  new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(now.value),
);
const nick = computed(() => props.user?.nick || "weno");
const initial = computed(() => nick.value.trim().slice(0, 1).toUpperCase() || "W");
</script>

<template>
  <div class="lock" role="dialog" aria-label="锁屏" :style="{ backgroundImage: props.wallpaper }" @click="onBackdropClick">
    <div class="lock__veil" aria-hidden="true"></div>

    <div class="lock__center">
      <p class="lock__clock">{{ clock }}</p>
      <p class="lock__date">{{ date }}</p>
    </div>

    <div class="lock__user">
      <img
        v-if="props.user?.avatarUrl"
        class="lock__avatar"
        :src="props.user.avatarUrl"
        alt=""
        referrerpolicy="no-referrer"
      />
      <span v-else class="lock__avatar lock__avatar--text" aria-hidden="true">{{ initial }}</span>
      <p class="lock__name">{{ nick }}</p>

      <form v-if="step === 'auth'" class="lock__form" @submit.prevent="submit" @click.stop>
        <input
          ref="inputEl"
          v-model="password"
          class="lock__input"
          type="password"
          placeholder="密码"
          aria-label="密码"
          autocomplete="off"
        />
        <button class="lock__submit" type="submit" aria-label="解锁">→</button>
      </form>

      <p class="lock__hint">
        {{ step === "auth" ? "任意密码即可解锁（Web 桌面不校验）· Esc 返回" : "点击任意处或按 Enter 解锁" }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.lock {
  position: fixed;
  inset: 0;
  z-index: 950;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: 9vh 24px 7vh;
  background-position: center;
  background-size: cover;
  color: #fff;
  cursor: pointer;
  user-select: none;
}

.lock__veil {
  position: absolute;
  inset: 0;
  background: rgba(10, 8, 16, 0.42);
  backdrop-filter: blur(20px) saturate(1.15);
}

.lock__center,
.lock__user {
  position: relative;
  text-align: center;
}

.lock__clock {
  margin: 0;
  font-size: clamp(52px, 12vw, 98px);
  font-weight: 300;
  letter-spacing: 0.03em;
  line-height: 1.05;
  text-shadow: 0 6px 30px rgba(0, 0, 0, 0.45);
}

.lock__date {
  margin: 10px 0 0;
  color: rgba(255, 255, 255, 0.82);
  font-size: clamp(13px, 2vw, 17px);
  font-weight: 600;
  letter-spacing: 0.06em;
}

.lock__avatar {
  width: 86px;
  height: 86px;
  border-radius: 50%;
  object-fit: cover;
  box-shadow:
    0 0 0 3px rgba(255, 255, 255, 0.35),
    0 14px 34px -12px rgba(0, 0, 0, 0.6);
}

.lock__avatar--text {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.22);
  font-size: 34px;
  font-weight: 700;
}

.lock__name {
  margin: 12px 0 4px;
  font-size: 16px;
  font-weight: 700;
}

.lock__hint {
  margin: 0;
  color: rgba(255, 255, 255, 0.66);
  font-size: 12.5px;
}

.lock__form {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px auto 8px;
  width: min(280px, 80vw);
}

.lock__input {
  flex: 1;
  height: 40px;
  padding: 0 14px;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.35);
  color: #fff;
  font: inherit;
  font-size: 14px;
  outline: none;
}

.lock__input::placeholder {
  color: rgba(255, 255, 255, 0.6);
}

.lock__input:focus {
  border-color: var(--os-accent, #e95420);
  box-shadow: 0 0 0 2px rgba(233, 84, 32, 0.35);
}

.lock__submit {
  flex: none;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  background: var(--os-accent, #e95420);
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
}

.lock__submit:hover {
  background: var(--os-accent-hover, #c7461a);
}
</style>
