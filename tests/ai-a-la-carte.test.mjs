// Run with: node --test tests/*.test.mjs
// Guards the a la carte AI analysis: "Run AI analysis" runs the analysis alone (no skip trace, no valuation, and it tells
// the server lookups:false so no paid lookup runs); "Work this lead" runs every step. Also guards the Dec 1 report that
// "Work this lead again isn't working": the buttons must work before the panel's data loads, and a failed run must show
// a visible error instead of faint grey text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => {
  const a = html.indexOf(from); assert.ok(a >= 0, from + " not found in index.html");
  const b = html.indexOf(to, a); assert.ok(b > a, to + " not found in index.html");
  return html.slice(a, b);
};
const EL = slice("const el = (tag, attrs = {}, ...kids) => {", "\nconst money");
const AI = slice("let aiFlash = \"\";", "// BAP deal calculator");
const WS = slice("function wholesaleOf(L) {", "\n// a Dallas");

class FakeNode {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.style = {}; this.disabled = false; this.className = ""; this._text = ""; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...k) { this.children.push(...k); }
  get textContent() { return this._text + this.children.map((c) => c.textContent ?? c.text ?? "").join(""); }
  set textContent(v) { this._text = String(v); this.children = []; }
  all() { return [this, ...this.children.flatMap((c) => (c.all ? c.all() : []))]; }
}

function load({ prices = { ai_analysis: 0, valuation: 0.5, skiptrace: 0.25 }, traced = false, avmAt = null, last = [],
  invoke = () => ({ data: { result: { headline: "h", verdict: "v" }, at: "2026-12-01" } }), confirmAnswer = true, hold = null } = {}) {
  const calls = [], confirms = [], redraws = [];
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const gate = (v) => (hold ? hold.then(() => v) : Promise.resolve(v));
  const sb = {
    functions: { invoke: async (name, opts) => { calls.push({ name, body: opts.body }); return invoke(name, opts.body); } },
    rpc: (name) => gate({ data: name === "property_valuation" ? (avmAt ? { at: avmAt } : null) : (traced ? { traced_at: "2026-11-30" } : {}) }),
    from: () => ({ select: () => ({ eq: () => ({ order: () => ({ limit: () => gate({ data: last }) }) }) }) }),
  };
  const servicePrices = () => gate(Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, { my_price: v }])));
  const deps = { document, sb, servicePrices, renderAnalysis: () => {}, renderPipePanel: () => redraws.push("pipe"),
    renderDealPanel: () => redraws.push("deal"), confirm: (t) => { confirms.push(t); return confirmAnswer; } };
  const mod = new Function(...Object.keys(deps), EL + "\n" + WS + "\n" + AI + "\nreturn { renderAiSection, aiRunSteps };")(...Object.values(deps));
  return { ...mod, calls, confirms, redraws };
}
const buttons = (dp) => dp.all().filter((n) => n.tag === "button");
const byText = (dp, re) => buttons(dp).find((b) => re.test(b.textContent));
const flush = () => new Promise((r) => setTimeout(r, 0));

test("aiRunSteps: Run AI analysis is the analysis alone; Work this lead adds value and skip trace", () => {
  const { aiRunSteps } = load();
  const ctx = { propertyId: "p1", prices: {}, traced: false, freshValue: false };
  assert.deepEqual(aiRunSteps("ai", ctx).map((s) => s.key), ["ai"]);
  assert.deepEqual(aiRunSteps("ai", ctx)[0].body, { lookups: false });
  assert.deepEqual(aiRunSteps("all", ctx).map((s) => s.key), ["valuation", "skiptrace", "ai"]);
  assert.deepEqual(aiRunSteps("all", ctx).at(-1).body, { lookups: true });
});

test("Run AI analysis calls only ai-analysis, with lookups off, and doesn't ask when it's free", async () => {
  const m = load();
  const dp = new FakeNode("div");
  await m.renderAiSection("lead1", dp, "p1", null);
  await byText(dp, /^Run AI analysis/).onclick(); await flush();
  assert.deepEqual(m.calls, [{ name: "ai-analysis", body: { lead_id: "lead1", lookups: false } }]);
  assert.equal(m.confirms.length, 0);
});

test("Work this lead runs value, skip trace, then the analysis with lookups on", async () => {
  const m = load();
  const dp = new FakeNode("div");
  await m.renderAiSection("lead1", dp, "p1", new FakeNode("div"));
  await byText(dp, /^Research this lead/).onclick(); await flush();
  assert.deepEqual(m.calls.map((c) => c.name), ["valuation", "skiptrace", "ai-analysis"]);
  assert.deepEqual(m.calls[2].body, { lead_id: "lead1", lookups: true });
  assert.equal(m.confirms.length, 1);
  assert.match(m.confirms[0], /Owner phones/);
});

test("a paid analysis asks first, says no skip trace, and No runs nothing", async () => {
  const m = load({ prices: { ai_analysis: 1 }, confirmAnswer: false });
  const dp = new FakeNode("div");
  await m.renderAiSection("lead1", dp, "p1", null);
  await byText(dp, /^Run AI analysis/).onclick(); await flush();
  assert.match(m.confirms[0], /\$1\.00/);
  assert.match(m.confirms[0], /No skip trace and no paid lookups/);
  assert.equal(m.calls.length, 0);
});

test("with an earlier analysis the button reads Run AI analysis again, and it works", async () => {
  const m = load({ last: [{ result: { headline: "old", verdict: "v" }, created_at: "2026-11-30" }] });
  const dp = new FakeNode("div");
  await m.renderAiSection("lead1", dp, "p1", null); await flush();
  const again = byText(dp, /^Run AI analysis again$/);
  assert.ok(again, "button should be relabeled");
  await again.onclick(); await flush();
  assert.deepEqual(m.calls.map((c) => c.name), ["ai-analysis"]);
});

test("the buttons have handlers the moment they're drawn, before the panel's data loads", async () => {
  let release; const hold = new Promise((r) => { release = r; });
  const m = load({ hold });
  const dp = new FakeNode("div");
  await m.renderAiSection("lead1", dp, "p1", null);
  const run = byText(dp, /^Run AI analysis/), all = byText(dp, /^Research this lead/);
  assert.equal(typeof run.onclick, "function");
  assert.equal(typeof all.onclick, "function");
  const p = run.onclick();
  assert.equal(run.disabled, true, "a tap shows it's working while data loads");
  release(); await p; await flush();
  assert.deepEqual(m.calls.map((c) => c.name), ["ai-analysis"]);
});

test("a failed analysis shows the server's reason as an error, and the buttons come back", async () => {
  const err = { message: "Edge Function returned a non-2xx status code",
    context: { json: async () => ({ error: "The AI didn't return a complete analysis (stop: max_tokens)." }) } };
  const m = load({ invoke: (name) => (name === "ai-analysis" ? { error: err } : { data: {} }) });
  const dp = new FakeNode("div");
  await m.renderAiSection("lead1", dp, "p1", new FakeNode("div"));
  const run = byText(dp, /^Run AI analysis/);
  await run.onclick(); await flush();
  const msg = dp.all().find((n) => n.attrs.role === "status");
  assert.equal(msg.className, "msg err");
  assert.match(msg.textContent, /stop: max_tokens/);
  assert.equal(run.disabled, false);
  assert.equal(byText(dp, /^Research this lead/).disabled, false);
  assert.equal(m.redraws.length, 0);
});
