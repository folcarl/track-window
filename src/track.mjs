// Row order is the acquisition order. No sorting, inferred fixes or map matching.
export const RADIUS_M = 6_371_000;
const numberToken = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const utcToken = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?Z$/;

function reject(row, message) { throw new Error('Row ' + row + ': ' + message); }

export function parse(text) {
  if (typeof text !== 'string') throw new TypeError('Supply CSV text.');
  const rows = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  if (rows.at(-1) === '') rows.pop();
  if (rows.shift()?.trim() !== 'time_utc,lat,lon') reject(1, 'expected time_utc,lat,lon');
  if (rows.length === 0) throw new Error('No fixes to inspect.');
  let last = -Infinity;
  return rows.map((line, i) => {
    const row = i + 2;
    const fields = line.split(',').map(field => field.trim());
    if (fields.length !== 3) reject(row, 'expected three unquoted fields');
    const [time, y, x] = fields;
    const match = time.match(utcToken);
    if (!match) reject(row, 'expected UTC with Z and up to 3 fractional digits');
    const canonical = match[1] + '.' + (match[2] ?? '').padEnd(3, '0') + 'Z';
    const ms = Date.parse(canonical);
    if (!Number.isFinite(ms) || new Date(ms).toISOString() !== canonical) reject(row, 'invalid UTC date or time');
    if (ms <= last) reject(row, 'time must increase strictly');
    last = ms;
    if (!numberToken.test(y) || !numberToken.test(x)) reject(row, 'expected latitude and longitude in decimal degrees');
    const lat = Number(y), lon = Number(x);
    if (Math.abs(lat) >= 90 || Math.abs(lon) > 180) reject(row, 'latitude must be inside (-90,90), longitude inside [-180,180]');
    return { ms, lat, lon };
  });
}

export function shortDelta(a, b) {
  const raw = b - a;
  return raw > 180 ? (b - 180) - (180 + a) : raw < -180 ? (180 - a) + (180 + b) : raw;
}

const rad = x => x * Math.PI / 180;
export function metres(a, b) {
  const value = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(shortDelta(a.lon, b.lon)) / 2) ** 2;
  const h = Math.max(0, Math.min(1, value));
  return 2 * RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// Join an accepted pair to the current geometry. Endpoints on the seam may use
// either equivalent longitude. Never create a single-vertex LineString.
function append(parts, a, b) {
  let x = a.lon, y = b.lon;
  if (Math.abs(x) === 180 && Math.abs(y) === 180) {
    x = y = parts.at(-1)?.at(-1)[0] ?? x;
  } else if (Math.abs(x) === 180) {
    x = y < 0 ? -180 : 180;
  } else if (Math.abs(y) === 180) {
    y = x < 0 ? -180 : 180;
  }
  let cut = null;
  if (!parts.length) parts.push([[x, a.lat]]);
  if (parts.at(-1).at(-1)[0] !== x) {
    parts.push([[x, a.lat]]);
    cut = 0;
  }
  if (Math.abs(y - x) > 180) {
    const seam = x < 0 ? -180 : 180;
    cut = (seam - x) / shortDelta(x, y);
    const lat = a.lat + cut * (b.lat - a.lat);
    parts.at(-1).push([seam, lat]);
    parts.push([[-seam, lat]]);
  }
  parts.at(-1).push([y, b.lat]);
  return cut;
}

export function audit(csv, gapSeconds = 90) {
  const gapMs = Math.round(gapSeconds * 1000);
  if (gapSeconds <= 0 || !Number.isSafeInteger(gapMs) || gapMs / 1000 !== gapSeconds) {
    throw new Error('Use a positive gap in seconds with millisecond precision.');
  }
  const fixes = parse(csv);
  const runs = [], events = [];
  let linkedMs = 0, omittedMs = 0, gapCount = 0, seamCuts = 0, length = 0;
  const start = i => ({ first: i, last: i, metres: 0, parts: [] });
  let run = start(0);
  for (let i = 1; i < fixes.length; i++) {
    const a = fixes[i - 1], b = fixes[i];
    const dt = b.ms - a.ms;
    if (dt > gapMs) {
      runs.push(run);
      run = start(i);
      omittedMs += dt;
      gapCount++;
      events.push({ kind: 'gap', from: i - 1, to: i, seconds: dt / 1000 });
      continue;
    }
    if (Math.abs(b.lon - a.lon) === 180) reject(i + 2, 'ambiguous longitude change of exactly 180 degrees');
    const distance = metres(a, b);
    run.last = i;
    run.metres += distance;
    length += distance;
    linkedMs += dt;
    const fraction = append(run.parts, a, b);
    if (fraction !== null) {
      seamCuts++;
      events.push({ kind: 'seam', from: i - 1, to: i, fraction });
    }
  }
  runs.push(run);
  const summary = {
    fixes: fixes.length, gapSeconds, radiusM: RADIUS_M,
    acceptedPairs: fixes.length - 1 - gapCount,
    gapCount, runs: runs.length, seamCuts,
    linkedSeconds: linkedMs / 1000, excludedSeconds: omittedMs / 1000,
    linkedMetres: length, meanLinkedMps: linkedMs ? length * 1000 / linkedMs : null,
  };
  const features = runs.map((r, i) => {
    const { first, last, parts } = r;
    let geometry;
    if (!parts.length) geometry = { type: 'Point', coordinates: [fixes[first].lon, fixes[first].lat] };
    else if (parts.length === 1) geometry = { type: 'LineString', coordinates: parts[0] };
    else geometry = { type: 'MultiLineString', coordinates: parts };
    return { type: 'Feature', properties: {
      run: i + 1, fixes: last - first + 1, linkedMetres: r.metres,
      firstRow: first + 2, lastRow: last + 2,
    }, geometry };
  });
  return { fixes, events, runs, summary, geojson: { type: 'FeatureCollection', features } };
}
