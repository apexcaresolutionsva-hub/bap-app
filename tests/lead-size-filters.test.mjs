// Run with: node --test tests/*.test.mjs
// Main lead list and map: bathrooms and square feet filters (Dec 30 2026). Guards what the map and the list send (nothing new when
// nothing is picked), that a saved list keeps and restores the picks, and that sizes nobody can read are never sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => { const a = html.indexOf(from); assert.ok(a >= 0, from); const b = html.indexOf(to, a); assert.ok(b > a, to); return html.slice(a, b); };

function screen() {
  const nodes = {};
  const $ = (id) => nodes[id] ??= { value: "", checked: false, textContent: "", hidden: true, querySelectorAll: () => [],
    classList: { toggle(c, on) { nodes[id].hidden = on; }, add() { nodes[id].hidden = true; } } };
  $("sort").value = "score";
  const src = slice("const stackFlags = ", "// live counts") + slice("function natSqft(", "function openNational()") + slice("// bathrooms and square feet (0 = any)", "let timer;") +
    slice("const filtersActive = ", "function shortMoney(") + slice("function rpcArgs(", "async function search()");
  const api = new Function("$", "window", "checked", "ptypeSel", "kindsArg", "leadMap", "mapReady", "listOpen", "countyRows", "NEAREST_OK", "redrawArea", "setDrawUi",
    "let drawArea = null, drawing = null;\n" + src + "\nreturn { filters, applyFilters, filtersActive, mapArgs, rpcArgs, sizeCheck };")(
    $, {}, () => [], () => [], () => null, { getBounds: () => ({ getWest: () => -97, getSouth: () => 32, getEast: () => -96, getNorth: () => 33 }), getZoom: () => 10 },
    true, true, null, true, () => {}, () => {});
  return { $, ...api };
}
const sent = (a) => Object.fromEntries(Object.entries(a).filter(([k]) => /baths|sqft|beds/.test(k)));

test("nothing picked: neither the map nor the list sends anything new", () => {
  const s = screen(), f = s.filters();
  assert.deepEqual(sent(s.mapArgs(f)), {}); assert.deepEqual(sent(s.rpcArgs(f, 100, 0)), {});
  assert.equal(s.filtersActive(f), false);
});
test("the map and the list send the same picks", () => {
  const s = screen();
  s.$("fBaths").value = "2.5"; s.$("fSqMin").value = "1,500"; s.$("fSqMax").value = "2500 sq ft";
  const want = { p_baths_min: 2.5, p_sqft_min: 1500, p_sqft_max: 2500 }, f = s.filters();
  assert.deepEqual(sent(s.mapArgs(f)), want); assert.deepEqual(sent(s.rpcArgs(f, 100, 0)), want);
  assert.equal(s.filtersActive(f), true);
});
test("one pick alone counts as a filter and sends only itself", () => {
  const s = screen(); s.$("fSqMax").value = "1200";
  assert.deepEqual(sent(s.mapArgs(s.filters())), { p_sqft_max: 1200 }); assert.equal(s.filtersActive(s.filters()), true);
});
test("a saved list keeps the picks and restores them; an older saved list clears them", () => {
  const a = screen(); a.$("fBaths").value = "2"; a.$("fSqMin").value = "1500";
  const saved = JSON.parse(JSON.stringify(a.filters())), b = screen();
  b.applyFilters(saved);
  assert.deepEqual([b.$("fBaths").value, b.$("fSqMin").value, b.$("fSqMax").value], ["2", "1500", ""]);
  assert.deepEqual(sent(b.mapArgs(b.filters())), { p_baths_min: 2, p_sqft_min: 1500 });
  b.applyFilters({ kinds: [], beds: 3 });
  assert.deepEqual(sent(b.mapArgs(b.filters())), { p_beds_min: 3 });
});
test("sizes that can't be read are not sent, and the screen says what to fix", () => {
  const s = screen(); s.$("fBaths").value = "2"; s.$("fSqMin").value = "3000"; s.$("fSqMax").value = "1000";
  assert.equal(s.sizeCheck(), false); assert.match(s.$("fSqMsg").textContent, /Swap.*isn't used until/); assert.equal(s.$("fSqMsg").hidden, false);
  assert.deepEqual(sent(s.mapArgs(s.filters())), { p_baths_min: 2 });
  s.$("fSqMax").value = "4000"; assert.equal(s.sizeCheck(), true); assert.equal(s.$("fSqMsg").hidden, true);
});
test("the filter screen says which homes are left out", () => {
  assert.match(html, /Leaves out homes with no bathroom count on record/); assert.match(html, /Leaves out homes with no size on record/);
});
