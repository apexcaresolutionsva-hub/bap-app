// Dec 9 2026: HUD homes and land bank listings show in the Leads tab as their own lead types.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const grab = (name) => {
  const m = html.match(new RegExp("const " + name + " = (\\{[\\s\\S]*?\\});"));
  assert.ok(m, name + " not found");
  return Function("return " + m[1])();
};

test("Bank-owned sits right after the foreclosure types, and land bank has its own type", () => {
  const keys = Object.keys(grab("KINDS"));
  assert.equal(keys[keys.indexOf("foreclosure_sale") + 1], "bank_owned");
  assert.ok(keys.includes("land_bank"));
  assert.match(grab("KINDS").bank_owned, /HUD/);
  assert.match(grab("KINDS").land_bank, /Land bank/);
});

test("both types get a map color and a chip style", () => {
  const colors = grab("KIND_COLORS");
  assert.ok(colors.bank_owned && colors.land_bank);
  assert.match(html, /\.chip\.bank_owned \{/);
  assert.match(html, /\.chip\.land_bank \{/);
});

test("the lead detail shows an asking price and a link to the listing for these types", () => {
  assert.match(html, /bank_owned: "Asking price", land_bank: "Asking price"/);
  assert.match(html, /"Open HUD Home Store"/);
  assert.match(html, /"Open the land bank's site"/);
  // the county-notice link is kept for every other type
  assert.match(html, /else if \(e\.doc_url\) ev\.append\([^]*?"Open the county notice"/);
});
