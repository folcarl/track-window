import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { audit, parse, shortDelta, RADIUS_M } from '../src/track.mjs';

const sample = readFileSync(new URL('../fixtures/channel.csv', import.meta.url), 'utf8');
const header = 'time_utc,lat,lon\n';
function series(xs, milliseconds = 1000, ys = xs.map(() => 0)) {
  return header + xs.map((x, i) => [new Date(i * milliseconds).toISOString(), ys[i], x].join(',')).join('\n');
}
const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, String(a) + ' vs ' + b);

test('synthetic channel has one gap and one seam on an accepted link', () => {
  const { summary: s, geojson: g, events: e } = audit(sample);
  assert.deepEqual([s.fixes, s.gapCount, s.runs, s.seamCuts, s.acceptedPairs], [18, 1, 2, 1, 16]);
  assert.deepEqual([s.linkedSeconds, s.excludedSeconds], [480, 510]);
  close(s.linkedMetres, 4406.2661, 0.0001);
  close(s.meanLinkedMps, s.linkedMetres / 480);
  assert.deepEqual(g.features.map(f => f.geometry.type), ['MultiLineString', 'LineString']);
  assert.deepEqual(e.map(event => event.from), [6, 9]);
  assert.equal(audit(sample, 510).summary.runs, 1);
  assert.equal(audit(sample, 29.999).summary.acceptedPairs, 0);
});
test('equatorial check against circle circumference, both directions', () => {
  for (const xs of [[179.99, -179.99], [-179.99, 179.99], [-.01, .01]]) {
    close(audit(series(xs)).summary.linkedMetres, 2 * Math.PI * RADIUS_M * .02 / 360);
  }
});
test('cut latitude uses linear interpolation and opposite seam signs', () => {
  const result = audit(series([179, -177], 1000, [40, 44]));
  assert.deepEqual(result.geojson.features[0].geometry.coordinates, [[[179, 40], [180, 41]], [[-180, 41], [-177, 44]]]);
  assert.equal(result.events[0].fraction, .25);
});
test('seam contact without crossing does not cause a cut', () => {
  for (const xs of [[179, -180, 179], [-179, 180, -179], [180, -180], [180, -179], [-179, 180]]) {
    assert.equal(audit(series(xs)).summary.seamCuts, 0);
  }
  assert.equal(audit(series([-180, 180])).summary.linkedMetres, 0);
});
test('sample exactly on seam can continue on the opposite side', () => {
  for (const xs of [[179, 180, -179], [-179, -180, 179], [179, -180, 180, -179]]) {
    const a = audit(series(xs));
    assert.equal(a.summary.seamCuts, 1);
    assert.equal(a.events[0].fraction, 0);
    close(a.summary.linkedMetres, Math.PI * RADIUS_M / 90);
  }
});
test('gap wins over a seam and over a half-turn ambiguity', () => {
  for (const xs of [[179.99, -179.99], [0, 180]]) {
    const r = audit(series(xs, 90001));
    assert.equal(r.summary.excludedSeconds, 90.001);
    assert.equal(r.summary.linkedMetres, 0);
    assert.equal(r.summary.meanLinkedMps, null);
    assert.deepEqual(r.geojson.features.map(f => f.geometry.type), ['Point', 'Point']);
    assert.equal(r.summary.seamCuts, 0);
  }
  assert.throws(() => audit(series([0, 180])), /ambiguous/);
});
test('inclusive threshold has millisecond precision', () => {
  for (const ms of [1, 1001, 11000, 90000, 90001]) {
    assert.equal(audit(series([1, 2], ms), ms / 1000).summary.gapCount, 0);
    assert.equal(audit(series([1, 2], ms + 1), ms / 1000).summary.gapCount, 1);
  }
  for (const t of [0, -1, NaN, Infinity, .0001, 1.0015]) assert.throws(() => audit(sample, t));
});
test('single observation and stopped observations remain visible', () => {
  assert.equal(audit(series([1])).geojson.features[0].geometry.type, 'Point');
  assert.equal(audit(series([1, 1])).summary.meanLinkedMps, 0);
  assert.deepEqual(audit(series([8], 1000, [3])).geojson.features[0].geometry.coordinates, [8, 3]);
});
test('UTC across midnight, BOM, CRLF and leap day', () => {
  const rows = '\ufeff' + header + '2024-02-29T23:59:50Z,14,12\n2024-03-01T00:00:20Z,15,15\n';
  assert.equal(audit(rows.replaceAll('\n', '\r\n')).summary.linkedSeconds, 30);
});
test('the clock must be strict and increasing', () => {
  for (const time of ['2026-04-31T12:00:00Z', '2025-02-29T00:00:00Z', '2025-10-10T00:00:00',
    '2026-02-01T24:00:00Z', '2024-02-01T00:00:00.0001Z', '2025-01-01']) {
    assert.throws(() => parse(header + time + ',0,0'), /Row 2/);
  }
  assert.throws(() => audit(series([3, 3], 0)), /increase/);
  assert.throws(() => audit(series([3, 4], -1000)), /increase/);
});
test('reject malformed records in place without exposing coordinates', () => {
  for (const pair of [',1', '0,', 'NaN,0', '-90,0', '91,1', '23,181', '0,0,0', '0,0x1']) {
    assert.throws(() => audit(header + '2026-02-01T12:00:00Z,' + pair), /Row 2/);
  }
  assert.throws(() => audit(sample.replace('179.9810', '181.456789')), e => /Row 3/.test(e.message) && !e.message.includes('456789'));
  assert.throws(() => audit(sample.replace('179.9850\n', '179.9850\n\n')), /Row 5/);
  assert.throws(() => audit(header));
  assert.throws(() => audit(sample.replace('lat,lon', 'lon,lat')));
});
test('625 four-fix seam combinations preserve length and export only local edges', () => {
  const lons = [-180, -179, -178, 179, 180];
  for (let n = 0; n < 625; n++) {
    const xs = [0, 1, 2, 3].map(i => lons[Math.floor(n / 5 ** i) % 5]);
    const result = audit(series(xs));
    const angles = xs.slice(1).map((x, i) => Math.min(Math.abs(x - xs[i]), 360 - Math.abs(x - xs[i])));
    const angle = angles.reduce((a, b) => a + b, 0);
    close(result.summary.linkedMetres, Math.PI * RADIUS_M * angle / 180);
    close(audit(series(xs.toReversed())).summary.linkedMetres, result.summary.linkedMetres);
    const parts = result.runs[0].parts;
    assert.equal(parts.length, result.summary.seamCuts + 1);
    for (const line of parts) {
      assert(line.length >= 2);
      for (let i = 1; i < line.length; i++) assert(Math.abs(line[i][0] - line[i - 1][0]) < 180);
    }
  }
  close(shortDelta(179.98, -179.99), .03);
});
test('CLI prints a summary only and refuses to overwrite an export', () => {
  const temp = mkdtempSync(join(tmpdir(), 'track-window-test-'));
  try {
    const path = join(temp, 'fresh.geojson');
    const args = ['src/cli.mjs', 'fixtures/channel.csv', '--geojson', path];
    const printed = execFileSync(process.execPath, args, { encoding: 'utf8', windowsHide: true });
    assert(!printed.includes('179.977'));
    assert.equal(JSON.parse(printed).seamCuts, 1);
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), audit(sample).geojson);
    assert.notEqual(spawnSync(process.execPath, args, { windowsHide: true }).status, 0);
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
