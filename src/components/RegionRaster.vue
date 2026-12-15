<template><slot /></template>

<script setup>
import { computed, inject, onBeforeUnmount, provide, reactive, ref, shallowRef, watch } from "vue";
import { getCachedFrame, preloadFrame } from "../utils/frameImageCache";
import {
  createRegionMask,
  readRegionFile,
  regionExtent,
  regionGroup,
  resolveRegionView,
  visibleRasterExtent,
} from "../utils/regionClip";

const props = defineProps({ resource: Object, dataType: String });
const surface = inject("mapSurface");
const projector = inject("mapProjector", null);
const flyToExtent = inject("flyToExtent", null);
const frame = shallowRef(null);
const extent = shallowRef(null);
const view = shallowRef(null);
const selection = ref("all");
const notice = ref("");
let mask = null,
  maskKey = "",
  lastImage = null,
  lastTexture = null,
  focused = false;

const choices = computed(() => view.value?.cities || []);
const selected = computed(() => choices.value.find((city) => city.id === selection.value) || view.value?.region);
provide("regionClip", reactive({ selection, choices, notice }));

watch(
  [extent, () => props.resource],
  async ([box, resource], _, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    selection.value = "all";
    focused = false;
    notice.value = "";
    view.value = null;
    try {
      const regions = box ? await readRegionFile("index") : [];
      if (!active) return;
      // Satellite layers can render a live scene before a catalogue item is selected.
      const next = await resolveRegionView(regions, box, resource || { data_type: props.dataType });
      if (active) view.value = next;
    } catch {
      if (!active) return;
      notice.value = "区域边界加载失败，已显示原始范围。";
      view.value = { region: null, cities: [] };
    }
  },
  { immediate: true }
);

function resetMask() {
  mask = lastImage = lastTexture = null;
  maskKey = "";
}
function clear() {
  frame.value = null;
  surface.clear();
}
function setData(src, bounds, alpha = 1, options = {}) {
  if (!src || !bounds) return clear();
  const box = regionExtent(bounds);
  if (extent.value?.join() !== box?.join()) {
    extent.value = box;
    resetMask();
    surface.clear({ pending: true });
  }
  frame.value = { src, bounds, alpha, options };
}
provide("mapSurface", { setData, clear });
// ERA5 wind particles use a separate overlay. Reuse the same mask when the
// particle renderer asks for projected positions, leaving the basemap alone.
if (projector)
  provide("mapProjector", {
    ...projector,
    project(lon, lat) {
      if (mask && !mask.contains(lon, lat)) return null;
      return projector.project(lon, lat);
    },
  });

watch([frame, selected, view], async ([payload, region, current], previous, onCleanup) => {
  if (!payload || !current) return;
  const { src, bounds, alpha, options } = payload;
  const original = () => surface.setData(src, bounds, alpha, options);
  if (!region || !extent.value) {
    resetMask();
    original();
    return;
  }
  notice.value = "";
  let active = true;
  onCleanup(() => {
    active = false;
  });
  if (previous[1] !== region) {
    resetMask();
    surface.clear({ pending: true });
  }
  try {
    const [image, shapes] = await Promise.all([
      options.image || getCachedFrame(src) || preloadFrame(src),
      region.polygons ? null : readRegionFile(regionGroup(region.id)),
    ]);
    if (!active) return;
    if (!image) return original();
    const key = [region.id, image.naturalWidth, image.naturalHeight, !!options.mercator].join();
    if (key !== maskKey) {
      mask = createRegionMask(
        region.polygons || shapes[region.id],
        region.bbox,
        extent.value,
        image,
        options.mercator
      );
      maskKey = key;
      lastImage = null;
    }
    if (image !== lastImage) {
      lastTexture = mask.render(image);
      lastImage = image;
      if (region.fitVisible) {
        const visible = visibleRasterExtent(lastTexture, mask.extent);
        if (!visible) lastTexture = null;
        else if (!focused) {
          flyToExtent?.(visible);
          focused = true;
        }
      }
    }
    if (!lastTexture) return original();
    // Never pass the unmasked cached image through the map's image fast path.
    surface.setData(lastTexture, mask.extent, alpha, { ...options, image: undefined });
  } catch (error) {
    if (!active) return;
    resetMask();
    notice.value = (error.message || "裁剪失败") + "，已显示原始范围。";
    original();
  }
});
onBeforeUnmount(() => {
  resetMask();
  clear();
});
</script>
