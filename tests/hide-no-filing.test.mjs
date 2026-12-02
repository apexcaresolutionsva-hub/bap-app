// Homes with no filing are never shown as distress leads (map, list, counts), but tapping one still shows it, and the address card shows the house that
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
  });

test("homes with no filing never show as leads once the server supports it, but are still looked up by address", () => {
  const src = html.slice(html.indexOf("const kindsArg"), html.indexOf("async function buildStaticFilters"));
  const { kindsArg, set } = Function("let HIDE_NO_FILING = false;" + src + "return { kindsArg, set: (v) => { HIDE_NO_FILING = v; } };")();
  assert.equal(kindsArg({ kinds: [] }), null);                                // older server: as before
  set(true);
  assert.deepEqual(kindsArg({ kinds: [] }), ["any_filing"]);
  assert.deepEqual(kindsArg({ kinds: ["tax_sale"] }), ["tax_sale"]);
  assert.doesNotMatch(html, /Include homes with no filing yet/);               // no switch to put them back on the map
  assert.match(html, /if \(v === "owner_signal" && HIDE_NO_FILING\) continue;/);  // nor a lead type that lists only them
  for (const fn of ["mapArgs", "rpcArgs"]) assert.match(grabFunction(fn), /p_kinds: kindsArg\(f\)/);
  assert.match(html, /p_kinds: kindsArg\(f\), p_flags: f\.flags\.length \? f\.flags : null \};/);
  // the address card asks without any lead-type filter, so a tapped no-filing house still shows with its score
  assert.doesNotMatch(grabFunction("bapHomeAt"), /p_kinds/);
  assert.match(html, /"In BAP records, not a distress lead \(no foreclosure, tax or code filing\)"/);
  assert.match(html, /hit\.s != null \? " · BAP score " \+ hit\.s/);
});
