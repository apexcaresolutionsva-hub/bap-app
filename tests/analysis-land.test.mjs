// Run with: node --test tests/*.test.mjs
// Guards the Dec 2 2026 report on a Newport News vacant lot (1134 39th St): the analysis showed a house repair budget
// and a flat $10,000 fee, and "Work this lead checks the mortgage record" was plain text the member tried to tap.
// Now a lot shows land value, no repairs, the payoff vs tax-alone note, and every action in the analysis is a button.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (startText, endText) => {
  const s = html.indexOf(startText); assert.ok(s >= 0, startText + " not found");
  return html.slice(s, html.indexOf(endText, s) + endText.length);
};

function load() {
  class FakeNode {
    constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.textContent = ""; this.className = ""; this.disabled = false; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    append(...k) { this.children.push(...k); }
  }
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const src = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n" +
    slice("const VERDICT = {", "};") + "\n" + slice("function wholesaleRows(w) {", "\n}\n") + slice("function equityLine(e) {", "\n}\n") +
    slice("function renderAnalysis(box, a, at, act) {", "\n}") + "\n" + slice("// deal math, one formula everywhere", "// end deal math");
  const money = (v) => v == null ? "" : "$" + Math.round(v).toLocaleString("en-US");
  const fn = new Function("document", "money", "when", "$", "window", src + "\nreturn { el, renderAnalysis };");
  return fn(document, money, () => "today", () => null, {});
}
const text = (n) => n == null ? "" : n.nodeType === 3 ? n.text : (n.textContent || "") + " " + n.children.map(text).join(" ");
const all = (n) => n && n.children ? [n, ...n.children.flatMap(all)] : [];
const buttons = (box) => all(box).filter((n) => n.tag === "button");

// the 1134 39th St lot as ai-analysis v31 returns it (BAP's own fields; the model's words shortened)
const LOT = {
  v: 2, prompt: "v7", verdict: "maybe", headline: "Vacant 50 x 140 ft lot; buildability unconfirmed.", is_land: true,
  lot: { sqft: 6990, acres: 0.16, text: "6,990 sq ft (0.16 acre)", shape: "about 50 x 140 ft", zoning: "R8", zoning_desc: null },
  land: { low: 20500, mid: 24100, high: 24100, per_sqft: 3.45, supported: false, source: "county land value",
    basis: "County land value $24,100 ($3.45/sq ft): a tax-roll figure, not a sale. No vacant-lot sales checked.",
    offer: { max_offer: 11490, mao_pct: 70, fee: 2500, back_taxes: 2880.42, math: "$24,100 x 70% = $16,870, minus $2,500 fee, minus $2,880 back taxes = $11,490" },
    buildable: "unconfirmed: zoned R8, but BAP doesn't know what that district allows on this lot" },
  arv: { low: 20500, high: 24100, basis: "Land value" }, arv_supported: false,
  repairs: { low: null, high: null, basis: "Land: no building to repair." },
  offer: { open: 8000, max: 11490, basis: "$24,100 x 70% = $16,870, minus $2,500 fee, minus $2,880 back taxes = $11,490" },
  fee: { fee: 2500, source: "BAP default: 10% of the $24,100 value, kept between $2,000 and $10,000" },
  taxes_owed: 2880.42, taxes_detail: { owed: 2880.42, tax_only: 502.68,
    note: "$2,880.42 is the full past-due amount the city lists (tax plus penalty, interest and other charges); $502.68 is the tax alone." },
  equity: { source: "Not looked up: Work this lead checks the mortgage record", estimate: true },
  value_source: "County land value $24,100", exit: { best: "Sell to a builder or a neighbour", why: "Small infill lot." },
};

test("a lot shows land value, BAP's land offer, the fee and the payoff, and no house numbers", () => {
  const { el, renderAnalysis } = load();
  const box = el("div");
  renderAnalysis(box, LOT, "2026-12-02", { work: () => {}, value: () => {} });
  const t = text(box);
  assert.match(t, /Land value/);
  assert.match(t, /\$20,500 to \$24,100/);
  assert.match(t, /\$3\.45 per sq ft/);
  assert.match(t, /Max offer/);
  assert.match(t, /\$11,490/);
  assert.match(t, /payoff; tax alone \$503/);
  assert.match(t, /\$502\.68 is the tax alone/);
  assert.match(t, /Buildable: unconfirmed: zoned R8/);
  assert.match(t, /Assignment fee/);
  assert.match(t, /\$2,500/);
  assert.doesNotMatch(t, /\$10,000 fee/);
  assert.doesNotMatch(t, /ARV basis|Value check|Repair budget by item/);
  assert.doesNotMatch(t, /Get value & comps|Pull value & rent/);   // house comps don't apply to a lot
  assert.ok(!all(box).some((n) => n.tag === "dt" && n.textContent === "Repairs"), "no repairs row for land");
});

test("'Work this lead checks the mortgage record' is now a button that runs Work this lead", () => {
  const { el, renderAnalysis } = load();
  const box = el("div"); let worked = 0;
  renderAnalysis(box, LOT, "2026-12-02", { work: () => { worked++; }, value: () => {} });
  const b = buttons(box).find((x) => x.textContent === "Check the mortgage");
  assert.ok(b, "a Check the mortgage button");
  assert.match(b.className, /aiAct/);
  b.onclick();
  assert.equal(worked, 1);
  assert.doesNotMatch(text(box), /Work this lead checks the mortgage record/);
});

test("a house without comps gets a Get value & comps button, not a line of text", async () => {
  const { el, renderAnalysis } = load();
  const box = el("div"); let pulled = 0;
  renderAnalysis(box, { v: 2, verdict: "maybe", headline: "h", arv: { low: 90000, high: 110000 }, arv_supported: false,
    repairs: { low: 20000, high: 40000, basis: "roof" } }, "2026-12-02", { work: () => {}, value: async () => { pulled++; } });
  const b = buttons(box).find((x) => x.textContent === "Get value & comps");
  assert.ok(b);
  await b.onclick();
  assert.equal(pulled, 1);
  assert.equal(b.disabled, false);
  assert.doesNotMatch(text(box), /Pull value & rent/);
  assert.match(text(box), /Repairs/);
});

test("without actions (older callers) the analysis still renders its plain text", () => {
  const { el, renderAnalysis } = load();
  const box = el("div");
  renderAnalysis(box, { v: 2, verdict: "pass", headline: "x", equity: { source: "Not looked up: Work this lead checks the mortgage record" } }, "2026-12-02");
  assert.match(text(box), /Not looked up: Work this lead checks the mortgage record/);
  assert.match(text(box), /Pull value & rent/);
});

test("buttons light up on hover and show when they're busy", () => {
  assert.match(html, /\.ghost:hover \{[^}]*border-color: var\(--brand\)/);
  assert.match(html, /\.primary:hover \{/);
  assert.match(html, /\.primary:disabled, \.ghost:disabled \{/);
});
