// Run with: node --test tests/*.test.mjs
// Add by address (Dec 14 2026): a home that isn't on BAP's lists (an auction listing, a tip) can be looked up by its
// address and added to the pipeline with where it was found. Guards the wiring and how the record reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
function grab(name) {
  const start = html.indexOf("function " + name + "(");
  assert.ok(start >= 0, name + "() not found");
  return html.slice(start, html.indexOf("\n}\n", start) + 2);
}
const money = (v) => v == null || v === "" || !isFinite(Number(v)) ? "" : (Number(v) < 0 ? "-$" : "$") + Math.abs(Math.round(Number(v))).toLocaleString("en-US");

test("the add form starts with Add by address, and the Leads map links to it", () => {
  assert.match(grab("addPropertyForm"), /addByAddress\(box\)/);
  assert.match(html, /id="addrBtn"[^>]*>Add by address</);
  assert.match(html, /\$\("addrBtn"\)\.onclick = \(\) => \{ setView\("pipe"\); \$\("pAddBtn"\)\.click\(\)/);
});

test("looking up is free and separate from adding; adding sends where it was found", () => {
  const box = grab("addByAddress"), res = grab("addrResult");
  assert.match(box, /task: "lookup"/);
  assert.doesNotMatch(box, /task: "add"/);
  assert.match(res, /task: "add", q: text, source: where\.value\.trim\(\) \|\| null/);
  assert.match(res, /on_your_pipeline/, "a home already on the pipeline opens instead of adding again");
});

test("practice mode never runs a real lookup", () => {
  assert.match(html, /"address-lookup": \(\) => \(\{ data: \{ practice: true \}, error: null \}\)/);
});

test("record fields read plainly", () => {
  const src = html.slice(html.indexOf("const ADDR_LABELS"), html.indexOf("function addByAddress("));
  const addrFieldText = new Function("money", src + "\nreturn addrFieldText;")(money);
  assert.equal(addrFieldText("value", { value: 116200 }, {}), "$116,200");
  assert.equal(addrFieldText("sale_price", { value: 1 }, {}), "$1 (nominal, not a market sale)");
  assert.equal(addrFieldText("lot_sqft", { value: 31363 }, {}), "31,363 sq ft (0.72 acres)");
  assert.equal(addrFieldText("mail", { value: "42 E MILL CREEK RD" }, { mail_city: { value: "EASTAMPTON, NJ" }, mail_zip: { value: "08060" } }),
    "42 E MILL CREEK RD, EASTAMPTON, NJ, 08060");
});
