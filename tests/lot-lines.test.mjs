// Run with: node --test tests/*.test.mjs
// Lot lines show on the map by themselves once zoomed in (no switch to find), from the parcel-lines function.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const cut = (t) => { const i = html.indexOf(t); assert.ok(i >= 0, t); const r = html.slice(i); return r.slice(0, r.slice(1).search(/\n(?=[a-zA-Z$/])/) + 1); };

test("the lot-line layer sits under the pins and appears from zoom 16", () => {
  assert.match(html, /addLayer\(\{ id: "lot-lines", type: "line", source: "lots", minzoom: LOT_LINES_ZOOM/);
  assert.ok(html.indexOf('id: "lot-lines"') < html.indexOf('id: "clusters"'), "drawn before (under) the lead pins");
  assert.match(html, /const LOT_LINES_ZOOM = 16;/);
  assert.match(html, /functions\/v1\/parcel-lines\?w=/);
  assert.match(html, /leadMap\.on\("moveend", \(\) => \{ clearTimeout\(lotTimer\); lotTimer = setTimeout\(loadLotLines/);
});

test("the asked box is snapped to a grid, so small pans reuse the last answer", () => {
  const lotBox = new Function(cut("function lotBox(b)") + "\nreturn lotBox;")();
  const b = (w, s, e, n) => ({ getWest: () => w, getSouth: () => s, getEast: () => e, getNorth: () => n });
  const a = lotBox(b(-76.2731, 36.8702, -76.2652, 36.8751)), c = lotBox(b(-76.2729, 36.8705, -76.2655, 36.8749));
  assert.deepEqual(a, c);
  assert.ok(Number(a[0]) <= -76.2731 && Number(a[2]) >= -76.2652 && Number(a[1]) <= 36.8702 && Number(a[3]) >= 36.8751);
});
