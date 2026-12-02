// Run with: node --test tests/*.test.mjs
// Guards the AI deal analysis showing BAP's line-item repair budget (age, size, local weather) behind the repair number.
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
  const fn = new Function("document", "money", "when", "$", "window", src + "\nreturn { el, renderAnalysis };");
  return fn(document, money, () => "today", () => null, {});
}
const text = (n) => n == null ? "" : n.nodeType === 3 ? n.text : (n.textContent || "") + n.children.map(text).join(" ");
const find = (n, tag) => n && n.nodeType === 1 ? (n.tag === tag ? n : n.children.map((c) => find(c, tag)).find(Boolean)) : null;

test("v5 analysis shows the repair budget by item, local conditions and assumptions", () => {
  const { el, renderAnalysis } = load();
  const box = el("div");
  renderAnalysis(box, {
    v: 2, prompt: "v5", verdict: "maybe", headline: "Dated 1956 house",
    repairs: { low: 34000, high: 87000, basis: "Roof and AC likely due; galvanized pipe" },
    repairs_estimate: { low: 34000, high: 87000, basis: "Built 1956, 948 sqft, Dallas County, TX: mostly cosmetic by age.",
      climate: ["very frequent hail, wind and tornadoes: roofs wear out early", "expansive clay soil: foundations move"],
      assumptions: ["Size unknown: used 1,100 sqft (typical size for a 1950s home). Confirm it."],
      items: [
        { item: "Roof", low: 3100, high: 9700, status: "likely", why: "asphalt roofs last about 15 years here" },
        { item: "Polybutylene pipe check", low: 0, high: 7000, status: "possible", why: "built 1985" },
      ] },
  }, "2026-12-01");
  const det = find(box, "details");
  assert.ok(det, "a repair budget section");
  const t = text(det);
  assert.match(t, /Repair budget by item \(\$34,000 to \$87,000\)/);
  assert.match(t, /Roof .*asphalt roofs last about 15 years here/);
  assert.match(t, /Likely/);
  assert.match(t, /up to \$7,000/);
  assert.match(t, /Local conditions: very frequent hail/);
  assert.match(t, /Size unknown: used 1,100 sqft/);
});

test("older analyses without a repair budget show no budget section", () => {
  const { el, renderAnalysis } = load();
  const box = el("div");
  renderAnalysis(box, { v: 2, verdict: "pass", headline: "x", repairs: { low: 1, high: 2 } }, "2026-12-01");
  assert.ok(!find(box, "details"));
});
