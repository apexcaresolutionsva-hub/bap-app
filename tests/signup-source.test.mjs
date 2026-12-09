// Where each sign-up came from (bap-scraper migration 139): the first visit's utm_ tags and referrer are kept, an outside
// site that sent the visitor to buybap.com first arrives as ?bref= and counts as the referrer, and the optional
// "How did you hear about BAP?" answer on the sign-up form is saved with the rest on the new account.
// Run: node --test tests/signup-source.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const grab = (from, to) => { const a = html.indexOf(from); const b = html.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return html.slice(a, b); };
const CAPTURE = grab("(function captureAttr() {", "\n// brand ambassador link");
const SIGNUP_ATTR = grab("function signupAttr() {", "\nconst notConfirmed");

function run({ search = "", referrer = "", hash = "", stored = {}, heard = "" } = {}) {
  const store = { ...stored };
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const location = { search, hash, pathname: "/" };
  const document = { referrer };
  const $ = (id) => (id === "heard" ? { value: heard } : null);
  const meta = Function("localStorage", "location", "document", "$", CAPTURE + "\n" + SIGNUP_ATTR + "\nreturn signupAttr();")(localStorage, location, document, $);
  return { store, attr: store.bapAttr ? JSON.parse(store.bapAttr) : null, meta };
}

test("the sign-up form asks how they heard about BAP, only when creating an account", () => {
  assert.match(html, /id="heardRow"[^>]*>.*How did you hear about BAP\?/);
  assert.match(html, /class="field hidden" id="heardRow"/);
  assert.match(html, /\$\("heardRow"\)\.classList\.toggle\("hidden", !signUp\)/);
  assert.match(html, /sb\.auth\.signUp\(\{[^\n]*data: signupAttr\(\)/);
});

test("a tagged post link keeps its utm tags, and the answer is added to them", () => {
  const r = run({ search: "?utm_source=tiktok&utm_medium=social&utm_campaign=guess_the_bid&utm_content=2026-12-10", referrer: "", heard: "tiktok" });
  assert.equal(r.attr.utm_source, "tiktok");
  assert.equal(r.attr.utm_campaign, "guess_the_bid");
  assert.equal(r.attr.utm_content, "2026-12-10");
  assert.equal(r.attr.heard, "tiktok");
  assert.deepEqual(r.meta.bap_attr, r.attr);
});

test("an outside site passed on by buybap.com counts as the referrer", () => {
  const r = run({ search: "?utm_source=site&utm_medium=nav&bref=l.instagram.com", referrer: "https://www.buybap.com/" });
  assert.equal(r.attr.ref, "https://l.instagram.com/");
  assert.equal(r.attr.utm_source, "site");
});

test("bref is cleaned and never replaces a real outside referrer", () => {
  assert.equal(run({ search: "?bref=evil.com/<script>", referrer: "https://www.google.com/" }).attr.ref, "https://www.google.com/");
  assert.match(run({ search: "?bref=evil.com/<script>", referrer: "" }).attr.ref, /^https:\/\/[a-z0-9.-]+\/$/);
});

test("a typed-in visit with only the answer still records the answer", () => {
  const r = run({ heard: "youtube" });
  assert.equal(r.attr.heard, "youtube");
  assert.ok(r.attr.at);
});

test("nothing is saved when there is no source and no answer, and an old 'already sent' mark is cleared", () => {
  const r = run({ stored: { bapAttrSent: "1" } });
  assert.equal(r.attr, null);
  assert.deepEqual(r.meta, {});
  assert.ok(!("bapAttrSent" in r.store));
});

test("first touch wins: a later visit doesn't overwrite the saved source", () => {
  const first = JSON.stringify({ utm_source: "youtube", ref: "", at: "2026-12-01T00:00:00Z", landing: "/" });
  const r = run({ search: "?utm_source=facebook", stored: { bapAttr: first } });
  assert.equal(r.attr.utm_source, "youtube");
});
