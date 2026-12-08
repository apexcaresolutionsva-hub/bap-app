// Run with: node --test tests/*.test.mjs
// Nationwide leads pick list (Dec 8 2026, asked for by Greg at Ark Home Buyers): after counting, the member sees the homes with a
// tick box each, plus Select all / Select none, and Add sends only the ticked homes. Homes already in the pipeline can't be ticked.
// Also guards the pipeline room line, so a limit is stated plainly (what it is and when it resets).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => { const a = html.indexOf(from); assert.ok(a >= 0, from); const b = html.indexOf(to, a); assert.ok(b > a, to); return html.slice(a, b); };

// a tiny DOM, enough to draw the panel and press its buttons
class FakeNode {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.value = ""; this.disabled = false; this.checked = false; this.className = ""; this.style = {};
    const cls = new Set(); this.classList = { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on) => (on ?? !cls.has(c)) ? cls.add(c) : cls.delete(c) }; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "value") this.value = String(v); if (k === "disabled") this.disabled = true;
    if (k === "class") { this.className = String(v); for (const c of String(v).split(/\s+/).filter(Boolean)) this.classList.add(c); } }
  append(...k) { this.children.push(...k.map((x) => (typeof x === "string" ? { nodeType: 3, text: x } : x))); }
  remove() { this.removed = true; }
  set textContent(t) { this.children = []; this._t = t; }
  get textContent() { return this._t ?? ""; }
  all() { return [this, ...this.children.filter((c) => c.nodeType === 1).flatMap((c) => c.all())]; }
  text() { return [this._t ?? "", ...this.children.map((c) => (c.nodeType === 1 ? c.text() : c.text))].join(" "); }
}
function load(answers) {
  const calls = [];
  const body = new FakeNode("body");
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }), body };
  const src = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n};\n" +
    slice("const NAT_TYPES = [", "// where to search") + slice("const NAT_PTYPES = [", "function openNational()") +
    slice("function openNational()", '$("natBtn").onclick = openNational;');
  const natCall = async (b) => { calls.push(b); return structuredClone(answers[b.mode]); };
  const fn = new Function("document", "$", "natCall", "natArea", "filters", "PTYPE_LABELS", "money", "openDetail", "setView", src + "\nreturn { openNational, natRoomText };");
  const api = fn(document, () => ({ value: "" }), natCall, () => ({ area: { zip: "75034" }, label: "ZIP 75034" }), () => ({}), { sfr: "Single family" },
    (v) => "$" + v, () => {}, () => {});
  return { ...api, body, calls };
}
const btn = (root, t) => root.all().find((n) => n.tag === "button" && n.text().trim().startsWith(t));
const boxes = (root) => root.all().filter((n) => n.tag === "input" && n.attrs.type === "checkbox" && /^Add /.test(n.attrs["aria-label"] || ""));
const homes = [
  { id: "h1", address_line: "1 A St", city: "Frisco", state: "TX", ptype: "sfr", signals: ["Pre-foreclosure"] },
  { id: "h2", address_line: "2 B St", city: "Frisco", state: "TX", in_pipeline: true },
  { id: "h3", address_line: "3 C St", city: "Frisco", state: "TX", paid_before: true },
  { id: "h4", address_line: "4 D St", city: "Frisco", state: "TX" },
];
const room = { tier: "member", per_day: 300, used_today: 41, total_cap: null, total: 75 };
const answers = {
  count: { count: 120, cached: false, price: 0, balance: 0, exempt: false, included_left: 400, room },
  preview: { homes, offset: 0, size: 25, more: true, cached: false, price: 0, balance: 0, exempt: false, included_left: 400, room },
  add: { error: null, added: 2, already: 0, not_added: 0, charged: 0, repeat: 0, ids: ["h1", "h4"], room: { ...room, used_today: 43 } },
};

test("count, then Show them: every home gets a tick box, ones already in the pipeline can't be ticked", async () => {
  const p = load(answers); p.openNational();
  await btn(p.body, "Count them first").onclick();
  assert.match(p.body.text(), /120 found in ZIP 75034/);
  assert.match(p.body.text(), /Nothing is added or charged until you tap Add/);
  assert.match(p.body.text(), /You can add 259 more leads to your pipeline today \(300 a day; it resets at midnight UTC, 6 PM Central\)/);
  const show = btn(p.body, "Show them");
  assert.ok(!show.classList.contains("hidden"));
  await show.onclick();
  assert.deepEqual(p.calls.map((c) => c.mode), ["count", "preview"]);
  assert.equal(p.calls[1].max, 25, "shows 25 at a time by default");
  const b = boxes(p.body);
  assert.equal(b.length, 4);
  assert.equal(b[1].disabled, true); assert.match(p.body.text(), /Already in your pipeline/);
  assert.ok(b.every((x) => !x.checked), "nothing is ticked until the member ticks it");
  assert.equal(btn(p.body, "Add").disabled, true);
  assert.match(p.body.text(), /Show 25 more/);
});

test("Select all ticks every home that can be added, Select none clears them, and Add sends only the ticked ones", async () => {
  const p = load(answers); p.openNational();
  await btn(p.body, "Count them first").onclick();
  await btn(p.body, "Show them").onclick();
  const b = boxes(p.body);
  btn(p.body, "Select all").onclick();
  assert.deepEqual(b.map((x) => x.checked), [true, false, true, true]);
  assert.match(btn(p.body, "Add").text(), /Add 3 ticked/);
  btn(p.body, "Select none").onclick();
  assert.ok(b.every((x) => !x.checked));
  b[0].checked = true; b[0].onchange(); b[3].checked = true; b[3].onchange();
  assert.match(btn(p.body, "Add").text(), /Add 2 ticked/);
  assert.match(p.body.text(), /Included in your plan \(400 nationwide leads left this month\)/);
  await btn(p.body, "Add").onclick();
  assert.deepEqual(p.calls.at(-1), { mode: "add", ids: ["h1", "h4"] });
  assert.match(p.body.text(), /2 added to your pipeline/);
  assert.match(p.body.text(), /You can add 257 more/);
  assert.equal(b[0].disabled, true); assert.equal(b[3].disabled, true);
  assert.match(p.body.text(), /Added to your pipeline/);
});

test("a pipeline limit reads as the limit and when it resets, and says the rest weren't charged", async () => {
  const p = load({ ...answers, add: { error: null, added: 1, already: 0, not_added: 1, charged: 0, repeat: 0, ids: ["h1"], room,
    pipeline_error: "You've added 300 leads to your pipeline today, the daily limit. You can add more after midnight UTC (6 PM Central). Leads already added are saved." } });
  p.openNational();
  await btn(p.body, "Count them first").onclick();
  await btn(p.body, "Show them").onclick();
  btn(p.body, "Select all").onclick();
  await btn(p.body, "Add").onclick();
  assert.match(p.body.text(), /1 weren't added and weren't charged: You've added 300 leads to your pipeline today, the daily limit/);
});

test("an error from BAP's data source is shown as sent, and nothing is listed", async () => {
  const p = load({ ...answers, preview: { error: "BAP's nationwide data source didn't answer in time. Nothing was added or charged. Try again in a minute." } });
  p.openNational();
  await btn(p.body, "Count them first").onclick();
  await btn(p.body, "Show them").onclick();
  assert.match(p.body.text(), /didn't answer in time/);
  assert.equal(boxes(p.body).length, 0);
});

test("the room line covers free accounts too", () => {
  const { natRoomText } = load(answers);
  assert.equal(natRoomText({ total_cap: 25, total: 20 }), "Free accounts keep up to 25 leads in the pipeline; you have room for 5 more.");
  assert.equal(natRoomText(null), null);
});
