// Run with: node --test tests/*.test.mjs
// Nationwide leads: bathrooms and square feet filters (Dec 28 2026, asked for by a member on a phone). Guards what the panel sends:
// the numbers the member picked, nothing at all when they picked nothing, and no search when the size boxes can't be read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => { const a = html.indexOf(from); assert.ok(a >= 0, from); const b = html.indexOf(to, a); assert.ok(b > a, to); return html.slice(a, b); };
const { natSqft } = new Function(slice("function natSqft(", "function openNational()") + "\nreturn { natSqft };")();

class FakeNode {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.value = ""; this.style = {};
    const cls = new Set(); this.classList = { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on) => (on ?? !cls.has(c)) ? cls.add(c) : cls.delete(c) }; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "value") this.value = String(v); if (k === "class") for (const c of String(v).split(/\s+/).filter(Boolean)) this.classList.add(c); }
  append(...k) { this.children.push(...k.filter((x) => x != null).map((x) => (typeof x === "string" ? { nodeType: 3, text: x } : x))); }
  remove() {}
  set textContent(t) { this.children = []; this._t = t; }
  get textContent() { return this._t ?? ""; }
  all() { return [this, ...this.children.filter((c) => c.nodeType === 1).flatMap((c) => c.all())]; }
  text() { return [this._t ?? "", ...this.children.map((c) => (c.nodeType === 1 ? c.text() : c.text))].join(" "); }
}
function open() {
  const calls = [], body = new FakeNode("body");
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }), body };
  const src = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n};\n" + slice("const NAT_TYPES = [", "// where to search") +
    slice("const NAT_PTYPES = [", "function openNational()") + slice("function openNational()", '$("natBtn").onclick = openNational;');
  const answers = { count: { count: 40 }, preview: { homes: [{ id: "h1", address_line: "1 A St", beds: 3, baths: 2.5, sqft: 1840 }], offset: 0, size: 25, more: true } };
  new Function("document", "$", "natCall", "natArea", "filters", "PTYPE_LABELS", "money", "openDetail", "setView", src + "\nopenNational();")(document, () => ({ value: "" }),
    async (b) => { calls.push(b); return structuredClone(answers[b.mode]); }, () => ({ area: { zip: "76031" }, label: "ZIP 76031" }), () => ({}), {}, (v) => "$" + v, () => {}, () => {});
  const btn = (t) => body.all().find((n) => n.tag === "button" && n.text().trim().startsWith(t));
  const box = (l) => body.all().find((n) => n.attrs["aria-label"] === l);
  const baths = body.all().find((n) => n.tag === "select" && /bathrooms/.test(n.text()));
  return { body, calls, btn, baths, min: box("Smallest square feet"), max: box("Largest square feet") };
}

test("natSqft: reads what people type, and says what to fix", () => {
  assert.deepEqual(natSqft("", ""), { min: 0, max: 0 });
  assert.deepEqual(natSqft("1,500", " 2500 sq ft"), { min: 1500, max: 2500 });
  assert.match(natSqft("big", "").bad, /whole number/);
  assert.match(natSqft("-5", "").bad, /whole number/);
  assert.match(natSqft("100001", "").bad, /100,000/);
  assert.match(natSqft("3000", "1000").bad, /Swap/);
});
test("nothing picked: the search is the same as before the filters existed", async () => {
  const p = open(); await p.btn("Count them first").onclick();
  assert.deepEqual(p.calls, [{ mode: "count", types: ["pre_foreclosure"], ptypes: [], area: { zip: "76031" }, beds_min: 0 }]);
  assert.doesNotMatch(p.body.text(), /may be left out/);
});
test("count and show both send the picked bathrooms and square feet, and each home shows its own", async () => {
  const p = open();
  p.baths.value = "2"; p.baths.onchange(); p.min.value = "1,200"; p.min.oninput(); p.max.value = "2500"; p.max.oninput();
  assert.match(p.body.text(), /no bathroom count or size on record may be left out/);
  await p.btn("Count them first").onclick(); await p.btn("Show them").onclick();
  for (const c of p.calls) { assert.equal(c.baths_min, 2); assert.equal(c.sqft_min, 1200); assert.equal(c.sqft_max, 2500); }
  assert.deepEqual(p.calls.map((c) => c.mode), ["count", "preview"]);
  assert.match(p.body.text(), /3 bd · 2\.5 ba · 1,840 sq ft/);
});
test("a size that can't be read stops the search before anything is sent", async () => {
  const p = open(); p.min.value = "3000"; p.max.value = "1000"; p.max.oninput();
  assert.doesNotMatch(p.body.text(), /Swap/, "no scolding while typing");
  await p.btn("Count them first").onclick();
  assert.equal(p.calls.length, 0); assert.match(p.body.text(), /Swap the two square feet numbers/);
});
test("changing a filter after a list is shown hides Show them and Show more until the new search is counted", async () => {
  const p = open(); await p.btn("Count them first").onclick(); await p.btn("Show them").onclick();
  assert.ok(!p.btn("Show 25 more").classList.contains("hidden"));
  p.min.value = "2000"; p.min.oninput();
  assert.ok(p.btn("Show them").classList.contains("hidden")); assert.ok(p.btn("Show 25 more").classList.contains("hidden"));
});
