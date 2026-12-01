// Run with: node --test tests/*.test.mjs
// A wholesaler's Deals for sale listing opened in BAP was added as "Driving for dollars" with no asking price, ARV
// or contact, and the "no county lists" note offered "free" nationwide leads over the member's own house.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const money = (v) => v == null || v === "" || !isFinite(Number(v)) ? "" : (Number(v) < 0 ? "-$" : "$") + Math.abs(Math.round(Number(v))).toLocaleString("en-US");
function grab(name) {
  const start = html.indexOf("function " + name + "(");
  assert.ok(start >= 0, name + "() not found");
  return html.slice(start, html.indexOf("\n}\n", start) + 2);
}
const fn = (name) => new Function("money", grab(name) + "\nreturn " + name + ";")(money);
const AGAWAM = { id: "d1", source_kind: "wholesaler", source_name: "GSC Properties LLC", price: 219000, arv: 315000 };
const a = { street: "15 Agawam Ln", city: "Altamont", zip: "12009", county: "Albany", lat: 42.7, lng: -74.03, exact: true };

test("adding from a wholesaler's listing sends the listing, not Driving for dollars", () => {
  const p = fn("addPayload")(a, "NY", AGAWAM);
  assert.equal(p.market_deal_id, "d1");
  assert.equal(p.note, undefined);
  assert.equal(fn("addPayload")(a, "NY").note, "Driving for dollars");
});

test("Deals for sale passes only a wholesaler's listing to the address card", () => {
  assert.match(html, /showAddressCard\(where, null, d\.source_kind === "wholesaler" \? d : null\)/);
  assert.match(html, /addPayload\(a, st, deal\)/);
});

test("the listing line names the wholesaler, the asking price and their ARV", () => {
  assert.equal(fn("listingLine")(AGAWAM), "Wholesaler listing: GSC Properties LLC · asking $219,000 · their ARV $315,000");
  assert.equal(fn("listingLine")(null), "");
});

test("the analysis shows the wholesaler's ARV next to BAP's value", () => {
  const rows = fn("wholesaleRows")({ seller: "GSC Properties LLC", asking: 219000, wholesaler_arv: 315000, bap_value: 262000,
    bap_value_basis: "4 recorded sales", arv_gap: 53000 });
  assert.deepEqual(rows, [["Wholesaler's price", "$219,000 from GSC Properties LLC"],
    ["ARV check", "They say $315,000 ($53,000 higher than BAP's). BAP's value $262,000 (4 recorded sales)"]]);
  assert.deepEqual(fn("wholesaleRows")(null), []);
  assert.match(html, /r\.wholesale \? "Ask the wholesaler" : "Ask the owner"/);
});

test("the no-coverage note says plainly what is free and what is paid", () => {
  assert.doesNotMatch(html, /nationwide leads here \(free\)|Check how many \(free\)/);
  assert.match(html, /text: "Count them first"/);
  assert.match(html, /"Count nationwide leads here"/);
  assert.match(html, /Counting them here costs you nothing, and nothing is added\. Each home you then add uses one nationwide lead from your plan, then credits\./);
  assert.match(html, /!emptyNoteClosed && !mapCardOpen/);
});
