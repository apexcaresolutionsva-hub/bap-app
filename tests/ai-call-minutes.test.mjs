// Run with: node --test tests/*.test.mjs
// AI seller call minutes (bap-scraper migration 091): the AI calling screen shows the plan's included minutes, what's
// left and the credit balance, and its buttons really open the credit checkout or the plans. The shipped functions
// are pulled out of index.html and run against a small fake DOM, and the buttons are pressed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const grab = (from, to) => { const a = html.indexOf(from); const b = html.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return html.slice(a, b); };

class Node {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.textContent = ""; this.className = ""; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...k) { this.children.push(...k); }
  get firstChild() { return this.children[0] || null; }
  remove() {}
}
const text = (n) => n.nodeType === 3 ? n.text : (n.textContent || "") + n.children.map(text).join("");
const all = (n, pred, out = []) => { if (n.nodeType === 1) { if (pred(n)) out.push(n); n.children.forEach((c) => all(c, pred, out)); } return out; };

function load() {
  const calls = { checkout: [], rpc: [], view: [], scrolled: 0 };
  const document = { createElement: (t) => new Node(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const src = grab("const el = (tag, attrs = {}, ...kids) => {", "\nconst money") + "\n" +
    grab("const CREDIT_PACKS", "\nasync function billingGo") + "\n" +
    grab("// AI call minutes:", "async function aiCallingPanel() {") +
    "\nreturn { aiMinutesBox, aiBuyRow, CREDIT_PACKS };";
  const sb = { rpc: async (n) => { calls.rpc.push(n); return { data: null }; } };
  const billingGo = async (fn, body, msg) => { calls.checkout.push([fn, body]); msg.textContent = "Opening secure checkout…"; };
  const setView = (v) => calls.view.push(v);
  const $ = (id) => (id === "billPanel" ? { scrollIntoView: () => { calls.scrolled++; } } : null);
  const setTimeout = (f) => f();
  const api = new Function("document", "sb", "billingGo", "setView", "$", "setTimeout", src)(document, sb, billingGo, setView, $, setTimeout);
  return { ...api, calls };
}

test("Team plan: shows minutes left of the plan's minutes, the price after and the balance", () => {
  const { aiMinutesBox } = load();
  const box = aiMinutesBox({ plan_name: "Team", included_total: 100, included_left: 96, balance: 5, price_per_minute: 0.3 });
  const t = text(box);
  assert.match(t, /96 of 100 AI minutes left this month on your Team plan\./);
  assert.match(t, /After those, calls are \$0\.30 a minute from your credits\. Credit balance: \$5\.00\./);
  assert.doesNotMatch(t, /Add credits to start/);
});

test("Starter with no credits: says the price, which plans include minutes, and asks for credits", () => {
  const { aiMinutesBox } = load();
  const t = text(aiMinutesBox({ plan_name: "Starter", included_total: 0, included_left: 0, balance: 0, price_per_minute: 0.3 }));
  assert.match(t, /AI calls are \$0\.30 a minute from your credits\. Credit balance: \$0\.00\./);
  assert.match(t, /Pro includes 30 minutes a month, Team 100 and Scale 200\./);
  assert.match(t, /Add credits to start AI calls/);
});

test("an exempt account sees no charges and no buy buttons", () => {
  const { aiMinutesBox } = load();
  const box = aiMinutesBox({ billing_exempt: true, included_total: 0, balance: 0, price_per_minute: 0 });
  assert.match(text(box), /aren't charged/);
  assert.equal(all(box, (n) => n.tag === "button").length, 0);
});

test("each Buy credits button opens the Stripe credit checkout for its pack", async () => {
  const { aiMinutesBox, CREDIT_PACKS, calls } = load();
  const box = aiMinutesBox({ plan_name: "Starter", included_total: 0, included_left: 0, balance: 0, price_per_minute: 0.3 });
  const buys = all(box, (n) => n.attrs["data-ai-pack"]);
  assert.deepEqual(buys.map((b) => Number(b.attrs["data-ai-pack"])), CREDIT_PACKS);
  for (const b of buys) await b.onclick();
  assert.deepEqual(calls.checkout, CREDIT_PACKS.map((d) => ["stripe-checkout", { kind: "credits", pack: d }]));
  assert.equal(calls.rpc.filter((n) => n === "ensure_org").length, CREDIT_PACKS.length);
  assert.ok(buys.every((b) => b.disabled === false), "buttons come back after checkout opens or fails");
  assert.match(text(box), /Opening secure checkout/);
});

test("See plans with minutes opens Account and scrolls to the plans", () => {
  const { aiBuyRow, calls } = load();
  const row = aiBuyRow(new Node("span"));
  const p = all(row, (n) => n.attrs["data-ai-plans"])[0];
  p.onclick();
  assert.deepEqual(calls.view, ["acct"]);
  assert.equal(calls.scrolled, 1);
});

test("the call row offers credits when the server says credits are short, before and after pressing Call", () => {
  const f = grab("function aiCallRow(", "function aiOptInForm(");
  assert.match(f, /if \(ck\.needs_credits\) buy\.append\(aiBuyRow\(msg\)\);/);
  assert.match(f, /if \(!d\.ok && d\.needs_credits && !buy\.firstChild\) buy\.append\(aiBuyRow\(msg\)\);/);
  assert.match(f, /if \(st\.opted_in\) box\.append\(buy\);/);
  assert.match(html, /host\.append\(aiMinutesBox\(st\)\);/);
});

test("plan cards list each plan's AI call minutes once the plans carry them", () => {
  const f = grab("for (const p of plans) {", "const card = el(");
  assert.match(f, /if \(p\.ai_call_minutes != null\) lines\.push\(Number\(p\.ai_call_minutes\) \? "AI seller calls: " \+ n\(p\.ai_call_minutes\) \+ " minutes a month included/);
  assert.match(f, /"AI seller calls to sellers who opted in, pay per minute from credits"/);
});
