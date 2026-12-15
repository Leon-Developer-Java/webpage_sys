// Restrict the feature to Overview data sources. Seasonal products also use GribLayer.
const sources = new Set(["era5", "gfs", "ecmwf", "himawari", "fy3", "wrf"]);
export const canClipRegion = (key) => sources.has(key);

const files = new Map();
export function readRegionFile(group) {
  if (!files.has(group)) {
    const request = fetch(`${import.meta.env.BASE_URL}regions/${group}.json`)
      .then((response) => {
        if (!response.ok) throw new Error("区域边界加载失败");
        return response.json();
      })
      .catch((error) => {
        files.delete(group);
        throw error;
      });
    files.set(group, request);
  }
  return files.get(group);
}

export function regionGroup(id) {
  if (/^[A-Z]{3}$/.test(id)) return "world";
  return id.endsWith("0000") ? "china" : "cities";
}

export function regionExtent(value) {
  const box = Array.isArray(value) ? value : [value?.west, value?.south, value?.east, value?.north];
  if (box.length !== 4 || box.some((v) => v == null || v === "" || !Number.isFinite(Number(v)))) return null;
  const [w, s, e, n] = box.map(Number);
  return w < e && s < n && w >= -180 && e <= 180 && s >= -90 && n <= 90 ? [w, s, e, n] : null;
}

export function intersection([w, s, e, n], [x0, y0, x1, y1]) {
  const box = [Math.max(w, x0), Math.max(s, y0), Math.min(e, x1), Math.min(n, y1)];
  return box[0] < box[2] && box[1] < box[3] ? box : null;
}

// Widely separated islands can otherwise put a country's bounding box over
// unrelated continents, e.g. the Aleutians straddle the date line.
export function coversArea(region, extent) {
  return !!extent && (region.parts || [region.bbox]).some((box) => intersection(box, extent));
}

const area = (b) => (b[2] - b[0]) * (b[3] - b[1]);
const globalExtent = ([w, s, e, n]) => e - w > 180 || n - s > 100;
const nearlyCovered = (box, overlap) => overlap && area(overlap) >= 0.94 * area(box);
const normalize = (name) => String(name).trim().toLowerCase();
const shortName = (name) => name.replace(/(特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区|省|市)$/, "");

function matchMetadata(regions, inputs) {
  for (const field of ["adcode", "region_code", "region_name", "region", "city", "province", "country"]) {
    for (const data of inputs) {
      const value = data[field];
      if (!value) continue;
      const key = normalize(value.adcode ?? value.name ?? value).replace(/行政区范围$/, "");
      const exact = regions.find(
        (r) => r.id.toLowerCase() === key || r.name === key || r.aliases?.some((a) => normalize(a) === key)
      );
      if (exact) return exact;
      const matches = regions.filter(
        (r) =>
          shortName(r.name) === key &&
          (field !== "province" || r.id.endsWith("0000")) &&
          (field !== "city" || !r.name.endsWith("省"))
      );
      if (matches.length === 1) return matches[0];
    }
  }
  return null;
}

// A supplied administrative polygon takes priority over all inferred matches.
function providedBoundary(inputs, extent) {
  for (const data of inputs) {
    const raw = data.region_geojson || data.region?.geometry || data.boundary;
    const geometry = raw?.type === "Feature" ? raw.geometry : raw;
    if (!["Polygon", "MultiPolygon"].includes(geometry?.type)) continue;
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    if (
      !Array.isArray(polygons) ||
      !polygons.every((p) => Array.isArray(p) && p.length && p.every((r) => Array.isArray(r) && r.length >= 4))
    )
      continue;
    const bounds = [180, 90, -180, -90];
    const valid = polygons.every((p) =>
      p.every((r) =>
        r.every((point) => {
          if (!Array.isArray(point)) return false;
          const [x, y] = point;
          if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 180 || Math.abs(y) > 90) return false;
          bounds[0] = Math.min(bounds[0], x);
          bounds[1] = Math.min(bounds[1], y);
          bounds[2] = Math.max(bounds[2], x);
          bounds[3] = Math.max(bounds[3], y);
          return true;
        })
      )
    );
    if (valid && intersection(bounds, extent)) {
      const name = raw.properties?.name || data.region?.name || data.region_name || "指定区域";
      return { id: "provided", name, bbox: bounds, polygons };
    }
  }
}

// Require both a nearly covered region and a tight fit. A large box containing
// several provinces must not be cropped to the first province it happens to contain.
export function matchRegion(regions, extent, payload) {
  if (!extent) return null;
  const meta = payload?.meta || payload?.meta_json || payload;
  const inputs = [
    payload,
    payload?.attributes,
    meta,
    meta?.attributes,
    meta?.extra,
    meta?.gfs_request,
    meta?.ec_request,
  ].filter(Boolean);
  const candidates = regions.filter((r) => coversArea(r, extent));
  const explicit = providedBoundary(inputs, extent) || matchMetadata(candidates, inputs);
  if (explicit) return explicit;
  if (globalExtent(extent)) return null;
  let best = null,
    score = 0,
    second = 0;
  for (const region of candidates) {
    let fit = 0;
    for (const box of [region.bbox, region.core]) {
      if (!box || box[2] - box[0] > 180) continue;
      const overlap = intersection(box, extent);
      if (!nearlyCovered(box, overlap)) continue;
      const common = area(overlap);
      if (common / area(extent) < 0.6) continue;
      fit = Math.max(fit, common / (area(box) + area(extent) - common));
    }
    if (fit > score) {
      second = score;
      score = fit;
      best = region;
    } else second = Math.max(second, fit);
  }
  return score - second >= 0.06 ? best : null;
}

// Municipalities are stored alongside provinces. Do not offer their individual
// districts (or a neighbouring city whose boundary only crosses the frame).
const isCity = ({ id, name }) =>
  /^\d{6}$/.test(id) &&
  (name.endsWith("市") || name.endsWith("特别行政区") || (id.endsWith("00") && !id.endsWith("0000")));
const encloses = ([w, s, e, n], [x0, y0, x1, y1]) => w <= x0 && s <= y0 && e >= x1 && n >= y1;

function insideRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j],
      [x1, y1] = ring[i];
    if (y < Math.min(y0, y1) || y >= Math.max(y0, y1)) continue;
    if (x < x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)) inside = !inside;
  }
  return inside;
}

export function containsPoint([outer, ...holes], x, y) {
  return insideRing(outer, x, y) && !holes.some((ring) => insideRing(ring, x, y));
}

// Resolve once per data extent, independently of frame playback.
export async function resolveRegionView(regions, extent, resource, read = readRegionFile) {
  const view = await administrativeView(regions, extent, resource, read);
  const type = resource?.data_type ?? resource?.business_type ?? resource?.meta?.data_type;
  if (view.region || !extent || globalExtent(extent) || !/^FY-?3$/i.test(type)) return view;

  // An FY-3 orbit can cross several coasts with its centre over the ocean.
  // Combine the relevant land outlines; the source alpha still limits the swath.
  const countries = regions.filter(
    (r) => (r.id === "100000" || regionGroup(r.id) === "world") && coversArea(r, extent)
  );
  if (!countries.length) return view;
  const shapes = await Promise.all(countries.map(async (r) => (await read(regionGroup(r.id)))[r.id]));
  return {
    region: { id: "fy3-land", bbox: extent, polygons: shapes.flat(), fitVisible: true },
    cities: [],
  };
}

async function administrativeView(regions, extent, resource, read) {
  const match = matchRegion(regions, extent, resource);
  const single = (region) => ({ region, cities: [] });
  if (!extent || globalExtent(extent) || match?.polygons) return single(match);

  const [w, s, e, n] = extent;
  const x = (w + e) / 2,
    y = (s + n) / 2;
  const center = [x, y, x, y];
  const containsCenter = (polygon) => containsPoint(polygon, x, y);

  // Small US grids can be centred outside any municipality. Only use a
  // county if it contains the centre and its bounds cover most of the data.
  const usa = regions.find((r) => r.id === "USA");
  if (
    (!match || match === usa) &&
    usa?.parts?.some((part) => encloses(part, center)) &&
    !nearlyCovered(usa.core, intersection(usa.core, extent))
  ) {
    const counties = await read("us-counties");
    const county = counties.find(
      ({ bbox, polygons }) =>
        encloses(bbox, center) &&
        area(intersection(bbox, extent)) >= area(extent) * 0.6 &&
        polygons.some(containsCenter)
    );
    return single(county || match);
  }
  if (match && regionGroup(match.id) === "world") return single(match);

  // The local city catalogue only covers China. Never reduce a wider
  // satellite swath to the Chinese cities along one edge of the image.
  const china = regions.find((r) => r.id === "100000");
  if (china && (!encloses(china.bbox, center) || area(extent) >= area(china.bbox))) return single(match);
  const wholeRegion =
    match &&
    !isCity(match) &&
    match.id.endsWith("0000") &&
    [match.bbox, match.core].some((box) => box && nearlyCovered(box, intersection(box, extent)));
  if (wholeRegion && match.id === "100000") return single(match);
  const cities = regions.filter(isCity);
  const complete = cities.filter((city) => encloses(extent, city.bbox));
  const withBoundary = async (city) => ({ ...city, polygons: (await read(regionGroup(city.id)))[city.id] });

  // A whole province keeps its own outline, including coastal fragments. A
  // regional box spanning municipalities (e.g. Beijing and Tianjin) may also
  // resemble the surrounding province's rectangle.
  if (wholeRegion && !complete.some((c) => c.id.endsWith("0000"))) {
    const local = complete.filter((c) => c.id.startsWith(match.id.slice(0, 2)));
    return { region: match, cities: local.length > 1 ? local : [] };
  }
  if (complete.length > 1) {
    const members = await Promise.all(complete.map(withBoundary));
    return {
      region: { id: "all", bbox: extent, polygons: members.flatMap((c) => c.polygons) },
      cities: members,
    };
  }

  // Several city bounding boxes can contain the centre. Test the actual
  // outlines, including detached areas and holes, before selecting one.
  for (const city of cities) {
    if (!encloses(city.bbox, center)) continue;
    const region = await withBoundary(city);
    if (region.polygons.some(containsCenter)) return single(region);
  }
  return single(complete[0] || match);
}

// Fit the map to observed land, not the whole orbit's rectangle. The thumbnail
// is only used to determine the viewport; rendering keeps the full resolution.
export function visibleRasterExtent(canvas, [west, south, east, north]) {
  const preview = document.createElement("canvas");
  const scale = Math.min(1, 512 / Math.max(canvas.width, canvas.height));
  const width = (preview.width = Math.ceil(canvas.width * scale));
  const height = (preview.height = Math.ceil(canvas.height * scale));
  const ctx = preview.getContext("2d");
  ctx.drawImage(canvas, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  let left = width,
    right = 0,
    top = height,
    bottom = 0;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (!pixels[(row * width + col) * 4 + 3]) continue;
      left = Math.min(left, col);
      right = Math.max(right, col + 1);
      top = Math.min(top, row);
      bottom = Math.max(bottom, row + 1);
    }
  }
  if (!right) return null;
  const dx = (east - west) / width,
    dy = (north - south) / height;
  return [west + left * dx, north - bottom * dy, west + right * dx, north - top * dy];
}

function mercatorY(lat) {
  const rad = Math.max(-1.4844, Math.min(1.4844, (lat * Math.PI) / 180));
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

// Clip in the source texture's coordinates. The map still reprojects the texture
// and basemap together when the user changes projection, pans or zooms.
export function createRegionMask(polygons, bbox, extent, image, mercator = false) {
  const crop = intersection(bbox, extent);
  if (!crop || !polygons?.length) throw new Error("无法取得该区域的边界");
  const [w, s, e, n] = extent;
  const [left, bottom, right, top] = crop;
  const y = mercator ? mercatorY : (lat) => lat;
  const width = image.naturalWidth || image.width,
    height = image.naturalHeight || image.height;
  const sx = ((left - w) / (e - w)) * width,
    sy = ((y(n) - y(top)) / (y(n) - y(s))) * height;
  const sw = ((right - left) / (e - w)) * width,
    sh = ((y(top) - y(bottom)) / (y(n) - y(s))) * height;
  if (!(sw > 0 && sh > 0)) throw new Error("区域范围无效");

  // The satellite frame may be only 31 × 39 samples. Rasterize its boundary
  // independently of the grid spacing so that the map edge remains smooth.
  const mask = document.createElement("canvas");
  const scale = Math.max(1, 1024 / Math.max(sw, sh));
  const mw = (mask.width = Math.max(1, Math.ceil(sw * scale)));
  const mh = (mask.height = Math.max(1, Math.ceil(sh * scale)));
  const xPixel = (lon) => ((lon - left) / (right - left)) * mw;
  const yPixel = (lat) => ((y(top) - y(lat)) / (y(top) - y(bottom))) * mh;
  const ctx = mask.getContext("2d");
  for (const polygon of polygons) {
    ctx.beginPath();
    for (const ring of polygon) {
      ring.forEach(([lon, lat], i) => {
        if (!i) ctx.moveTo(xPixel(lon), yPixel(lat));
        else ctx.lineTo(xPixel(lon), yPixel(lat));
      });
      ctx.closePath();
    }
    ctx.fill("evenodd");
  }
  const pixels = new Uint32Array(ctx.getImageData(0, 0, mw, mh).data.buffer);
  if (!pixels.some(Boolean)) throw new Error("数据与该区域没有交集");
  const canvas = document.createElement("canvas");
  canvas.width = mw;
  canvas.height = mh;
  const target = canvas.getContext("2d");
  return {
    extent: crop,
    contains(lon, lat) {
      const x = Math.floor(xPixel(lon)),
        row = Math.floor(yPixel(lat));
      return x >= 0 && x < mw && row >= 0 && row < mh && pixels[row * mw + x] !== 0;
    },
    render(frame) {
      target.globalCompositeOperation = "copy";
      target.drawImage(frame, sx, sy, sw, sh, 0, 0, mw, mh);
      target.globalCompositeOperation = "destination-in";
      target.drawImage(mask, 0, 0);
      return canvas;
    },
  };
}
