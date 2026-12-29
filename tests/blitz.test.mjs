// Run with: node --test tests/*.test.mjs
// Guards the Dec 2 2026 ask: "when they click it, you show the price, and they can have ... a check box ... I want auto dialing,
// I want texting, I want AI calling, I want email, and I want regular mail ... they check a box and say how they want to blitz
// this property", on one lead or every checked lead on the Pipeline page, with Select all.
// The menu prices every pick before anything runs, runs only after Run and a yes, runs the skip trace before what needs
// its phones and emails, never texts a phone without permission on file, and shows services BAP has no provider for as off.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (startText, endText) => {
  const s = html.indexOf(startText); assert.ok(s >= 0, startText + " not found");
  return html.slice(s, html.indexOf(endText, s) + endText.length);
};
const src = slice("const BLITZ = [", "\n];") + "\n" + slice("function blitzPlan(", "\n}\n") + "\n" + slice("const usd = ", ";\n") +
  "\n" + slice("async function blitzRun(", "\n}\n");
const PRICES = { valuation: 0.75, ai_analysis: 1, skiptrace: 0.15, mail_letter: 1.79, mail_postcard_6x9: 1.75, mail_postcard_4x6: 1.5, sms_text: 0.03, dial: 0.05 };
const F = (o) => Object.assign({ lead_id: "L" + o.id, property_id: "P" + o.id, label: o.id + " Main St", ws: false, dnm: false, mailAddr: "1 A St, Town, VA, 23462",
  held: null, mailed: new Set(), phones: 0, textable: false, emails: [] }, o);

function load(rpcImpl) {
  const calls = [];
  const sb = {
    rpc: async (name, args) => { calls.push(["rpc", name, args]); return rpcImpl ? rpcImpl(name, args) : { data: { queued: (args.p_property_ids || []).length, skipped: 0 } }; },
    functions: { invoke: async (name, o) => { calls.push(["fn", name, o.body]); return { data: {} }; } },
  };
  let refetched = null;
  const blitzFacts = async (rows) => { calls.push(["refetch", rows.length]); return refetched ? refetched(rows) : rows; };
  const fn = new Function("sb", "blitzFacts", src + "\nreturn { BLITZ, blitzPlan, blitzRun };");
  return { ...fn(sb, blitzFacts), calls, setRefetch: (f) => { refetched = f; } };
}

test("the menu lists every outreach service BAP has; AI calling needs written permission and the calling team is free", () => {
  const { BLITZ } = load();
  const keys = BLITZ.map((s) => s.key);
  for (const k of ["skiptrace", "letter", "postcard", "email", "text", "dial", "ai_call", "call_team", "valuation", "ai"]) assert.ok(keys.includes(k), k);
  // Dec 9 2026: "it has a tick box for AI calling. It won't let me do that" / "Not available yet. No calling partner is signed up"
  const ai = BLITZ.find((s) => s.key === "ai_call"), team = BLITZ.find((s) => s.key === "call_team");
  assert.equal(ai.off, undefined); assert.equal(team.off, undefined);
  assert.match(ai.note, /written permission/); assert.equal(ai.svc, "ai_call_minute"); assert.equal(ai.each, "minute");
  assert.match(team.note, /Do Not Call/); assert.equal(team.svc, null);
  assert.equal(BLITZ.find((s) => s.key === "letter").off, undefined);
  assert.ok(BLITZ.every((s) => !s.off));
});

test("AI calls go only to owners with written permission on file, priced by the minute and kept out of the total", () => {
  const { blitzPlan } = load();
  const facts = [F({ id: 1, phones: 2, aiPoints: ["pt1"] }), F({ id: 2, phones: 3 }), F({ id: 3, ws: true, aiPoints: ["pt3"] })];
  const p = blitzPlan(facts, new Set(["ai_call", "call_team"]), { ...PRICES, ai_call_minute: 0.3 });
  const ai = p.rows.find((r) => r.key === "ai_call"), team = p.rows.find((r) => r.key === "call_team");
  assert.deepEqual(ai.go.map((f) => f.lead_id), ["L1"]);
  assert.equal(ai.skip.find((x) => x.f.lead_id === "L2").why, "no number with written permission for AI calls");
  assert.equal(ai.skip.find((x) => x.f.lead_id === "L3").why, "a wholesaler has this owner under contract");
  assert.equal(ai.each, 0.3); assert.equal(ai.cost, 0); assert.equal(ai.perMinute, true);
  assert.deepEqual(team.go.map((f) => f.lead_id), ["L1", "L2"]); assert.equal(team.cost, 0);
  assert.equal(p.total, 0);
});

test("what the plan still includes this month costs nothing; the rest is priced", () => {
  const { blitzPlan } = load();
  const facts = [F({ id: 1 }), F({ id: 2 }), F({ id: 3 })];
  const p = blitzPlan(facts, new Set(["skiptrace", "letter"]), PRICES, null, { skiptrace: 2 });
  const st = p.rows.find((r) => r.key === "skiptrace");
  assert.equal(st.included, 2); assert.equal(st.cost, 0.15);
  assert.equal(p.rows.find((r) => r.key === "letter").included, 0);
  assert.equal(p.total, Math.round((0.15 + 3 * 1.79) * 100) / 100);
});

test("prices read as what this account really pays: BAP's vendor cost for the owner, covered for comped, plan then price for members", () => {
  const w = new Function(slice("const usd = ", ";\n") + "\n" + slice("function blitzPriceWords(", "\n}\n") + "\n" + slice("function blitzTotalWords(", "\n}\n") +
    "\nreturn { blitzPriceWords, blitzTotalWords };")();
  assert.equal(w.blitzPriceWords("owner", 0.987, false, 0), "You pay $0.99 each (BAP's vendor cost)");
  assert.equal(w.blitzPriceWords("owner", 0.15, true, 0), "You pay $0.15 a minute (BAP's vendor cost)");
  assert.equal(w.blitzPriceWords("comped", 0, false, 0), "Covered by BAP");
  assert.equal(w.blitzPriceWords("member", 1.75, false, 0), "$1.75 each");
  assert.equal(w.blitzPriceWords("member", 0.15, false, 12), "12 included in your plan, then $0.15 each");
  assert.equal(w.blitzPriceWords("member", null, false, 0), "");
  assert.equal(w.blitzTotalWords("owner", 24.5, 28, []), "You pay about $24.50 for 28 leads, at BAP's vendor cost. Nothing comes out of your credits.");
  assert.equal(w.blitzTotalWords("member", 3, 2, ["AI call minutes at $0.30 a minute"]), "Total for 2 leads: about $3.00 from your credits, plus AI call minutes at $0.30 a minute.");
  assert.doesNotMatch(w.blitzTotalWords("owner", 0, 1, []), /\$0\.00 each/);
});

test("Run's AI calls go to the same server line as Call selected with AI: owners already called are left out, and BAP can be closed", async () => {
  const line = slice("const AI_OUTCOMES = {", "};") + "\n" + html.slice(html.indexOf("const AI_LIST_OUT = {"), html.indexOf("async function openAiList("));
  const go = async (start) => {
    const calls = [], plan = (id) => id === "L1" ? { lead_id: id, code: "called" } : { lead_id: id, code: "ready", point_id: "pt" + id };
    const sb = { rpc: async (n, a) => { calls.push([n, a]); return n === "ai_call_list_plan" ? { data: { ok: true, billing: "plan", leads: a.p_leads.map(plan) } } : n === "ai_call_run_start" ? { data: start(a) } : { data: { ok: true, run: null } }; },
      functions: { invoke: async (name) => { calls.push([name]); return { data: {} }; } } };
    const m = new Function("sb", "blitzFacts", "document", "PRACTICE", "DEMO", "shownFor", "$", "localStorage", line + src + "\naiRunSet = (r) => { aiRun = r; };\nreturn { blitzPlan, blitzRun };")(sb, async (r) => r, { addEventListener() {} }, false, null, "me", () => null, null);
    const facts = [1, 2, 3, 4, 5].map((i) => F({ id: i, phones: 1, aiPoints: ["pt" + i] }));
    const res = await m.blitzRun(facts, m.blitzPlan(facts, new Set(["ai_call"]), PRICES), {});
    assert.ok(!calls.some((c) => c[0] === "ai-call"), "the page itself places no calls");
    return { calls, out: res.lines.find((l) => l.startsWith("AI calling")) };
  };
  const a = await go((x) => ({ ok: true, run: { id: "r1", phase: "done", total: x.p_leads.length, started: 0, items: [] } }));
  assert.deepEqual(a.calls.find((c) => c[0] === "ai_call_run_start")[1].p_leads, ["L2", "L3", "L4", "L5"]);
  assert.match(a.out, /4 calls going out now/); assert.match(a.out, /You can close BAP/); assert.match(a.out, /1 already called by the AI/);
  const b = await go(() => ({ ok: false, needs_credits: true, reason: "Your minutes and credits ran out." })); assert.match(b.out, /no calls started\. Your minutes and credits ran out\./);
  const c = await go(() => ({ ok: true, already: true, run: { id: "r0", phase: "done", total: 9, started: 3, items: [] } })); assert.match(c.out, /not started, because a list of AI calls is already going/);
});

test("the calling team gets the leads when it's set up; otherwise nothing is sent and the leads come back for a spreadsheet", async () => {
  const calls = [];
  const sb = { rpc: async () => ({ data: {} }), functions: { invoke: async (name, o) => { calls.push([name, o.body]); return { data: { ok: true, count: 2, sent: ["email to team@x.co"], failed: [] } }; } } };
  const m = new Function("sb", "blitzFacts", src + "\nreturn { blitzPlan, blitzRun };")(sb, async (r) => r);
  const facts = [F({ id: 1, phones: 1 }), F({ id: 2, phones: 2 }), F({ id: 3 })];
  const plan = m.blitzPlan(facts, new Set(["call_team"]), PRICES);
  const off = await m.blitzRun(facts, plan, {});
  assert.equal(calls.length, 0); assert.deepEqual(off.teamIds, ["L1", "L2"]);
  assert.match(off.lines[0], /isn't set up, so nothing was sent/);
  const on = await m.blitzRun(facts, plan, { team: { email: "team@x.co" } });
  assert.deepEqual(calls, [["call-team-send", { lead_ids: ["L1", "L2"] }]]);
  assert.equal(on.lines[0], "Send to my calling team: 2 leads sent to email to team@x.co.");
});

test("the plan prices each pick per lead and totals it, skipping what can't be done with the reason", () => {
  const { blitzPlan } = load();
  const facts = [F({ id: 1 }), F({ id: 2, mailAddr: "" }), F({ id: 3, ws: true }), F({ id: 4, mailed: new Set(["letter"]), phones: 2, textable: true, emails: ["a@b.co"] })];
  const p = blitzPlan(facts, new Set(["letter", "skiptrace", "text", "email", "dial"]), PRICES);
  const row = (k) => p.rows.find((r) => r.key === k);
  assert.equal(row("letter").go.length, 1);                    // 2 has no address, 3 is a wholesaler's, 4 already got a letter
  assert.deepEqual(row("letter").skip.map((x) => x.why).sort(), ["a wholesaler has this owner under contract", "already mailed one", "no mailing address on file"]);
  assert.equal(row("letter").cost, 1.79);
  assert.equal(row("skiptrace").go.length, 2);                 // 4 already has phones, 3 is a wholesaler's
  assert.equal(row("text").go.length, 1);                      // only the phone with permission to text
  assert.equal(row("text").skip.find((x) => x.f.lead_id === "L1").why, "no phone with permission to text");
  assert.equal(row("email").go.length, 3);                     // the skip trace may find emails
  assert.equal(row("email").cost, 0);
  assert.equal(p.total, Math.round((1.79 + 2 * 0.15 + 0.03 + 3 * 0.05) * 100) / 100);
});

test("a drafted letter counts as the letter for its lead, and postcards price by the size picked", () => {
  const { blitzPlan } = load();
  const facts = [F({ id: 1, mailAddr: "", held: { id: "h1" } }), F({ id: 2 })];
  const p = blitzPlan(facts, new Set(["letter", "postcard"]), PRICES, "postcard_4x6");
  assert.equal(p.rows.find((r) => r.key === "letter").go.length, 2);
  assert.equal(p.rows.find((r) => r.key === "postcard").cost, 1.5);   // lead 1 has no address for a postcard
  assert.equal(p.total, Math.round((2 * 1.79 + 1.5) * 100) / 100);
});

test("Run goes in order: research, skip trace, a fresh read, mail, then texts only where permission is on file", async () => {
  const m = load();
  const facts = [F({ id: 1, held: { id: "h1" } }), F({ id: 2 }), F({ id: 3, phones: 1 })];
  // after the skip trace, lead 2 has a phone but still no permission to text; lead 3 has permission on file
  m.setRefetch((rows) => [F({ id: 1, held: { id: "h1" } }), F({ id: 2, phones: 1 }), F({ id: 3, phones: 1, textable: true })]);
  const plan = m.blitzPlan(facts, new Set(["valuation", "skiptrace", "letter", "postcard", "text"]), PRICES, "postcard_6x9");
  const plan2 = { ...plan, rows: plan.rows.map((r) => r.key === "text" ? { ...r, go: facts } : r) };   // text picked for all three
  const res = await m.blitzRun(facts, plan2, { size: "postcard_6x9" });
  const seq = m.calls.map((c) => c[0] === "fn" ? c[1] : c[0] === "rpc" ? c[1] : c[0]);
  assert.deepEqual(seq, ["valuation", "valuation", "valuation", "skiptrace", "skiptrace", "refetch",
    "mail_letter_approve", "mail_queue", "mail_queue", "queue_text"]);
  const q = m.calls.filter((c) => c[1] === "mail_queue").map((c) => c[2]);
  assert.deepEqual(q[0], { p_property_ids: ["P2", "P3"], p_template: "blitz_letter", p_piece: "letter" });   // lead 1's drafted letter is approved instead
  assert.deepEqual(q[1], { p_property_ids: ["P1", "P2", "P3"], p_template: "blitz_postcard", p_piece: "postcard_6x9" });
  assert.deepEqual(m.calls.find((c) => c[1] === "queue_text")[2], { p_lead: "L3", p_body: null });
  assert.ok(res.lines.some((l) => /no phone with permission to text/.test(l)));
});

// Dec 3 2026 ask: "do what you gotta do to shorten that time" (6 AI summaries took 3 minutes, one after another)
function aiRun(cc, n) {
  let live = 0, peak = 0;
  const calls = [];
  const sb = {
    rpc: async (name) => { calls.push(name); return { data: name === "credit_check" ? cc : {} }; },
    functions: { invoke: async (name, o) => { calls.push(name); live++; peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 20)); live--; return o.body.lead_id === "L2" ? { error: { message: "boom" } } : { data: {} }; } },
  };
  const fn = new Function("sb", "blitzFacts", src + "\nreturn { blitzPlan, blitzRun };");
  const m = fn(sb, async (rows) => rows);
  const facts = Array.from({ length: n }, (_, i) => F({ id: i + 1 }));
  const said = [];
  return m.blitzRun(facts, m.blitzPlan(facts, new Set(["ai"]), PRICES), { say: (t) => said.push(t) }).then((res) => ({ res, peak, calls, said }));
}

test("a group's AI summaries run side by side, 6 at a time, when credits cover them all, and the count stays right", async () => {
  const { res, peak, calls, said } = await aiRun({ ok: true, price: 1, balance: 20, included_left: 0, exempt: false }, 8);
  assert.equal(peak, 6);
  assert.equal(calls.filter((c) => c === "ai-analysis").length, 8);                 // each lead once, no more
  assert.ok(res.lines.includes("AI deal summary: 7 done, 1 didn't (boom)."), res.lines.join(" | "));
  assert.equal(said[said.length - 1], "AI summary: 8 of 8 done…");
  const six = await aiRun({ ok: true, price: 1, balance: 0, included_left: 6, exempt: false }, 6);
  assert.equal(six.peak, 6);                                                        // included analyses count too
});

test("when the balance can't cover the whole group, AI summaries go one at a time as before", async () => {
  const { peak, said } = await aiRun({ ok: true, price: 1, balance: 3, included_left: 1, exempt: false }, 6);
  assert.equal(peak, 1);
  assert.equal(said[0], "AI summary 1 of 6…");
  assert.equal((await aiRun(null, 3)).peak, 1);                                      // no answer from the check: one at a time
  assert.equal((await aiRun({ exempt: true, price: 1, balance: 0 }, 3)).peak, 3);    // billing-exempt accounts
});

test("Run with nothing to text and no mail picked mails and texts nothing", async () => {
  const m = load();
  const facts = [F({ id: 1 })];
  const plan = m.blitzPlan(facts, new Set(["email"]), PRICES);
  await m.blitzRun(facts, plan, {});
  assert.equal(m.calls.length, 0);
});

test("the menu only runs after Run and a yes, and email and calling open from the member's own tap", () => {
  const menu = slice("async function openBlitz(", "\n// runs the plan in order");
  const onRun = menu.slice(menu.indexOf("run.onclick = () => {"), menu.indexOf("const go = async () => {"));
  assert.match(onRun, /if \(!confirm\(ask\)\) return;/);
  assert.ok(onRun.indexOf("confirm(ask)") < onRun.indexOf("go()"));
  assert.match(onRun, /mailReady\(mo\)/);                          // first-time mail setup before any mail
  assert.doesNotMatch(menu.slice(0, menu.indexOf("run.onclick")), /blitzRun|mail_queue|queue_text|functions\.invoke|openListDialer\(/);
  assert.match(menu, /b\.onclick = \(\) => openExternal\("mailto:/);
  assert.match(menu, /b\.onclick = \(\) => \{ if \(\$\("pipe"\)\.classList\.contains\("hidden"\)\) setView\("pipe"\); openListDialer\(\{ leadIds: ids \}\); \};/);
  assert.match(menu, /blitzTotalWords\(mode, plan\.total/);
  assert.match(menu, /blitzCosts\(\)/);
});

test("the Pipeline page always shows Select all, and Work these leads opens the menu on exactly the checked leads", () => {
  const bulk = slice("function updateBulk(keepWork) {", "\nasync function loadPipeline()");
  assert.match(bulk, /box\.classList\.toggle\("hidden", !pShown\.length\)/);
  assert.match(bulk, /if \(!n\) \{ if \(pShown\.length\) box\.append\(.*selAll/);
  assert.match(bulk, /pShown\.filter\(\(r\) => pSel\.has\(r\.lead_id\)\)/);
  assert.match(bulk, /openBlitz\(\$\("pWork"\), rows/);
  assert.match(bulk, /openConsentBulk\(host, rows/);           // Record permission for the checked leads
  assert.match(html, /id="pWork"/);
  const load = slice("async function loadPipeline() {", "\n$(\"pAll\").onchange");
  assert.match(load, /updateBulk\(\);   \/\/ the Select all bar/);
});

test("the email the member sends names them, gives a way to opt out, and carries their return address", () => {
  const body = new Function(slice("function blitzEmailBody(", "\n}\n") + "\nreturn blitzEmailBody;")();
  const t = body({ return_name: "Pat Lee", callback_phone: "(555) 555-1212", return_line1: "5 Oak St", return_city: "Norfolk", return_state: "VA", return_zip: "23510" }, {}, "813 Hayes St");
  assert.match(t, /813 Hayes St/); assert.match(t, /Pat Lee/); assert.match(t, /\(555\) 555-1212/); assert.match(t, /5 Oak St, Norfolk, VA 23510/);
  assert.match(t, /reply "remove"/);
});

class FakeNode {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.textContent = ""; this.className = ""; this.disabled = false; this.checked = false; this.value = "";
    this.classList = { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false }; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "value") this.value = String(v); }
  append(...k) { this.children.push(...k); if (this.tag === "select" && !this.value) { const o = k.find((x) => x.tag === "option"); if (o) this.value = o.value; } }
  remove() { this.removed = true; }
  scrollIntoView() {}
}
const all = (n) => n && n.children ? [n, ...n.children.flatMap(all)] : [];
const txt = (n) => n == null ? "" : n.nodeType === 3 ? n.text : (n.textContent || "") + " " + (n.children || []).map(txt).join(" ");
const textEl = (box, re) => all(box).find((n) => re.test(n.textContent || ""));
function menu({ confirmAnswer = true, ready = true, mode = "member", team = null } = {}) {
  const calls = [], confirms = [];
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const sb = {
    rpc: async (name, args) => { calls.push([name, args]); return { data: { queued: (args.p_property_ids || []).length, skipped: 0 } }; },
    functions: { invoke: async (name, o) => { calls.push([name, o.body]); return { data: {} }; } },
    from: (t) => ({ select: () => ({ maybeSingle: async () => ({ data: t === "org_call_team" ? team : { ok: 1 } }) }) }),
  };
  const facts = [F({ id: 1, phones: 1, textable: true, emails: ["o@x.co"] }), F({ id: 2 })];
  const code = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n" + src + "\n" + slice("function blitzEmailBody(", "\n}\n") + "\n" +
    slice("function blitzPriceWords(", "\n}\n") + "\n" + slice("function blitzTotalWords(", "\n}\n") + "\n" + slice("async function openBlitz(", "\n// runs the plan in order");
  const fn = new Function("document", "sb", "confirm", "blitzFacts", "blitzCosts", "biz", "mailReady", "mailSetupForm", "openExternal", "openListDialer", "setView", "$", "bizCache",
    "openConsentBulk", "callTeamForm", "callTeamCsv", code + "\nreturn { openBlitz };");
  const costs = mode === "owner" ? { mode, prices: { ...PRICES, mail_letter: 0.827, ai_call_minute: 0.15 }, incl: {} } : { mode, prices: { ...PRICES, ai_call_minute: 0.3 }, incl: {} };
  const mod = fn(document, sb, (t) => { confirms.push(t); return confirmAnswer; }, async () => facts,
    async () => costs, async () => ({}), () => ready,
    () => calls.push(["setup"]), (u) => calls.push(["open", u]), (o) => calls.push(["dialer", o]), () => {}, () => new FakeNode("div"), {},
    (h, rows) => calls.push(["perm", rows.length]), () => new FakeNode("div"), (ids) => calls.push(["csv", ids]));
  return { ...mod, calls, confirms, document };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

test("the menu shows each price and a total, and nothing runs until Run and a yes", async () => {
  const m = menu({ confirmAnswer: false });
  const host = new FakeNode("div");
  await m.openBlitz(host, [{ lead_id: "L1", property_id: "P1" }, { lead_id: "L2", property_id: "P2" }]);
  assert.match(txt(host), /Work these 2 leads/);
  assert.match(txt(host), /AI calling/); assert.match(txt(host), /written permission for AI calls/);
  assert.match(txt(host), /None of these owners has written permission for AI calls on file yet/);
  assert.match(txt(host), /Not set up yet\./); assert.match(txt(host), /Set up your calling team/);
  const allBox = all(host).find((n) => n.tag === "label" && /\bAll\b/.test(txt(n)) && n.children[0].tag === "input").children[0];
  allBox.checked = true; allBox.onchange();
  assert.match(txt(host), /Total for 2 leads: about \$/);
  assert.match(txt(host), /\$1\.79 each · 2 of 2 = \$3\.58/);
  const run = all(host).find((n) => n.tag === "button" && /^Run /.test(n.textContent));
  run.onclick(); await flush();
  assert.equal(m.confirms.length, 1);
  assert.match(m.confirms[0], /Letter: 2 × \$1\.79 = \$3\.58/);
  assert.equal(m.calls.length, 0);                              // said no: nothing ran
});

test("after a yes it runs, then offers email and calling as the member's own taps", async () => {
  const m = menu();
  const host = new FakeNode("div");
  await m.openBlitz(host, [{ lead_id: "L1", property_id: "P1" }, { lead_id: "L2", property_id: "P2" }]);
  for (const key of ["Letter", "Email from your own email app", "Auto dialer (Call my list)", "Text from your BAP number"]) {
    const cb = all(host).find((n) => n.tag === "label" && n.children.some((c) => c.tag === "b" && c.textContent === key)).children[0];
    cb.checked = true; cb.onchange();
  }
  all(host).find((n) => n.tag === "button" && /^Run /.test(n.textContent)).onclick();
  for (let i = 0; i < 5; i++) await flush();
  const names = m.calls.map((c) => c[0]);
  assert.deepEqual(names, ["mail_queue", "queue_text"]);         // no email or dialer until tapped
  const mail = all(host).find((n) => n.tag === "button" && /^Open email to 1 owner/.test(n.textContent));
  mail.onclick(); assert.equal(m.calls.at(-1)[0], "open"); assert.match(m.calls.at(-1)[1], /^mailto:\?bcc=o%40x\.co/);
  const dial = all(host).find((n) => n.tag === "button" && /^Start calling 1 lead/.test(n.textContent));
  dial.onclick(); assert.deepEqual(m.calls.at(-1), ["dialer", { leadIds: ["L1"] }]);
});

test("first-time mailing asks for the return address before any mail is queued", async () => {
  const m = menu({ ready: false });
  const host = new FakeNode("div");
  await m.openBlitz(host, [{ lead_id: "L2", property_id: "P2" }]);
  const cb = all(host).find((n) => n.tag === "label" && n.children.some((c) => c.tag === "b" && c.textContent === "Letter")).children[0];
  cb.checked = true; cb.onchange();
  all(host).find((n) => n.tag === "button" && /^Run /.test(n.textContent)).onclick(); await flush();
  assert.deepEqual(m.calls, [["setup"]]);
});

test("on the owner's own account each line shows what BAP pays its vendors, never $0.00 (Dec 9 2026)", async () => {
  const m = menu({ confirmAnswer: false, mode: "owner" });
  const host = new FakeNode("div");
  await m.openBlitz(host, [{ lead_id: "L1", property_id: "P1" }, { lead_id: "L2", property_id: "P2" }]);
  const cb = all(host).find((n) => n.tag === "label" && n.children.some((c) => c.tag === "b" && c.textContent === "Letter")).children[0];
  cb.checked = true; cb.onchange();
  assert.match(txt(host), /You pay \$0\.83 each \(BAP's vendor cost\) · 2 of 2 = \$1\.65/);
  assert.match(txt(host), /You pay about \$1\.65 for 2 leads, at BAP's vendor cost\. Nothing comes out of your credits\./);
  assert.match(txt(host), /You pay \$0\.15 a minute/);
  assert.doesNotMatch(txt(host), /\$0\.00 each/);
  assert.doesNotMatch(txt(host), /not charged/);
});

test("a member's screen shows only the member's own price, never BAP's vendor cost", async () => {
  const m = menu({ confirmAnswer: false, mode: "member" });
  const host = new FakeNode("div");
  await m.openBlitz(host, [{ lead_id: "L1", property_id: "P1" }]);
  assert.doesNotMatch(txt(host), /vendor|You pay \$/);
});

test("Record permission and calling team setup open from the menu; a set-up team shows where leads go", async () => {
  const m = menu({ confirmAnswer: false, team: { email: "team@x.co", webhook_url: "https://hooks.zapier.com/a", team_name: "Callers" } });
  const host = new FakeNode("div");
  await m.openBlitz(host, [{ lead_id: "L1", property_id: "P1" }, { lead_id: "L2", property_id: "P2" }]);
  assert.match(txt(host), /Goes to team@x\.co and your CRM \(hooks\.zapier\.com\)/);
  all(host).find((n) => n.tag === "button" && n.attrs["data-blitz-perm"]).onclick();
  assert.deepEqual(m.calls.at(-1), ["perm", 2]);
});
