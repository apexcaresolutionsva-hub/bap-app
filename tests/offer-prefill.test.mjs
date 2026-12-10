// Run with: node --test tests/*.test.mjs
// Dec 10: the Offer section opens with BAP's estimates in the empty boxes (ARV from this lead's AI analysis when comps back it,
// repairs from the AI's range or the per-sq-ft guide), marked as estimates, clearable, never saved by themselves, and the
// assignment fee starts at $0 so a member adds their own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => {
  const a = html.indexOf(from); assert.ok(a >= 0, from + " not found");
  const b = html.indexOf(to, a); assert.ok(b > a, to + " not found");
  return html.slice(a, b);
};
const M = new Function("money", slice("// deal math, one formula everywhere", "// end deal math") + "\nreturn { aiArvUsable, midOf, maxOffer };")(String);
const offer = slice("// offer calculator", "await renderMailSection(");

test("only an AI ARV with comps behind it goes into the offer, never a lot's", () => {
  assert.equal(M.aiArvUsable({ v: 2, arv_supported: true, arv: { low: 180000, high: 200000 } }), true);
  assert.equal(M.aiArvUsable({ v: 2, arv_supported: false, arv: { low: 180000, high: 200000 } }), false);
  assert.equal(M.aiArvUsable({ v: 2, arv_supported: true, arv: { low: 1, high: 2 }, land: { mid: 30000 } }), false);
  assert.equal(M.aiArvUsable({ arv: { low: 180000, high: 200000 } }), true);   // older analyses: a range is enough
  assert.equal(M.aiArvUsable(null), false);
  assert.equal(M.midOf({ low: 180000, high: 200000 }), 190000);
  assert.match(slice("// the offer button needs real comps", "if (canUse)"), /const canUse = aiArvUsable\(r\)/);
});

test("the fee starts at $0, a blank fee counts as $0, and selling the deal adds no fee nobody set", () => {
  assert.match(offer, /inp\("oFee", "Your assignment fee", o\.fee \?\? 0\)/);
  assert.ok(!/o\.fee \?\? 10000/.test(html));
  assert.equal(M.maxOffer(190000, 70, 35000, 0).offer, 98000);
  assert.match(offer, /With no assignment fee, your max offer is the full cash-buyer price/);
  assert.match(html, /const fee0 = Number\(o && o\.fee\) \|\| 0;/);
});

test("estimates never replace a saved or typed number, never come from another lead, and are never saved by themselves", () => {
  assert.match(offer, /o\.arv == null && !a\.dataset\.touched && aiArvUsable\(ai\)/);
  assert.match(offer, /window\.__lastAiLead === leadId \? window\.__lastAi : null/);
  assert.match(slice("async function renderDealPanel(", "renderAiSection(leadId"), /window\.__fillRepairs = null/);
  assert.match(html, /window\.__lastAiLead = \(box\.dataset && box\.dataset\.lead\) \|\| null/);
  const fill = slice("const fillRepairs = () => {", "window.__fillRepairs = fillRepairs;");
  assert.ok(!/save_offer|saveOffer|"change"/.test(fill), "filling must not save");
  assert.match(offer, /Estimates, not saved yet: /);
  assert.match(offer, /text: "Clear estimates"/);
});
