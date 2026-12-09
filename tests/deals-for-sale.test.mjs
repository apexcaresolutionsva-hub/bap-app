// Run with: node --test tests/*.test.mjs
// Deals for sale with thousands of public listings (Dec 2026, migration 087): the count and the state list come from
// market_deal_summary() so they're true totals, not just the 400 cards loaded; city-owned listings get their own badge.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => {
  const a = html.indexOf(from); assert.ok(a >= 0, from + " not found");
  const b = html.indexOf(to, a); assert.ok(b > a, to + " not found");
  return html.slice(a, b);
};
const mktCounts = new Function(slice("function mktCounts(", "\n}\n") + "\n}\nreturn mktCounts;")();

const SUM = [
  { state: "MO", source_kind: "land_bank", property_type: "land", n: 7427 },
  { state: "MO", source_kind: "land_bank", property_type: "home", n: 850 },
  { state: "TN", source_kind: "city_owned", property_type: "land", n: 104 },
  { state: "TX", source_kind: "tax_auction", property_type: "home", n: 21 },
  { state: "TX", source_kind: "county_owned", property_type: "home", n: "56" },
];

test("homes: every state with homes, and the true totals", () => {
  const c = mktCounts(SUM, "home", "");
  assert.deepEqual(c.states, [["MO", 850], ["TX", 77]]);
  assert.equal(c.sale, 906);
  assert.equal(c.auc, 21);
});

test("a picked state counts only that state, but the list still offers every state", () => {
  const c = mktCounts(SUM, "", "TN");
  assert.deepEqual(c.states.map((s) => s[0]), ["MO", "TN", "TX"]);
  assert.equal(c.sale, 104);
  assert.equal(c.auc, 0);
});

test("no summary rows means nothing counted", () => {
  assert.deepEqual(mktCounts(null, "home", ""), { states: [], sale: 0, auc: 0 });
});

test("city-owned listings have a badge and a How to buy link", () => {
  assert.match(html, /city_owned: "City owned"/);
  assert.match(html, /d\.source_kind === "land_bank" \|\| d\.source_kind === "city_owned" \? "How to buy"/);
});

test("the page asks for the summary and says when it shows only the newest cards", () => {
  const load = slice("async function loadMarket() {", "\n}\n");
  assert.match(load, /sb\.rpc\("market_deal_summary"\)/);
  assert.match(load, /showing the newest/);
  assert.match(load, /\.limit\(MKT_LIMIT\)/);
});

// Bank-owned homes (Dec 2026): HUD's FHA foreclosures come in nationwide as source_kind bank_owned,
// and a Source filter narrows the list and the counts to one kind of seller.
const mktCountsK = new Function(slice("const MKT_KINDS", "\n}\n") + "\n}\nreturn mktCounts;")();
const SUM2 = [...SUM, { state: "AL", source_kind: "bank_owned", property_type: "home", n: 44 }, { state: "TX", source_kind: "bank_owned", property_type: "home", n: 57 }];

test("Source filter: bank-owned counts only HUD homes, and lists only their states", () => {
  const c = mktCountsK(SUM2, "home", "", "bank_owned");
  assert.deepEqual(c.states, [["AL", 44], ["TX", 57]]);
  assert.equal(c.sale, 101);
  assert.equal(c.auc, 0);
});

test("Source filter: city and county owned groups both", () => {
  const c = mktCountsK(SUM2, "", "", "gov");
  assert.equal(c.sale, 160);
});

test("bank-owned has its own label and its own link text", () => {
  assert.match(html, /bank_owned: "Bank-owned \(HUD\)"/);
  assert.match(html, /d\.source_kind === "bank_owned" \? "Price and bids"/);
  assert.match(html, /<select id="mKind">/);
});

test("bank-owned view points to the sites BAP can't copy from", () => {
  for (const u of ["homepath.fanniemae.com", "homesteps.com", "auction.com", "xome.com", "hubzu.com"]) assert.ok(html.includes("https://" + (u.includes(".") && !u.startsWith("homepath") ? "www." : "") + u + "/"), u);
  assert.match(html, /\$\("mBankSites"\)\.classList\.toggle\("hidden", \$\("mKind"\)\.value !== "bank_owned"\)/);
});
