// Run with: node --test tests/*.test.mjs
// Guards Nationwide leads multi-select: a member can tick several lead types and several property types, and one
// request (count or show) covers them all. Also guards the panel's own Where box (ZIP or "City, ST"), so a map view
// that's too big no longer means closing the panel to zoom in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
function cut(startText) {
  const start = html.indexOf(startText);
  assert.ok(start >= 0, startText + " not found in index.html");
  const rest = html.slice(start);
  const m = rest.slice(1).search(/\n(?=[a-zA-Z$/])/);
  return rest.slice(0, m + 1);
}
function load(mapQ = "", bounds = null) {
  const src = [cut("const US_STATES = {"), cut("function stateCode(s)"), cut("function splitPlaceQuery(q)"),
    cut("const NAT_MAX_SPAN"), cut("function natArea(typed)"), cut("function natScope(types, ptypes, free)")].join("\n");
  const leadMap = bounds && { getBounds: () => ({ getWest: () => bounds[0], getSouth: () => bounds[1], getEast: () => bounds[2], getNorth: () => bounds[3] }) };
  return new Function("$", "leadMap", "mapReady", src + "\nreturn { natArea, natScope };")(() => ({ value: mapQ }), leadMap, !!bounds);
}

test("the Where box takes a ZIP or a City, ST", () => {
  const { natArea } = load();
  assert.deepEqual(natArea("75034").area, { zip: "75034" });
  assert.deepEqual(natArea("frisco, texas").area, { state: "TX", city: "Frisco" });
  assert.deepEqual(natArea("Newport News VA").area, { state: "VA", city: "Newport News" });
  assert.ok(natArea("somewhere").bad);
  assert.equal(natArea(""), null, "no map and nothing typed");
});
test("blank Where uses the map search ZIP, then the map view, and flags a view that's too big", () => {
  assert.deepEqual(load("23601", [-77, 37, -76.4, 37.2]).natArea("").area, { zip: "23601" });
  const small = load("", [-77, 37, -76.4, 37.2]).natArea("");
  assert.equal(small.big, false); assert.equal(small.label, "the area on the map");
  assert.equal(load("", [-100, 30, -94, 36]).natArea("").big, true);
});
test("the scope line only shows for several picks", () => {
  const { natScope } = load();
  assert.equal(natScope(["probate"], ["sfr"]), "");
  assert.equal(natScope(["probate"], []), "");
  assert.match(natScope(["probate", "vacant"], ["sfr", "condo"]), /2 lead types and 2 property types.*counted and added once/);
  assert.match(natScope(["probate", "vacant"], []), /2 lead types and any property type/);
});
test("count and add send every pick in one request (types / ptypes arrays)", () => {
  const block = html.slice(html.indexOf("function openNational()"), html.indexOf('$("natBtn").onclick = openNational;'));
  assert.match(block, /types: types\.values\(\), ptypes: ptypes\.values\(\)/);
  assert.match(block, /natCall\(\{ mode: "count", \.\.\.ask\(\) \}\)/);
  assert.match(block, /natCall\(\{ mode: "preview", \.\.\.ask\(\), max: Number\(max\.value\), offset: from \}\)/);
  assert.match(block, /natCall\(\{ mode: "add", ids \}\)/);
  assert.doesNotMatch(block, /mode: "pull"/, "the add-everything button is gone");
  assert.doesNotMatch(block, /type: type\.value/, "the old single-choice dropdown is gone");
  assert.match(block, /natChecks\("Lead types/);
  assert.match(block, /natChecks\("Property types", NAT_PTYPES, fp, "Any property type"/);
});
