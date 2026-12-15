// Some layers append the unit to the name. Keep variable codes and other qualifiers.
export function elementHeading(label, unit) {
  const [name, ...other] = String(label || "").split(/\s+[·/]\s+/);
  const title = name.replace(/\s*[(（]([^()（）]+)[)）]$/, (suffix, value) =>
    unit && value.trim() === unit ? "" : suffix
  );
  return { title: title || name, subtitle: other.join(" · ") };
}

// Keep unrecognized model levels verbatim, including heights and pressure values.
export function displayLevel(value) {
  const level = String(value ?? "").trim();
  const match = level.match(/^(heightAboveGround|surface)(?:,\s*stepType=(instant|accum))?$/);
  if (!match) return level;
  const name = match[1] === "surface" ? "地表" : "离地高度层";
  if (!match[2]) return name;
  return name + (match[2] === "instant" ? " · 瞬时值" : " · 累计值");
}

export function coordinate(value, axis) {
  const direction = axis === "lon" ? (value < 0 ? "W" : "E") : (value < 0 ? "S" : "N");
  return Number(Math.abs(value).toFixed(5)) + "°" + direction;
}

function interval(start, end, axis) {
  return coordinate(start, axis) + " – " + coordinate(end, axis);
}

// Radar/satellites use compass suffixes. GRIB uses labelled, latitude-first limits.
// Only interpret a complete pair, leaving custom region descriptions intact.
export function weatherBounds(range, extent) {
  const text = String(range || "").trim();
  const parts = text.split(/[,，]/).map(part => part.trim());
  const bounds = {};
  if (parts.length === 2) {
    for (const part of parts) {
      const labelled = part.match(/^(经度|纬度)\s*([+-]?[\d.]+)\s*[~～至]\s*([+-]?[\d.]+)$/);
      if (labelled && labelled.slice(2).every(v => Number.isFinite(Number(v)))) {
        const axis = labelled[1] === "经度" ? "lon" : "lat";
        bounds[axis] = interval(+labelled[2], +labelled[3], axis);
        continue;
      }
      const pair = part.match(/^([+-]?\d+(?:\.\d+)?)°?([EWNS])\s*[-–~～至]\s*([+-]?\d+(?:\.\d+)?)°?([EWNS])$/i);
      if (!pair || /[EW]/i.test(pair[2]) !== /[EW]/i.test(pair[4])) continue;
      const axis = /[EW]/i.test(pair[2]) ? "lon" : "lat";
      const signed = (v, dir) => /[WS]/i.test(dir) ? -Math.abs(v) : Number(v);
      bounds[axis] = interval(signed(pair[1], pair[2]), signed(pair[3], pair[4]), axis);
    }
    if (bounds.lon && bounds.lat) return bounds;
  }

  if (Array.isArray(extent) && extent.length === 4 && extent.every(Number.isFinite)) {
    const [west, south, east, north] = extent;
    const coordinates = extent.join(", ");
    const suffix = " · " + coordinates;
    if (!text || text === coordinates || text.endsWith(suffix)) {
      return {
        name: text.endsWith(suffix) ? text.slice(0, -suffix.length) : "",
        lon: interval(west, east, "lon"),
        lat: interval(south, north, "lat"),
      };
    }
  }
  return { name: text };
}
