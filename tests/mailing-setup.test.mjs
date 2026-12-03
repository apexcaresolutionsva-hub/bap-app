// Run with: node --test tests/*.test.mjs
// Account > Mailing setup (Dec 3 2026): members can change the return address any time, and the state is saved as its 2-letter code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => { const a = html.indexOf(from); assert.ok(a >= 0, from); const b = html.indexOf(to, a); assert.ok(b > a, to); return html.slice(a, b); };
const mailState = new Function(slice("const US_STATES = {", " };") + " };\n" + slice("function mailState(v) {", "const MAIL_PIECES") + "\nreturn mailState;")();

test("full state names and odd typing become the 2-letter code", () => {
  assert.equal(mailState("TEXAS"), "TX");
  assert.equal(mailState("texas"), "TX");
  assert.equal(mailState(" tx. "), "TX");
  assert.equal(mailState("New  York"), "NY");
  assert.equal(mailState("va"), "VA");
});
test("anything that isn't a state is refused", () => {
  assert.equal(mailState("ZZ"), "");
  assert.equal(mailState("Texass"), "");
  assert.equal(mailState(""), "");
});
test("Account has a Mailing setup panel that is drawn for signed-in members", () => {
  assert.match(html, /id="acctMailing"/);
  assert.match(slice("async function renderAccount() {", "async function alertsToggle("), /mailingPanel\(user\.id\)/);
  assert.match(slice("async function mailingPanel(", "/* ---------- Work this lead"), /return_line2/);
});
