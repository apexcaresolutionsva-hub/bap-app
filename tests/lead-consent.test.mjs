// Run with: node --test tests/*.test.mjs
// Guards the Dec 9 2026 ask: "consent can come from anything. I could have met these people in person... All I need to do is check
// off that I got consent." The lead view shows one box each for calls, texts, AI voice calls and mail; a tick needs how they got it
// and saves through lead_consent_set; unticking asks first and keeps the history; practice mode saves nothing.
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
    this.checked = false; this.value = ""; this.style = {}; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "value") this.value = String(v); }
  append(...k) { this.children.push(...k); }
  remove() { this.removed = true; }
}
const all = (n) => n && n.children ? [n, ...n.children.flatMap(all)] : [];
const txt = (n) => n == null ? "" : typeof n === "string" ? n : n.nodeType === 3 ? n.text : (n.textContent || "") + " " + (n.children || []).map(txt).join(" ");

function screen({ status, practice = false, confirmAnswer = true, fail = null, noTerms = false } = {}) {
  const calls = [], confirms = []; let refreshed = 0;
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const sb = { rpc: async (name, args) => { calls.push([name, args]);
    if (name === "lead_consent_status") return { data: status };
    if (fail === name) return { error: { message: "Consent can only be recorded by a person on the team, not by an agent." } };
    return { data: { ok: true } }; } };
  const code = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n" + slice("const rpcErr = ", ";\n") + "\n" +
    slice("const LEAD_CONSENT_KINDS = ", ";\n") + "\n" + slice("async function leadConsentBox(", "\n}\n");
  const fn = new Function("document", "sb", "confirm", "PRACTICE", "DEMO", "when", "outreachMissing", "outreachTermsNotice", "showMeHow", code + "\nreturn { leadConsentBox };");
  const mod = fn(document, sb, (t) => { confirms.push(t); return confirmAnswer; }, practice, false, (t) => "Dec 9", async () => noTerms,
    (ready, cancel) => { const n = document.createElement("aside"); n.ready = ready; n.cancel = cancel; return n; },
    () => { const b = document.createElement("button"); b.textContent = "Show me how"; return b; });
  return { ...mod, calls, confirms, refresh: () => { refreshed++; }, get refreshed() { return refreshed; } };
}
const box = (host, kind) => all(host).find((n) => n.tag === "input" && n.attrs["data-consent"] === kind);
const button = (host, text) => all(host).find((n) => n.tag === "button" && n.textContent === text);
const howInput = (host) => all(host).find((n) => n.tag === "input" && n.attrs.type === "text");

const EMPTY = { current: {}, history: [] };
const TICKED = { current: { ai_voice: { how: "Met them at the house", by: "Dwayne", at: "2026-12-09T20:00:00Z" } },
  history: [{ kind: "ai_voice", how: "Met them at the house", by: "Dwayne", at: "2026-12-09T20:00:00Z" },
            { kind: "call", how: "Phone call with the son", by: "Dwayne", at: "2026-12-08T20:00:00Z", removed_at: "2026-12-09T10:00:00Z", removed_note: "wrong person" }] };

test("shows one box each for calls, texts, AI voice calls and mail, ticked from what's on file", async () => {
  const s = screen({ status: TICKED });
  const host = await s.leadConsentBox("L1", s.refresh);
  assert.deepEqual(s.calls, [["lead_consent_status", { p_lead: "L1" }]]);
  for (const k of ["call", "text", "ai_voice", "mail"]) assert.ok(box(host, k), k + " box missing");
  assert.equal(box(host, "ai_voice").checked, true);
  assert.equal(box(host, "call").checked, false);
  assert.match(txt(host), /Met them at the house/);
  assert.match(txt(host), /Consent history \(2\)/);
  assert.match(txt(host), /unticked Dec 9: wrong person/);
  assert.match(txt(host), /Do Not Call, litigator and opt-out checks still apply/);
});

test("Dec 23 2026: a tick alone saves right away, asks nothing else, and redraws", async () => {
  const s = screen({ status: EMPTY });
  const host = await s.leadConsentBox("L1", s.refresh);
  const cb = box(host, "call"); cb.checked = true; await cb.onchange();
  assert.deepEqual(s.calls[1], ["lead_consent_set", { p_lead: "L1", p_kind: "call", p_how: null }]);
  assert.equal(howInput(host), undefined); assert.equal(s.confirms.length, 0); assert.equal(s.refreshed, 1);
});

test("a note is optional, can be added after the tick, and an empty one isn't saved", async () => {
  const s = screen({ status: TICKED });
  const host = await s.leadConsentBox("L1", s.refresh);
  button(host, "Add a note").onclick();
  await button(host, "Save note").onclick();
  assert.equal(s.calls.length, 1);
  howInput(host).value = "  Met the owner in person  ";
  await button(host, "Save note").onclick();
  assert.deepEqual(s.calls[1], ["lead_consent_set", { p_lead: "L1", p_kind: "ai_voice", p_how: "Met the owner in person" }]);
});

test("unticking asks first; saying no keeps the tick", async () => {
  const s = screen({ status: TICKED, confirmAnswer: false });
  const host = await s.leadConsentBox("L1", s.refresh);
  const cb = box(host, "ai_voice"); cb.checked = false; await cb.onchange();
  assert.equal(s.confirms.length, 1); assert.equal(cb.checked, true); assert.equal(s.calls.length, 1);
});

test("unticking after a yes revokes through lead_consent_revoke", async () => {
  const s = screen({ status: TICKED });
  const host = await s.leadConsentBox("L1", s.refresh);
  const cb = box(host, "ai_voice"); cb.checked = false; await cb.onchange();
  assert.deepEqual(s.calls[1], ["lead_consent_revoke", { p_lead: "L1", p_kind: "ai_voice", p_note: null }]);
  assert.equal(s.refreshed, 1);
});

test("a refused save shows the reason and doesn't redraw", async () => {
  const s = screen({ status: EMPTY, fail: "lead_consent_set" });
  const host = await s.leadConsentBox("L1", s.refresh);
  const cb = box(host, "mail"); cb.checked = true; await cb.onchange();
  assert.match(txt(host), /not by an agent/); assert.equal(s.refreshed, 0);
  assert.equal(cb.checked, false, "a tick that didn't save doesn't stay ticked"); assert.equal(cb.disabled, false);
});

test("practice mode and a missing migration show nothing and save nothing", async () => {
  const p = screen({ status: EMPTY, practice: true });
  const h1 = await p.leadConsentBox("L1", p.refresh);
  assert.equal(p.calls.length, 0); assert.equal(h1.children.length, 0);
  const m = screen({ status: null });
  const h2 = await m.leadConsentBox("L1", m.refresh);
  assert.equal(h2.children.length, 0);
});

test("the lead panel shows the consent box", () => {
  assert.match(slice("async function renderPipePanel(", "\n}\n"), /pp\.append\(await leadConsentBox\(L\.id, /);
});

test("Dec 22 2026: with no terms accepted, a Texts tick says so before saving, then carries on with the same tick", async () => {
  const s = screen({ status: EMPTY, noTerms: true });
  const host = await s.leadConsentBox("L1", s.refresh);
  assert.ok(button(host, "Show me how"));
  const cb = box(host, "text"); cb.checked = true; await cb.onchange();
  const n = all(host).find((x) => x.tag === "aside");
  assert.ok(n, "the notice shows"); assert.equal(s.calls.length, 1);
  n.ready(); await new Promise((r) => setImmediate(r));
  assert.deepEqual(s.calls[1], ["lead_consent_set", { p_lead: "L1", p_kind: "text", p_how: null }]); assert.equal(s.refreshed, 1);
});

test("the other boxes don't need those terms, and Not now unticks Texts", async () => {
  const s = screen({ status: EMPTY, noTerms: true });
  const host = await s.leadConsentBox("L1", s.refresh);
  const c = box(host, "call"); c.checked = true; await c.onchange();
  assert.equal(all(host).find((x) => x.tag === "aside"), undefined);
  const t = box(host, "text"); t.checked = true; await t.onchange();
  all(host).find((x) => x.tag === "aside").cancel();
  assert.equal(t.checked, false); assert.equal(t.disabled, false);
});
