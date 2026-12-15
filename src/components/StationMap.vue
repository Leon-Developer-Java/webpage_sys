<template>
  <div class="station-map">
    <svg v-if="areas.length" viewBox="-120 -90 240 180" role="img"
         :aria-label="station.name + '位置图，经度 ' + station.longitude + '°，纬度 ' + station.latitude + '°'">
      <g :transform="transform">
        <path v-for="area in areas" :key="area.id" :d="area.path" class="area" :class="{ local: area.local }"
              fill-rule="evenodd" vector-effect="non-scaling-stroke" />
      </g>
      <text v-for="area in labels" :key="area.id" :x="area.x" :y="area.y"
            :class="{ city: area.local }">{{ area.name }}</text>
      <path class="station-pin" d="M0 0C-2-3-10-10-10-16a10 10 0 1 1 20 0C10-10 2-3 0 0Z"
            fill="#e54a21" stroke="white" stroke-width="1.6" />
      <circle cy="-16" r="3.6" fill="white" />
    </svg>
    <span v-else role="status">{{ loading ? '正在加载站点地图…' : '暂无该位置的地图' }}</span>
    <b v-if="areas.length" :title="station.name">{{ station.name }}</b>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, shallowRef } from "vue";
import { containsPoint, intersection, readRegionFile } from "../utils/regionClip";

const props = defineProps({ station: { type: Object, required: true } });
const boundaries = shallowRef(null);
const loading = ref(true);

onMounted(async () => {
  try {
    boundaries.value = await Promise.all([readRegionFile("index"), readRegionFile("cities")]);
  } catch {
    // The station name, coordinates and forecast remain available without the map.
  } finally {
    loading.value = false;
  }
});

// 北向朝上，以原始经纬度为中心。水平方向按站点纬度折算距离。
const scaleY = 34;
const scaleX = computed(() => scaleY * Math.cos(props.station.latitude * Math.PI / 180));
const transform = computed(() =>
  `scale(${scaleX.value} ${-scaleY}) translate(${-props.station.longitude} ${-props.station.latitude})`
);
const areas = computed(() => {
  if (!boundaries.value) return [];
  const [regions, shapes] = boundaries.value;
  const { longitude: lon, latitude: lat } = props.station;
  const dx = 120 / scaleX.value, dy = 90 / scaleY;
  const extent = [lon - dx, lat - dy, lon + dx, lat + dy];
  return regions.filter(r => shapes[r.id] && intersection(r.bbox, extent)).map(({ id, name, bbox }) => {
    const polygons = shapes[id];
    const local = polygons.some(polygon => containsPoint(polygon, lon, lat));
    const path = polygons.flat().map(ring => "M" + ring.join(" ") + "Z").join("");
    const cx = (bbox[0] + bbox[2]) / 2, cy = (bbox[1] + bbox[3]) / 2;
    const x = local ? 0 : (cx - lon) * scaleX.value;
    const y = local ? 19 : (lat - cy) * scaleY;
    const label = local || (name.length <= 5 && polygons.some(p => containsPoint(p, cx, cy)));
    return { id, name, path, local, x, y, label };
  });
});

// 优先保留站点名称和所在市，避开标记及相邻地名。
const labels = computed(() => {
  const visible = areas.value.filter(a => a.local);
  for (const a of areas.value) {
    if (a.local || !a.label || Math.abs(a.x) > 116 - a.name.length * 6 || Math.abs(a.y) > 75) continue;
    if (Math.abs(a.x) < 74 && a.y > -65 && a.y < 13) continue;
    if (visible.some(b => Math.abs(b.x - a.x) < (a.name.length + b.name.length) * 6 + 10 && Math.abs(b.y - a.y) < 20)) continue;
    visible.push(a);
  }
  return visible;
});
</script>

<style scoped>
.station-map {
  position: relative;
  display: grid;
  place-items: center;
  margin-top: 12px;
  min-height: 42px;
  border-radius: 10px;
  overflow: hidden;
  background: var(--accent-soft);
  color: var(--muted);
  font-size: 12px;
}
svg { display: block; width: 100%; }
.area { fill: var(--glass-2); stroke: var(--border); stroke-width: 1; }
.area.local { fill: var(--accent-soft); stroke: var(--accent); }
text {
  text-anchor: middle;
  fill: color-mix(in srgb, var(--text) 76%, transparent);
  paint-order: stroke;
  stroke: var(--glass-2);
  stroke-width: 3px;
  stroke-linejoin: round;
}
.city { fill: var(--text); font-weight: 600; }
.station-map b {
  position: absolute;
  bottom: 67%;
  max-width: 94%;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--glass-2);
  color: var(--text);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
