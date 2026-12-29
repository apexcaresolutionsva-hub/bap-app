// Run with: node --test tests/*.test.mjs
// Guards the Dec 23 2026 ask: "I want to call all the leads with AI. I don't want to have to go one by one and call", with the limit
// "according to what they agreed to in their subscription". Every call here goes to a made-up server; nothing is dialed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const between = (a, b) => { const i = html.indexOf(a); assert.ok(i >= 0, a); return html.slice(i, html.indexOf(b, i)); };
const src = between("const AI_OUTCOMES = {", "let aiOrgId = null;") + between("const AI_LIST_OUT = {", "// Stop stays in reach on every tab");

// a made-up server with the same rules: 3 at once, one call per lead, minutes with 15 held per running call. A call ends after `len` sleeps.
function server({ n = 5, codes = {}, minutes = null, len = 2, mins = 1, start, onSleep, plan } = {}) {
  const S = { calls: [], placed: [], sleeps: 0, maxLive: 0, minutes, checks: [] };
  const live = () => S.placed.filter((c) => c.status === "dialing");
  const leadPlan = (id) => S.placed.some((c) => c.lead === id) ? { lead_id: id, code: "called" } : codes[id] ? { lead_id: id, code: codes[id] } : { lead_id: id, code: "ready", point_id: "pt-" + id };
  S.sb = {
    rpc: async (fn, a) => { assert.equal(fn, "ai_call_list_plan"); S.checks.push(a.p_leads);
      return plan ? plan(a, S) : { data: { ok: true, billing: minutes == null ? "none" : "plan", out_of_minutes: S.minutes != null && S.minutes < 3, leads: a.p_leads.map(leadPlan) } }; },
    functions: { invoke: async (fn, o) => { assert.equal(fn, "ai-call"); const lead = o.body.point_id.slice(3); S.calls.push(lead);
      if (start) { const r = start(lead, S); if (r) return r; }
      if (live().length >= 3) return { data: { ok: false, reason: "Three AI calls are already running for your account. Try again in a few minutes." } };
      if (S.minutes != null && S.minutes - 15 * live().length < 3) return { data: { ok: false, held: true, reason: "Your minutes are held for AI calls already running. Try again when one ends." } };
      const c = { id: "c" + S.placed.length, lead, status: "dialing", left: len }; S.placed.push(c); S.maxLive = Math.max(S.maxLive, live().length);
      return { data: { ok: true, call_id: c.id } }; } },
    from: () => ({ select: () => ({ in: async (k, ids) => ({ data: S.placed.filter((c) => ids.includes(c.id)).map((c) => ({ id: c.id, status: c.status, outcome: c.outcome || null, minutes_billed: c.min || null })) }),
      eq: () => ({ order: () => ({ limit: async () => ({ data: [{ error: S.err || "" }] }) }) }) }) }) };
  S.sleep = async () => { S.sleeps++; for (const c of live()) if (--c.left <= 0) { c.status = "ended"; c.outcome = S.outcome || "no_answer"; c.min = mins; if (S.minutes != null) S.minutes -= mins; } if (onSleep) onSleep(S); };
  const m = new Function("sb", src + "\nreturn { aiListRun, aiListPlan, aiListCost, aiRunLine, stopAiRun, cur: () => aiRun };")(S.sb);
  return { ...m, S, queue: Array.from({ length: n }, (_, i) => ({ lead_id: "L" + (i + 1), label: (i + 1) + " Oak St" })) };
}

test("calls every picked lead once, never more than three at a time, and ends with the results", async () => {
  const s = server({ n: 25 }), run = await s.aiListRun(s.queue, { sleep: s.S.sleep });
  assert.equal(run.started, 25); assert.equal(new Set(s.S.placed.map((c) => c.lead)).size, 25); assert.equal(s.S.maxLive, 3);
  assert.equal(run.phase, "done"); assert.ok(run.items.every((x) => x.outcome === "no_answer")); assert.equal(s.aiRunLine(run), "Done. 25 owners called. The summaries are on each lead.");
});

test("a small first run stops at the number asked for, and the next press carries on with owners not called yet", async () => {
  const s = server({ n: 25 });
  await s.aiListRun(s.queue, { sleep: s.S.sleep, target: 10 });
  assert.deepEqual(s.S.placed.map((c) => c.lead), s.queue.slice(0, 10).map((q) => q.lead_id));
  const again = await s.aiListPlan(s.queue);
  assert.equal(again.ready.length, 15); assert.ok(again.left.every((x) => x.code === "called"));
  await s.aiListRun(again.ready, { sleep: s.S.sleep, target: 10 });
  assert.equal(s.S.placed.length, 20); assert.equal(new Set(s.S.placed.map((c) => c.lead)).size, 20);
});

test("each lead is checked again right before its call, and one that changed is skipped without using up the count", async () => {
  const codes = {}, s = server({ n: 6, codes, onSleep: () => { codes.L5 = "opted_out"; } });
  const run = await s.aiListRun(s.queue, { sleep: s.S.sleep, target: 5 });
  assert.deepEqual(s.S.placed.map((c) => c.lead), ["L1", "L2", "L3", "L4", "L6"]);
  assert.equal(run.items.find((x) => x.lead_id === "L5").why, "asked not to be contacted"); assert.ok(!s.S.calls.includes("L5"));
});

test("Stop: nothing new starts, not even the lead being checked, and calls already going are left to finish", async () => {
  let s; s = server({ n: 20, len: 4, onSleep: (S) => { if (S.sleeps === 1) s.stopAiRun("Stopped."); } });
  const run = await s.aiListRun(s.queue, { sleep: s.S.sleep });
  assert.equal(s.S.placed.length, 3); assert.equal(s.S.calls.length, 3); assert.equal(run.started, 3);
  assert.equal(s.aiRunLine(run), "Stopped. 3 owners called. The summaries are on each lead."); assert.equal(run.items.length, 3);
  // pressed while the server is answering the check for the next lead
  let t; t = server({ n: 5, plan: async (a) => { if (a.p_leads[0] === "L2") t.stopAiRun("Stopped."); return { data: { ok: true, billing: "none", leads: [{ lead_id: a.p_leads[0], code: "ready", point_id: "pt-" + a.p_leads[0] }] } }; } });
  await t.aiListRun(t.queue, { sleep: t.S.sleep }); assert.deepEqual(t.S.calls, ["L1"]);
});

test("minutes are the limit: held minutes make it wait, and the run stops plainly when they run out", async () => {
  const s = server({ n: 20, minutes: 30, mins: 4, len: 1 }), run = await s.aiListRun(s.queue, { sleep: s.S.sleep });
  assert.ok(s.S.maxLive <= 2); assert.ok(run.started >= 6 && run.started <= 8, String(run.started)); assert.ok(s.S.minutes > -4);
  assert.match(run.why, /Your minutes and credits ran out/); assert.equal(run.needsCredits, true);
});

test("the calling service out of money stops the run after one refusal; two other refusals in a row stop it too", async () => {
  const no = () => ({ error: { context: { json: async () => ({ ok: false, reason: "The AI call couldn't be placed. Nothing was charged." }) } } });
  const a = server({ n: 9, start: no }); a.S.err = '{"message":"Wallet Balance is $-0.2. Purchase more credits"}';
  const r1 = await a.aiListRun(a.queue, { sleep: a.S.sleep });
  assert.equal(a.S.calls.length, 1); assert.match(r1.why, /Vapi is out of money/); assert.match(a.aiRunLine(r1), /Nobody was called/);
  const b = server({ n: 9, start: no }); b.S.err = "bad request";
  const r2 = await b.aiListRun(b.queue, { sleep: b.S.sleep });
  assert.equal(b.S.calls.length, 2); assert.match(r2.why, /refused two calls in a row/);
});

test("three calls in a row that didn't go through stop the run", async () => {
  const s = server({ n: 30, len: 1 }); s.S.outcome = "failed";
  const run = await s.aiListRun(s.queue, { sleep: s.S.sleep });
  assert.equal(s.S.placed.length, 3); assert.match(run.why, /last three calls didn't go through/);
});

test("no answer from the server: that lead isn't tried twice, and a second one stops the run", async () => {
  const s = server({ n: 9, start: () => ({ error: { message: "Failed to fetch" } }) }), run = await s.aiListRun(s.queue, { sleep: s.S.sleep });
  assert.deepEqual(s.S.calls, ["L1", "L2"]); assert.match(run.items[0].why, /may or may not have gone out/); assert.match(run.why, /lost touch/);
});

test("practice mode and a refused check call nobody else", async () => {
  const s = server({ n: 9, start: () => ({ data: { ok: true, practice: true, reason: "" } }) }), run = await s.aiListRun(s.queue, { sleep: s.S.sleep });
  assert.equal(s.S.calls.length, 1); assert.equal(run.started, 0); assert.match(run.why, /nobody was called/);
  const t = server({ n: 9, plan: () => ({ data: { ok: false, reason: "Sign in first" } }) }); await t.aiListRun(t.queue, { sleep: t.S.sleep });
  assert.equal(t.S.calls.length, 0);
});

test("the cost line says what the member would pay, from their own plan", () => {
  const { aiListCost } = server();
  assert.match(aiListCost({ billing: "none", vendor_per_minute: 0.15 }, 10), /10 calls would use about 20 minutes, around \$3\.00 from your Vapi balance/);
  assert.match(aiListCost({ billing: "plan", included_left: 12, price_per_minute: 0.3, minutes_left: 45 }, 10), /12 from your plan, then about \$2\.40 from your credits.*45 minutes in all/);
  assert.match(aiListCost({ billing: "plan", included_left: 100, price_per_minute: 0.3, minutes_left: 100 }, 10), /all covered by your plan/);
  assert.match(aiListCost({ billing: "plan", included_left: 0, price_per_minute: 0.3, minutes_left: 5 }, 10), /about \$6\.00 from your credits.*may not reach everyone/);
  assert.match(aiListCost({ billing: "allowance", minutes_left: 166 }, 1), /1 call would.*monthly allowance, which has about 166 minutes left/);
});

test("Pipeline has two plainly named buttons; the AI one only opens the check, and nothing starts without Start", () => {
  const f = between("function updateBulk(keepWork) {", "\nasync function loadPipeline()");
  assert.match(f, /text: "Call selected with AI"/); assert.match(f, /text: "Call selected myself"/); assert.doesNotMatch(f, /text: "Call selected" \}/);
  assert.match(f, /call\.onclick = \(\) => openListDialer/); assert.match(f, /aiCall\.onclick[\s\S]*openAiList\(host, rows/);
  const o = between("async function openAiList(", "/* ---------- AI seller calls (needs migration 091)");
  assert.equal(o.split("aiListRun(").length, 2); assert.ok(o.indexOf("aiListRun(") > o.indexOf("go.onclick = async"));
  assert.match(html, /\$\("signout"\)\.onclick = \(\) => \{ stopAiRun\(/);
  assert.doesNotMatch(html, /10 calls a day/);
});

// Dec 29 2026: "Harder to find ai calling vs auto failing than it needed to be" (auto dialing). The only call button in sight was the dialer.
test("Call with AI sits first at the top of Pipeline, beside the dialer, and each says who does the talking", () => {
  const top = between('<div class="callPick"', '<div class="note hidden" id="bizNudge"');
  assert.match(top, /class="primary" id="pAiBtn"[^>]*><b>Call with AI<\/b><small>The AI does the talking<\/small>/);
  assert.match(top, /id="pDialBtn"[^>]*><b>Call my list myself<\/b><small>You do the talking<\/small>/);
  assert.ok(top.indexOf("pAiBtn") < top.indexOf("pDialBtn"));
  assert.ok(html.indexOf('class="callPick"') < html.indexOf('id="pStages"'));
});

test("the top button opens the same check on the ticked leads, or on every lead shown, and starts nothing itself", () => {
  const f = between('$("pAiBtn").onclick = () => {', "\nasync function loadPipeline()");
  const run = (sel, shown, aiRun = null) => {
    const clicks = [], flashes = [], pSel = new Set(sel), btn = {};
    const nodes = { pAiBtn: btn, pAiCalls: { classList: { contains: () => false }, scrollIntoView: () => clicks.push("scroll") }, pBulk: { querySelector: (q) => ({ click: () => clicks.push(q) }) } };
    new Function("$", "aiRun", "pShown", "pSel", "pBoxes", "updateBulk", "flashMsg", "openAiList", f)((id) => nodes[id], aiRun, shown.map((lead_id) => ({ lead_id })), pSel, new Map(), () => {}, (t) => flashes.push(t), () => clicks.push("open"));
    btn.onclick(); return { clicks, flashes, sel: [...pSel] };
  };
  assert.deepEqual(run([], ["A", "B", "C"]), { clicks: ["[data-ai-list]"], flashes: [], sel: ["A", "B", "C"] });
  assert.deepEqual(run(["B"], ["A", "B", "C"]).sel, ["B"]);
  assert.deepEqual(run([], ["A", "B"], { phase: "calling" }), { clicks: ["scroll"], flashes: [], sel: [] });
  const none = run([], []); assert.deepEqual(none.clicks, []); assert.match(none.flashes[0], /No leads to call here/);
  assert.doesNotMatch(f, /aiListRun|ai-call|functions\.invoke/);
});
