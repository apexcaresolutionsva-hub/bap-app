// Run with: node --test tests/*.test.mjs
// Guards the lead page showing lot size, shape and zoning from the parcel map, and the county land value per sq ft.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (startText, endText) => {
  const s = html.indexOf(startText); assert.ok(s >= 0, startText + " not found");
  return html.slice(s, html.indexOf(endText, s) + endText.length);
};
const money = (v) => v == null ? "" : "$" + Math.round(v).toLocaleString("en-US");
const src = slice("function lotText(sqft) {", "function fillKeyFacts(v) {").replace(/function fillKeyFacts\(v\) \{$/, "");
const { lotText, lotLine, lotShort, zoningLine, landPerSqft } =
  new Function("money", src + "\nreturn { lotText, lotLine, lotShort, zoningLine, landPerSqft };")(money);

test("510 Craig St: lot size, shape, zoning and land value per sq ft", () => {
  const p = { lot_sqft: 1395.2, lot_dims: "about 25 x 55 ft", zoning: "SF-T", zoning_desc: "Single-Family Traditional", land_value: 16800 };
  assert.equal(lotText(p.lot_sqft), "1,395 sq ft (0.03 acre)");
  assert.equal(lotLine(p), "1,395 sq ft (0.03 acre), about 25 x 55 ft");
  assert.equal(lotShort(p), "1,395 sq ft lot");
  assert.equal(zoningLine(p), "SF-T (Single-Family Traditional)");
  const lp = landPerSqft(p);
  assert.equal(lp.per.toFixed(2), "12.04");
  assert.match(lp.text, /\$16,800 for 1,395 sq ft of lot, about \$12\.04 per sq ft/);
});

test("acreage reads in acres, and the same as the AI analysis", () => {
  assert.equal(lotText(104544), "2.4 acres (104,544 sq ft)");
  assert.equal(lotShort({ lot_sqft: 104544 }), "2.4 acre lot");
  assert.equal(lotText(8712), "8,712 sq ft (0.2 acre)");
});

test("nothing on file: no lot text, no land price, zoning without a description", () => {
  assert.equal(lotText(null), null); assert.equal(lotLine({}), null); assert.equal(lotShort({ lot_sqft: 0 }), null);
  assert.equal(landPerSqft({ land_value: 5000 }), null);
  assert.equal(zoningLine({ zoning: "R7.5", zoning_desc: "R7.5" }), "R7.5");
  assert.equal(zoningLine({}), null);
});

test("the lead page, Value & rent and the AI analysis use them", () => {
  assert.match(html, /fact\("Lot size", lotLine\(p\) \|\| "Not on file yet"\)/);
  assert.match(html, /fact\("Zoning", zoningLine\(p\)\)/);
  assert.match(html, /kfAdd\(lotShort\(p\)\)/);
  assert.match(slice('dp.append(el("h3", { text: "Value & rent" }));', "const vbox"), /landPerSqft\(window\.__prop\)/);
  assert.match(slice("function renderAnalysis(box, a, at, act) {", "box.append(dl);"), /if \(r\.lot\) row\("Lot"/);
});
