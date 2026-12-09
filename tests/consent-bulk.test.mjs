// Run with: node --test tests/*.test.mjs
// Guards the Dec 9 2026 ask: "This screen [Pipeline, Work these leads] should have, or somewhere in the pipeline, should have
// the capability to say I got their consent." Record permission lists every phone on the picked leads unticked, never
// unlocks a number the member didn't tick, needs how they said yes, a date and a confirmation, saves one record per number
// through the same server checks as one lead, and can take permission away again.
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
  append(...k) { this.children.push(...k); if (this.tag === "select" && !this.value) { const o = k.find((x) => x.tag === "option"); if (o) this.value = o.value; } }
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
function screen({ confirmAnswer = true, leads = LEADS } = {}) {
  const calls = [], confirms = [];
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const sb = { rpc: async (name, args) => { calls.push([name, args]); return name === "consent_phones" ? { data: leads } : { data: { ok: true } }; },
    storage: { from: () => ({ upload: async () => ({}) }) } };
  const code = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n" + slice("const CONSENT_METHODS = {", "};") + "\n" +
    slice("const rpcErr = ", ";\n") + "\n" + slice("const AI_SOURCES = {", "};") + "\nlet aiOrgId = null;\n" + slice("async function openConsentBulk(", "\n}\n");
  const fn = new Function("document", "sb", "confirm", "setTimeout", code + "\nreturn { openConsentBulk };");
  const mod = fn(document, sb, (t) => { confirms.push(t); return confirmAnswer; }, (f) => f());
  return { ...mod, calls, confirms };
}
const box = (host, id) => all(host).find((n) => n.tag === "input" && n.attrs["data-point"] === id);
const saveBtn = (host) => all(host).find((n) => n.tag === "button" && /^(Save permission|Remove permission) for/.test(n.textContent) || n.tag === "button" && /^Remove permission from/.test(n.textContent));
const attestBox = (host) => all(host).find((n) => n.tag === "label" && n.style && n.attrs.style && /flex-start/.test(n.attrs.style)).children[0];
const sel = (host, label) => all(host).find((n) => n.tag === "select" && n.attrs["aria-label"] === label);

test("every number is listed unticked, a number that can't take permission can't be ticked, and nothing is saved yet", async () => {
  const s = screen(); const host = new FakeNode("div");
  await s.openConsentBulk(host, [{ lead_id: "L1" }, { lead_id: "L2" }]);
  assert.deepEqual(s.calls, [["consent_phones", { p_leads: ["L1", "L2"] }]]);
  for (const id of ["p1", "p2", "p3"]) assert.equal(box(host, id).checked, false, id);
  assert.equal(box(host, "p2").disabled, true);
  assert.match(txt(host), /Can't take permission: Wrong number/);
  assert.match(txt(host), /Do Not Call list/); assert.match(txt(host), /OK to text/);
  assert.match(txt(host), /skip trace stay locked until you do this/);
  assert.equal(saveBtn(host).disabled, true);
});

test("saving needs how they said yes and the confirmation, asks once more, then saves only the ticked numbers", async () => {
  const s = screen(); const host = new FakeNode("div");
  await s.openConsentBulk(host, [{ lead_id: "L1" }, { lead_id: "L2" }]);
  box(host, "p1").checked = true; box(host, "p1").onchange();
  const save = saveBtn(host);
  assert.equal(save.textContent, "Save permission for 1 number");
  sel(host, "How they gave permission to text").value = "";      // nothing picked yet (the fake select picks an option on its own)
  await save.onclick();
  assert.match(txt(host), /Pick how they said yes to texts/);
  sel(host, "How they gave permission to text").value = "inbound_call";
  await save.onclick();
  assert.match(txt(host), /Check the box to confirm/);
  attestBox(host).checked = true;
  await save.onclick();
  assert.equal(s.confirms.length, 1);
  assert.match(s.confirms[0], /Record permission for texts on 1 number on 1 lead\?/);
  assert.match(s.confirms[0], /really said yes/);
  const grants = s.calls.filter((c) => c[0] !== "consent_phones");
  assert.equal(grants.length, 1);
  assert.equal(grants[0][0], "text_consent_grant");
  assert.equal(grants[0][1].p_point, "p1"); assert.equal(grants[0][1].p_method, "inbound_call"); assert.equal(grants[0][1].p_attest, true);
  assert.match(grants[0][1].p_evidence, /^Given \d{4}-\d{2}-\d{2}/);
});

test("saying no at the last question saves nothing", async () => {
  const s = screen({ confirmAnswer: false }); const host = new FakeNode("div");
  await s.openConsentBulk(host, [{ lead_id: "L1" }]);
  box(host, "p1").checked = true; box(host, "p1").onchange();
  sel(host, "How they gave permission to text").value = "phone_call";
  attestBox(host).checked = true;
  await saveBtn(host).onclick();
  assert.equal(s.calls.length, 1);
});

test("AI calls need where the written OK is, and save as AI-call permission", async () => {
  const s = screen(); const host = new FakeNode("div");
  await s.openConsentBulk(host, [{ lead_id: "L1" }, { lead_id: "L2" }]);
  const [wText, wAi] = ["sms", "ai_call"].map((k) => all(host).find((n) => n.attrs["data-kind"] === k));
  wText.checked = false; wAi.checked = true; wAi.onchange();
  box(host, "p1").checked = true; box(host, "p3").checked = true; box(host, "p3").onchange();
  sel(host, "Where the written permission for AI calls came from").value = "";
  attestBox(host).checked = true;
  await saveBtn(host).onclick();
  assert.match(txt(host), /Pick where their written OK for AI calls is/);
  sel(host, "Where the written permission for AI calls came from").value = "mailer_reply";
  await saveBtn(host).onclick();
  const grants = s.calls.filter((c) => c[0] !== "consent_phones");
  assert.deepEqual(grants.map((c) => [c[0], c[1].p_point, c[1].p_source]), [["ai_call_consent_grant", "p1", "mailer_reply"], ["ai_call_consent_grant", "p3", "mailer_reply"]]);
  assert.match(s.confirms[0], /AI calls on 2 numbers on 2 leads/);
});

test("Remove permission only offers numbers that have it, and takes it away", async () => {
  const s = screen(); const host = new FakeNode("div");
  await s.openConsentBulk(host, [{ lead_id: "L1" }, { lead_id: "L2" }]);
  const mode = sel(host, "Add or remove permission"); mode.value = "remove"; mode.onchange();
  assert.equal(box(host, "p1").disabled, true);
  assert.equal(box(host, "p3").disabled, false);
  box(host, "p3").checked = true; box(host, "p3").onchange();
  attestBox(host).checked = true;
  await saveBtn(host).onclick();
  assert.match(s.confirms[0], /Remove permission for texts on 1 number/);
  assert.deepEqual(s.calls.filter((c) => c[0] !== "consent_phones").map((c) => [c[0], c[1].p_point]), [["text_consent_revoke", "p3"]]);
});

test("Pipeline's selection bar and Work this lead both open Record permission", () => {
  assert.match(slice("function updateBulk(keepWork) {", "\nasync function loadPipeline()"), /text: "Record permission"/);
  assert.match(slice("async function openBlitz(", "\n// runs the plan in order"), /openConsentBulk\(side, rows/);
});
