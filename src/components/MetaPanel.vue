<template>
  <aside class="meta-panel glass">
    <div class="mp-header">
      <span class="mp-title">{{ panelTitle }}</span>
      <button v-if="closable" class="close-btn" type="button" :aria-label="'关闭' + panelTitle" @click="emit('close')">×</button>
    </div>

    <div class="mp-body">
      <slot v-if="!hasMeta" name="empty">
        <div class="empty-state">
          <div class="empty-visual"><el-icon><DataAnalysis /></el-icon></div>
          <strong>{{ isPower ? '暂无光伏预测数据' : '暂无气象数据' }}</strong>
          <span>请选择包含可展示数据的数据源</span>
        </div>
      </slot>

      <template v-else>
        <section v-if="isPower && powerPoint" class="weather-summary power-reading" aria-label="当前光伏功率">
          <div class="element-heading">
            <div class="element-name">
              <small>预测功率</small>
              <strong>{{ powerPoint.power }}</strong>
            </div>
            <div class="element-unit"><b>kW</b></div>
          </div>
          <dl class="element-scope">
            <div><dt>北京时间</dt><dd>{{ powerPoint.time }}</dd></div>
            <div><dt>较上时次</dt><dd>{{ powerPoint.change }}</dd></div>
            <div><dt>占峰值比例</dt><dd>{{ powerPoint.share }}</dd></div>
          </dl>
        </section>
        <section v-else-if="summary" class="weather-summary" :aria-label="'主要' + panelTitle">
          <div v-if="summary.title || summary.unit" class="element-heading">
            <div v-if="summary.title" class="element-name">
              <small>{{ summary.isProduct ? "产品" : "气象要素" }}</small>
              <strong>{{ summary.title }}</strong>
            </div>
            <div v-if="summary.unit" class="element-unit">
              <small>单位</small>
              <b>{{ summary.unit }}</b>
            </div>
          </div>
          <p v-if="summary.subtitle" class="element-subtitle">{{ summary.subtitle }}</p>
          <dl v-if="summary.level" class="element-scope">
            <div>
              <dt>层级</dt>
              <dd :title="summary.level">{{ displayLevel(summary.level) }}</dd>
            </div>
          </dl>
        </section>

        <section v-for="(group, i) in summary?.groups" :key="group.label" class="dimension" :aria-label="group.label">
          <h4>
            <span><el-icon aria-hidden="true"><Clock v-if="i === 0" /><Grid v-else /></el-icon>{{ group.label }}</span>
            <strong>{{ group.value }}</strong>
          </h4>
          <dl v-if="group.fields.length" class="element-scope">
            <div v-for="[label, value] in group.fields" :key="label">
              <dt>{{ label }}</dt>
              <dd>{{ value }}</dd>
            </div>
          </dl>
          <StationMap v-if="isPower && group.station" :station="group.station" />
        </section>

        <dl v-if="rows.length" class="meta-list" :class="{ 'overview-list': overview }">
          <div v-for="row in rows" :key="row.key" :class="{ 'long-row': row.long }">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </div>
        </dl>

        <section v-if="statRows.length" class="stat-chart">
          <small>统计值</small>
          <div ref="chartEl" class="stat-chart-body"></div>
        </section>

      </template>

      <section v-if="himawariStatus" class="auto-box">
        <div class="auto-head">
          <h4>Himawari 自动处理</h4>
          <b :class="['auto-state', statusClass]">{{ statusLabel }}</b>
        </div>
        <dl class="auto-list">
          <template v-for="row in statusRows" :key="row.key">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </template>
        </dl>
        <p v-if="firstErrorText" class="auto-error">{{ firstErrorText }}</p>
      </section>
    </div>
  </aside>
</template>

<script setup>
import {computed, inject, nextTick, onBeforeUnmount, ref, watch} from "vue";
import {Clock, DataAnalysis, Grid} from "@element-plus/icons-vue";
import * as echarts from "echarts";
import StationMap from "./StationMap.vue";
import { displayLevel, elementHeading } from "../utils/weatherSummary";
import { weatherDimensions } from "../utils/weatherResolution";

const props = defineProps({
  meta: Object,
  context: Object,
  powerPoint: Object,
  himawariStatus: Object,
  closable: Boolean,
});

const emit = defineEmits(["close"]);
const overview = inject("overviewDisplay", false);
const isPower = computed(() => overview && props.context?.key === "pv_forecast");
const panelTitle = computed(() => isPower.value ? "光伏信息" : "气象信息");

function normalizeExtraRows(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    if (Array.isArray(row)) {
      const [key, label, value] = row;
      return [key, label, value];
    }
    return [row.key, row.label, row.value];
  });
}

function pickText(...items) {
  return items
      .map((item) => String(item || "").trim())
      .find(Boolean) || "";
}

const allRows = computed(() => {
  const meta = props.meta || {};
  const info = meta.weather_info || meta;
  const elementValue = [pickText(info.element, meta.element), pickText(info.element_en, meta.element_en)]
      .filter(Boolean)
      .join(" · ");
  const elementMeaning = pickText(
      info.elementMeaning,
      info.element_description,
      info.elementDescription,
      info.description_cn,
      info.description,
      meta.elementMeaning,
      meta.element_description,
      meta.elementDescription,
  );

  const baseRows = [
    ["file", "文件", info.file || meta.file?.name || meta.file_name || meta.source_file],
    ["element", "要素", elementValue],
    ["elementExplain", "含义", elementMeaning],
    ["time", "时间", info.time ?? meta.time],
    ["level", "层级", info.level ?? meta.level],
    ["range", "范围", info.range ?? meta.range],
    ["grid", "网格", info.grid],
    ["resolution", "分辨率", info.resolution || info.spatial_resolution || meta.resolution || meta.spatial_resolution],
    ["timeResolution", "时间分辨率", info.timeResolution],
    ["spatialResolution", "空间分辨率", info.spatialResolution],
    ["unit", "单位", info.unit ?? meta.unit],
    ["missing", "缺测", info.missing],
    ["status", "状态", info.status],
  ];
  const extraRows = normalizeExtraRows(meta.extraRows || info.extraRows);

  return [...baseRows, ...extraRows]
      .filter(([key, , value]) => isMeaningfulValue(value) && !(overview && key === "file"))
      .map(([key, label, value]) => ({key, label, value: formatPanelValue(key, value)}));
});

function isMeaningfulValue(value) {
  if (value === undefined || value === null) return false;
  const text = String(value).trim().toLowerCase();
  return Boolean(text) && !["—", "-", "undefined", "null", "nan", "nan/fillvalue", "[object object]"].includes(text);
}

const hasMeta = computed(() => {
  if (overview) return Boolean(props.powerPoint || summary.value || rows.value.length || statRows.value.length);
  const primaryKeys = new Set(["file", "element", "time", "range", "grid", "resolution"]);
  return allRows.value.some(row => primaryKeys.has(row.key));
});

const STAT_KEYS = ["min", "mean", "max"];
const SUMMARY_KEYS = new Set([
  "element", "unit", "time", "level", "range", "steps", "grid",
  "resolution", "timeResolution", "spatialResolution",
]);

const summary = computed(() => {
  if (!overview || !allRows.value.length) return null;
  const values = Object.fromEntries(allRows.value.map(row => [row.key, row.value]));
  const heading = elementHeading(values.element || props.context?.label, values.unit);
  const groups = weatherDimensions(values, props.meta, props.context);
  return { ...heading, isProduct: !values.element, unit: values.unit, time: values.time, level: values.level, groups };
});

const rows = computed(() => {
  const details = allRows.value.filter(row => !STAT_KEYS.includes(row.key));
  if (!overview) return details;
  // A layer can supply the same key in weather_info and extraRows.
  const unique = new Map();
  const repeatedStatus = [summary.value?.time, summary.value?.level].filter(Boolean).join(" · ");
  for (const row of details) {
    if (SUMMARY_KEYS.has(row.key) || unique.has(row.key)) continue;
    if (row.key === "status" && row.value === repeatedStatus) continue;
    const long = /说明|含义|描述/.test(row.label) || String(row.value).length > 24;
    const label = { Product: "产品", Domain: "计算区域", "Variable count": "可选要素数" }[row.label] || row.label;
    const status = row.key === "status" && {parsed: "解析完成", succeeded: "已完成"}[row.value];
    unique.set(row.key, { ...row, label, value: status || row.value, long });
  }
  return [...unique.values()].sort((a, b) => Number(a.long) - Number(b.long));
});

const statRows = computed(() => {
  const byKey = {};
  for (const row of allRows.value) if (STAT_KEYS.includes(row.key)) byKey[row.key] = row;
  return STAT_KEYS.filter(key => byKey[key] && Number.isFinite(parseFloat(String(byKey[key].value)))).map(key => byKey[key]);
});

const chartEl = ref(null);
let chart = null;

function renderStatChart() {
  if (!statRows.value.length) {
    chart?.dispose();
    chart = null;
    return;
  }
  if (!chartEl.value) return;
  if (chart && chart.getDom() !== chartEl.value) {
    chart.dispose();
    chart = null;
  }
  if (!chart) chart = echarts.init(chartEl.value);
  const nums = statRows.value.map(row => parseFloat(String(row.value)));
  const span = Math.max(...nums) - Math.min(...nums);
  const pad = (span || Math.abs(nums[0]) || 1) * 0.18;
  const style = getComputedStyle(chartEl.value);
  const accent = style.getPropertyValue("--accent").trim() || "#4ea1ff";
  const textColor = style.getPropertyValue("--text").trim() || "#eaf1fb";
  const mutedColor = style.getPropertyValue("--muted").trim() || "rgba(234,241,251,0.56)";
  chart.setOption({
    grid: {left: 46, right: 60, top: 6, bottom: 6},
    xAxis: {type: "value", min: Math.min(...nums) - pad, max: Math.max(...nums) + pad * 0.4, show: false},
    yAxis: {
      type: "category",
      data: statRows.value.map(row => row.label),
      inverse: true,
      axisLine: {show: false},
      axisTick: {show: false},
      axisLabel: {color: mutedColor, fontSize: 10},
    },
    series: [{
      type: "bar",
      data: nums,
      barWidth: 10,
      itemStyle: {color: accent, borderRadius: [0, 5, 5, 0]},
      label: {
        show: true,
        position: "right",
        color: textColor,
        fontSize: 10,
        formatter: p => String(statRows.value[p.dataIndex]?.value ?? p.value),
      },
    }],
  }, true);
}

watch(statRows, () => nextTick(renderStatChart), {immediate: true, deep: true});

onBeforeUnmount(() => {
  chart?.dispose();
  chart = null;
});

const statusLabel = computed(() => {
  const state = props.himawariStatus?.state;
  if (state === "running") return "处理中";
  if (state === "completed") return "已完成";
  if (state === "waiting_credentials") return "待配置";
  if (state === "disabled") return "已关闭";
  if (state === "error") return "异常";
  return "待机";
});

const statusClass = computed(() => {
  const state = props.himawariStatus?.state;
  if (state === "running") return "running";
  if (state === "completed") return "ok";
  if (state === "waiting_credentials" || state === "disabled") return "warn";
  if (state === "error") return "error";
  return "";
});

const statusRows = computed(() => {
  const status = props.himawariStatus || {};
  return [
    ["download_scene", "正在下载", formatActiveItems(activeDownloads.value)],
    ["parse_scene", "正在解析", formatActiveItems(activeParses.value)],
    ["last_finished", "最近完成", formatStatusTime(status.last_finished_at)],
    ["next_run", "下次检查", formatStatusTime(status.next_run_at)],
    ["interval", "检查间隔", status.config?.download_interval_seconds ? `${status.config.download_interval_seconds} 秒` : ""],
  ]
      .filter(([, , value]) => value !== undefined && value !== null && value !== "")
      .map(([key, label, value]) => ({key, label, value}));
});

function formatStatusTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("zh-CN", {hour12: false});
}

const activeDownloads = computed(() => {
  const status = props.himawariStatus || {};
  const items = normalizeActiveItems(status.active_downloads);
  if (items.length) return items;
  if (status.stage === "downloading" || status.stage === "listing") return normalizeActiveItems([status]);
  return [];
});

const activeParses = computed(() => {
  const status = props.himawariStatus || {};
  const items = normalizeActiveItems(status.active_parses);
  if (items.length) return items;
  if (status.stage === "processing_band" || status.stage === "parsing" || status.stage === "compositing" || status.stage === "writing_meta" || status.stage === "cleanup_raw") {
    return normalizeActiveItems([status]);
  }
  return [];
});

function normalizeActiveItems(items) {
  if (!Array.isArray(items)) return [];
  return items
      .map((item) => ({
        scene_id: item.scene_id || item.current_scene,
        queue_done: item.queue_done,
        queue_total: item.queue_total,
      }))
      .filter((item) => item.scene_id);
}

function formatActiveItems(items) {
  return items.map((item) => `${formatScene(item.scene_id)}${formatProgress(item)}`).join("、");
}

function formatProgress(item) {
  const total = Number(item.queue_total || 0);
  if (!total) return "";
  const done = Number(item.queue_done || 0);
  return ` (${done}/${total})`;
}

const firstErrorText = computed(() => {
  const status = props.himawariStatus || {};
  if (status.last_error) return status.last_error;
  const sample = status.last_result?.error_samples?.[0];
  if (!sample) return "";
  return `${sample.scene_id || "最近错误"}：${sample.error || "未知错误"}`;
});

function formatScene(value) {
  if (!value) return "";
  const text = String(value);
  const match = text.match(/^(\d{8})_(\d{4})$/);
  if (!match) return text;
  const [, date, time] = match;
  const utcDate = new Date(Date.UTC(
      Number(date.slice(0, 4)),
      Number(date.slice(4, 6)) - 1,
      Number(date.slice(6, 8)),
      Number(time.slice(0, 2)),
      Number(time.slice(2, 4)),
  ));
  return formatBeijingDate(utcDate);
}

function formatPanelValue(key, value) {
  if (key !== "time") return value;
  const text = (props.himawariStatus && formatBeijingTime(value)) || String(value || "");
  if (overview) return text;
  return text.replace(/^(\d{4}[-/]\d{1,2}[-/]\d{1,2})[\sT]+/, "$1\n");
}

function formatBeijingTime(value) {
  if (!value) return "";
  const text = String(value);
  if (!/[TZ]|[+-]\d{2}:?\d{2}$/.test(text)) return "";
  const parsed = new Date(text.replace("Z", "+00:00"));
  if (Number.isNaN(parsed.getTime())) return "";
  return formatBeijingDate(parsed);
}

function formatBeijingDate(date) {
  const beijing = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const year = beijing.getUTCFullYear();
  const month = String(beijing.getUTCMonth() + 1).padStart(2, "0");
  const day = String(beijing.getUTCDate()).padStart(2, "0");
  const hour = String(beijing.getUTCHours()).padStart(2, "0");
  const minute = String(beijing.getUTCMinutes()).padStart(2, "0");
  return `${year}-${month}-${day} ${hour}:${minute}`;
}
</script>

<style scoped>
.meta-panel {
  width: 240px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.mp-header {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 44px;
  padding: 0 14px;
  border-bottom: 1px solid var(--border);
}

.mp-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  letter-spacing: 0.3px;
}

.close-btn {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}

.close-btn:hover {
  background: var(--field);
  color: var(--text);
}

.mp-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px;
  scrollbar-width: thin;
  scrollbar-color: var(--border) transparent;
}

.mp-body::-webkit-scrollbar {
  width: 4px;
}

.mp-body::-webkit-scrollbar-track {
  background: transparent;
}

.mp-body::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: 4px;
}

.mp-body::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.22);
}

.meta-list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0;
  margin: 0;
  font-size: 12px;
}

.meta-list dt {
  font-size: 11px;
  letter-spacing: 0.3px;
}

.meta-list dd {
  padding: 3px 0 8px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 8px;
}

.meta-list > div:last-child dd {
  border-bottom: 0;
  margin-bottom: 0;
  padding-bottom: 0;
}

dt {
  color: var(--muted);
  white-space: nowrap;
}

dd {
  margin: 0;
  color: var(--text);
  line-height: 1.4;
  white-space: pre-line;
  word-break: break-word;
}

.weather-summary {
  margin: -14px -14px 4px;
  padding: 14px;
  color: var(--text);
  background: linear-gradient(125deg, var(--accent-soft), transparent 95%);
  border-bottom: 1px solid var(--border);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.element-heading {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.element-heading small,
.element-scope dt,
.overview-list dt {
  font-size: 11px;
  color: color-mix(in srgb, var(--text) 66%, transparent);
}

.element-name,
.element-unit {
  display: grid;
  min-width: 0;
  gap: 4px;
}

.element-name strong {
  font-size: 18px;
  line-height: 1.35;
}

.power-reading .element-heading { align-items: flex-end; }
.power-reading .element-name strong { font-size: 23px; }
.power-reading .element-unit { padding-bottom: 3px; }

.element-unit {
  justify-items: end;
  max-width: 45%;
  margin-left: auto;
}

.element-unit b {
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--accent-soft);
  color: color-mix(in srgb, var(--accent) 68%, var(--text));
  font-size: 13px;
  line-height: 1.4;
  text-align: right;
}

.element-subtitle {
  margin: 4px 0 0;
  color: var(--el-text-color-regular);
  font-size: 11px;
  line-height: 1.5;
}

.dimension {
  padding: 10px 0 12px;
  border-bottom: 1px solid var(--border);
}

.dimension h4 {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  margin: 0;
  gap: 4px 8px;
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.5;
}

.dimension h4 span {
  display: flex;
  align-items: center;
  gap: 6px;
}

.dimension .el-icon {
  font-size: 14px;
  color: var(--accent);
}

.dimension strong {
  margin-left: auto;
  text-align: right;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  color: color-mix(in srgb, var(--accent) 68%, var(--text));
  overflow-wrap: anywhere;
}

.dimension .element-scope { margin-top: 8px; }

.element-scope {
  display: grid;
  gap: 8px;
  margin: 0;
  font-size: 12px;
  font-weight: 500;
}

.weather-summary > * + .element-scope { margin-top: 9px; }

.element-scope > div,
.overview-list > div {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 10px;
  align-items: baseline;
}

.element-scope dd,
.overview-list dd {
  text-align: right;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.overview-list > div {
  padding: 9px 0;
}

.overview-list > div + div { border-top: 1px solid var(--border); }
.overview-list dd {
  margin: 0;
  padding: 0;
  border: 0;
}

.overview-list .long-row {
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
}

.overview-list .long-row dd {
  text-align: left;
  line-height: 1.65;
}

.stat-chart {
  margin-top: 12px;
  padding: 10px 8px 6px;
  border-radius: 12px;
  background: var(--field);
  border: 1px solid var(--border);
}

.meta-list + .stat-chart {
  margin-top: 16px;
  position: relative;
}

.meta-list + .stat-chart::before {
  content: '';
  position: absolute;
  top: -9px;
  left: 0;
  right: 0;
  height: 1px;
  background: var(--border);
}

.stat-chart small {
  display: block;
  padding: 0 4px 4px;
  font-size: 10px;
  font-weight: 600;
  color: var(--muted);
  letter-spacing: 0.3px;
}

.stat-chart-body {
  width: 100%;
  height: 96px;
}

.auto-box {
  margin-top: 16px;
  padding: 12px;
  border-radius: 12px;
  background: var(--field);
  border: 1px solid var(--border);
}

.auto-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.auto-head h4 {
  margin: 0;
  font-size: 12px;
  color: var(--text);
}

.auto-state {
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  color: var(--muted);
  background: rgba(148, 163, 184, 0.12);
}

.auto-state.ok {
  color: #86efac;
  background: rgba(34, 197, 94, 0.12);
}

.auto-state.running {
  color: #93c5fd;
  background: rgba(59, 130, 246, 0.12);
}

.auto-state.warn {
  color: #fde68a;
  background: rgba(234, 179, 8, 0.12);
}

.auto-state.error {
  color: #fca5a5;
  background: rgba(239, 68, 68, 0.12);
}

.auto-list {
  display: grid;
  grid-template-columns: 74px 1fr;
  gap: 7px 8px;
  margin: 0;
  font-size: 12px;
}

.auto-error {
  margin: 10px 0 0;
  color: #fca5a5;
  font-size: 11px;
  line-height: 1.45;
}

.empty-state {
  min-height: 240px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 8px;
  color: var(--muted);
  text-align: center;
}

.empty-visual {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  margin-bottom: 6px;
  border: 1px solid color-mix(in srgb, var(--accent) 34%, var(--border));
  border-radius: 50%;
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--accent);
}

.empty-visual .el-icon {
  font-size: 30px;
}

.empty-state strong {
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
}

.empty-state span {
  max-width: 170px;
  font-size: 11px;
  line-height: 1.5;
}
</style>
