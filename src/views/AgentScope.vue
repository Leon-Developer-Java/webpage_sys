<template>
  <section class="agentscope-host">
    <div v-if="config.error" class="config-error glass" role="alert">
      <strong>AgentScope 尚未配置</strong>
      <p>{{ config.error }}</p>
      <code>VITE_AGENTSCOPE_WEB_URL</code>
      <code>VITE_AGENTSCOPE_BASE</code>
    </div>
    <div v-else class="frame-shell">
      <iframe
        :key="frameKey"
        ref="agentFrame"
        :class="['agentscope-frame', { ready: stage === 'ready' }]"
        :inert="stage !== 'ready'"
        :src="config.webUrl"
        title="智慧气象 AgentScope"
        allow="clipboard-read; clipboard-write; fullscreen"
        allowfullscreen
        @load="handleFrameLoad"
      />
      <Transition name="reveal-chat">
        <AgentLoading v-if="stage !== 'ready'" :stage="stage" :timed-out="timedOut" @retry="reloadFrame" />
      </Transition>
    </div>
  </section>
</template>

<script setup>
import { inject, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AgentLoading from "../components/AgentLoading.vue";
import {seasonalContextFromQuery} from '../utils/seasonalAgentContext';
import { ensureFreshToken, getToken, getUser } from "../api.js";
import {
  buildAgentScopeAuthContext,
  buildIcingMapEmbedUrl,
  createAgentScopeConversationId,
  isTrustedAgentScopeMessage,
  resolveAgentScopeEmbedConfig,
} from "../utils/agentscopeEmbed.js";

const router = useRouter();
const route = useRoute();
const dark = inject("theme", ref(true));
const agentFrame = ref(null);
const frameKey = ref(0);
const stage = ref("connecting");
const timedOut = ref(false);
const conversationId = ref(createAgentScopeConversationId());
let handshakeTimer = null;
let refreshTimer = null;
const config = resolveAgentScopeEmbedConfig(import.meta.env, {
  origin: window.location.origin,
  dev: import.meta.env.DEV,
});

function sendAuthContext() {
  const frameWindow = agentFrame.value?.contentWindow;
  const token = getToken();
  if (!frameWindow || config.error || stage.value === "connecting") return;
  if (!token) {
    frameWindow.postMessage({ type: "weather-agent-auth-expired" }, config.webOrigin);
    return;
  }
  frameWindow.postMessage(
    buildAgentScopeAuthContext({
      token,
      apiUrl: config.apiUrl,
      user: getUser(),
      dark: Boolean(dark.value),
      seasonalContext: seasonalContextFromQuery(route.query),
      conversationId: conversationId.value,
    }),
    config.webOrigin,
  );
}

function clearHandshakeTimer() {
  if (handshakeTimer) window.clearTimeout(handshakeTimer);
  handshakeTimer = null;
}

function waitForFrame(ms = 20000) {
  clearHandshakeTimer();
  timedOut.value = false;
  handshakeTimer = window.setTimeout(() => { timedOut.value = true; }, ms);
}

function reloadFrame() {
  stage.value = "connecting";
  frameKey.value += 1;
  waitForFrame();
}

function handleFrameLoad() {
  if (stage.value === "connecting") waitForFrame(2500);
  else sendAuthContext();
}

function openModelRun(runId) {
  const value = String(runId || "").trim();
  if (!value) return;
  localStorage.setItem("weather-model-last-run", value);
  router.push("/model");
}

function handleAgentScopeMessage(event) {
  if (!isTrustedAgentScopeMessage(event, agentFrame.value?.contentWindow, config.webOrigin)) return;
  const payload = event.data;
  if (payload.type === "weather-agent-auth-refresh") {
    void refreshAuth();
    return;
  }
  if (payload.type === "weather-agent-auth-ready") {
    clearHandshakeTimer();
    // Older embeds only signal auth readiness. Newer embeds also signal their first render.
    stage.value = payload.waitForUi === true ? "starting" : "ready";
    if (stage.value === "starting") waitForFrame();
    sendAuthContext();
    return;
  }
  if (payload.type === "weather-agent-ui-ready" && stage.value === "starting") {
    clearHandshakeTimer();
    stage.value = "ready";
    return;
  }
  if (payload.type === "weather-agent-open-icing-map") {
    const mapUrl = buildIcingMapEmbedUrl(payload, window.location.origin);
    if (mapUrl) event.source.postMessage({
      type: "weather-agent-icing-map-embed",
      requestId: payload.requestId,
      mapUrl,
    }, config.webOrigin);
    return;
  }
  if (payload.type === "weather-agent-open-nowcast-map") {
    openModelRun(payload.runId);
    return;
  }
  if (payload.type === "weather-agent-open-scene3d") {
    const runId = String(payload.runId || "");
    if (/^s3d_[0-9a-f]{32}$/.test(runId)) router.push({ path: "/scene3d", query: { run_id: runId } });
    return;
  }
  if (payload.type === "weather-agent-open-data-visualization") {
    router.push({
      path: "/",
      query: {
        data_type: String(payload.dataType || ""),
        file_uuid: String(payload.fileUuid || ""),
        variable_key: String(payload.variableKey || ""),
        valid_time: String(payload.validTime || ""),
      },
    });
  }
}

watch(dark, sendAuthContext);
// Query-only navigation reuses this Vue component, but represents a new task.
watch(() => route.fullPath, () => {
  conversationId.value = createAgentScopeConversationId();
  reloadFrame();
});
async function refreshAuth() {
  try {
    await ensureFreshToken();
    sendAuthContext();
  } catch {
    agentFrame.value?.contentWindow?.postMessage({ type: "weather-agent-auth-unavailable" }, config.webOrigin);
  }
}
function onVisible() { if (!document.hidden) void refreshAuth(); }
onMounted(() => {
  if (!config.error) waitForFrame();
  window.addEventListener("message", handleAgentScopeMessage);
  window.addEventListener("weather-auth-changed", sendAuthContext);
  window.addEventListener("storage", sendAuthContext);
  document.addEventListener("visibilitychange", onVisible);
  refreshTimer = window.setInterval(onVisible, 60000);
  void refreshAuth();
});
onBeforeUnmount(() => {
  clearHandshakeTimer();
  window.removeEventListener("message", handleAgentScopeMessage);
  window.removeEventListener("weather-auth-changed", sendAuthContext);
  window.removeEventListener("storage", sendAuthContext);
  document.removeEventListener("visibilitychange", onVisible);
  window.clearInterval(refreshTimer);
});
</script>

<style scoped>
.agentscope-host {
  min-width: 0;
  min-height: 0;
  padding: 10px;
  background: var(--bg);
}

.agentscope-frame {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--panel);
  opacity: 0;
  pointer-events: none;
}

.agentscope-frame.ready {
  opacity: 1;
  pointer-events: auto;
}

.frame-shell {
  position: relative;
  width: 100%;
  height: 100%;
}

.reveal-chat-leave-active {
  pointer-events: none;
  transition: opacity 180ms ease-out;
}

.reveal-chat-leave-to { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .reveal-chat-leave-active { transition: none; }
}

.config-error {
  display: grid;
  place-content: center;
  justify-items: center;
  height: 100%;
  gap: 10px;
  padding: 24px;
  color: var(--muted);
  text-align: center;
}

.config-error strong {
  color: var(--text);
  font-size: 18px;
}

.config-error p {
  margin: 0 0 8px;
}

.config-error code {
  color: var(--accent);
}
</style>
