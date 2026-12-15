import { forecastTimestamp, formatForecastTime } from "./seasonalSelection.js";
import { coordinate, weatherBounds } from "./weatherSummary.js";

function text(...fields) {
  return (
    fields
      .find(
        (value) =>
          typeof value === "string" &&
          value.trim() &&
          !/^(?:—|-|null|undefined|nan|native|original|未知|未提供|不详|\[object Object\])$/i.test(value.trim())
      )
      ?.trim() || ""
  );
}

// The time axis and the information panel must interpret zone-less model times alike.
export function weatherTimestamp(value) {
  const date = String(value || "")
    .replace(/^(\d{4}-\d\d-\d\d)_/, "$1T")
    .replace(
      /^(\d{4})(\d\d)(\d\d)_?(\d\d)(\d\d)?$/,
      (_, y, m, d, h, min) => y + "-" + m + "-" + d + "T" + h + ":" + (min || "00")
    );
  return /^\d{4}-\d\d-\d\d(?:[T ]|$)/.test(date) ? forecastTimestamp(date) : NaN;
}

function beijing(ms) {
  return formatForecastTime(new Date(ms).toISOString(), "Asia/Shanghai");
}

function duration(seconds) {
  if (!(seconds > 0 && Number.isFinite(seconds))) return "";
  for (const [size, unit] of [
    [86400, "天"],
    [3600, "小时"],
    [60, "分钟"],
    [1, "秒"],
  ]) {
    if (seconds % size === 0) return seconds / size + " " + unit;
  }
  return seconds + " 秒";
}

// Use every adjacent pair. A monthly sequence may span 28, 29, 30 or 31 days.
function frameInterval(stamps) {
  if (stamps.length < 2 || !stamps.every(Number.isFinite)) return "";
  const first = new Date(stamps[0]);
  const next = new Date(stamps[1]);
  const months = (next.getUTCFullYear() - first.getUTCFullYear()) * 12 + next.getUTCMonth() - first.getUTCMonth();
  if (
    months > 0 &&
    stamps.every((ms, i) => new Date(stamps[0]).setUTCMonth(first.getUTCMonth() + months * i) === ms)
  ) {
    return months + " 个月";
  }
  const step = stamps[1] - stamps[0];
  if (!step || !stamps.every((ms, i) => ms === stamps[0] + step * i)) return "不等间隔";
  return duration(Math.abs(step) / 1000);
}

function timeGroup(values, meta, { key, raw, display, index = 0, times = [] }) {
  const info = meta.weather_info || meta;
  const series = key === "pv_forecast" && raw.rows?.length ? raw.rows.map((row) => row["北京时间"]) : times;
  const stamps = series.map(weatherTimestamp);
  const count =
    series.length ||
    Number(
      values.steps ||
        info.step_count ||
        info.steps ||
        display?.frame_count ||
        raw.frame_count ||
        raw.time_detail?.count
    );
  const seconds =
    meta.time_detail?.step_seconds ||
    raw.time_detail?.step_seconds ||
    raw.expected_step_seconds ||
    (raw.interval_minutes || raw.frame_interval_minutes) * 60;
  const declared =
    duration(Number(seconds)) ||
    text(
      values.timeResolution,
      info.temporal_resolution,
      meta.temporal_resolution,
      raw.temporal_resolution,
      raw.weather_info?.temporal_resolution
    )
      .replace(/^(\d+(?:\.\d+)?)\s*(秒|分钟|小时|天|个月)$/, "$1 $2")
      .replace("轨道过境 / 不定", "过境不定时");
  const interval = frameInterval(stamps);
  const fields = [];
  const table = key === "pv_forecast" || key === "multi_nowcast";
  const current = Number.isFinite(stamps[index]) ? stamps[index] : weatherTimestamp(raw.observation_time);
  if (key === "pv_forecast" && stamps.length && Number.isFinite(stamps[0]) && Number.isFinite(stamps.at(-1))) {
    fields.push(["开始（北京时）", beijing(stamps[0])], ["结束（北京时）", beijing(stamps.at(-1))]);
  } else if (!table && Number.isFinite(current)) {
    fields.push(["北京时间", beijing(current)]);
  } else if (values.time) {
    fields.push(["时间", values.time]);
  }
  const lead = display?.frames?.[index]?.forecast_hour ?? info.forecast_hours?.[index];
  if (["gfs", "ecmwf"].includes(key) && lead != null && Number.isFinite(+lead))
    fields.push(["预报时效", lead + " 小时"]);
  const oneOff = { pv_decision: "单次报告", grid_galloping: "单次评估" }[key];
  if (count > 0 && !oneOff) {
    const position = !table && count > 1 && index >= 0 && index < stamps.length ? index + 1 + " / " : "";
    fields.push([table ? "时次数" : "帧数", position + count + (table ? " 个" : " 帧")]);
  }
  if (interval === "不等间隔" && declared && !/不定|不等/.test(declared)) fields.push(["标称间隔", declared]);
  if (oneOff && !interval && !declared) return { label: "时间类型", value: oneOff, fields };
  return { label: "时间分辨率", value: interval || declared || "未提供", fields };
}

function gridSize(grid, shape) {
  const nx = grid?.nx || grid?.width || shape?.at?.(-1);
  const ny = grid?.ny || grid?.height || shape?.at?.(-2);
  if (nx > 0 && ny > 0) return nx + " × " + ny;
  return text(grid?.text, grid).replace(/(\d)\s*[xX×]\s*(\d)/, "$1 × $2");
}

function spacing(value) {
  const match = value.match(/^([\d.]+)\s*(°|deg|km|m)?(?:\s*[x×]\s*([\d.]+)\s*(°|deg|km|m)?)?$/i);
  if (!match) return value;
  const unit = (match[2] || match[4] || "").toLowerCase();
  const format = (n, u) => Number(n) + (/^(deg|°)$/i.test(u) ? "°" : u ? " " + u : "");
  const x = format(match[1], match[2] || unit);
  const y = match[3] ? format(match[3], match[4] || unit) : x;
  return x === y ? x : x + " × " + y;
}

function degrees(dx, dy) {
  if (!(dx > 0 && dy > 0)) return "";
  return spacing(Number(dx).toFixed(6) + "° × " + Number(dy).toFixed(6) + "°");
}

function spaceGroup(values, meta, { key, raw, layer, display }) {
  const info = meta.weather_info || meta;
  const extent = info.extent || meta.extent || raw.extent;
  const bounds = weatherBounds(values.range || raw.range, extent);
  const spatial = meta.spatial || raw.spatial;
  const grid = gridSize(layer?.grid || info.grid || raw.grid, raw.shape) || gridSize(spatial);
  let value =
    spacing(
      text(
        values.spatialResolution,
        values.resolution,
        info.spatial_resolution,
        raw.weather_info?.resolution,
        raw.spatial_resolution,
        raw.source_resolution,
        raw.resolution,
        layer?.resolution
      )
    ) || degrees(spatial?.resolution_lon, spatial?.resolution_lat);
  // Only these model manifests describe a regular grid by the first and last grid points.
  if (!value && ["icing", "nowcast"].includes(key) && raw.shape?.length >= 2 && extent?.length === 4) {
    const [ny, nx] = raw.shape.slice(-2);
    if (nx > 1 && ny > 1) {
      const derived = degrees((extent[2] - extent[0]) / (nx - 1), (extent[3] - extent[1]) / (ny - 1));
      if (derived) value = "≈ " + derived;
    }
  }
  const fields = [];
  // Resampling changes the displayed pixel spacing, not the source observations.
  const option = display?.resolution_options?.find?.((item) => item.key === display.resolution_key);
  const original =
    key === "wrf"
      ? spacing(text(raw.source_resolution, meta.source_resolution))
      : key === "cma" || key === "era5"
        ? spacing(text(raw.weather_info?.resolution))
        : "";
  if (original && original !== value && value && !option?.is_native) {
    fields.push([option?.capped ? "目标间距（受限）" : "显示间距", value]);
  }
  if (original) value = original;
  if (grid) fields.push([fields.length ? "显示网格" : "网格", grid]);
  const asset = info.displayAsset;
  if (asset?.derived && asset.webp_url) {
    fields.push(
      ["插值间距", spacing(text(asset.spatial_resolution)) || degrees(asset.resolution, asset.resolution)],
      ["显示网格", gridSize(asset.grid)]
    );
  }
  const scope = { pv_forecast: "光伏站点", pv_decision: "光伏站点", grid_galloping: "线路" }[key];
  const { longitude, latitude } = raw;
  const point = scope && Number.isFinite(longitude) && Number.isFinite(latitude)
    && Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90;
  const name = key === "pv_forecast" ? text(raw.region, bounds.name, raw.station_id) : bounds.name;
  fields.push(
    [point ? "站点" : "范围", name],
    ["经度", bounds.lon || (point && coordinate(longitude, "lon"))],
    ["纬度", bounds.lat || (point && coordinate(latitude, "lat"))]
  );
  return {
    label: !value && scope ? "空间对象" : "空间分辨率",
    value: value || scope || "未提供",
    ...(key === "pv_forecast" && point && { station: { name: name || scope, longitude, latitude } }),
    fields: fields.filter(([, v]) => v),
  };
}

export function weatherDimensions(values, meta = {}, context = {}) {
  const source = { raw: {}, ...context };
  return [timeGroup(values, meta, source), spaceGroup(values, meta, source)];
}
