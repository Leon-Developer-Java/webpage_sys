import test from "node:test";
import assert from "node:assert/strict";
import { weatherDimensions, weatherTimestamp } from "../src/utils/weatherResolution.js";

const fields = (group) => Object.fromEntries(group.fields);

test("axis and panel recognize UTC, local offsets and compact model timestamps without parsing step labels", () => {
  const utc = Date.parse("2026-07-16T00:00Z");
  for (const value of ["2026-07-16T00:00", "2026-07-16_00:00:00", "2026071600", "2026-07-16T08:00+08:00"]) {
    assert.equal(weatherTimestamp(value), utc);
  }
  assert.ok(Number.isNaN(weatherTimestamp("step001")));
});

test("121 GridRad frames use spatial metadata and advance at five-minute intervals", () => {
  const times = Array.from({ length: 121 }, (_, i) => new Date(Date.UTC(2022, 3, 11, 18, i * 5)).toISOString());
  const [time, space] = weatherDimensions(
    {},
    { spatial: { nx: 480, ny: 480, resolution_lon: 1 / 48, resolution_lat: 1 / 48 } },
    { key: "radar", times, index: 120 }
  );
  assert.equal(time.value, "5 分钟");
  assert.equal(fields(time).帧数, "121 / 121 帧");
  assert.equal(fields(time).北京时间, "2022-04-12 12:00");
  assert.equal(fields(space).网格, "480 × 480");
  assert.equal(space.value, "0.020833°");
});

test("source and display spacing stay distinct after resampling, including capped CMA grids", () => {
  const raw = { weather_info: { resolution: "0.25°" } };
  const display = { resolution_key: "1km", resolution_options: [{ key: "1km", capped: true }] };
  const [, cma] = weatherDimensions({ resolution: "1km" }, { grid: "4002 x 1998" }, { key: "cma", raw, display });
  assert.equal(cma.value, "0.25°");
  assert.equal(fields(cma)["目标间距（受限）"], "1 km");
  assert.equal(fields(cma).显示网格, "4002 × 1998");
  const [, wrf] = weatherDimensions(
    { resolution: "1 km" },
    { grid: "88 x 70" },
    { key: "wrf", raw: { source_resolution: "3 km" } }
  );
  assert.equal(wrf.value, "3 km");
  assert.equal(fields(wrf).显示间距, "1 km");
});

test("GFS / ECMWF use valid times and the selected forecast lead, with structured grid dimensions", () => {
  for (const key of ["gfs", "ecmwf"]) {
    const [time, space] = weatherDimensions(
      { resolution: "0.25° × 0.25°" },
      { grid: "205 × 253" },
      {
        key,
        times: ["2026-11-02T18:00:00", "2026-11-02T21:00:00"],
        index: 1,
        display: { frames: [{ forecast_hour: 0 }, { forecast_hour: 3 }] },
        layer: { grid: { nx: 253, ny: 205 } },
      }
    );
    assert.equal(time.value, "3 小时");
    assert.deepEqual(fields(time), { 北京时间: "2026-11-03 05:00", 预报时效: "3 小时", 帧数: "2 / 2 帧" });
    assert.equal(space.value, "0.25°");
    assert.equal(fields(space).网格, "253 × 205");
  }
});

test("ERA5 uses actual time steps and keeps angular units, WRF preserves projected spacing", () => {
  const [time, space] = weatherDimensions(
    { resolution: "0.250 x 0.250 deg" },
    { grid: "281 x 161" },
    {
      key: "era5",
      times: ["2026-11-01T18:00", "2026-11-02T00:00"],
    }
  );
  assert.equal(time.value, "6 小时");
  assert.equal(space.value, "0.25°");
  assert.equal(fields(space).网格, "281 × 161");
  const [wrf, grid] = weatherDimensions(
    { resolution: "3km" },
    {},
    { key: "wrf", times: ["2025-07-16_01:00:00", "2025-07-16_02:00:00"] }
  );
  assert.equal(wrf.value, "1 小时");
  assert.equal(fields(wrf).北京时间, "2025-07-16 09:00");
  assert.equal(grid.value, "3 km");
});

test("irregular radar and monthly seasonal sequences are not averaged", () => {
  const [radar, grid] = weatherDimensions(
    { timeResolution: "5分钟", resolution: "0.0024° × 0.0018°" },
    {},
    {
      key: "radar",
      times: ["2026-02-02T00:00Z", "2026-02-02T00:05Z", "2026-02-02T00:15Z"],
    }
  );
  assert.equal(radar.value, "不等间隔");
  assert.equal(fields(radar).标称间隔, "5 分钟");
  assert.equal(grid.value, "0.0024° × 0.0018°");
  assert.equal(
    weatherDimensions({}, {}, { key: "seasonal", times: ["2024-01-01", "2024-02-01", "2024-03-01"] })[0].value,
    "1 个月"
  );
});

test("single images only report known cadence and keep derived FY-3 grids separate", () => {
  const [single, cma] = weatherDimensions(
    { resolution: "0.250174° x 0.25°" },
    {},
    { key: "cma", times: ["2022-01-02T03:00Z"] }
  );
  assert.equal(single.value, "未提供");
  assert.equal(fields(single).帧数, "1 帧");
  assert.equal(cma.value, "0.250174° × 0.25°");
  const [fy, grid] = weatherDimensions(
    { timeResolution: "轨道过境 / 不定", spatialResolution: "0.25°" },
    {
      grid: "140 × 88",
      displayAsset: {
        derived: true,
        webp_url: "/b1.webp",
        spatial_resolution: "0.01°",
        grid: { nx: 3488, ny: 2179 },
      },
    },
    { key: "fy3" }
  );
  assert.equal(fy.value, "过境不定时");
  assert.equal(grid.value, "0.25°");
  assert.deepEqual(fields(grid), { 网格: "140 × 88", 插值间距: "0.01°", 显示网格: "3488 × 2179" });
  const [himawari] = weatherDimensions(
    { timeResolution: "10分钟" },
    {},
    { key: "himawari", raw: { observation_time: "2026-07-10T00:00:00Z" } }
  );
  assert.equal(himawari.value, "10 分钟");
  assert.equal(fields(himawari).北京时间, "2026-07-10 08:00");
});

test("model frames use the selected valid time and estimate spacing only for known geographic grids", () => {
  const raw = { extent: [121, 40, 132, 47.5], shape: [31, 45] };
  const [time, grid] = weatherDimensions(
    { range: "吉林省 · 121, 40, 132, 47.5" },
    {},
    { key: "icing", raw, times: ["2026-11-23T13:00Z", "2026-11-23T14:00Z"], index: 1 }
  );
  assert.equal(fields(time).北京时间, "2026-11-23 22:00");
  assert.equal(grid.value, "≈ 0.25°");
  assert.equal(fields(grid).范围, "吉林省");
  assert.equal(fields(grid).网格, "45 × 31");
  assert.equal(weatherDimensions({}, {}, { key: "wrf", raw })[1].value, "未提供");
  assert.equal(
    weatherDimensions({}, {}, { key: "nowcast", raw: { expected_step_seconds: 360 } })[0].value,
    "6 分钟"
  );
});

test("only PV power maps a valid station using the original coordinates, not the rounded display", () => {
  const space = (raw, key = "pv_forecast") => weatherDimensions({}, {}, { key, raw })[1];
  const raw = { region: "贵州光伏8号站", longitude: 103.7798742, latitude: 26.9923303 };
  assert.deepEqual(space(raw).station, { name: raw.region, longitude: raw.longitude, latitude: raw.latitude });
  assert.deepEqual(fields(space(raw)), { 站点: raw.region, 经度: "103.77987°E", 纬度: "26.99233°N" });
  assert.equal(space(raw, "pv_decision").station, undefined);
  for (const invalid of [{ longitude: null }, { latitude: NaN }, { longitude: 181 }, { latitude: -91 }]) {
    assert.equal(space({ ...raw, ...invalid }).station, undefined);
  }
});

test("business products show site or line scope, sample counts and playback intervals", () => {
  const [time, space] = weatherDimensions(
    { range: "贵州光伏2号站" },
    {},
    {
      key: "pv_forecast",
      raw: {
        interval_minutes: 15,
        rows: [{ 北京时间: "2024-10-30T09:00+08:00" }, { 北京时间: "2024-10-30T09:15+08:00" }],
      },
    }
  );
  assert.equal(time.value, "15 分钟");
  assert.equal(fields(time).时次数, "2 个");
  assert.equal(space.value, "光伏站点");
  assert.equal(weatherDimensions({}, {}, { key: "grid_galloping" })[1].value, "线路");
  assert.equal(weatherDimensions({}, {}, { key: "pv_decision" })[0].value, "单次报告");
  assert.equal(
    weatherDimensions({}, {}, { key: "multi_nowcast", raw: { frame_interval_minutes: 5 } })[0].value,
    "5 分钟"
  );
});
