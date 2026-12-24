// Dec 24, 2026: "See free leads in my county" on buybap.com. ?county=ST|Name is kept through sign-up (also on the new account, for
// people who confirm their email on another device) and BAP opens on that county's leads. A county search now always sends the
// county's map box, because without it a small county ran past the database's time limit ("Couldn't load leads").
// Run: node --test tests/county-link.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const rows = JSON.parse(readFileSync(new URL("../us-counties.json", import.meta.url), "utf8"));
const grab = (from, to) => { const a = html.indexOf(from); const b = html.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return html.slice(a, b); };
const SRC = grab("const COUNTY_DAYS", "async function sendAmb(user)");
function load({ search = "", stored = {} } = {}) {
  const store = { ...stored };
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const f = Function("localStorage", "location", "fetch", SRC + "\nreturn { parseCounty, pendingCounty, countyKey, findCounty, countyValues, countyBox };")(localStorage, { search }, () => {});
  return { ...f, store };
}

test("the list holds every US county and county equivalent once", () => {
  assert.equal(rows.length, 3143);
  assert.equal(new Set(rows.map((r) => r[0] + "|" + r[1])).size, 3143);
  for (const r of rows) assert.ok(r[2] > 17 && r[2] < 72 && r[4] >= 1, r.join());
});

test("a county link is kept through sign-up and only for 30 days", () => {
  const a = load({ search: "?utm_source=site&county=MI%7CWayne%20County" });
  assert.deepEqual(a.pendingCounty(), { st: "MI", name: "Wayne County" });
  assert.equal(load({ stored: { bapCounty: JSON.stringify({ st: "MI", name: "Wayne County", at: Date.now() - 31 * 864e5 }) } }).pendingCounty(), null);
  assert.equal(load().pendingCounty(), null);
});

test("junk in the link is ignored", () => {
  for (const v of ["", "MI", "MI|", "Michigan|Wayne", "MI|<b>x</b>", "MI|call 555 1234", "MI|" + "x".repeat(80)]) assert.equal(load().parseCounty(v), null, v);
  assert.deepEqual(load().parseCounty("nm|Doña Ana County"), { st: "NM", name: "Doña Ana County" });
  assert.deepEqual(load().parseCounty("MD|Prince George's County"), { st: "MD", name: "Prince George's County" });
});

test("confirming the email on another device still knows the county, once", () => {
  const user = { created_at: new Date().toISOString(), user_metadata: { bap_county: "TX|Dallas County" } };
  assert.deepEqual(load().pendingCounty(user), { st: "TX", name: "Dallas County" });
  assert.equal(load({ stored: { bapCountyDone: "1" } }).pendingCounty(user), null);
  assert.equal(load().pendingCounty({ ...user, created_at: "2026-01-01T00:00:00Z" }), null);
});

test("county records' many spellings find the right county, and a city is not its county", () => {
  const { findCounty: f, countyValues } = load();
  assert.equal(f(rows, "MI", "Wayne")[1], "Wayne County");
  assert.equal(f(rows, "TX", "Denton County")[1], "Denton County");
  assert.equal(f(rows, "VA", "Virginia Beach City")[1], "Virginia Beach city");
  assert.equal(f(rows, "VA", "Norfolk")[1], "Norfolk city");
  assert.equal(f(rows, "MD", "Baltimore city")[1], "Baltimore city");
  assert.equal(f(rows, "MD", "Baltimore")[1], "Baltimore County");
  assert.equal(f(rows, "LA", "Orleans")[1], "Orleans Parish");
  assert.equal(f(rows, "TX", "Nowhere"), null);
  assert.deepEqual(countyValues(rows, f(rows, "VA", "Virginia Beach"), ["VA|Virginia Beach", "VA|Virginia Beach City", "VA|Virginia Beach city", "VA|Norfolk"]).length, 3);
  assert.deepEqual(countyValues(rows, f(rows, "MO", "St. Louis city"), ["MO|St. Louis city", "MO|St. Louis City", "MO|St. Louis"]), ["MO|St. Louis city", "MO|St. Louis City"]);
});

test("a picked county always searches with its map box, and far-apart picks don't get a useless one", () => {
  const { countyBox } = load();
  const b = countyBox(rows, ["CT|New Haven"]);
  assert.ok(b.p_west < -72.9 && b.p_east > -72.9 && b.p_south < 41.4 && b.p_north > 41.4 && b.p_east - b.p_west < 3);
  assert.ok(countyBox(rows, ["TX|Dallas", "TX|Tarrant"]));
  assert.equal(countyBox(rows, ["TX|Dallas", "NY|Kings"]), null);
  assert.equal(countyBox(rows, ["TX|Nowhere"]), null);
  assert.match(html, /f\.counties\.length && countyRows \? countyBox\(countyRows, f\.counties\) \|\| \{\} : \{\}/);
  assert.match(html, /if \(f\.counties\.length\) await loadCountyRows\(\);\n  let \{ data, error \}/);
});

test("the sign-up saves the county on the new account, and a new member lands on it before anything else is asked", () => {
  assert.match(html, /bap_county: c\.st \+ "\|" \+ c\.name/);
  const a = html.indexOf("openCounty(cty); sendAttr(user); sendAmb(user); return;"), b = html.indexOf("if (myGoal === null && !pv) { askGoal();");
  assert.ok(a > 0 && a < b);
});

test("a free account that ran out of unlocks, and the demo, both have a way on", () => {
  assert.match(html, /acc\.reason === "monthly"\) box\.append\([^\n]*You get 10 more on the 1st[^\n]*\n[^\n]*See plans/);
  assert.match(html, /text: "Create a free account", onclick: leaveDemo/);
});

test("the lead list never depends on the map loading", () => {
  const f = html.slice(html.indexOf("function initMap()"), html.indexOf('$("listBtn").onclick = openList'));
  assert.match(f, /try \{ leadMap = new maplibregl\.Map/);
  assert.match(f, /catch \(e\) \{ leadMap = null;[^\n]*openList\(\)/);
  assert.match(f, /if \(!mapReady\) \{[^\n]*\$\("listBtn"\)\.disabled = false/);
});
