// Run with: node --test tests/*.test.mjs
// Nationwide leads: "No open mortgage on record" (Dec 30 2026). Guards what the panel sends (only when ticked, alone or with lead types), and
// that a missing loan record is never shown as proof that nothing is owed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => { const a = html.indexOf(from); assert.ok(a >= 0, from); const b = html.indexOf(to, a); assert.ok(b > a, to); return html.slice(a, b); };

class FakeNode {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.value = ""; this.checked = false; this.style = {};
    const cls = new Set(); this.classList = { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on) => (on ?? !cls.has(c)) ? cls.add(c) : cls.delete(c) }; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "value") this.value = String(v); if (k === "class") for (const c of String(v).split(/\s+/).filter(Boolean)) this.classList.add(c); }
  append(...k) { this.children.push(...k.filter((x) => x != null).map((x) => (typeof x === "string" ? { nodeType: 3, text: x } : x))); }
  remove() {}
  set textContent(t) { this.children = []; this._t = t; }
  get textContent() { return this._t ?? ""; }
  all() { return [this, ...this.children.filter((c) => c.nodeType === 1).flatMap((c) => c.all())]; }
  text() { return [this._t ?? "", ...this.children.map((c) => (c.nodeType === 1 ? c.text() : c.text))].join(" "); }
}
function open(homes) {
  const calls = [], body = new FakeNode("body");
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }), body };
  const src = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n};\n" + slice("const NAT_TYPES = [", "// where to search") +
    slice("const NAT_PTYPES = [", "function openNational()") + slice("function openNational()", '$("natBtn").onclick = openNational;');
  const answers = { count: { count: 40 }, preview: { homes: homes || [{ id: "h1", address_line: "1 A St", no_mortgage: true }, { id: "h2", address_line: "2 B St", signals: ["tax lien"], no_mortgage: false }, { id: "h3", address_line: "3 C St" }], offset: 0, size: 25, more: false } };
  new Function("document", "$", "natCall", "natArea", "filters", "PTYPE_LABELS", "money", "openDetail", "setView", src + "\nopenNational();")(document, () => ({ value: "" }),
    async (b) => { calls.push(b); return structuredClone(answers[b.mode]); }, () => ({ area: { zip: "23504" }, label: "ZIP 23504" }), () => ({}), {}, (v) => "$" + v, () => {}, () => {});
  const btn = (t) => body.all().find((n) => n.tag === "button" && n.text().trim().startsWith(t));
  const tick = (v, on) => { const i = body.all().find((n) => n.tag === "input" && n.value === v); i.checked = on; i.onchange(); };
  return { body, calls, btn, tick };
}

test("not ticked: nothing about mortgages is sent or said, so searches stay as they were", async () => {
  const p = open(); await p.btn("Count them first").onclick();
  assert.ok(!("free_clear" in p.calls[0])); assert.doesNotMatch(p.body.text(), /isn't proof/);
});
test("ticked with a lead type: count and show both send it, and the words say it isn't proof", async () => {
  const p = open(); p.tick("free_clear", true);
  assert.match(p.body.text(), /That isn't proof.*title search/); assert.match(p.body.text(), /match that lead type and have no open mortgage/);
  await p.btn("Count them first").onclick(); await p.btn("Show them").onclick();
  assert.deepEqual(p.calls.map((c) => [c.mode, c.free_clear, c.types]), [["count", true, ["pre_foreclosure"]], ["preview", true, ["pre_foreclosure"]]]);
});
test("works with no lead type; with neither, nothing is sent", async () => {
  const p = open(); p.tick("pre_foreclosure", false);
  await p.btn("Count them first").onclick(); assert.equal(p.calls.length, 0); assert.match(p.body.text(), /Tick at least one lead type, or No open mortgage/);
  p.tick("free_clear", true); await p.btn("Count them first").onclick();
  assert.deepEqual(p.calls[0].types, []); assert.equal(p.calls[0].free_clear, true);
});
test("only homes whose loan record came back empty get the badge", async () => {
  const p = open(); await p.btn("Count them first").onclick(); await p.btn("Show them").onclick();
  const badges = p.body.all().filter((n) => n.tag === "span" && n.text().trim() === "No open mortgage on record");
  assert.equal(badges.length, 1); assert.match(badges[0].attrs.title, /isn't proof/);
});
test("the lead page says where the loan answer came from, and the loan record beats the estimate", () => {
  const block = slice('const loan = p.loan_record', "const photoBox");
  assert.match(block, /loan\.no_mortgage \? NO_MORTGAGE_NOTE/); assert.match(block, /s\.m & 128 && !loan/);
});
