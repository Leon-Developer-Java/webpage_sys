<template><slot /></template>

<script setup>
import { inject, nextTick, onBeforeUnmount, onMounted, provide } from "vue";
import { getCachedFrame, preloadFrame } from "../utils/frameImageCache";

// One keyed instance per selected resource. Layers that preload their own images,
// ordinary frame URLs and clipped canvases all arrive at this same surface.
const props = defineProps({ frameKey: String });
const emit = defineEmits(["settled"]);

if (props.frameKey) {
  const surface = inject("mapSurface");
  let mounted = false;
  let settled = false;
  let version = 0;
  let timeout;

  function finish() {
    if (settled) return;
    settled = true;
    clearTimeout(timeout);
    emit("settled", props.frameKey);
  }

  function clear({ pending = false } = {}) {
    ++version;
    surface.clear();
    // An empty initial surface or an intermediate crop is not a failed frame.
    if (mounted && !pending) finish();
  }

  function setData(src, bounds, alpha, options) {
    if (!src || !bounds) return clear();
    surface.setData(src, bounds, alpha, options);
    if (settled) return;
    const current = ++version;
    const image = options?.image || (src instanceof HTMLCanvasElement ? src : getCachedFrame(src));
    // Share the renderer's existing request, including its error and timeout path.
    Promise.resolve(image || preloadFrame(src)).then(async () => {
      await nextTick();
      if (current === version) finish();
    });
  }

  provide("mapSurface", { setData, clear });
  onMounted(() => {
    mounted = true;
    // Some older layers do not submit a frame or emit a display error on empty data.
    if (!settled) timeout = setTimeout(finish, 30000);
  });
  onBeforeUnmount(() => {
    settled = true;
    clearTimeout(timeout);
  });
}
</script>
