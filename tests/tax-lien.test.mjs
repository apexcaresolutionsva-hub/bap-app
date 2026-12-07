// Tax liens: their own lead type in the search filter, the map, county alerts and the lead page.
// Run: node --test tests/tax-lien.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function grabObject(start) {
  const i = html.indexOf(start);
  assert.ok(i >= 0, "missing in index.html: " + start);
  const j = html.indexOf("};", i);
  return Function("return " + html.slice(i + start.length, j + 1))();
}

test("tax lien is a filter type, with a map color", () => {
  assert.equal(grabObject("const KINDS = ").tax_lien, "Tax lien");
  assert.match(grabObject("const KIND_COLORS = ").tax_lien, /^#[0-9a-f]{6}$/);
  assert.match(html, /\.chip\.tax_lien \{/);
});

test("tax lien shows on the map legend and in county alerts", () => {
  assert.match(html, /for \(const k of \[[^\]]*"tax_lien"[^\]]*\]\)\s*\n\s*leg\.append/);
  assert.match(html, /const WATCH_KINDS = \[[^\]]*"tax_lien"/);
});

test("a lien's lead page says lien amount and lien sale date, and what a lien is", () => {
  assert.match(html, /tax_lien: "Lien amount"/);
  assert.match(html, /e\.kind === "tax_lien" \? "Lien sale date" : "Auction date"/);
  assert.match(html, /sells the unpaid tax, not the house/);
});
