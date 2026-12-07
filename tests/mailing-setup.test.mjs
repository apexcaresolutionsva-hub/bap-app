// Run with: node --test tests/*.test.mjs
// Account > Mailing setup (Dec 3 2026): members can change the return address any time, and the state is saved as its 2-letter code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => { const a = html.indexOf(from); assert.ok(a >= 0, from); const b = html.indexOf(to, a); assert.ok(b > a, to); return html.slice(a, b); };
const mailState = new Function(slice("const US_STATES = {", " };") + " };\n" + slice("function mailState(v) {", "const MAIL_PIECES") + "\nreturn mailState;")();

test("full state names and odd typing become the 2-letter code", () => {
  assert.equal(mailState("TEXAS"), "TX");
  assert.equal(mailState("texas"), "TX");
  assert.equal(mailState(" tx. "), "TX");
  assert.equal(mailState("New  York"), "NY");
  assert.equal(mailState("va"), "VA");
});
test("anything that isn't a state is refused", () => {
  assert.equal(mailState("ZZ"), "");
  assert.equal(mailState("Texass"), "");
  assert.equal(mailState(""), "");
});
test("Account has a Mailing setup panel that is drawn for signed-in members", () => {
  assert.match(html, /id="acctMailing"/);
  assert.match(slice("async function renderAccount() {", "async function alertsToggle("), /mailingPanel\(user\.id\)/);
  assert.match(slice("async function mailingPanel(", "/* ---------- Work this lead"), /return_line2/);
});

// a tiny DOM, enough to draw the panel and press Save
class FakeNode {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.value = ""; this.disabled = false; this.className = "";
    this.classList = { add: () => {}, remove: () => {} }; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "value") this.value = String(v); if (k === "class") this.className = String(v); }
  append(...k) { this.children.push(...k.map((x) => (typeof x === "string" ? { nodeType: 3, text: x } : x))); }
  set textContent(t) { this.children = []; this._t = t; }
  get textContent() { return this._t ?? ""; }
  all() { return [this, ...this.children.filter((c) => c.nodeType === 1).flatMap((c) => c.all())]; }
  text() { return [this._t ?? "", ...this.children.map((c) => (c.nodeType === 1 ? c.text() : c.text))].join(" "); }
}
const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
function loadPanel(row, role, calls) {
  const host = new FakeNode("div");
  const q = (table) => {
    const b = { _t: table, select() { return b; }, eq() { return b; }, limit() { return b; },
      maybeSingle: async () => (table === "org_members" ? { data: { org_id: "o1", role } } : { data: row }),
      update(r) { calls.push(["update", r]); b._r = r; return b; }, insert(r) { calls.push(["insert", r]); b._r = r; return b; },
      single: async () => ({ data: { ...(row || {}), ...b._r } }) };
    return b;
  };
  const src = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n};\n" + slice("const US_STATES = {", " };") + " };\n" +
    slice("function mailState(v) {", "/* ---------- Work this lead");
  const fn = new Function("document", "sb", "$", "PRACTICE", "DEMO", "biz", "bizCache", src + "\nreturn mailingPanel;");
  return { host, panel: fn(document, { from: q }, () => host, false, false, async () => ({}), {}) };
}
const inputs = (host) => host.all().filter((n) => n.tag === "input");
const button = (host, t) => host.all().find((n) => n.tag === "button" && n.text().includes(t));

test("an owner changes a saved address: updated in place, state saved as TX, flags left alone", async () => {
  const calls = [];
  const { host, panel } = loadPanel({ org_id: "o1", enabled: true, practice_mode: false, return_name: "Greg", callback_phone: "2145550100",
    return_line1: "1 New Rd", return_city: "Dallas", return_state: "TEXAS", return_zip: "75201", default_piece: "postcard_6x9" }, "owner", calls);
  await panel("u1");
  const box = inputs(host);
  assert.equal(box.length, 7);
  assert.equal(box[5].value, "TX");   // shown as the code even though TEXAS was saved
  box[2].value = "PO Box 12"; box[5].value = "texas";
  await button(host, "Save mailing setup").onclick();
  const [kind, r] = calls[0];
  assert.equal(kind, "update");
  assert.equal(r.return_line1, "PO Box 12");
  assert.equal(r.return_state, "TX");
  assert.ok(!("enabled" in r) && !("practice_mode" in r));
  assert.match(host.text(), /Saved/);
});
test("a bad state or ZIP is refused before anything is saved", async () => {
  const calls = [];
  const { host, panel } = loadPanel(null, "owner", calls);
  await panel("u1");
  const box = inputs(host);
  ["Ann", "2145550100", "1 Main St", "", "Dallas", "Texass", "75201"].forEach((v, i) => { box[i].value = v; });
  await button(host, "Save mailing setup").onclick();
  assert.equal(calls.length, 0);
  assert.match(host.text(), /2-letter/);
});
test("a team member who isn't owner or admin sees it read-only", async () => {
  const { host, panel } = loadPanel({ org_id: "o1", return_name: "Greg", callback_phone: "1", return_line1: "1 New Rd", return_city: "Dallas", return_state: "TX", return_zip: "75201" }, "member", []);
  await panel("u1");
  assert.equal(inputs(host).length, 0);
  assert.match(host.text(), /owner or an admin/);
});
