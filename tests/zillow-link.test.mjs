// Run with: node --test tests/*.test.mjs
// The Zillow button must open the right house: Zillow's own slug, the county when city/ZIP are missing, and the map
// spot when it's known (Dec 2 2026: 813 Hayes St, Norfolk, VA opened Altamont, NY).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf("function zillowUrl(o)");
const rest = html.slice(start);
const zillowUrl = new Function(rest.slice(0, rest.slice(1).search(/\n(?=[a-zA-Z$/])/) + 1) + "\nreturn zillowUrl;")();

test("a full address becomes Zillow's own slug", () => {
  assert.equal(zillowUrl({ line: "813 HAYES ST", city: "Norfolk", state: "VA ", zip: "23504" }),
    "https://www.zillow.com/homes/813-HAYES-ST-Norfolk,-VA-23504_rb/");
});

test("no city or ZIP: the county stands in, so the state is never searched on its own", () => {
  assert.equal(zillowUrl({ line: "813 HAYES ST", state: "VA", county: "Norfolk city" }),
    "https://www.zillow.com/homes/813-HAYES-ST-Norfolk,-VA_rb/");
});

test("a map spot pins the search to that place", () => {
  const u = zillowUrl({ line: "813 Hayes St, Norfolk, VA 23504", lat: 36.87, lng: -76.27 });
  const q = JSON.parse(decodeURIComponent(u.split("searchQueryState=")[1]));
  assert.ok(q.mapBounds.west < -76.27 && q.mapBounds.east > -76.27 && q.mapBounds.south < 36.87 && q.mapBounds.north > 36.87);
  assert.match(u, /^https:\/\/www\.zillow\.com\/homes\/813-Hayes-St-Norfolk-VA-23504_rb\//);
});

test("both Zillow buttons use the helper", () => {
  assert.doesNotMatch(html, /"_rb\/", target/);
  assert.equal((html.match(/href: zillowUrl\(/g) || []).length, 2);
});
