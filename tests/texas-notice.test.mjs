// Texas wholesaling notice: shown, and enforced, only for deals whose property is in Texas.
// Run: node --test tests/texas-notice.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// pull a top-level declaration out of the app's inline script
function grab(start, end = "\n}\n") {
  const i = html.indexOf(start);
  assert.ok(i >= 0, "missing in index.html: " + start);
  const j = html.indexOf(end, i);
  return html.slice(i, j + end.length);
}

// a very small DOM: enough for el() and contractRow()
class Node {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.className = ""; this._text = "";
    this.classList = { toggle() {}, add() {}, remove() {} }; }
  get nodeType() { return 1; }
  setAttribute(k, v) { this.attrs[k] = v; }
  append(...k) { this.children.push(...k); }
  set textContent(t) { this._text = t; this.children = []; }
  get textContent() { return this._text + this.children.map((c) => c.textContent ?? "").join(""); }
}
const document = { createElement: (t) => new Node(t), createTextNode: (t) => ({ nodeType: 3, textContent: t }) };

const src = [
  grab("const el = (tag", "\n};\n"),
  grab("const money = ", "\n"),
  grab("const KIND = ", "\n"),
  grab("const STATUS = ", "\n"),
  grab("const otherParty = ", "\n"),
  grab("const isTexasProperty = ", "\n"),
  grab("function contractRow("),
].join("\n");
const api = new Function("document", "sb", "renderPipePanel", src + "\nreturn { isTexasProperty, contractRow };")(document, {}, () => {});

const buttons = (n) => n.tag === "button" ? [n.textContent] : (n.children || []).flatMap((c) => c.tag ? buttons(c) : []);
const row = (kind, dealTx, values = {}) =>
  api.contractRow({ id: "c1", kind, status: "drafted", price: 100000, values, parties: [] }, "l1", "p1", null, null, "org", dealTx);

test("only a Texas property counts as Texas", () => {
  assert.equal(api.isTexasProperty({ state: "TX" }), true);
  assert.equal(api.isTexasProperty({ state: " tx " }), true);
  for (const st of ["GA", "VA", "", null, undefined]) assert.equal(api.isTexasProperty({ state: st }), false, String(st));
  assert.equal(api.isTexasProperty(null), false);
});

test("Georgia deal: no Texas disclosure badge or button", () => {
  for (const kind of ["purchase", "assignment"]) {
    const r = row(kind, false);
    assert.doesNotMatch(r.textContent, /Disclos/i, kind);
    assert.ok(!buttons(r).some((b) => /disclosure/i.test(b)), kind);
    assert.ok(buttons(r).includes("Mark sent") && buttons(r).includes("Mark signed"), kind);
  }
});

test("Texas deal: disclosure still required before sent or signed", () => {
  const r = row("purchase", true);
  assert.match(r.textContent, /Disclosure to seller needed/);
  assert.ok(buttons(r).includes("Record disclosure to seller"));
  const a = row("assignment", true);
  assert.match(a.textContent, /Disclosure to buyer needed/);
  const done = row("purchase", true, { disclosed_to_seller_at: "2026-11-30T00:00:00Z" });
  assert.match(done.textContent, /Disclosed to seller/);
  assert.ok(!buttons(done).some((b) => /Record disclosure/.test(b)));
});

test("the Texas notice paragraph only renders for Texas deals", () => {
  const i = html.indexOf("Texas law requires a written notice");
  assert.ok(i > 0);
  assert.match(html.slice(i - 120, i), /if \(dealTx\) dp\.append\(/);
  assert.doesNotMatch(html, /\|\| "TX"; showRule\(\)/, "the state picker must not default to Texas");
});
