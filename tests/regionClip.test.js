import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canClipRegion,
  coversArea,
  regionGroup,
  intersection,
  matchRegion,
  regionExtent,
  resolveRegionView,
} from "../src/utils/regionClip.js";

const read = (file) => JSON.parse(readFileSync(new URL("../public/regions/" + file + ".json", import.meta.url)));
const index = read("index");
const groups = { china: read("china"), cities: read("cities"), world: read("world") };
const view = (box, resource) => resolveRegionView(index, box, resource, (key) => groups[key]);
const find = (area, resource) => matchRegion(index, area, resource)?.name;

test("only the six overview sources opt into boundary clipping", () => {
  for (const key of ["era5", "gfs", "ecmwf", "himawari", "fy3", "wrf"]) assert.equal(canClipRegion(key), true);
  for (const key of ["seasonal", "cma", "radar", "nowcast", "icing", "pv_forecast", "other"])
    assert.equal(canClipRegion(key), false);
});

test("tight historical weather extents match city, province or country", () => {
  assert.equal(find([118.2, 31.2, 119.4, 32.7]), "南京市");
  assert.equal(find([121, 40, 132, 47.5]), "吉林省");
  assert.equal(find([73, 3, 136, 54]), "中国");
  assert.equal(find([70, 15, 140, 55]), "中国");
  assert.equal(find([-125, 24, -66, 50]), "美国");
  assert.equal(find([123, 24, 146, 46]), "日本");
});

test("the extent matcher alone does not guess a single region for ambiguous swaths", () => {
  for (const box of [
    [-180, -90, 179.75, 90],
    [115, 35, 120, 40],
    [32.86, -41.3, 67.73, -19.55],
    [117.887, 32.63, 119.74, 34.01],
  ]) {
    assert.equal(find(box), undefined);
  }
  assert.equal(find([113, 28, 124, 36], { attributes: { adcode: 320000 } }), "江苏省");
  assert.equal(find([110, 26, 122, 36], { meta: { region_name: "南京" } }), "南京市");
  assert.equal(find([-130, 20, -65, 55], { meta: { country: "US" } }), "美国");
  assert.equal(find([115, 35, 120, 40], { region: "吉林省" }), undefined);
  assert.equal(find([0, 0, 20, 10], { region: "other" }), undefined);
  const usa = index.find((r) => r.id === "USA");
  assert.equal(coversArea(usa, [118.2, 31.2, 119.4, 32.7]), false);
  assert.equal(coversArea(usa, [-124, 32, -117, 43]), true);
});

test("city view follows the actual centre, without a selector for one or zero complete cities", async () => {
  for (const [box, name] of [
    [[118.2, 31.2, 119.4, 32.7], "南京市"],
    [[117.887, 32.63, 119.74, 34.01], "淮安市"],
    [[115, 39, 118, 41], "北京市"],
    // The centre is inside the bounding boxes of both Beijing and Langfang.
    [[116.62, 39.43, 116.78, 39.61], "廊坊市"],
  ]) {
    const result = await view(box, { meta: { country: "CN" } });
    assert.equal(result.region.name, name);
    assert.deepEqual(result.cities, []);
  }
});

test("the default multi-city mask contains every complete city, excluding districts and partial neighbours", async () => {
  const { region, cities } = await view([115, 38, 119, 42]);
  assert.deepEqual(
    cities.map((c) => c.name),
    ["北京市", "天津市", "廊坊市"]
  );
  assert.deepEqual(region.polygons, [
    ...groups.china["110000"],
    ...groups.china["120000"],
    ...groups.cities["131000"],
  ]);
  const pair = await view([115, 38.5, 119, 42]);
  assert.deepEqual(
    pair.cities.map((c) => c.name),
    ["北京市", "天津市"]
  );
  const southern = await view([115, 35, 120, 40]);
  assert.equal(southern.cities.length, 10);
  assert.ok(!southern.cities.some((c) => ["110000", "120000", "131000"].includes(c.id)));
});

test("local US GFS frames use the county containing the centre when there is no city outline", async () => {
  const counties = read("us-counties");
  const load = (group) => {
    assert.equal(group, "us-counties");
    return counties;
  };
  // Local 0.25° GFS grid, 5 × 5 samples, spanning parts of three Nevada counties.
  const box = [-116, 39, -115, 40];
  const result = await resolveRegionView(index, box, { data_type: "GFS" }, load);
  assert.equal(result.region.id, "US-32033");
  assert.ok(result.region.polygons.length);
  assert.deepEqual(result.cities, []);
  const [west, south, east, north] = intersection(result.region.bbox, box);
  assert.ok(west > box[0] && west < -115.5);
  assert.deepEqual([south, east, north], [39, -115, 40]);
  const nearby = await resolveRegionView(index, [-116, 39.2, -115.88, 39.8], { country: "US" }, load);
  assert.equal(nearby.region.id, "US-32011");
  const wide = await resolveRegionView(index, [-120, 35, -114, 42], {}, load);
  assert.equal(wide.region, null);
});

test("country, global and non-US grids do not fetch American county boundaries", async () => {
  const load = (key) => {
    assert.notEqual(key, "us-counties");
    return groups[key];
  };
  for (const box of [
    [-125, 24, -66, 50],
    [-180, -90, 179.75, 90],
    [73, 3, 136, 54],
    [115, 35, 120, 40],
  ]) {
    await resolveRegionView(index, box, {}, load);
  }
});

test("an offshore FY-3 swath uses all intersecting coasts without changing other sources", async () => {
  const box = [32.86909, -41.33138, 67.7345, -19.55359];
  const { region, cities } = await view(box, { data_type: "FY3" });
  assert.equal(region.fitVisible, true);
  assert.deepEqual(region.bbox, box);
  assert.deepEqual(cities, []);
  for (const id of ["MDG", "MUS", "MOZ", "FRA"]) {
    assert.ok(groups.world[id].every((polygon) => region.polygons.includes(polygon)));
  }
  for (const data_type of ["GFS", "ECMWF", "Himawari", "ERA5", "WRF"]) {
    assert.equal((await view(box, { data_type })).region, null);
  }
});

test("FY-3 prefers specific boundaries and leaves open sea and global images alone", async () => {
  const source = { business_type: "FY-3" };
  const city = await view([118.2, 31.2, 119.4, 32.7], source);
  assert.equal(city.region.name, "南京市");
  const multi = await view([115, 38, 119, 42], source);
  assert.deepEqual(
    multi.cities.map((c) => c.name),
    ["北京市", "天津市", "廊坊市"]
  );
  const boundary = {
    type: "Polygon",
    coordinates: [
      [
        [44, -24],
        [47, -24],
        [46, -23],
        [44, -24],
      ],
    ],
  };
  assert.equal((await view([32, -41, 68, -19], { ...source, boundary })).region.id, "provided");
  for (const box of [
    [70, -42, 71, -41],
    [-180, -90, 180, 90],
  ]) {
    assert.equal((await view(box, source)).region, null);
  }
});

test("national and provincial outlines and explicitly supplied geometry stay intact", async () => {
  const province = await view([121, 40, 132, 47.5]);
  assert.equal(province.region.name, "吉林省");
  assert.ok(province.cities.length > 1 && province.cities.every((c) => c.id.startsWith("22")));
  for (const [box, name] of [
    [[73, 3, 136, 54], "中国"],
    [[70, 15, 140, 55], "中国"],
    [[-125, 24, -66, 50], "美国"],
    [[-180, -90, 179.75, 90], undefined],
    [[60, 0, 155, 60], undefined],
    [[32.86, -41.3, 67.73, -19.55], undefined],
  ]) {
    const result = await view(box);
    assert.equal(result.region?.name, name);
    assert.deepEqual(result.cities, []);
  }
  const boundary = {
    type: "Polygon",
    coordinates: [
      [
        [116, 39],
        [117, 39],
        [116, 40],
        [116, 39],
      ],
    ],
  };
  const supplied = await view([115, 38, 119, 42], { boundary });
  assert.equal(supplied.region.id, "provided");
  assert.deepEqual(supplied.cities, []);
});

test("supplied boundaries outrank extent guesses, but invalid polygons are ignored", () => {
  const box = [118.2, 31.2, 119.4, 32.7];
  const coordinates = [
    [
      [118.4, 31.4],
      [118.8, 31.4],
      [118.8, 32.2],
      [118.4, 31.4],
    ],
  ];
  const area = { region: { name: "局部试验区", geometry: { type: "Polygon", coordinates } } };
  assert.deepEqual(matchRegion(index, box, area).polygons, [coordinates]);
  assert.equal(find(box, area), "局部试验区");
  assert.equal(find(box, { boundary: { type: "Polygon", coordinates: [[]] } }), "南京市");
});

test("crop extent stays within the source data", () => {
  assert.deepEqual(regionExtent({ west: 110, south: 20, east: 115, north: 30 }), [110, 20, 115, 30]);
  assert.deepEqual(intersection([0, 1, 3, 4], [1, 0, 4, 3]), [1, 1, 3, 3]);
  assert.equal(intersection([0, 1, 3, 4], [4, 5, 6, 7]), null);
  assert.equal(regionExtent([0, 0, 0, 4]), null);
  assert.equal(regionExtent([0, null, 1, 4]), null);
});

test("all indexed boundary ids have local polygon data and unique keys", () => {
  assert.equal(new Set(index.map((r) => r.id)).size, index.length);
  for (const { id, bbox } of index) {
    assert.ok(regionExtent(bbox), id);
    const polygons = groups[regionGroup(id)][id];
    assert.ok(polygons.length, id);
    for (const rings of polygons)
      for (const ring of rings) {
        assert.ok(ring.length >= 4, id);
        assert.deepEqual(ring[0], ring.at(-1));
      }
  }
});
