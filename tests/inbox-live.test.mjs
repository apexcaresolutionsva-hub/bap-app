// Run with: node --test tests/*.test.mjs
// The inbox listens live (Supabase Realtime) for incoming texts and calls, and refreshes once per burst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function load() {
  const start = html.indexOf("var ibLive = null");
  const end = html.indexOf("async function loadInbox(");
  assert.ok(start >= 0 && end > start, "live inbox code not found");
  const src = html.slice(start, end);
  const calls = { badge: 0, inbox: 0, subscribed: 0, handler: null, filter: null };
  const chan = {
    on(type, filter, fn) { calls.filter = { type, ...filter }; calls.handler = fn; return chan; },
    subscribe() { calls.subscribed++; return chan; },
  };
  const sb = { channel: () => chan };
  let inboxHidden = false;
  const $ = (id) => ({ classList: { contains: () => id === "inbox" ? inboxHidden : false } });
  const timers = [];
  const env = {
    sb, $, ibBadge: () => calls.badge++, loadInbox: () => calls.inbox++,
    setInterval: () => 1, clearInterval: () => {},
    setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout: (i) => { if (i) timers[i - 1] = null; },
  };
  const f = new Function(...Object.keys(env), "var ibTimer = null;\n" + src + "\nreturn { ibStartPolling, ibStartLive };");
  const api = f(...Object.values(env));
  const flush = () => { const t = timers.splice(0); t.forEach((fn) => fn && fn()); };
  return { api, calls, flush, setHidden: (v) => { inboxHidden = v; } };
}

test("subscribes once to new activity rows", () => {
  const { api, calls } = load();
  api.ibStartPolling(); api.ibStartPolling();
  assert.equal(calls.subscribed, 1);
  assert.deepEqual(calls.filter, { type: "postgres_changes", event: "INSERT", schema: "public", table: "activities" });
});

test("an incoming text or call refreshes the badge and the open inbox", () => {
  const { api, calls, flush } = load();
  api.ibStartPolling(); const before = calls.badge;
  calls.handler({ new: { direction: "in", channel: "sms" } });
  calls.handler({ new: { direction: "in", channel: "call" } });
  flush();
  assert.equal(calls.badge - before, 1, "a burst refreshes once");
  assert.equal(calls.inbox, 1);
});

test("outgoing texts and notes are ignored", () => {
  const { api, calls, flush } = load();
  api.ibStartPolling(); const before = calls.badge;
  calls.handler({ new: { direction: "out", channel: "sms" } });
  calls.handler({ new: { direction: "in", channel: "note" } });
  calls.handler({});
  flush();
  assert.equal(calls.badge, before); assert.equal(calls.inbox, 0);
});

test("a hidden inbox only updates the badge", () => {
  const { api, calls, flush, setHidden } = load();
  api.ibStartPolling(); setHidden(true); const before = calls.badge;
  calls.handler({ new: { direction: "in", channel: "sms" } }); flush();
  assert.equal(calls.badge - before, 1); assert.equal(calls.inbox, 0);
});
