// A home with several distress signals at once (score v3 "stacked") shows a "signals stacked" chip in the lead list, so the
// reason it ranks higher is visible (Gojiberry review, Dec 7 2026).
// Run: node --test tests/stacked-signals.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
function grabFunction(name) {
  const i = html.indexOf("function " + name + "(");
  assert.ok(i >= 0, "missing in index.html: function " + name);
  return html.slice(i, html.indexOf("\n}\n", i) + 2);
}
const el = (tag, a) => ({ tag, ...a });
const stackChip = Function("el", grabFunction("stackChip") + "return stackChip;")(el);

test("two or three stacked signal families get a chip", () => {
  assert.equal(stackChip({ stacked: 2 }).text, "2 signals stacked");
  assert.equal(stackChip({ stacked: 3 }).text, "3+ signals stacked");
  assert.equal(stackChip({ stacked: 5 }).text, "3+ signals stacked");
  assert.equal(stackChip({ stacked: 2 }).class, "chip stacked");
});

test("one signal, older scores, masked rows and junk show no chip", () => {
  for (const f of [null, undefined, {}, { stacked: 1 }, { stacked: 0 }, { stacked: "x" }, { v: 2 }]) assert.equal(stackChip(f), null);
  assert.equal(stackChip({ stacked: "2" }).text, "2 signals stacked");
});

test("the lead list puts the chip first", () => {
  assert.match(html, /const stk = stackChip\(r\.score_factors\); if \(stk\) chips\.append\(stk\);\n\s*for \(const k of r\.kinds/);
  assert.match(html, /\.chip\.stacked \{/);
});
