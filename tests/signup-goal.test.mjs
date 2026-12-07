// After sign-up, BAP asks once what the person wants to do (wholesale, buy, agent listings, contractor jobs, lend, sell my house,
// just look). The answer only picks the first screen, the tab order and the starting lead types: every tab and plan stays the same.
// Run: node --test tests/signup-goal.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const src = html.slice(html.indexOf("const GOALS = {"), html.indexOf("const startView"));
const { GOALS, VIEW_BTN, tabOrder, CASH_OFFER_URL } = Function(src + "return { GOALS, VIEW_BTN, tabOrder, CASH_OFFER_URL };")();
const kindsSrc = html.slice(html.indexOf("const KINDS = {"), html.indexOf("const FLAGS"));
const KINDS = Function(kindsSrc + "return KINDS;")();

test("the question asks what people want to do, with a homeowner way out and a skip", () => {
  assert.deepEqual(Object.keys(GOALS), ["wholesale", "buy", "list", "jobs", "lend", "sell", "look"]);
  assert.match(html, /What do you want to do in BAP\?/);
  assert.equal(CASH_OFFER_URL, "https://www.buybap.com/cash-offer/");
});

test("every goal starts on a real tab, puts four real tabs up front, and only names real lead types", () => {
  for (const [k, g] of Object.entries(GOALS)) {
    assert.ok(VIEW_BTN[g.start], k + " start");
    assert.ok(html.includes('id="' + VIEW_BTN[g.start] + '"'), k + " start button");
    if (g.tabs) { assert.equal(g.tabs.length, 4, k); for (const t of g.tabs) assert.ok(VIEW_BTN[t], k + " tab " + t); assert.ok(g.tabs.includes(g.start), k + " starts on a front tab"); }
    for (const kind of g.kinds || []) assert.ok(KINDS[kind], k + " kind " + kind);
  }
});

test("no tab is ever dropped: front tabs plus the rest are always all twelve, in the usual order with no answer", () => {
  const all = Object.keys(VIEW_BTN);
  for (const g of [undefined, null, ...Object.keys(GOALS)]) {
    const { primary, rest } = tabOrder(g);
    assert.deepEqual([...primary, ...rest].sort(), [...all].sort(), String(g));
  }
  const { primary, rest } = tabOrder(null);
  assert.deepEqual([...primary, ...rest], all);                     // same order as before for anyone who hasn't answered
  assert.deepEqual(tabOrder("wholesale").primary, ["leads", "pipe", "inbox", "buy"]);
  assert.ok(tabOrder("buy").rest.includes("acct"));                // Account always reachable under More
});

test("sign-in asks once, only for real accounts with no answer, and Account can change it", () => {
  assert.match(html, /myGoal = PRACTICE \|\| user\.is_anonymous \? undefined : await loadGoal\(\);/);
  assert.match(html, /if \(myGoal === null && !pv\) \{ askGoal\(\);/);
  // brand-new members still get the tour offer, after they answer (tourOffer waits while the question is showing)
  assert.match(html, /askGoal\(\); setTimeout\(\(\) => tourOffer\(user\), 1500\);/);
  assert.match(html, /function showAuth\(\) \{ showLinkErr\(\); \$\("goalAsk"\)\.classList\.add\("hidden"\);/);
  assert.match(html, /setView\(pv \|\| \(fresh\(last\) \? last\.v : startView\(myGoal\)\), true\);/);
  assert.match(html, /sb\.rpc\("set_my_goal", \{ p_goal: goal \}\)/);
  assert.match(html, /async function renderAccount\(\) \{\n  renderGoalPanel\(\);/);
  assert.match(html, /id="acctGoal"/);
  assert.match(html, /Selling your own house\? <a href="https:\/\/www\.buybap\.com\/cash-offer\/">Get a cash offer instead<\/a>/);
});
