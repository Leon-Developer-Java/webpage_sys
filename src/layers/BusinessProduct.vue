<template>
  <section class="business-product" :class="{ 'pv-product': isPower, glass: isPower }">
    <p v-if="!parsed" class="empty">请选择一条已发布的产品</p>
    <PvPowerViews v-else-if="isPower" :forecast="parsed" @power-point="emit('power-point', $event)" />
    <template v-else>
      <h3>{{ parsed.title }}</h3>
      <div class="sub">{{ [parsed.region, parsed.time, parsed.model_version].filter(Boolean).join(' · ') }}</div>
      <p>{{ parsed.summary }}</p>
      <div v-if="series" ref="chartElement" class="chart" :aria-label="series.value" />
      <div v-if="rows.length" class="table-wrap">
        <table>
          <thead><tr><th v-for="key in columns" :key="key">{{ key }}</th></tr></thead>
          <tbody>
            <tr v-for="(row, index) in rows" :key="index">
              <td v-for="key in columns" :key="key">{{ row[key] ?? '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
    <div v-if="parsed?.artifacts?.length" class="downloads">
      <el-button v-for="(file, index) in parsed.artifacts" :key="file" size="small"
        @click.stop="saveFile(index, file)">下载 {{ file }}</el-button>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { init, use } from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { authedFetch, modelAssetUrl } from "../api";
import PvPowerViews from "../components/PvPowerViews.vue";

use([BarChart, LineChart, GridComponent, TooltipComponent, CanvasRenderer]);
const props = defineProps({ parsed: Object });
const emit = defineEmits(["power-point"]);
const rows = computed(() => props.parsed?.rows || []);
const isPower = computed(() => props.parsed?.action === "power_predict" && rows.value.length > 0);
const columns = computed(() => [...new Set(rows.value.flatMap(row => Object.keys(row)))]);
const chartElement = ref(null);
const series = computed(() => {
  if (!rows.value.length) return null;
  if (props.parsed.model_id === "grid_galloping") return { label: "风险等级", value: "模型概率（%）", bar: true };
  if (props.parsed.model_id === "multi_nowcast") return { label: "时效 (分钟)", value: "峰值" };
  return null;
});

watch([chartElement, series], ([element, fields], previous, onCleanup) => {
  if (!element || !fields) return;
  const chart = init(element);
  const labels = rows.value.map(row => {
    const value = row[fields.label];
    if (fields.label === "时效 (分钟)") return "+" + value + " min";
    return value;
  });
  const color = getComputedStyle(element).color;
  chart.setOption({
    animation: false, grid: { top: 40, bottom: 28, left: 72, right: 28 },
    tooltip: { trigger: "axis", renderMode: "richText" },
    xAxis: { type: "category", data: labels, axisLabel: { color, hideOverlap: true } },
    yAxis: { type: "value", name: [fields.value, rows.value[0]["单位"]].filter(Boolean).join(" "),
      nameTextStyle: { color }, axisLabel: { color }, splitLine: { lineStyle: { color: "#8193a52b" } } },
    series: [{ type: fields.bar ? "bar" : "line", name: fields.value,
      data: rows.value.map(row => row[fields.value]), barMaxWidth: 48, color: "#2687e6" }],
  });
  const observer = new ResizeObserver(() => chart.resize());
  observer.observe(element);
  onCleanup(() => { observer.disconnect(); chart.dispose(); });
}, { flush: "post" });

async function saveFile(index, file) {
  try {
    const response = await authedFetch(modelAssetUrl(`/api/model-runs/${props.parsed.run_id}/artifacts/${index}`));
    if (!response.ok) throw new Error();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = file.split("/").pop();
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } catch {
    ElMessage.error("附件下载失败，请检查登录状态或文件是否存在");
  }
}
</script>

<style scoped>
.business-product {position:absolute; inset:0; overflow:auto; padding:38px clamp(16px,4%,48px) 20px; font-size:14px; line-height:1.7}
.pv-product {
  container: power / size;
  display: flex;
  flex-direction: column;
  padding: 0;
  /* The overview cell already draws the frame around the glass surface. */
  border: 0;
  border-radius: inherit;
  box-shadow: none;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--accent) 48%, transparent) transparent;
}
.pv-product .downloads {margin:0 16px 14px}
h3 {margin:0; font-size:19px}
.sub,.empty {opacity:.72; font-size:13px}
.empty {text-align:center; margin-top:18%}
.chart {height:clamp(210px,32vh,340px)}
.table-wrap {overflow:auto; max-height:46vh; border:1px solid var(--border); border-radius:10px}
table {width:100%; border-collapse:collapse; text-align:left; font-variant-numeric:tabular-nums}
th,td {padding:7px 14px; white-space:nowrap}
th {background:#2485dd14}
tbody tr + tr {border-top:1px solid var(--border)}
.downloads {margin-top:14px; display:flex; flex-wrap:wrap; gap:8px}
</style>
