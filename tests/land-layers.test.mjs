// Run with: node --test tests/*.test.mjs
// Land layers (Dec 9 2026): water, flood zones, power lines, pipelines, aerial photos and the last sale on lots, nationwide.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const cut = (t) => { const i = html.indexOf(t); assert.ok(i >= 0, t); const r = html.slice(i); return r.slice(0, r.slice(1).search(/\n(?=[a-zA-Z$/])/) + 1); };
const saleLabel = new Function(cut("function saleLabel(") + "\nreturn saleLabel;")();
const landBox = new Function(cut("function landBox(") + "\nreturn landBox;")();
const now = new Date(2026, 11, 9);

test("the last sale reads like the ad: price and how long ago", () => {
  assert.equal(saleLabel(149300, "2013-06-14", now), "$149.3K · 13 yrs ago");
  assert.equal(saleLabel(1250000, "2024-10-28", now), "$1.25M · 2 yrs ago");
  assert.equal(saleLabel(95000000, "2025-11-02", now), "$95M · 1 yr ago");
  assert.equal(saleLabel(240000, "2026-07", now), "$240K · 5 mo ago");
  assert.equal(saleLabel(null, "2019-05-01", now), "Sold 7 yrs ago");     // states that keep prices private: date only
  assert.equal(saleLabel(80000, "2011", now), "$80K · 2011");
  assert.equal(saleLabel(80000, "2026-12-01", now), "$80K · this month");
  assert.equal(saleLabel(80000, null, now), "");                          // no date, no label
  assert.equal(saleLabel(80000, "2027-03-01", now), "");
});

test("power line and pipeline boxes stay small enough for the server and reuse the last answer", () => {
  const b = (w, s, e, n) => ({ getWest: () => w, getSouth: () => s, getEast: () => e, getNorth: () => n });
  const a = landBox(b(-97.91, 30.11, -97.52, 30.39), 11), c = landBox(b(-97.9, 30.12, -97.53, 30.38), 11);
  assert.deepEqual(a, c);
  assert.ok(a[0] <= -97.91 && a[2] >= -97.52 && a[1] <= 30.11 && a[3] >= 30.39);
  const wide = landBox(b(-104.3, 29.2, -95.1, 34.9), 9);                   // a very wide screen at zoom 9
  assert.ok(wide[2] - wide[0] <= 6 && wide[3] - wide[1] <= 4, String(wide));
  assert.ok(wide[0] < -99.7 && wide[2] > -99.7, "keeps the middle of the view");
});

test("the layers are free federal sources, loaded straight from the agency with BAP's relay as a fallback", () => {
  assert.match(html, /basemap\.nationalmap\.gov\/arcgis\/rest\/services\/USGSHydroCached\/MapServer\/tile\/\{z\}\/\{y\}\/\{x\}/);
  assert.match(html, /hazards\.fema\.gov\/arcgis\/rest\/services\/public\/NFHL\/MapServer\/export\?bbox=\{bbox-epsg-3857\}/);
  assert.match(html, /functions\/v1\/map-layer\?l=" \+ k \+ "&z=\{z\}&x=\{x\}&y=\{y\}/);
  assert.match(html, /functions\/v1\/map-layer\?l=" \+ k \+ "&w=/);
  assert.match(html, /id="layersBtn"/);
  assert.match(html, /initLand\(\);/);
});

test("last sale sits on the lot lines, under the lead pins, and each card links to FEMA and the pipeline map", () => {
  assert.ok(html.indexOf('id: "lot-sale"') > html.indexOf('id: "lot-lines"') && html.indexOf('id: "lot-sale"') < html.indexOf('id: "clusters"'));
  assert.match(html, /const sl = saleLabel\(p\.p, p\.d, now\)/);
  assert.equal((html.match(/landLinks\(/g) || []).length, 3);
  assert.match(html, /msc\.fema\.gov\/portal\/search\?AddressQuery=/);
  assert.match(html, /www\.npms\.phmsa\.dot\.gov/);
  assert.match(html, /call 811 before anyone digs/);
});
