// Run with: node --test tests/*.test.mjs
// Guards the Dec 9 2026 ask: "This screen [Pipeline, Work these leads] should have, or somewhere in the pipeline, should have
// the capability to say I got their consent." Record permission lists every phone on the picked leads unticked, never
// unlocks a number the member didn't tick, saves through the same server checks as one lead, and can take permission away again.
// Dec 23 2026: "When they tick the box, you don't need any other information." One tick covers every picked lead. No proof, no details boxes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (startText, endText) => {
  const s = html.indexOf(startText); assert.ok(s >= 0, startText + " not found");
  return html.slice(s, html.indexOf(endText, s) + endText.length);
};
class FakeNode {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.textContent = ""; this.className = ""; this.disabled = false;
    this.checked = false; this.value = ""; this.style = {}; this.classList = { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false }; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "value") this.value = String(v); }
  append(...k) { this.children.push(...k); if (this.tag === "select" && !this._set) { const o = k.find((x) => x.tag === "option"); if (o) { this._set = true; this.value = o.value; } } }
  remove() { this.removed = true; }
  scrollIntoView() {}
}
const all = (n) => n && n.children ? [n, ...n.children.flatMap(all)] : [];
const txt = (n) => n == null ? "" : n.nodeType === 3 ? n.text : (n.textContent || "") + " " + (n.children || []).map(txt).join(" ");

const LEADS = [
  { lead_id: "L1", address: "12 Oak St", owner: "Maria Lopez", can_text: true, can_ai: true, phones: [
    { id: "p1", value: "+12145550100", name: "Maria Lopez", owner: true, line_type: "mobile", on_dnc: true, blocked: null, sms: null, ai: null },
    { id: "p2", value: "+12145550101", name: "Maria Lopez", owner: true, line_type: "landline", on_dnc: false, blocked: "Wrong number", sms: null, ai: null }] },
  { lead_id: "L2", address: "9 Elm Rd", owner: "Sam Lee", can_text: true, can_ai: true, phones: [
    { id: "p3", value: "+19725550111", name: "Sam Lee", owner: true, line_type: "mobile", on_dnc: false, blocked: null, sms: { method: "phone_call", at: "2026-12-01" }, ai: null }] },
];
function screen({ confirmAnswer = true, leads = LEADS, many = {}, fail = null, missing = () => false } = {}) {
  const calls = [], confirms = [];
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const sb = { rpc: async (name, args) => { calls.push([name, args]); return name === "consent_phones" ? { data: leads } : fail ? { error: { message: fail } } : { data: { ok: true, kinds: many } }; },
    storage: { from: () => ({ upload: async () => ({}) }) } };
  const code = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n" + slice("const CONSENT_METHODS = {", "};") + "\n" +
    slice("const rpcErr = ", ";\n") + "\n" + slice("const AI_SOURCES = {", "};") + "\nlet aiOrgId = null;\n" + slice("const ACCT_OUTREACH_RE = ", ";\n") + "\n" + html.slice(html.indexOf("const BULK_CONSENT = "), html.indexOf("/* ---------- Calling team (Dec 9 2026)"));
  const fn = new Function("document", "sb", "confirm", "setTimeout", "outreachMissing", "outreachTermsNotice", "showMeHow", code + "\nreturn { openConsentBulk };");
  const mod = fn(document, sb, (t) => { confirms.push(t); return confirmAnswer; }, (f) => f(), async () => missing(),
    (ready) => { const n = new FakeNode("aside"); n.ready = ready; return n; }, () => { const b = new FakeNode("button"); b.textContent = "Show me how"; return b; });
  return { ...mod, calls, confirms };
}
const box = (host, id) => all(host).find((n) => n.tag === "input" && n.attrs["data-point"] === id);
const saveBtn = (host) => all(host).find((n) => n.tag === "button" && /^(Save permission|Remove permission) for/.test(n.textContent) || n.tag === "button" && /^Remove permission from/.test(n.textContent));
const attestBox = (host) => all(host).find((n) => n.tag === "label" && n.style && n.attrs.style && /flex-start/.test(n.attrs.style)).children[0];
const sel = (host, label) => all(host).find((n) => n.tag === "select" && n.attrs["aria-label"] === label);

const kindBox = (host, k) => all(host).find((n) => n.attrs["data-bulk-kind"] === k);
const topSave = (host) => all(host).find((n) => n.tag === "button" && /^Save for/.test(n.textContent));
const tick = (n) => { n.checked = true; n.onchange(); };
const many = (n) => Array.from({ length: n }, (_, i) => ({ lead_id: "L" + (i + 1) }));
const openNumbers = async (host) => { const d = all(host).find((n) => n.tag === "details"); d.open = true; d.ontoggle(); await new Promise((r) => setImmediate(r)); };

test("Dec 23 2026: each kind has its own tick, starts unticked, says exactly what it records, and nothing is saved yet", async () => {
  const s = screen(); const host = new FakeNode("div");
  await s.openConsentBulk(host, many(103));
  for (const k of ["ai_voice", "text", "call", "mail"]) assert.equal(kindBox(host, k).checked, false, k);
  assert.match(txt(host), /These 103 owners agreed to AI voice calls from me/);
  assert.equal(topSave(host).disabled, true); assert.equal(s.calls.length, 0);
  assert.equal(all(host).some((n) => n.tag === "select" || n.attrs.type === "file" || n.attrs.type === "date"), false, "asks nothing else");
});

test("one tick and Save records every picked lead with no questions, in batches, and says who was covered and left out", async () => {
  const s = screen({ many: { ai_voice: { recorded: 25, already: 0, not_allowed: 0, numbers: { ready: 20, dnc: 3, opted_out: 1 } } } }); const host = new FakeNode("div");
  await s.openConsentBulk(host, many(50));
  tick(kindBox(host, "ai_voice"));
  await topSave(host).onclick();
  assert.equal(s.confirms.length, 0);
  assert.deepEqual(s.calls.map((c) => [c[0], c[1].p_leads.length, c[1].p_kinds]), [["lead_consent_set_many", 25, ["ai_voice"]], ["lead_consent_set_many", 25, ["ai_voice"]]]);
  assert.match(txt(host), /AI voice calls: saved for 50 leads\. 40 numbers can get AI voice calls, 8 left out \(6 on a Do Not Call list, 2 asked not to be contacted\)/);
  assert.equal(kindBox(host, "ai_voice").checked, false);
});

test("a refusal stops there, says why, and keeps the tick so Save can be pressed again", async () => {
  const s = screen({ fail: "Accept the calling and texting terms yourself first (Account, Calling and texting)." }); const host = new FakeNode("div");
  await s.openConsentBulk(host, many(103));
  tick(kindBox(host, "text"));
  await topSave(host).onclick();
  assert.equal(s.calls.length, 1); assert.match(txt(host), /Nothing was saved\. Accept the calling and texting terms/);
  assert.equal(kindBox(host, "text").checked, true); assert.equal(topSave(host).disabled, false);
});

test("single numbers: nothing starts ticked, a blocked number can't be ticked, and no reason is needed", async () => {
  const s = screen(); const host = new FakeNode("div");
  await s.openConsentBulk(host, many(2)); await openNumbers(host);
  assert.deepEqual(s.calls, [["consent_phones", { p_leads: ["L1", "L2"] }]]);
  const [wText, wAi] = ["sms", "ai_call"].map((k) => all(host).find((n) => n.attrs["data-kind"] === k));
  assert.equal(wText.checked, false); assert.equal(wAi.checked, false);
  tick(wText); tick(wAi);
  assert.equal(box(host, "p2").disabled, true); assert.match(txt(host), /Can't take permission: Wrong number/);
  tick(box(host, "p1"));
  assert.match(txt(host), /The owner of this number agreed to texts and AI voice calls from me/);
  await saveBtn(host).onclick();
  const g = s.calls.slice(1);
  assert.deepEqual(g.map((c) => [c[0], c[1].p_point, c[1].p_method ?? c[1].p_source ?? null, c[1].p_evidence ?? c[1].p_note ?? null, c[1].p_attest]),
    [["text_consent_grant", "p1", null, null, true], ["ai_call_consent_grant", "p1", null, null, true]]);
  assert.equal(all(host).some((n) => n.attrs.type === "file" || n.attrs.type === "date" || n.attrs.type === "text"), false, "no proof, date or details boxes");
});

test("Remove permission only offers numbers that have it, and takes it away", async () => {
  const s = screen(); const host = new FakeNode("div");
  await s.openConsentBulk(host, many(2)); await openNumbers(host);
  tick(all(host).find((n) => n.attrs["data-kind"] === "sms"));
  const mode = sel(host, "Add or remove permission"); mode.value = "remove"; mode.onchange();
  assert.equal(box(host, "p1").disabled, true); assert.equal(box(host, "p3").disabled, false);
  tick(box(host, "p3"));
  await saveBtn(host).onclick();
  assert.deepEqual(s.calls.slice(1).map((c) => [c[0], c[1].p_point]), [["text_consent_revoke", "p3"]]);
});

test("Pipeline's selection bar and Work this lead both open Record permission", () => {
  assert.match(slice("function updateBulk(keepWork) {", "\nasync function loadPipeline()"), /text: "Record permission"/);
  assert.match(slice("async function openBlitz(", "\n// runs the plan in order"), /openConsentBulk\(side, rows/);
});

const TERMS = "Accept the calling and texting terms yourself first (Account, Calling and texting).";
const notice = (host) => all(host).find((n) => n.tag === "aside");

test("with no terms accepted, saving Texts sends nothing, keeps the ticks and shows the step; after accepting it saves", async () => {
  let no = true;
  const s = screen({ missing: () => no }); const host = new FakeNode("div");
  await s.openConsentBulk(host, many(3));
  assert.ok(all(host).some((n) => n.textContent === "Show me how"));
  tick(kindBox(host, "ai_voice")); tick(kindBox(host, "text"));
  await topSave(host).onclick();
  assert.equal(s.calls.length, 0); assert.ok(notice(host)); assert.match(txt(host), /Nothing was saved yet/);
  assert.equal(kindBox(host, "text").checked, true); assert.equal(topSave(host).disabled, false);
  no = false; notice(host).ready(); await topSave(host).onclick();
  assert.deepEqual(s.calls.map((c) => [c[0], c[1].p_kinds]), [["lead_consent_set_many", ["ai_voice", "text"]]]);
});

test("AI voice calls, calls and mail save without those terms", async () => {
  const s = screen({ missing: () => true }); const host = new FakeNode("div");
  await s.openConsentBulk(host, many(3));
  for (const k of ["ai_voice", "call", "mail"]) tick(kindBox(host, k));
  await topSave(host).onclick();
  assert.equal(s.calls.length, 1); assert.equal(notice(host), undefined);
});

test("single numbers: texts wait for the terms, and a terms refusal stops at the first number", async () => {
  for (const missing of [true, false]) {
    const s = screen({ missing: () => missing, fail: TERMS }); const host = new FakeNode("div");
    await s.openConsentBulk(host, many(2)); await openNumbers(host);
    const k = all(host).find((n) => n.attrs["data-kind"] === "sms"); tick(k);
    tick(box(host, "p1")); tick(box(host, "p3"));
    await saveBtn(host).onclick();
    assert.equal(s.calls.filter((c) => c[0] === "text_consent_grant").length, missing ? 0 : 1);
    assert.ok(notice(host)); assert.equal(box(host, "p1").checked, true);
  }
});

test("Dec 23 2026: opening Record permission stops below the selected bar, so the title and the AI voice line show", () => {
  const f = slice("function updateBulk(keepWork) {", "\nasync function loadPipeline()");
  assert.match(f, /node\.style\.scrollMarginTop = [^\n]*box\.offsetHeight[^\n]*node\.scrollIntoView\(/);
  assert.match(f, /below\(host\.firstElementChild\);/);
});
