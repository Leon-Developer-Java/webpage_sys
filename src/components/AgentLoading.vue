<template>
  <section class="agent-loading" :class="{ stalled: timedOut }" aria-label="智能体连接">
    <svg class="wind-field" viewBox="0 0 1440 800" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <pattern id="weather-coordinates" width="40" height="40" patternUnits="userSpaceOnUse">
          <circle cx="20" cy="20" r="1" fill="currentColor" opacity=".19" />
        </pattern>
        <linearGradient id="wind-ink">
          <stop stop-color="currentColor" stop-opacity=".32" />
          <stop offset="1" stop-color="currentColor" stop-opacity="0" />
        </linearGradient>
        <g id="wind-lines" fill="none" stroke="url(#wind-ink)">
          <path v-for="n in 19" :key="n" :d="'M-10 ' + (310+n*18) +
            ' C210 ' + (60+n*23) + ' 245 ' + (620-n*13) + ' 606 363'" />
        </g>
      </defs>
      <path fill="url(#weather-coordinates)" d="M0 0H1440V800H0Z" />
      <use href="#wind-lines" />
      <use href="#wind-lines" transform="translate(1440 726) rotate(180)" />
    </svg>

    <div class="connection">
      <svg class="radar" viewBox="-160 -160 320 320" aria-hidden="true" fill="none">
        <defs>
          <radialGradient id="radar-light">
            <stop stop-color="var(--surface)" />
            <stop offset=".7" stop-color="var(--surface)" />
            <stop offset="1" stop-color="var(--accent)" stop-opacity=".09" />
          </radialGradient>
          <linearGradient id="radar-beam">
            <stop stop-color="var(--accent)" stop-opacity="0" />
            <stop offset="1" stop-color="var(--cyan)" stop-opacity=".42" />
          </linearGradient>
          <linearGradient id="weather-cloud" x1="0" y1="0" x2=".9" y2="1">
            <stop stop-color="#51eaf4" />
            <stop offset=".48" stop-color="#229eff" />
            <stop offset="1" stop-color="#1762ef" />
          </linearGradient>
        </defs>
        <!-- Range rings, azimuth scale and rotating sweep. -->
        <g stroke="currentColor">
          <circle r="127" stroke-opacity=".24" />
          <circle r="122" stroke-width="5" pathLength="360" stroke-dasharray=".48 2.52" opacity=".5" />
          <circle r="122" stroke-width="9" pathLength="360" stroke-dasharray=".85 29.15" />
          <circle r="111" stroke-opacity=".5" fill="url(#radar-light)" />
          <circle r="85" opacity=".33" />
          <circle r="60" stroke-dasharray="2 4" opacity=".6" />
          <path d="M-111 0H111M0-111V111M-78-78L78 78M-78 78L78-78" opacity=".21" />
          <circle r="132" stroke-width="3" stroke-linecap="round" pathLength="360"
            stroke-dasharray="33 57" stroke-dashoffset="-22" />
        </g>
        <g class="scan">
          <path d="M0 0H-111A111 111 0 0 1 0-111Z" fill="url(#radar-beam)" />
          <path d="M0 0V-111" stroke="var(--cyan)" stroke-width="2" />
          <circle cy="-111" r="3.5" fill="var(--cyan)" />
        </g>
        <g fill="currentColor">
          <circle v-for="point in echoes" :key="point" :transform="point" r="3.5"
            stroke="currentColor" stroke-opacity=".17" stroke-width="8" paint-order="stroke" />
        </g>
        <g class="compass" fill="currentColor" text-anchor="middle">
          <text y="-139">N</text><text y="148">S</text>
          <text x="-144" y="4">W</text><text x="144" y="4">E</text>
        </g>

        <!-- The three traces extend from the weather cloud into the network. -->
        <g stroke-linecap="round" stroke-linejoin="round" stroke-width="3">
          <path d="M-25 19V33M0 19V43M25 19V33" stroke="currentColor" />
          <g fill="var(--surface)" stroke="currentColor">
            <circle cx="-25" cy="33" r="4" /><circle cy="43" r="4" /><circle cx="25" cy="33" r="4" />
          </g>
          <path d="M-33 22a21 21 0 0 1-2-42A33 33 0 0 1 29-16H34a19 19 0 0 1 0 38Z"
            fill="url(#weather-cloud)" />
          <path d="M-25 22V11L-16 2V-6M0 22V-19M25 22V11L16 2V-6" stroke="white" />
          <g stroke="white" fill="#208bf9">
            <circle cx="-16" cy="-7" r="4" /><circle cy="-21" r="4" /><circle cx="16" cy="-7" r="4" />
          </g>
        </g>
      </svg>

      <h1>智慧气象智能体</h1>
      <template v-if="timedOut">
        <p role="alert">连接超时，请稍后重试。</p>
        <button type="button" @click="$emit('retry')">重新连接</button>
      </template>
      <template v-else>
        <p role="status">{{ stage === 'starting' ? '正在加载会话' : '正在连接服务' }}…</p>
        <div class="signal" aria-hidden="true"></div>
      </template>
    </div>
  </section>
</template>

<script setup>
defineProps({ stage: String, timedOut: Boolean });
defineEmits(["retry"]);

const echoes = ["translate(-76 -35)", "translate(63 -73)", "translate(82 27)", "translate(-46 76)"];
</script>

<style scoped>
.agent-loading {
  --surface: #0d2036;
  --cyan: #31e0ef;
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  color: var(--accent);
  text-align: center;
}

.app.light .agent-loading {
  --surface: #edf6ff;
  --cyan: #00bdde;
}

.wind-field {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.connection {
  position: relative;
  padding-bottom: 3vh;
}

.radar {
  display: block;
  width: min(34vh, 68vw, 336px);
  margin: 0 auto;
}

.scan {
  animation: radar-turn 4s linear -.45s infinite;
}

.compass {
  font-size: 12px;
  font-weight: 600;
}

h1 {
  margin: clamp(10px, 2.4vh, 26px) 0 0;
  color: var(--text);
  font-size: clamp(20px, 2.8vh, 26px);
  letter-spacing: .08em;
  line-height: 1.4;
}

p {
  margin: 8px 0 0;
  color: color-mix(in srgb, var(--text) 73%, transparent);
  font-size: 14px;
  line-height: 1.5;
}

.signal {
  width: 180px;
  height: 3px;
  margin: 20px auto 0;
  border-radius: 3px;
  overflow: hidden;
  background: var(--accent-soft);
}

.signal::before {
  content: "";
  display: block;
  width: 40%;
  height: 100%;
  background: var(--accent);
  border-radius: inherit;
  animation: transmit 1.7s ease-in-out infinite alternate;
}

button {
  margin-top: 18px;
  padding: 8px 24px;
  border: 0;
  border-radius: 9px;
  background: #096ad4;
  color: white;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

button:hover { background: #005cbf; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }

@keyframes radar-turn { to { transform: rotate(1turn); } }
@keyframes transmit { to { transform: translateX(150%); } }

.stalled .scan { display: none; }
@media (max-width: 600px) {
  .wind-field { opacity: .58; }
}
@media (max-height: 360px) {
  .radar { width: min(28vh, 100px); }
  .connection { padding: 0; }
  .agent-loading { overflow-y: auto; }
}
@media (prefers-reduced-motion: reduce) {
  .scan { animation: none; transform: rotate(42deg); }
  .signal::before { animation: none; transform: translateX(75%); }
}
</style>
