import test from "node:test";
import assert from "node:assert/strict";
import { displayLevel, elementHeading, weatherBounds } from "../src/utils/weatherSummary.js";

test("display names omit only repeated units and keep the variable code and English label", () => {
  assert.equal(elementHeading("反射率（dBZ）", "dBZ").title, "反射率");
  assert.equal(elementHeading("径向速度 (m/s)", "m/s").title, "径向速度");
  assert.equal(elementHeading("2米气温 (t2m)", "K").title, "2米气温 (t2m)");
  assert.deepEqual(elementHeading("红外窗口亮温 · B13 · Infrared window brightness temperature", "K"), {
    title: "红外窗口亮温", subtitle: "B13 · Infrared window brightness temperature"
  });
});

test("only known level codes are localized, without adding an inferred height", () => {
  assert.equal(displayLevel("heightAboveGround, stepType=instant"), "离地高度层 · 瞬时值");
  assert.equal(displayLevel("surface, stepType=accum"), "地表 · 累计值");
  assert.equal(displayLevel("850 hPa"), "850 hPa");
  assert.equal(displayLevel("垂直最大值"), "垂直最大值");
  assert.equal(displayLevel(0), "0");
});

test("longitude and latitude are labelled independently of the layer's original order", () => {
  assert.deepEqual(weatherBounds("115.4°E-117.6°E, 39.4°N-41.1°N"), {
    lon: "115.4°E – 117.6°E", lat: "39.4°N – 41.1°N"
  });
  assert.deepEqual(weatherBounds("纬度 3.0000 ~ 54.0000，经度 73.0000 ~ 136.0000"), {
    lon: "73°E – 136°E", lat: "3°N – 54°N"
  });
  assert.deepEqual(weatherBounds("-180.0E-179.75E, -90.0N-90.0N"), {
    lon: "180°W – 179.75°E", lat: "90°S – 90°N"
  });
  assert.deepEqual(weatherBounds("100°W-90°W, 30°S-10°S"), {
    lon: "100°W – 90°W", lat: "30°S – 10°S"
  });
});

test("a named area stays visible, with no guessing for partial or invalid coordinates", () => {
  assert.deepEqual(weatherBounds("吉林省 · 121, 40, 132, 47.5", [121, 40, 132, 47.5]), {
    name: "吉林省", lon: "121°E – 132°E", lat: "40°N – 47.5°N"
  });
  assert.deepEqual(weatherBounds("长江中下游，部分地区"), { name: "长江中下游，部分地区" });
  assert.deepEqual(weatherBounds(undefined, [121, null, 132, 47.5]), { name: "" });
});
