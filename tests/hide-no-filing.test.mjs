// Homes with no filing are hidden by default (with a box to show them), and the address card shows the house that
// was tapped or searched, not the top-scoring home nearby (4243 vs 4224 Fairfax, Dec 2 2026).
// Run: node --test tests/hide-no-filing.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function grabFunction(name) {
  const i = html.indexOf("function " + name + "(");
  assert.ok(i >= 0, "missing in index.html: function " + name);
  const j = html.indexOf("\n}\n", i);
  return html.slice(i, j + 2);
}
const { houseKey, sameHouse } = Function(grabFunction("houseKey") + grabFunction("sameHouse") + "return { houseKey, sameHouse };")();

test("the tapped house matches by number and street, not the neighbor across the street", () => {
  const want = houseKey("4243 Fairfax Ave, Dallas, TX 75205");
  assert.deepEqual(want, { num: "4243", word: "FAIRFAX" });
  assert.ok(sameHouse(want, "4243 Fairfax Ave"));
  assert.ok(sameHouse(want, "4243 N FAIRFAX AVENUE"));
  assert.ok(!sameHouse(want, "4224 Fairfax Ave"));
  assert.ok(!sameHouse(want, "4243 Lomo Alto Dr"));
  assert.ok(!sameHouse(want, "Fairfax Ave"));          // a free account's masked address can't be matched on the phone
  assert.equal(houseKey("Fairfax Ave, Dallas"), null);
});

test("the card asks for the house by address and no longer takes the first pin in the box", () => {
  assert.match(html, /sb\.rpc\("lead_at_address", \{ p_lat: a\.lat, p_lng: a\.lng, p_address: label \}\)/);
  assert.doesNotMatch(html, /p_max_pins: 5 \}\);\s*\n\s*const hit = \(data && data\.mode === "pins" \? data\.items : \[\]\)\[0\]/);
  assert.match(html, /"In BAP, no filing yet"/);
});

test("no-filing homes are hidden by default once the server supports it, with a box to show them", () => {
  const src = html.slice(html.indexOf("const hidingNoFiling"), html.indexOf("async function buildStaticFilters"));
  const { kindsArg, set } = Function("let HIDE_NO_FILING = false;" + src + "return { kindsArg, set: (v) => { HIDE_NO_FILING = v; } };")();
  assert.equal(kindsArg({ kinds: [], nofiling: false }), null);               // older server: as before
  set(true);
  assert.deepEqual(kindsArg({ kinds: [], nofiling: false }), ["any_filing"]);
  assert.equal(kindsArg({ kinds: [], nofiling: true }), null);
  assert.deepEqual(kindsArg({ kinds: ["owner_signal"], nofiling: false }), ["owner_signal"]);
  assert.match(html, /id="fNoFiling"> Include homes with no filing yet/);
  for (const fn of ["mapArgs", "rpcArgs"]) assert.match(grabFunction(fn), /p_kinds: kindsArg\(f\)/);
  assert.match(html, /p_kinds: kindsArg\(f\), p_flags: f\.flags\.length \? f\.flags : null \};\n\s*const hiding = hidingNoFiling\(f\);/);
  assert.match(grabFunction("filters"), /nofiling: !!\(\$\("fNoFiling"\)/);
});
