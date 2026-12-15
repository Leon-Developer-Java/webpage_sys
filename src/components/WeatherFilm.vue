<template>
  <section class="intro" aria-label="智慧气象功能演示">
    <div class="backdrop" aria-hidden="true">
      <video
        v-if="!unavailable" ref="film" muted loop playsinline preload="none"
        poster="/weather-orbit.webp" src="/weather-orbit.mp4"
        @timeupdate="sync" @playing="playing = true" @pause="playing = false"
        @error="unavailable = true"
      ></video>
      <img v-else src="/weather-orbit.webp" alt="" />
    </div>
    <div class="wordmark">
      <svg viewBox="0 0 44 36" fill="none" aria-hidden="true">
        <path d="M32 14A12 12 0 0 0 9.7 16 8 8 0 0 0 11 32h21a8 8 0 0 0 0-16"
              stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
        <path d="M36 0c1 5 2 6 7 7-5 1-6 2-7 7-1-5-2-6-7-7 5-1 6-2 7-7Z" fill="#76eaff"/>
        <path d="M2 29c7 0 20-5 26-11" stroke="#76eaff" stroke-width="3" stroke-linecap="round"/>
      </svg>
      智慧气象
    </div>
    <div :key="chapter" class="caption">
      <h1>{{ chapters[chapter].title }}</h1>
      <p>{{ chapters[chapter].text }}</p>
    </div>
    <div class="controls">
      <button v-if="!unavailable" type="button" class="playback" @click="toggle"
              :aria-label="playing ? '暂停演示' : '播放演示'">
        <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path v-if="playing" d="M5 3h3.5v14H5zM12 3h3.5v14H12z"/>
          <path v-else d="M5.5 2.5 17 10 5.5 17.5z"/>
        </svg>
      </button>
      <button v-for="(item, index) in chapters" :key="item.label" type="button"
              class="chapter" :aria-pressed="index === chapter" @click="jump(index)">
        {{ item.label }}
        <span class="track">
          <span :style="{ transform: 'scaleX(' + (index === chapter ? progress : 0) + ')' }"></span>
        </span>
      </button>
    </div>
  </section>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";

// 与 scripts/render-login-weather.py 中的三段画面同步，暂停时跳转到该段的代表帧。
const chapters = [
  { label: "多源数据", title: "与气象数据对话", text: "一句话查询雷达、卫星和数值预报数据。" },
  { label: "智能分析", title: "多智能体协同分析", text: "AI 调用预测模型，推演未来的降水变化。" },
  { label: "预报应用", title: "预见天气的影响", text: "逐时查看线路覆冰和光伏功率预测。" },
];
const seconds = 6;
const film = ref(null);
const playing = ref(false);
const unavailable = ref(false);
const chapter = ref(0);
const progress = ref(0);
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
let autoplay = !motion.matches && !navigator.connection?.saveData;

function sync() {
  if (!film.value) return;
  const position = film.value.currentTime / seconds;
  chapter.value = Math.min(chapters.length - 1, Math.floor(position));
  progress.value = position - chapter.value;
}

function jump(index) {
  chapter.value = index;
  if (film.value) {
    if (!film.value.readyState) film.value.preload = "auto";
    film.value.currentTime = (index + (playing.value ? 0 : 0.6)) * seconds;
    sync();
  }
}

function updatePlayback() {
  if (!film.value) return;
  if (!autoplay || document.hidden) {
    film.value.pause();
    return;
  }
  film.value.play().catch(() => { playing.value = false; });
}

function toggle() {
  autoplay = !playing.value;
  updatePlayback();
}

function reduceMotion() {
  if (motion.matches) {
    autoplay = false;
    updatePlayback();
  }
}

onMounted(() => {
  document.addEventListener("visibilitychange", updatePlayback);
  motion.addEventListener("change", reduceMotion);
  updatePlayback();
});

onBeforeUnmount(() => {
  film.value?.pause();
  document.removeEventListener("visibilitychange", updatePlayback);
  motion.removeEventListener("change", reduceMotion);
});
</script>

<style scoped>
.intro {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  color: #fff;
  padding: 5.8dvh 0 7.5dvh;
  min-height: 380px;
}
.backdrop {
  position: absolute;
  z-index: -1;
  inset: 0;
  pointer-events: none;
  mask-image: linear-gradient(black 70%, #0009 90%, #000c); /* taste-skill-ignore 视频透明度遮罩，避免亮云干扰播放控件 */
}
.backdrop :is(video, img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 29% 24%;
}
.wordmark {
  display: flex;
  align-items: center;
  gap: 11px;
  font-size: clamp(21px, 1.65vw, 28px);
  font-weight: 700;
  letter-spacing: .03em;
}
.wordmark svg { width: 1.65em; }
.caption {
  margin-top: 9dvh;
  animation: appear .45s ease-out;
}
h1 {
  margin: 0;
  font-size: clamp(34px, min(4.25vw, 8dvh), 82px);
  line-height: 1.22;
  letter-spacing: .015em;
}
.caption p {
  margin: 16px 0 0;
  font-size: clamp(16px, 1.28vw, 22px);
  color: #deedff;
  line-height: 1.65;
  text-wrap: pretty;
}
.controls {
  display: flex;
  align-items: center;
  gap: clamp(16px, 1.6vw, 30px);
  margin-top: auto;
}
.controls button {
  display: grid;
  align-content: center;
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.controls button:focus-visible { outline: 2px solid #75eeff; outline-offset: 4px; }
.controls .playback {
  width: 42px;
  height: 42px;
  justify-items: center;
  outline: 1px solid #ffffff96;
  border-radius: 50%;
  background: #061b3b40;
}
.playback svg { width: 18px; }
.playback:hover { background: #ffffff30; }
.controls .chapter {
  width: clamp(76px, 7.5vw, 138px);
  min-height: 44px;
  gap: 10px;
  text-align: left;
  font-size: clamp(14px, 1.05vw, 18px);
  color: #ccdbed;
}
.chapter[aria-pressed="true"], .chapter:hover { color: #fff; }
.track, .track span {
  display: block;
  height: 3px;
  background: #d2e6ff55;
  border-radius: 2px;
}
.chapter[aria-pressed="true"] .track { background: #cff6ff9c; }
.track span {
  background: #63ebff;
  transform-origin: left;
}
.chapter[aria-pressed="true"] .track span { transition: transform .25s linear; }
@keyframes appear {
  from { opacity: 0; transform: translateY(6px); }
}
@media (max-width: 1050px) {
  .controls { gap: 14px; }
  .controls .chapter { width: 66px; }
}
@media (max-width: 860px) {
  .caption p { font-size: 15px; }
  .controls { gap: 12px; }
  .controls .chapter { width: 60px; }
}
@media (max-aspect-ratio: 6/5) {
  .backdrop { opacity: .76; }
  .backdrop :is(video, img) { object-position: 41% 50%; }
}
@media (min-aspect-ratio: 2/1), (max-height: 610px) {
  .intro { padding-block: 5dvh; }
  .caption { margin-top: 6dvh; }
  .caption p { margin-top: 10px; }
  .backdrop :is(video, img) { object-position: 30% 40%; }
}
@media (max-width: 720px) {
  .intro {
    width: min(100%, 420px);
    min-height: clamp(246px, 38dvh, 368px);
    padding: 24px 4px 18px;
    flex: none;
  }
  .backdrop {
    height: clamp(360px, 54dvh, 540px);
    opacity: .82;
    mask-image: linear-gradient(black 38%, #0007 61%, transparent 95%); /* taste-skill-ignore 小屏视频下沿淡出 */
  }
  .backdrop :is(video, img) { object-position: 0 center; }
  .wordmark { font-size: 19px; gap: 7px; }
  .caption { margin-top: 24px; max-width: 100%; }
  h1 { font-size: clamp(26px, 7vw, 32px); }
  .caption p { margin-top: 8px; font-size: 14px; }
  .controls { width: 100%; justify-content: space-between; gap: 8px; }
  .controls .chapter { font-size: 13px; width: 24%; gap: 6px; }
  .controls .playback { width: 36px; height: 36px; }
}
@media (max-width: 720px) and (max-height: 700px) {
  .intro { min-height: max(174px, 31dvh); padding-block: 16px 10px; }
  .caption { margin-top: 12px; }
  .backdrop { opacity: .52; }
}
@media (prefers-reduced-motion: reduce) {
  .caption { animation: none; }
  .chapter[aria-pressed="true"] .track span { transition: none; }
}
</style>
