// DSCR loan badge on rental leads (Dec 11 2026): rent / (principal and interest + taxes and insurance + HOA), with the
// assumptions visible and editable, HUD fair market rent where BAP has no rent of its own, and nothing shown without a rent.
// Run: node --test tests/dscr-badge.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
function grab(name) {
  const i = html.indexOf("function " + name + "(");
  assert.ok(i >= 0, "missing in index.html: function " + name);
  return html.slice(i, html.indexOf("\n}\n", i) + 2);
}
function grabConst(name) {
  const i = html.indexOf("const " + name + " ");
  assert.ok(i >= 0, "missing const " + name);
  return html.slice(i, html.indexOf(";\n", i) + 2);
}
const el = (tag, a) => ({ tag, ...a });
const money = (v) => "$" + Math.round(v).toLocaleString("en-US");
const lib = Function("el", "money", [grab("pmt"), grabConst("DSCR_DEFAULTS"), "const DSCR_STRONG = 1.25, DSCR_FIT = 1.0;",
  grab("dscrPayment"), grab("dscrRatio"), grab("dscrMaxPrice"), grab("dscrVerdict"), grabConst("moneyK"), grab("dscrEligible"), grab("dscrChip"),
  "return { pmt, dscrPayment, dscrRatio, dscrMaxPrice, dscrVerdict, moneyK, dscrEligible, dscrChip };"].join("\n"))(el, money);
const A = { down: 25, rate: 7.5, term: 30, ti: 1.5 };

test("payment: principal and interest on the loan, plus taxes and insurance, plus HOA", () => {
  // $200K, 25% down: $150K loan at 7.5% for 30 years is $1,048.82; taxes+insurance 1.5% of $200K a year is $250
  assert.ok(Math.abs(lib.dscrPayment(200000, A) - 1298.82) < 0.05);
  assert.ok(Math.abs(lib.dscrPayment(200000, A, 300) - 1598.82) < 0.05);
  assert.ok(Math.abs(lib.dscrRatio(1700, 200000, A) - 1.3089) < 1e-4);
});

test("verdicts at the lender thresholds: 1.25 strong, 1.0 likely fit, below 1.0 short", () => {
  assert.equal(lib.dscrVerdict(1.3).label, "Strong DSCR fit");
  assert.equal(lib.dscrVerdict(1.25).cls, "ok");
  assert.equal(lib.dscrVerdict(1.1).label, "Likely DSCR fit");
  assert.equal(lib.dscrVerdict(0.9).label, "Rent may not cover payment");
  assert.equal(lib.dscrVerdict(null), null);
});

test("max price is the price where the ratio is exactly 1.0 (or 1.25)", () => {
  const mx = lib.dscrMaxPrice(1500, A);
  assert.ok(Math.abs(lib.dscrRatio(1500, mx, A) - 1) < 1e-9);
  const mx125 = lib.dscrMaxPrice(1500, A, 0, 1.25);
  assert.ok(Math.abs(lib.dscrRatio(1500, mx125, A) - 1.25) < 1e-9);
  assert.equal(lib.dscrMaxPrice(200, A, 300), null);      // HOA eats the whole rent
});

test("only rentals with a rent get a badge; HUD rents need a bedroom count; 2-4 units need their own whole-property rent", () => {
  const E = lib.dscrEligible;
  assert.equal(E({ ptype: "sfr", beds: 3, rent: 1800, rent_src: "hud_zip" }), true);
  assert.equal(E({ ptype: "condo", beds: 2, rent: 1500, rent_src: "hud_county" }), true);
  assert.equal(E({ ptype: null, beds: 3, rent: 1500, rent_src: "hud_zip" }), true);
  assert.equal(E({ ptype: "sfr", beds: 0, rent: 1200, rent_src: "hud_zip" }), false);
  assert.equal(E({ ptype: "sfr", beds: null, rent: null, rent_src: null }), false);
  assert.equal(E({ ptype: "sfr", beds: null, rent: 2100, rent_src: "rentcast" }), true);
  assert.equal(E({ ptype: "mf_small", beds: 2, rent: 1400, rent_src: "hud_zip" }), false);
  assert.equal(E({ ptype: "mf_small", beds: 4, rent: 3200, rent_src: "rentcast" }), true);
  for (const t of ["land", "commercial", "apartments", "mobile", "other"]) assert.equal(E({ ptype: t, beds: 3, rent: 1500, rent_src: "hud_zip" }), false);
  assert.equal(E(null), false);
});

test("list chip: the ratio when there's a price, the price the rent supports when there isn't", () => {
  const c = lib.dscrChip({ ptype: "sfr", beds: 3, rent: 1700, rent_src: "hud_zip", value: 200000 }, A);
  assert.equal(c.text, "DSCR 1.31x"); assert.equal(c.class, "chip dscr ok");
  assert.match(c.title, /Not a loan offer/);
  const short = lib.dscrChip({ ptype: "sfr", beds: 3, rent: 1000, rent_src: "hud_zip", value: 200000 }, A);
  assert.equal(short.class, "chip dscr short");
  const noPrice = lib.dscrChip({ ptype: "sfr", beds: 3, rent: 1500, rent_src: "hud_zip", value: null }, A);
  assert.match(noPrice.text, /^DSCR fits up to \$\d+K$/);
  assert.equal(lib.dscrChip({ ptype: "land", beds: null, rent: null, value: 50000 }, A), null);
});

test("wired in: list rows, the lead card, practice mode, and the estimate disclaimer", () => {
  assert.match(html, /dscrDecorate\(state\.rows\);/);
  assert.match(html, /renderDscr\(id, p, dp\);/);
  assert.match(html, /"dscr_basis"\]\);/);
  assert.match(html, /An estimate to screen leads, not a loan offer\./);
  assert.match(html, /localStorage\.setItem\("bapDscr"/);
});
