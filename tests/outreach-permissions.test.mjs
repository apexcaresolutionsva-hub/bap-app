// Run with: node --test tests/*.test.mjs
// The calling and texting permissions form (migration 089): the company picks its states, registration states need
// "registered" with a number or "exempt" with a reason, and every other person accepts the terms personally.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => { const a = html.indexOf(from); assert.ok(a >= 0, from); const b = html.indexOf(to, a); assert.ok(b > a, to); return html.slice(a, b); };

class FakeNode {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.value = ""; this.checked = false; this.disabled = false; this.classList = { add() {}, remove() {} }; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "checked") this.checked = !!v; if (k === "value") this.value = String(v); }
  append(...k) { this.children.push(...k); }
  set textContent(t) { this.children = t ? [{ nodeType: 3, text: t }] : []; this._t = t; }
  get textContent() { return this._t ?? ""; }
  all() { return [this, ...this.children.filter((c) => c.nodeType === 1).flatMap((c) => c.all())]; }
  text() { return [this._t ?? "", ...this.children.map((c) => (c.nodeType === 1 ? c.text() : c.text))].join(" "); }
}
const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };

function load(status, calls) {
  const sb = { rpc: async (name, args) => { calls.push([name, args]); return name === "my_outreach_status" ? { data: status } : { data: { ok: true } }; } };
  const src = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n};\n" +
    "const rpcErr = (r) => (r.error && (r.error.message || String(r.error))) || '';\n" +
    slice("async function outreachTermsForm(onDone, focusState) {", "async function outreachTermsFormV1(");
  return new Function("document", "sb", src + "\nreturn outreachTermsForm;")(document, sb);
}

const STATES = [{ state: "GA", registration: false }, { state: "IL", registration: false }, { state: "NV", registration: false, paused: true },
  { state: "TX", registration: true, note: "Texas SOS" }];
const base = { all_states: STATES, terms_version: 2, terms: "terms", can_manage: true, attested: false, personal_ok: false, kinds: [], states: [] };
const checkboxes = (box) => box.all().filter((n) => n.attrs.type === "checkbox");
const button = (box, label) => box.all().find((n) => n.tag === "button" && n.textContent === label);

test("first time: every state that needs no registration is ticked, registration and paused states are not", async () => {
  const calls = [];
  const box = await load(base, calls)(null);
  const grid = box.all().filter((n) => n.tag === "label" && n.children.some((c) => c.nodeType === 1 && /^(GA|IL|NV|TX)\*?$/.test(c.textContent)));
  const ticked = Object.fromEntries(grid.map((l) => [l.children[1].textContent.replace("*", ""), l.children[0].checked]));
  assert.deepEqual(ticked, { GA: true, IL: true, NV: false, TX: false });
});

test("saving sends the picked states and each registration state's number", async () => {
  const calls = [];
  let done = 0;
  const box = await load(base, calls)(() => done++);
  const tx = box.all().find((n) => n.tag === "label" && n.children[1]?.textContent === "TX*").children[0];
  tx.checked = true; tx.onchange();
  const detail = box.all().find((n) => n.tag === "input" && n.placeholder === "TX registration number");
  assert.ok(detail, "TX asks for its registration number once ticked");
  detail.value = "TX-555";
  checkboxes(box).at(-1).checked = true;                    // accept the terms
  await button(box, "Save and accept").onclick();
  const [name, args] = calls.at(-1);
  assert.equal(name, "outreach_set_permissions");
  assert.deepEqual(args.p_states, ["GA", "IL", "TX"]);
  assert.deepEqual(args.p_registrations, { TX: { status: "registered", number: "TX-555" } });
  assert.deepEqual(args.p_kinds, ["call"]);
  assert.equal(done, 1);
});

test("a team member who isn't an admin accepts the terms personally", async () => {
  const calls = [];
  const box = await load({ ...base, can_manage: false, attested: true }, calls)(null);
  checkboxes(box).at(-1).checked = true;
  await button(box, "Accept").onclick();
  assert.equal(calls.at(-1)[0], "outreach_personal_ack");
});
