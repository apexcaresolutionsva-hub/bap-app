// Run with: node --test tests/*.test.mjs
// Guards the AI deal analysis showing its ARV basis and the comps behind it, labelled sold vs listing.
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
    constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.textContent = ""; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    append(...k) { this.children.push(...k); }
  }
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const src = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n" +
    slice("const VERDICT = {", "};") + "\n" + slice("function wholesaleRows(w) {", "\n}\n") + slice("function renderAnalysis(box, a, at, act) {", "\n}") + "\n" +
    slice("// deal math, one formula everywhere", "// end deal math");
  const money = (v) => v == null ? "" : "$" + Math.round(v).toLocaleString("en-US");
  const window = {};
  const fn = new Function("document", "money", "when", "$", "window", src + "\nreturn { el, renderAnalysis };");
  return { ...fn(document, money, () => "today", () => null, window), document, window };
}
const text = (n) => n == null ? "" : n.nodeType === 3 ? n.text : (n.textContent || "") + n.children.map(text).join(" ");

test("v2 analysis shows the ARV basis, comps used with sold/listing labels, and what was left out", () => {
  const { el, renderAnalysis } = load();
  const box = el("div");
  renderAnalysis(box, {
    v: 2, verdict: "maybe", headline: "Thin comps", arv_supported: false,
    arv: { low: 250000, high: 280000, basis: "2 listings only" }, value_source: "Only 2 fitting comps",
    arv_basis: { low: 260000, mid: 272000, high: 284000, supported: false, text: "median $258/sqft × 1,056 sqft from 2 listings" },
    comps_used: [
      { address: "272 Brandle Rd", kind: "listing", price: 275000, date: "2026-10-02", sqft: 1100, miles: 1.2, flags: ["asking price"] },
      { address: "9 Elm St", kind: "sold", price: 260000, date: "2026-08-15", sqft: 1000, miles: 2.4 },
    ],
    comps_dropped: [{ address: "206 Main St, Town", kind: "listing", reason: "bigger (1,622 sqft)" }],
    looked_up: ["NYS parcels"],
  });
  const t = text(box);
  assert.match(t, /ARV basis/);
  assert.match(t, /\$260,000 to \$284,000/);
  assert.match(t, /Comps used \(2\)/);
  assert.match(t, /Listing 2026-10-02/);
  assert.match(t, /Sold 2026-08-15/);
  assert.match(t, /asking price/);
  assert.match(t, /Left out 1: 206 Main St \(bigger/);
  assert.match(t, /Looked up/);
});

test("older v2 analyses without comps still render", () => {
  const { el, renderAnalysis } = load();
  const box = el("div");
  renderAnalysis(box, { v: 2, verdict: "pass", headline: "No", value_source: "RentCast" });
  assert.doesNotMatch(text(box), /Comps used/);
});
