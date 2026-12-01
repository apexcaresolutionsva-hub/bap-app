// Run with: node --test tests/*.test.mjs
// Guards the bug where the property panel's jump buttons (AI analysis, Value & comps, Offer, Mail owner)
// did nothing: el() wrote onclick functions with setAttribute, which turns them into dead text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// pull the real el() helper out of index.html so the test checks the shipped code
function loadEl() {
  const start = html.indexOf("const el = (tag, attrs = {}, ...kids) => {");
  assert.ok(start >= 0, "el() helper not found in index.html");
  const end = html.indexOf("\n};", start) + 3;
  const src = html.slice(start, end);
  class FakeNode {
    constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    append(...k) { this.children.push(...k); }
  }
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  return new Function("document", src + "\nreturn el;")(document);
}

test("el() attaches function attributes as real event handlers", () => {
  const el = loadEl();
  let clicked = 0;
  const b = el("button", { class: "ghost small", type: "button", text: "Offer", onclick: () => { clicked++; } });
  assert.equal(typeof b.onclick, "function", "onclick should be a real handler");
  assert.equal(b.attrs.onclick, undefined, "onclick must not be written as an attribute");
  b.onclick();
  assert.equal(clicked, 1);
  assert.equal(b.className, "ghost small");
  assert.equal(b.textContent, "Offer");
  assert.equal(b.attrs.type, "button");
});

test("el() still writes plain values as attributes", () => {
  const el = loadEl();
  const a = el("a", { href: "https://example.com", target: "_blank", "aria-label": "x" });
  assert.deepEqual(a.attrs, { href: "https://example.com", target: "_blank", "aria-label": "x" });
});

test("every jump button in the property panel points at a section heading that exists", () => {
  const m = /jump\.append\(([^;]+)\);/.exec(html);
  assert.ok(m, "jump bar not found");
  const pairs = [...m[1].matchAll(/goTo\("([^"]+)", "([^"]+)"\)/g)].map((x) => [x[1], x[2]]);
  assert.deepEqual(pairs.map((p) => p[0]), ["AI analysis", "Value & comps", "Offer", "Mail owner"]);
  for (const [label, heading] of pairs) {
    const re = new RegExp('el\\("h3", \\{ text: "' + heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    assert.ok(re.test(html), label + " jumps to a heading starting \"" + heading + "\" that the panel never draws");
  }
});
