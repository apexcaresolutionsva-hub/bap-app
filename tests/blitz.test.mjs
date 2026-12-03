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

test("the menu lists every outreach service BAP has, and AI calling and the calling team are off with a reason", () => {
  const { BLITZ } = load();
  const keys = BLITZ.map((s) => s.key);
  for (const k of ["skiptrace", "letter", "postcard", "email", "text", "dial", "ai_call", "call_team", "valuation", "ai"]) assert.ok(keys.includes(k), k);
  assert.match(BLITZ.find((s) => s.key === "ai_call").off, /no AI calling provider/);
  assert.match(BLITZ.find((s) => s.key === "call_team").off, /Not available yet/);
  assert.equal(BLITZ.find((s) => s.key === "letter").off, undefined);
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
  assert.match(menu, /Total for /);
});

test("the Pipeline page always shows Select all, and Work these leads opens the menu on exactly the checked leads", () => {
  const bulk = slice("function updateBulk(keepWork) {", "\nasync function loadPipeline()");
  assert.match(bulk, /box\.classList\.toggle\("hidden", !pShown\.length\)/);
  assert.match(bulk, /if \(!n\) \{ if \(pShown\.length\) box\.append\(.*selAll/);
  assert.match(bulk, /pShown\.filter\(\(r\) => pSel\.has\(r\.lead_id\)\)/);
  assert.match(bulk, /openBlitz\(\$\("pWork"\), rows/);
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
function menu({ confirmAnswer = true, ready = true } = {}) {
  const calls = [], confirms = [];
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const sb = {
    rpc: async (name, args) => { calls.push([name, args]); return { data: { queued: (args.p_property_ids || []).length, skipped: 0 } }; },
    functions: { invoke: async (name, o) => { calls.push([name, o.body]); return { data: {} }; } },
    from: () => ({ select: () => ({ maybeSingle: async () => ({ data: { ok: 1 } }) }) }),
  };
  const facts = [F({ id: 1, phones: 1, textable: true, emails: ["o@x.co"] }), F({ id: 2 })];
  const code = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n" + src + "\n" + slice("function blitzEmailBody(", "\n}\n") + "\n" + slice("async function openBlitz(", "\n// runs the plan in order");
  const fn = new Function("document", "sb", "confirm", "blitzFacts", "servicePrices", "biz", "mailReady", "mailSetupForm", "openExternal", "openListDialer", "setView", "$", "bizCache",
    code + "\nreturn { openBlitz };");
  const mod = fn(document, sb, (t) => { confirms.push(t); return confirmAnswer; }, async () => facts,
    async () => Object.fromEntries(Object.entries(PRICES).map(([k, v]) => [k, { my_price: v }])), async () => ({}), () => ready,
    () => calls.push(["setup"]), (u) => calls.push(["open", u]), (o) => calls.push(["dialer", o]), () => {}, () => new FakeNode("div"), {});
  return { ...mod, calls, confirms, document };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

test("the menu shows each price and a total, and nothing runs until Run and a yes", async () => {
  const m = menu({ confirmAnswer: false });
  const host = new FakeNode("div");
  await m.openBlitz(host, [{ lead_id: "L1", property_id: "P1" }, { lead_id: "L2", property_id: "P2" }]);
  assert.match(txt(host), /Work these 2 leads/);
  assert.match(txt(host), /AI calling/); assert.match(txt(host), /no AI calling provider/);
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
