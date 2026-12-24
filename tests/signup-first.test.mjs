// Dec 24, 2026: new visitors open on "Create your free account" (it used to open on sign-in, with sign-up behind a small link).
// Members on this device, #signin links, a return from Stripe and email links that didn't work still open on sign-in, and a
// member who types their login on the create screen is signed in instead of being told to wait for an email that never comes.
// Run: node --test tests/signup-first.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const grab = (from, to) => { const a = html.indexOf(from); const b = html.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return html.slice(a, b); };
const START = grab("function startOnSignUp() {", "\nfunction rememberMember()");
const startOn = ({ hash = "", stored = {}, authLinkErr = null, blocked = false } = {}) =>
  Function("localStorage", "location", "authLinkErr", START + "\nreturn startOnSignUp();")(
    { getItem: (k) => { if (blocked) throw new Error("blocked"); return k in stored ? stored[k] : null; } }, { hash }, authLinkErr);

test("a new visitor opens on create account, also from a post, invite or install link and with storage blocked", () => {
  assert.equal(startOn(), true);
  assert.equal(startOn({ stored: { bapAttr: "{}", bapJoinTeam: "abc", bapLastView: "{}" } }), true);   // the demo also leaves bapLastView
  assert.equal(startOn({ blocked: true }), true);
});

test("members, #signin links, Stripe returns and dead email links open on sign-in", () => {
  assert.equal(startOn({ stored: { bapMember: "1" } }), false);
  assert.equal(startOn({ stored: { bapAttrSent: "1" } }), false);
  assert.equal(startOn({ hash: "#signin" }), false);
  assert.equal(startOn({ hash: "#billing" }), false);
  assert.equal(startOn({ authLinkErr: { code: "otp_expired", desc: "" } }), false);
});

test("the screen says what was agreed, both ways", () => {
  assert.match(html, /signUp \? "Create your free account" : "Sign in to your leads"/);
  assert.match(html, /signUp \? "Already have one\? Sign in" : "Create an account instead"/);
  assert.match(html, /\$\("authSwap"\)\.onclick = \(\) => setAuthMode\(!signUp\);/);
});

test("only real accounts mark a device as a member's, never a demo visitor", () => {
  assert.match(html, /if \(session && !session\.user\.is_anonymous\) rememberMember\(\);/);
});

test("the screen is chosen only when it opens, so nobody is switched while typing", () => {
  assert.match(html, /if \(!session && \$\("auth"\)\.classList\.contains\("hidden"\)\) setAuthMode\(startOnSignUp\(\)\);/);
});

test("creating an account with a member's email is spotted; a new or unconfirmed one is not", () => {
  const alreadyMember = Function(grab("const alreadyMember", "\nconst notConfirmed") + "\nreturn alreadyMember;")();
  assert.equal(alreadyMember({ error: null, data: { session: null, user: { identities: [] } } }), true);
  assert.equal(alreadyMember({ error: { code: "user_already_exists", message: "User already registered" }, data: {} }), true);
  assert.equal(alreadyMember({ error: null, data: { session: null, user: { identities: [{ id: "1" }] } } }), false);
  assert.equal(alreadyMember({ error: null, data: { session: null, user: {} } }), false);
  assert.equal(alreadyMember({ error: { code: "weak_password", message: "Password too short" }, data: {} }), false);
  const submit = grab('$("authForm").onsubmit', "\n};");
  assert.match(submit, /if \(signUp && alreadyMember\(res\)\) \{[^\n]*\n\s*res = await sb\.auth\.signInWithPassword/);
});

test("a leftover demo visit doesn't count as an account, and a county or Sign in link ends the demo", () => {
  const gate = html.indexOf("if (session && session.user.is_anonymous && !DEMO && !PRACTICE) session = null;");
  assert.ok(gate > 0 && gate < html.indexOf("session ? showApp(session.user) : showAuth();"));
  const run = (hash, search, store) => { Function("sessionStorage", "location", "URLSearchParams", html.match(/try \{ if \(sessionStorage\.getItem\("bapDemo"\) === "1" && location\.hash !== "#demo".*\n/)[0])(
    { getItem: (k) => store[k] ?? null, removeItem: (k) => { delete store[k]; } }, { hash, search }, URLSearchParams); return store; };
  assert.deepEqual(run("", "?county=MI%7CWayne", { bapDemo: "1", bapPractice: "1" }), {});
  assert.deepEqual(run("#signin", "", { bapDemo: "1", bapPractice: "1" }), {});
  assert.deepEqual(run("", "", { bapDemo: "1", bapPractice: "1" }), { bapDemo: "1", bapPractice: "1" });
  assert.deepEqual(run("#demo", "?county=MI%7CWayne", { bapDemo: "1" }), { bapDemo: "1" });
  assert.deepEqual(run("", "?county=MI%7CWayne", { bapPractice: "1" }), { bapPractice: "1" });
});
