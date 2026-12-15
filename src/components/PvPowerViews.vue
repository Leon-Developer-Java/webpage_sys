<template>
  <div class="pv-views">
    <header>
      <div>
        <h3>{{ forecast.title }}</h3>
        <div class="period">
          <span v-if="forecast.region">{{ forecast.region }}</span>
          <span>{{ period }}（北京时间）</span>
        </div>
      </div>
      <div class="views" role="radiogroup" aria-label="光伏功率视图" @click.stop>
        <label v-for="mode in modes" :key="mode.id" :class="{ active: view === mode.id }">
          <input v-model="view" type="radio" :name="group" :value="mode.id" />
          <el-icon aria-hidden="true"><component :is="mode.icon" /></el-icon>{{ mode.label }}
        </label>
      </div>
    </header>
    <dl :title="forecast.summary">
      <div><dt>峰值功率</dt><dd>{{ format(peak?.kw) }} <small>kW</small></dd></div>
      <div><dt>峰值时刻</dt><dd>{{ peak?.time ?? missing }}</dd></div>
      <div><dt>平均功率</dt><dd>{{ format(average) }} <small>kW</small></dd></div>
    </dl>
    <p v-if="forecast.recursive_hours" class="notice">末尾 {{ forecast.recursive_hours }} 小时使用模型递推。</p>

    <div class="pv-body" :class="view">
      <div v-if="view !== 'detail'" class="plot">
        <div class="plot-heading">
          <span>预测功率 (kW)</span>
          <span v-if="view === 'compare'" class="hint">点击曲线定位明细</span>
          <span v-if="average != null" class="mean">平均功率</span>
        </div>
        <div ref="chartElement" class="pv-chart" role="img" :aria-label="forecast.summary || forecast.title" @click.stop />
      </div>
      <div v-if="view !== 'curve'" class="pv-table">
        <div ref="list" class="pv-list">
          <table aria-label="光伏功率预测明细" @mouseleave="clearTip">
            <thead>
              <tr>
                <th scope="col">北京时间</th>
                <th scope="col">功率 (kW)</th>
                <template v-if="view === 'detail'">
                  <th scope="col" class="delta">较上时次 (kW)</th>
                  <th scope="col" class="ratio">占峰值比例</th>
                </template>
              </tr>
            </thead>
            <tbody>
              <tr v-for="pt in pageRows" :key="pt.index" :class="{ selected: pt.index === selected }"
                @mouseenter="showTip(pt.index)" @click.stop="selectPoint(pt.index)">
                <th scope="row">{{ pt.time }}<span v-if="pt === peak" class="peak">峰值</span></th>
                <td>{{ format(pt.kw) }}</td>
                <template v-if="view === 'detail'">
                  <td class="delta">{{ changeText(pt) }}</td>
                  <td class="ratio">
                    <div v-if="pt.kw != null && peak?.kw > 0" class="share">
                      <div aria-hidden="true"><i :style="{ width: pt.kw / peak.kw * 100 + '%' }" /></div>
                      {{ shareText(pt) }}
                    </div>
                    <template v-else>{{ missing }}</template>
                  </td>
                </template>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="pager" @click.stop>
          <span aria-live="polite">{{ start + 1 }}–{{ start + pageRows.length }} / {{ points.length }} 个时次</span>
          <button type="button" aria-label="上一页" :disabled="start === 0" @click="turn(-1)"><el-icon><ArrowLeft /></el-icon></button>
          <span>{{ page + 1 }} / {{ pageCount }}</span>
          <button type="button" aria-label="下一页" :disabled="page + 1 === pageCount" @click="turn(1)"><el-icon><ArrowRight /></el-icon></button>
        </div>
      </div>
    </div>
    <footer>
      <span v-if="forecast.model_version">模型版本 {{ forecast.model_version }}</span>
      <span><template v-if="forecast.interval_minutes">间隔 {{ forecast.interval_minutes }} 分钟 · </template>共 {{ points.length }} 个时次</span>
    </footer>
  </div>
</template>

<script setup>
import { computed, inject, ref, useId, watch } from "vue";
import { ArrowLeft, ArrowRight, DataLine, Grid, List } from "@element-plus/icons-vue";
import { init, use } from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

use([LineChart, GridComponent, MarkLineComponent, TooltipComponent, CanvasRenderer]);
const props = defineProps({ forecast: { type: Object, required: true } });
const emit = defineEmits(["power-point"]);
const dark = inject("theme", ref(false));
const group = useId();
const modes = [
  { id: "compare", label: "图表对照", icon: Grid },
  { id: "curve", label: "功率曲线", icon: DataLine },
  { id: "detail", label: "数据明细", icon: List },
];
const view = ref("compare");
const missing = "—";
const number = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const format = value => Number.isFinite(value) ? number.format(value) : missing;

// The product supplies Beijing wall-clock times. Do not reinterpret them in the browser's time zone.
const points = computed(() => {
  const values = props.forecast.rows.map(row => row["功率 (kW)"]);
  return props.forecast.rows.map((row, index) => {
    const stamp = row["北京时间"] || "";
    const kw = Number.isFinite(values[index]) ? values[index] : null;
    const delta = kw != null && Number.isFinite(values[index - 1]) ? kw - values[index - 1] : null;
    return { index, date: stamp.slice(0, 10), time: stamp.slice(11, 16) || missing, kw, delta };
  });
});
const period = computed(() => {
  const first = points.value[0], last = points.value.at(-1);
  return first.date ? first.date + " " + first.time + " – " + last.time : props.forecast.time;
});
const valid = computed(() => points.value.filter(p => p.kw != null));
const peak = computed(() => valid.value.reduce((best, p) => !best || p.kw > best.kw ? p : best, null));
const average = computed(() => props.forecast.avg_power_kw ?? (valid.value.length
  ? valid.value.reduce((sum, p) => sum + p.kw, 0) / valid.value.length : null));
const changeText = pt => (pt.delta > 0 ? "+" : "") + format(pt.delta);
const shareText = pt => pt.kw != null && peak.value?.kw > 0
  ? (pt.kw / peak.value.kw * 100).toFixed(1) + "%" : missing;

// Keep the same time in view when toggling the side panels or changing the table layout.
const list = ref(null);
const size = ref(1);
const anchor = ref(0);
const selected = ref(null);
const preview = ref(null);
const page = computed(() => Math.floor(anchor.value / size.value));
const pageCount = computed(() => Math.ceil(points.value.length / size.value));
const start = computed(() => page.value * size.value);
const pageRows = computed(() => points.value.slice(start.value, start.value + size.value));
// Hover previews a reading without paging the table. A click keeps it when the pointer leaves.
const current = computed(() => points.value[preview.value ?? selected.value ?? anchor.value]);
watch(current, pt => {
  if (!pt) return;
  emit("power-point", {
    time: [pt.date, pt.time].filter(Boolean).join(" "),
    power: format(pt.kw),
    change: pt.delta == null ? missing : changeText(pt) + " kW",
    share: shareText(pt),
  });
}, { immediate: true });
function selectPoint(index) {
  if (!points.value[index]) return;
  preview.value = null;
  selected.value = anchor.value = index;
}
function turn(direction) {
  preview.value = selected.value = null;
  anchor.value = start.value + direction * size.value;
}
watch(points, () => { anchor.value = 0; preview.value = selected.value = null; });
watch(list, (el, _, onCleanup) => {
  if (!el) return;
  const observer = new ResizeObserver(() => {
    const available = el.clientHeight - el.querySelector("thead").offsetHeight;
    const rowHeight = el.querySelector("tbody tr")?.offsetHeight;
    if (rowHeight) size.value = Math.max(1, Math.floor(available / rowHeight));
  });
  observer.observe(el);
  onCleanup(() => observer.disconnect());
}, { flush: "post" });

const chartElement = ref(null);
let chart;
function showTip(dataIndex) {
  preview.value = dataIndex;
  chart?.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex });
}
function clearTip() {
  if (selected.value != null) preview.value = null;
  chart?.dispatchAction({ type: "updateAxisPointer", currTrigger: "leave" });
}
watch([chartElement, points, dark], ([el, data], _, onCleanup) => {
  if (!el) return;
  const style = getComputedStyle(el);
  const accent = style.getPropertyValue("--accent").trim();
  const color = style.color;
  chart = init(el);
  chart.setOption({
    animation: false,
    grid: { left: 0, right: 20, top: 26, bottom: 10, containLabel: true },
    tooltip: {
      trigger: "axis", confine: true, renderMode: "richText", valueFormatter: format,
      backgroundColor: style.getPropertyValue("--el-bg-color-overlay").trim(),
      borderColor: style.getPropertyValue("--border").trim(), textStyle: { color },
    },
    xAxis: {
      type: "category", boundaryGap: false, data: data.map(p => p.time),
      axisTick: { show: false }, axisLine: { show: false },
      axisLabel: { color, hideOverlap: true, margin: 12, showMinLabel: true, showMaxLabel: true },
    },
    yAxis: {
      type: "value", axisLabel: { color, hideOverlap: true },
      splitLine: { lineStyle: { color: style.getPropertyValue("--border").trim() } },
    },
    media: [
      { query: { maxHeight: 220 }, option: { yAxis: { splitNumber: 3 } } },
      { option: { yAxis: { splitNumber: 5 } } },
    ],
    series: [{
      type: "line", name: "功率 (kW)", color: accent, symbol: "circle", symbolSize: 4,
      lineStyle: { width: 2.5 }, areaStyle: { opacity: 0.07 },
      data: data.map(p => p !== peak.value ? p.kw : {
        value: p.kw, symbolSize: 10,
        itemStyle: { borderColor: style.getPropertyValue("--el-bg-color").trim(), borderWidth: 2 },
        label: { show: true, position: "top", color, formatter: p.time, fontWeight: 600 },
      }),
      markLine: average.value == null ? undefined : {
        silent: true, symbol: "none", label: { show: false },
        lineStyle: { color, opacity: 0.55, type: "dashed" }, data: [{ yAxis: average.value }],
      },
    }],
  });
  chart.on("updateAxisPointer", ({ axesInfo }) => {
    const index = axesInfo?.find(axis => axis.axisDim === "x")?.value;
    if (data[index]) preview.value = index;
    else if (selected.value != null) preview.value = null;
  });
  chart.getZr().on("click", e => {
    const xy = [e.offsetX, e.offsetY];
    if (!chart.containPixel({ gridIndex: 0 }, xy)) return;
    selectPoint(chart.convertFromPixel({ xAxisIndex: 0 }, xy[0]));
  });
  const observer = new ResizeObserver(() => chart.resize());
  observer.observe(el);
  onCleanup(() => { observer.disconnect(); chart.dispose(); chart = null; });
}, { flush: "post" });
</script>

<style scoped>
.pv-views {
  --secondary: color-mix(in srgb, var(--text) 76%, transparent);
  --blue: color-mix(in srgb, var(--accent) 66%, var(--text));
  flex: 1 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 38px clamp(16px, 3cqw, 40px) 14px;
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
}
header, footer, .views, .views label, .period, dl, .plot-heading, .share, .pager {
  display: flex;
  align-items: center;
}
header, footer, .plot-heading { justify-content: space-between; gap: 8px; flex-wrap: wrap; }
h3 { font-size: 19px; margin: 0 0 5px; }
.period, dt, small, .notice, .plot-heading, footer, .pager { color: var(--secondary); font-size: 12px; font-weight: 400; }
.period { flex-wrap: wrap; gap: 3px 12px; }
.views { background: var(--field); border: 1px solid var(--border); border-radius: 10px; padding: 3px; }
.views label { position: relative; flex: 1; justify-content: center; gap: 5px; height: 30px; padding: 0 11px; color: var(--secondary); font-size: 13px; white-space: nowrap; border-radius: 7px; cursor: pointer; }
.views label:not(.active):hover { color: var(--text); }
.views .active { background: var(--glass-2); color: var(--blue); font-weight: 600; }
.views input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.views label:has(:focus-visible), button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.views .el-icon { font-size: 15px; }
dl { margin: 0; padding: 16px 0; border-block: 1px solid var(--border); }
dl div + div { margin-left: clamp(14px, 4cqw, 56px); padding-left: clamp(14px, 4cqw, 56px); border-left: 1px solid var(--border); }
dd { margin: 3px 0 0; font-size: clamp(17px, 2.6cqw, 24px); font-weight: 600; }
.notice { margin: 0; }
.pv-body { flex: 1 0 0; min-height: 190px; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); }
.compare { grid-template-columns: minmax(0, 1fr) clamp(252px, 33%, 350px); gap: 2.5cqw; }
.plot, .pv-table { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.plot-heading { min-height: 32px; }
.mean::before { content: ""; display: inline-block; width: 20px; border-top: 1px dashed currentColor; margin: 0 6px 3px 0; }
.pv-chart, .pv-list { min-height: 0; flex: 1; }
.pv-chart { color: var(--secondary); }
.compare .pv-table { padding-left: 2.5cqw; border-left: 1px solid var(--border); }
table { width: 100%; table-layout: fixed; border-spacing: 0; text-align: right; font-size: 13px; }
th, td { padding: 0 8px; height: 36px; border-bottom: 1px solid var(--border); font-weight: normal; white-space: nowrap; }
th:first-child { text-align: left; }
thead th { height: 32px; color: var(--secondary); font-size: 12px; }
tbody tr { cursor: pointer; }
tbody tr:hover { background: var(--field); }
tbody tr.selected { background: var(--accent-soft); }
.peak { color: var(--blue); font-size: 11px; margin-left: 6px; }
.ratio { width: 36%; }
.share { justify-content: flex-end; gap: 12px; }
.share > div { height: 6px; width: calc(100% - 70px); background: var(--field); border-radius: 3px; margin-right: auto; }
.share i { display: block; height: 100%; background: var(--accent); border-radius: inherit; }
.pager { gap: 10px; padding-top: 8px; }
.pager span:first-child { margin-right: auto; }
button { display: grid; place-items: center; width: 28px; height: 28px; border: 1px solid var(--border); border-radius: 7px; background: var(--field); color: var(--text); cursor: pointer; }
button:hover:enabled { color: var(--blue); background: var(--accent-soft); }
button:disabled { cursor: default; opacity: .42; }
footer { padding-top: 12px; border-top: 1px solid var(--border); }
@container power (max-width: 660px) {
  .views { width: 100%; }
  .compare { grid-template-columns: minmax(0, 1fr); grid-template-rows: 46% minmax(0, 1fr); min-height: 330px; gap: 6px; }
  .compare .pv-table { padding: 0; border: 0; }
  .pv-views { gap: 12px; }
  dl { padding: 10px 0; }
  th, td { height: 31px; }
}
@container power (max-width: 510px) {
  dt, .plot-heading, .pager { font-size: 13px; }
  .views label { padding: 0 3px; }
  .views .el-icon, .share > div, .hint { display: none; }
  .ratio { width: auto; }
  dd { font-size: 15px; }
  dl { justify-content: space-between; }
  dl div + div { margin-left: 0; padding-left: 0; border: 0; }
  th, td { padding: 0 3px; }
}
@container power (max-width: 390px) {
  .peak { display: none; }
  .delta { width: 28%; }
}
@container power (max-width: 335px) {
  .pv-views { padding-inline: 10px; }
  .delta { display: none; }
  dd small { display: block; }
  dl { align-items: start; }
}
@container power (max-height: 650px) {
  .pv-views { gap: 8px; padding-block: 33px 8px; }
  dl, footer { padding-block: 6px; }
  dd { font-size: 16px; }
  th, td { height: 30px; }
}
</style>
