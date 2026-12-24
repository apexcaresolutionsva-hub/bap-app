// Dec 24, 2026: new members are asked one optional question, "What made you look for this?", after they close their first lead or
// a minute in. It never blocks a screen, Skip ends it for good, and the answer is saved on their account as bap_why.
// Run: node --test tests/why-question.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const a = html.indexOf("const WHY_FROM"), b = html.indexOf("/* ---------- open on one county's leads", a);
const SRC = html.slice(a, b);
const watch = (user, { PRACTICE = false, DEMO = false, store = {} } = {}) => Function("PRACTICE", "DEMO", "localStorage", "setTimeout", "clearTimeout", "$", "user",
  SRC + "\nwhyWatch(user); return !!whyUser;")(PRACTICE, DEMO, { getItem: (k) => store[k] ?? null }, () => 1, () => {}, () => null, user);
const now = new Date().toISOString(), fresh = Date.now() > Date.parse("2026-12-24T03:30:00Z");

test("only a real new member who hasn't answered or skipped is asked", { skip: !fresh }, () => {
  assert.equal(watch({ created_at: now }), true);
  assert.equal(watch({ created_at: now, is_anonymous: true }), false);
  assert.equal(watch({ created_at: now }, { DEMO: true }), false);
  assert.equal(watch({ created_at: now }, { PRACTICE: true }), false);
  assert.equal(watch({ created_at: now, user_metadata: { bap_why: "x" } }), false);
  assert.equal(watch({ created_at: now }, { store: { bapWhyDone: "1" } }), false);
});

test("people who joined before the question, or long ago, are never asked", () => {
  assert.equal(watch({ created_at: "2026-12-20T00:00:00Z" }), false);
  assert.equal(watch({}), false);
});

test("it waits while anything else is open, can be skipped, and saves on the account", () => {
  assert.match(SRC, /What made you look for this\?/);
  assert.match(SRC, /if \(busy\) \{ whyTimer = setTimeout\(askWhy, 15000\); return; \}/);
  assert.match(SRC, /text: "Skip", onclick: whyDone/);
  assert.match(SRC, /sb\.auth\.updateUser\(\{ data: \{ bap_why: /);
  assert.doesNotMatch(SRC, /aria-modal": "true"/);
});
