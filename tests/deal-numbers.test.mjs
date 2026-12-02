// Run with: node --test tests/*.test.mjs
// Guards the Dec 1 audit of 15 Agawam Ln: the Offer tab saved half-typed numbers ("ARV $2", "ARV $297", a -$9,792 max offer),
// repairs started at $0 so Deal numbers said "Good flip", an ARV below the $294k as-is value showed with no word about it,
// the Offer tab ($197.9k) and Deal numbers ($208k) used two formulas, and a wholesaler's $219k deal was treated as an owner lead.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => {
  const a = html.indexOf(from); assert.ok(a >= 0, from + " not found");
  const b = html.indexOf(to, a); assert.ok(b > a, to + " not found");
  return html.slice(a, b);
};
const money = (v) => v == null || v === "" ? "" : (Number(v) < 0 ? "-$" : "$") + Math.abs(Math.round(Number(v))).toLocaleString("en-US");
const M = new Function("money", slice("// deal math, one formula everywhere", "// end deal math") +
  "\n" + slice("const kfmt = (v) =>", "\nconst pctf") + "\n" + slice("function flipTarget(i, T)", "\n") +
  "\n" + slice("function dealVerdict(i, r, T) {", "\nconst TONE") +
  "\nreturn { maxOffer, offerProblem, repairEstimate, defaultRepairs, valueCheck, wholesaleOf, titlePlaceholder, priceTag, dealVerdict };")(money);
const AGAWAM_LEAD = { source: "wholesaler", source_detail: "Wholesaler: GSC Properties LLC", asking_price: 219000, stated_arv: 315000,
  listing: { kind: "wholesaler", company: "GSC Properties LLC", price: 219000, arv: 315000 } };

test("one formula: a cash buyer's max is ARV × % − repairs, your max offer takes off your fee", () => {
  assert.deepEqual(M.maxOffer(297000, 70, 0, 10000), { buyer: 207900, offer: 197900 });
  // the $219k ask against the wholesaler's own $315k ARV with $35k repairs still doesn't work
  assert.equal(M.maxOffer(315000, 70, 35000, 0).buyer, 185500);
  // Deal numbers uses the same helper (no fee: you're the buyer there)
  assert.match(slice("function bullets(i, r, T) {", "\nfunction "), /maxOffer\(i\.arv, T\.mao_pct, i\.rehab, 0\)\.buyer/);
  assert.ok(!/i\.arv \* T\.mao_pct \/ 100 - i\.rehab/.test(html));
});

test("half-typed numbers are never saved, and nothing saves while typing", () => {
  assert.match(M.offerProblem(2, 70, 0, 10000), /at least \$10,000/);
  assert.match(M.offerProblem(297, 70, 0, 10000), /at least \$10,000/);
  assert.match(M.offerProblem(297000, 7, 0, 10000), /between 40 and 95/);
  assert.match(M.offerProblem(297000, 70, -1, 10000), /negative/);
  assert.equal(M.offerProblem(297000, 70, 35000, 10000), null);
  const offer = slice("// offer calculator", "await renderMailSection(");
  assert.ok(!/addEventListener\("input"[^;]*save_offer/s.test(offer.replace(/grid\.addEventListener\("input", calc\)/, "")));
  assert.equal((offer.match(/sb\.rpc\("save_offer"/g) || []).length, 1);
  assert.match(offer, /grid\.addEventListener\("change", \(\) => saveOffer\(false\)\)/);
  assert.ok(!html.includes("Numbers save automatically"));
});

test("repairs start from the AI's range or a per-sq-ft estimate by age, never $0", () => {
  assert.deepEqual(M.repairEstimate(1056, 1960).value, 37000);          // $35/sq ft for 1960-77
  assert.equal(M.repairEstimate(1056, 1950).value, 48000);              // $45/sq ft before 1960
  assert.equal(M.repairEstimate(null, 1960), null);
  assert.equal(M.defaultRepairs({ repairs: { low: 20000, high: 50000 } }, { sqft: 1056, year_built: 1960 }).value, 35000);
  assert.equal(M.defaultRepairs(null, { sqft: 1056, year_built: 1960 }).value, 37000);
  const offer = slice("// offer calculator", "await renderMailSection(");
  assert.match(offer, /Repairs are \$0/);
  const v = M.dealVerdict({ strategy: "flip", arv: 297000, rehab: 0 }, { profit: 80000 }, { flip_min_profit: 25000, flip_min_pct_arv: 10 });
  assert.equal(v.tone, "warn");
  assert.match(v.title, /rehab budget/);
});

test("an ARV under the as-is value is explained, not shown silently", () => {
  assert.match(M.valueCheck(294000, 225000, 270000), /below RentCast's as-is estimate of \$294,000/);
  assert.match(M.valueCheck(294000, 280000, 330000), /low end of the ARV is likely too low/);
  assert.equal(M.valueCheck(294000, 300000, 330000), null);
  assert.equal(M.valueCheck(null, 225000, 270000), null);
  assert.match(slice("function renderAnalysis(box, a, at, act) {", "\n}\n"), /row\("Value check", valueCheck\(/);
  // Deal numbers no longer takes the top of RentCast's as-is range as the ARV
  assert.ok(!html.includes("avm.high || avm.value"));
  assert.ok(!html.includes('["mArv", v && (v.high || v.value)]'));
});

test("a wholesaler's deal: their price, their contract, no owner skip trace or mail, and resale above their price", () => {
  const ws = M.wholesaleOf(AGAWAM_LEAD);
  assert.deepEqual(ws, { company: "GSC Properties LLC", price: 219000, arv: 315000 });
  assert.equal(M.wholesaleOf({ source: "cold_call", asking_price: 150000 }), null);
  const deal = slice("async function renderDealPanel(", "\nasync function ");
  assert.match(deal, /const party0 = ws \? ws\.company/);
  assert.match(deal, /value: ws && ws\.price \? Math\.round\(ws\.price\)/);
  assert.match(slice("function renderModelSection(", "const N = (id)"), /"Purchase price", ws && ws\.price \? Math\.round\(ws\.price\)/);
  assert.match(slice("async function renderMailSection(", "\n}\n"), /if \(ws\) \{[^}]*has the owner under contract/);
  assert.match(slice("async function renderPipePanel(", "\nasync function "), /Skip trace and owner mail are off for this lead/);
  assert.match(slice("async function renderSellSection(", "\nasync function "), /if \(floor && !listing && !\(Number\(asking0\) >= floor\)\) asking0 = floor/);
  assert.match(slice("function aiRunSteps(mode, ctx) {", "\n}\n"), /!ctx\.traced && !ctx\.wholesale/);
});

test("small items: title example by state, and mail shows no charge instead of $0.00", () => {
  assert.equal(M.titlePlaceholder("NY"), "Your title company or closing attorney");
  assert.equal(M.titlePlaceholder("tx"), "e.g. Republic Title, Dallas");
  assert.equal(M.priceTag({ my_price: 0 }), " (no charge on your account)");
  assert.equal(M.priceTag({ my_price: 1.75 }), " ($1.75)");
  assert.equal(M.priceTag(undefined), "");
  assert.ok(!html.includes('placeholder: "e.g. Republic Title, Dallas"'));
});
