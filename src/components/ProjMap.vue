<template>
  <ProjectionMap ref="map" v-bind="$attrs" :tile-url="tileUrl" :frame-loader="load" :cached-frame="cached">
    <MapFirstFrame :key="frameKey" :frame-key="frameKey" @settled="key => emit('frame-settled', key)">
      <RegionRaster v-if="regionClip" :key="regionClip.id" :resource="regionClip.resource" :data-type="regionClip.dataType">
        <slot />
      </RegionRaster>
      <slot v-else />
    </MapFirstFrame>
  </ProjectionMap>
</template>
<script setup>
import {computed,ref,useAttrs} from 'vue';
import ProjectionMap from '../../packages/wrf-ui/src/ProjectionMap.vue';
import RegionRaster from './RegionRaster.vue';
import MapFirstFrame from './MapFirstFrame.vue';
import {getCachedFrame,preloadFrame} from '../utils/frameImageCache';
import {BASEMAPS} from '../utils/basemaps';
defineOptions({inheritAttrs:false});
defineProps({ regionClip: Object, frameKey: String });
const emit = defineEmits(['frame-settled']);
// A local canvas is already a WebGL texture source. Do not encode it to PNG
// or put a pane-specific crop into the shared frame URL cache.
const load = src => src instanceof HTMLCanvasElement ? src : preloadFrame(src);
const cached = src => src instanceof HTMLCanvasElement ? src : getCachedFrame(src);
const map=ref();
const attrs=useAttrs();
const tileUrl=computed(()=>attrs.tileUrl ?? attrs['tile-url'] ?? BASEMAPS[attrs.basemap]?.url);
defineExpose({flyTo:(...args)=>map.value?.flyTo(...args),zoomBy:(...args)=>map.value?.zoomBy(...args),home:()=>map.value?.home(),screenToLonLat:(...args)=>map.value?.screenToLonLat(...args),clearData:()=>map.value?.clearData()});
</script>
