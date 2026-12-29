// Run with: node --test tests/*.test.mjs
// Guards the Dec 23 2026 ask: "I want to call all the leads with AI. I don't want to have to go one by one and call", with the limit
// "according to what they agreed to in their subscription"; and the Dec 29 2026 ask: "I have to have the app open for the calls to be
// made. I don't like that." BAP's server runs the list; this page starts it, shows it and stops it. Every call here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const between = (a, b) => { const i = html.indexOf(a); assert.ok(i >= 0, a); return html.slice(i, html.indexOf(b, i)); };
const src = between("const AI_OUTCOMES = {", "let aiOrgId = null;") + between("const AI_LIST_OUT = {", "// Stop stays in reach on every tab");

// the page's half against a made-up server; what is on screen is kept in `shown`
function page({ rpc, seen = null } = {}) {
  const S = { calls: [], shown: [], timers: [], seen, hidden: false };
  const sb = { rpc: async (n, a) => { S.calls.push([n, a]); return rpc(n, a, S); }, functions: { invoke: async () => { throw new Error("the page must not place calls"); } } };
  const ls = { getItem: () => S.seen, setItem: (k, v) => { S.seen = v; } }, host = { textContent: "x", classList: { add() {}, remove() {} } };
  const m = new Function("sb", "PRACTICE", "DEMO", "me", "localStorage", "document", "$", "setTimeout", "clearTimeout", "aiRunBar", "aiRunPanel",
    "let shownFor = me;" + src + "\nreturn { aiRunLook, aiRunStart, stopAiRun, aiRunForget, aiListCost, aiRunLine, aiRunNote, aiItemText, cur: () => aiRun, err: () => aiStopErr, out: () => { shownFor = null; } };")(
    sb, false, null, "u1", ls, { addEventListener() {}, get hidden() { return S.hidden; } }, () => host, (f, ms) => { S.timers.push(ms); return S.timers.length; }, () => {}, () => {}, () => S.shown.push(m && m.cur()));
  return { ...m, S };
}
const run = (o) => ({ id: "r1", phase: "calling", total: 55, started: 12, on: 3, left: 40, waiting_hours: 0, why: null, needs_credits: false, can_stop: true, items: [], ...o });
const ready = [{ lead_id: "L1" }, { lead_id: "L2" }];

test("Start hands the list to BAP's server once and places no call from the page", async () => {
  const p = page({ rpc: () => ({ data: { ok: true, run: run({ started: 0, total: 2 }) } }) }), r = await p.aiRunStart(ready, { target: 2, lang: "es" });
  assert.deepEqual(p.S.calls, [["ai_call_run_start", { p_leads: ["L1", "L2"], p_language: "es", p_target: 2 }]]); assert.equal(r.ok, true); assert.equal(p.cur().phase, "calling");
});

test("a refused start says why; a lost answer looks at the server before saying nobody was called", async () => {
  const a = await page({ rpc: () => ({ data: { ok: false, needs_credits: true, reason: "Your minutes and credits ran out." } }) }).aiRunStart(ready, {});
  assert.deepEqual(a, { ok: false, reason: "Your minutes and credits ran out.", needsCredits: true });
  const lost = (status) => page({ rpc: (n) => { if (n === "ai_call_run_start") throw new Error("offline"); return status; } });
  const b = lost({ data: { ok: true, run: run() } }), rb = await b.aiRunStart(ready, {}); assert.equal(rb.ok, true); assert.equal(b.S.calls.filter((c) => c[0] === "ai_call_run_start").length, 1);
  const c = await lost({ data: { ok: true, run: null } }).aiRunStart(ready, {}); assert.equal(c.ok, false); assert.match(c.reason, /didn't answer/);
});

test("opening BAP again shows the list that is going, with the server's count, and keeps looking until it ends", async () => {
  let now = run(); const p = page({ rpc: () => ({ data: { ok: true, run: now } }) });
  await p.aiRunLook(); assert.equal(p.aiRunLine(p.cur()), "Called 12 of 55. On the line now: 3."); assert.deepEqual(p.S.timers, [5000]);
  p.S.hidden = true; await p.aiRunLook(); assert.equal(p.S.timers.at(-1), 30000);
  now = run({ phase: "done", started: 55, on: 0, left: 0, ended_at: new Date().toISOString() }); const n = p.S.timers.length; await p.aiRunLook();
  assert.equal(p.S.timers.length, n); assert.equal(p.aiRunLine(p.cur()), "Done. 55 owners called. The summaries are on each lead.");
});

test("a list that ended while BAP was closed shows its results once, and an old one doesn't come back", async () => {
  const done = (h) => run({ phase: "done", ended_at: new Date(Date.now() - h * 3600e3).toISOString() });
  for (const [h, seen, shows] of [[2, null, true], [2, "r1", false], [30, null, false]]) { const p = page({ seen, rpc: () => ({ data: { ok: true, run: done(h) } }) }); await p.aiRunLook(); assert.equal(!!p.cur(), shows, h + " " + seen); }
});

test("Stop goes to the server; if it doesn't get there the page says calls are still going out", async () => {
  let ok = false; const p = page({ rpc: (n) => n === "ai_call_run_stop" ? (ok ? { data: { ok: true, run: run({ phase: "finishing", why: "Stopped.", on: 2 }) } } : { error: { message: "Failed to fetch" } }) : { data: { ok: true, run: run() } } });
  await p.aiRunLook(); await p.stopAiRun(); assert.match(p.err(), /calls are still going out/); assert.equal(p.cur().phase, "calling");
  ok = true; await p.stopAiRun(); assert.equal(p.err(), ""); assert.deepEqual(p.S.calls.filter((c) => c[0] === "ai_call_run_stop").map((c) => c[1]), [{ p_run: "r1" }, { p_run: "r1" }]);
  assert.equal(p.aiRunLine(run({ phase: "finishing", why: "Stopped.", on: 2 })), "Stopped. No more calls will start. 2 calls still going.");
});

test("signing out clears the screen and leaves the calls alone", async () => {
  const p = page({ rpc: () => ({ data: { ok: true, run: run() } }) }); await p.aiRunLook(); p.out(); p.aiRunForget();
  assert.equal(p.cur(), null); assert.ok(!p.S.calls.some((c) => c[0] === "ai_call_run_stop")); const n = p.S.calls.length; await p.aiRunLook(); assert.equal(p.S.calls.length, n);
  assert.match(html, /\$\("signout"\)\.onclick = \(\) => \{ shownFor = null; aiRunForget\(\);/);
});

test("owners outside calling hours, skipped owners and quiet calls are said plainly", () => {
  const { aiRunNote, aiItemText, aiRunLine } = page();
  assert.match(aiRunNote(run({ waiting_hours: 4 })), /4 owners are outside calling hours\. The AI calls them when it's between 9am and 8pm their time, Monday to Saturday\. You can close BAP/);
  assert.equal(aiItemText({ state: "hours" }), "Waiting for calling hours"); assert.equal(aiItemText({ state: "skipped", code: "dnc" }), "Not called: on a Do Not Call list");
  assert.equal(aiItemText({ state: "dialing" }), "Calling"); assert.equal(aiItemText({ state: "dialing", late: true }), "No report back from this call"); assert.equal(aiItemText({ state: "starting" }), "Starting");
  assert.equal(aiItemText({ state: "ended", outcome: "voicemail", minutes: 1 }), "Left voicemail (1 min)");
  assert.equal(aiRunLine(run({ phase: "done", started: 0, why: "Vapi is out of money, so the calls stopped." })), "Vapi is out of money, so the calls stopped. Nobody was called.");
});

test("the cost line says what the member would pay, from their own plan", () => {
  const { aiListCost } = page();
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
  assert.equal(o.split("aiRunStart(").length, 2); assert.ok(o.indexOf("aiRunStart(") > o.indexOf("go.onclick = async"));
  assert.doesNotMatch(html, /Keep BAP open|Keep this page open/); assert.match(o, /After you press Start you can close BAP/);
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
    new Function("$", "aiRunOpen", "pShown", "pSel", "pBoxes", "updateBulk", "flashMsg", "openAiList", f)((id) => nodes[id], () => !!aiRun, shown.map((lead_id) => ({ lead_id })), pSel, new Map(), () => {}, (t) => flashes.push(t), () => clicks.push("open"));
    btn.onclick(); return { clicks, flashes, sel: [...pSel] };
  };
  assert.deepEqual(run([], ["A", "B", "C"]), { clicks: ["[data-ai-list]"], flashes: [], sel: ["A", "B", "C"] });
  assert.deepEqual(run(["B"], ["A", "B", "C"]).sel, ["B"]);
  assert.deepEqual(run([], ["A", "B"], { phase: "calling" }), { clicks: ["open", "scroll"], flashes: [], sel: [] });
  const none = run([], []); assert.deepEqual(none.clicks, []); assert.match(none.flashes[0], /No leads to call here/);
  assert.doesNotMatch(f, /aiRunStart|ai_call_run_start|functions\.invoke/);
});
