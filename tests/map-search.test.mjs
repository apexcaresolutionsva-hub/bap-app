// Run with: node --test tests/*.test.mjs
// Guards the Leads-map search box and city list:
// - "Newport new, va" has to be read as a place (Newport News, VA), not as an owner name filter
// - the city list is readable, has no doubles, and is A to Z by state, then city
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// cut a top-level declaration out of index.html, from its first line to the next line that starts at column 0
function cut(startText) {
  const start = html.indexOf(startText);
  assert.ok(start >= 0, startText + " not found in index.html");
  const rest = html.slice(start);
  const m = rest.slice(1).search(/\n(?=[a-zA-Z$/])/);
  return rest.slice(0, m + 1);
}
function load() {
  const src = [
    cut("const US_STATES = {"),
    cut("function stateCode(s)"),
    cut("const normPlace = (s) =>"),
    cut("function editDistance(a, b)"),
    cut("function splitPlaceQuery(q)"),
    cut("function placeFit(typed, name)"),
    cut("const MARKET_NAME_FIX = {"),
    cut("function cleanMarkets(list, states)"),
  ].join("\n");
  return new Function(src + "\nreturn { US_STATES, splitPlaceQuery, placeFit, normPlace, cleanMarkets };")();
}

test("the search box is a form, so the phone keyboard's Search key runs it", () => {
  assert.match(html, /<form class="mapsearch-box" id="mapQForm"[^>]*>/);
  assert.match(html, /id="mapQ"[^>]*enterkeyhint="search"/);
  assert.match(html, /<button class="primary mapsearch-go" id="mapQGo" type="submit">Search<\/button>/, "a visible Search button sits next to the box");
  assert.match(html, /\$\("mapQForm"\)\.addEventListener\("submit"/);
  assert.doesNotMatch(html, /e\.key !== "Enter" \|\| !mapReady/, "the old Enter-only handler that turned a city into an owner filter is gone");
});

test("a city with a state is split into name and state", () => {
  const { splitPlaceQuery } = load();
  assert.deepEqual(splitPlaceQuery("Newport new, va"), { name: "Newport new", st: "VA" });
  assert.deepEqual(splitPlaceQuery("Hampton VA"), { name: "Hampton", st: "VA" });
  assert.deepEqual(splitPlaceQuery("Austin, Texas"), { name: "Austin", st: "TX" });
  assert.deepEqual(splitPlaceQuery("Norfolk, VA 23510"), { name: "Norfolk", st: "VA" });
  assert.deepEqual(splitPlaceQuery("Virginia Beach"), { name: "Virginia Beach", st: "" });
  assert.deepEqual(splitPlaceQuery("Smith"), { name: "Smith", st: "" });
});

test("place names forgive a half-typed word, a typo, and city/county words", () => {
  const { placeFit } = load();
  assert.equal(placeFit("Newport new", "Newport News"), 2);
  assert.equal(placeFit("newport news", "Newport News city"), 3);
  assert.equal(placeFit("Chesapeak", "Chesapeake"), 2);
  assert.equal(placeFit("Virgina Beach", "Virginia Beach"), 2);
  assert.equal(placeFit("Harris County", "Harris"), 3);
  assert.equal(placeFit("st louis", "Saint Louis"), 3);
  assert.equal(placeFit("Smith", "Smithfield"), 1, "a short word that only starts a town's name is a loose fit");
  assert.equal(placeFit("Dallas", "Houston"), 0);
});

const SAMPLE = [
  { key: "VA|Norfolk", label: "Norfolk, VA", n: 17273, b: [[-76.31, 36.83], [-76.19, 36.95]] },
  { key: "NY|Monroe", label: "Rd, NY", n: 6417, b: [[-77.6, 43.1], [-77.5, 43.2]] },
  { key: "VA|Virginia Beach", label: "Virginia Beach, VA", n: 10052, b: [[-76.2, 36.73], [-75.94, 36.91]] },
  { key: "VA|Virginia Beach city", label: "Virginia Beach city, VA", n: 2501, b: [[-76.21, 36.74], [-75.97, 36.9]] },
  { key: "VA|Colonial Heights city", label: "Colonial Heights city, VA", n: 199, b: [[-77.4, 37.2], [-77.3, 37.3]] },
  { key: "GA|Rockdale", label: "Conyers Ga, GA", n: 10294, b: [[-84.1, 33.5], [-83.9, 33.7]] },
  { key: "TX|Dallas", label: "Dallas, TX", n: 37717, b: [[-97, 32.5], [-96.5, 32.9]] },
  { key: "TX|Travis", label: "Austin, TX", n: 16918, b: [[-97.8, 30.1], [-97.6, 30.4]] },
  { key: "DC|Washington", label: "Washington County, DC", n: 1714, b: [[-77.08, 38.82], [-76.92, 38.96]] },
  { key: "DC|District of Columbia", label: "District of Columbia County, DC", n: 182, b: [[-77.07, 38.84], [-76.92, 38.96]] },
  { key: "NY|Kings", label: "Brooklyn, NY", n: 3787, b: [[-74.02, 40.59], [-73.82, 40.86]] },
  { key: "NY|Brooklyn", label: "Brooklyn County, NY", n: 1299, b: [[-74.03, 40.6], [-73.76, 40.87]] },
];

test("the city list is A to Z by state, then by city", () => {
  const { cleanMarkets, US_STATES } = load();
  const { rows } = cleanMarkets(SAMPLE, US_STATES);
  assert.deepEqual(rows.map((r) => r.stateName + ": " + r.name), [
    "District of Columbia: Washington",
    "Georgia: Conyers",
    "New York: Brooklyn",
    "New York: Rochester",
    "Texas: Austin",
    "Texas: Dallas",
    "Virginia: Colonial Heights",
    "Virginia: Norfolk",
    "Virginia: Virginia Beach",
  ]);
});

test("doubles become one row with both counts, and the old key still finds it", () => {
  const { cleanMarkets, US_STATES } = load();
  const { rows, alias } = cleanMarkets(SAMPLE, US_STATES);
  const vb = rows.find((r) => r.name === "Virginia Beach");
  assert.equal(vb.key, "VA|Virginia Beach");
  assert.equal(vb.n, 10052 + 2501);
  assert.deepEqual(vb.b, [[-76.21, 36.73], [-75.94, 36.91]]);
  assert.equal(alias["VA|Virginia Beach city"], "VA|Virginia Beach");
  assert.equal(alias["NY|Brooklyn"], "NY|Kings");
  assert.equal(alias["DC|District of Columbia"], "DC|Washington");
  assert.equal(rows.filter((r) => r.st === "DC").length, 1);
});

test("county and city names come through for typing a county", () => {
  const { cleanMarkets, US_STATES, placeFit } = load();
  const { rows } = cleanMarkets(SAMPLE, US_STATES);
  const dallas = rows.find((r) => r.key === "TX|Dallas");
  assert.equal(dallas.county, "Dallas");
  const austin = rows.find((r) => r.key === "TX|Travis");
  assert.equal(placeFit("Travis County", austin.county), 3);
});

test("an old map answer can't overwrite the view on screen", () => {
  const body = cut("async function refreshMap()");
  assert.match(body, /const seq = \+\+mapSeq;/);
  assert.ok((body.match(/if \(seq !== mapSeq\) return;/g) || []).length >= 3, "every wait in refreshMap checks it is still the newest");
  const facets = cut("async function updateFacets(f)");
  assert.match(facets, /if \(seq !== facetSeq \|\| !data\) return;/);
});
