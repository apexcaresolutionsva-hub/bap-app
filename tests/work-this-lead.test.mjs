// Run with: node --test tests/*.test.mjs
// Guards the Dec 2 2026 report: "I thought there was a button here for Work this lead." A lead outside the pipeline only had
// Add to pipeline, and three offer letters drafted for Norfolk owners sat in BAP's mailer with no way to see them on the lead.
// Now Work this lead adds the lead and opens Mail the owner on a letter, and a drafted letter shows on its lead with
// Read it and Mail it (Mail it asks first and only then releases the held letter, migration 109).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (startText, endText) => {
  const s = html.indexOf(startText); assert.ok(s >= 0, startText + " not found");
  return html.slice(s, html.indexOf(endText, s) + endText.length);
};

class FakeNode {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.nodeType = 1; this.textContent = ""; this.className = ""; this.disabled = false; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...k) { this.children.push(...k); }
  remove() { this.removed = true; }
  scrollIntoView() {}
}
const text = (n) => n == null ? "" : n.nodeType === 3 ? n.text : (n.textContent || "") + " " + n.children.filter((c) => !c.removed).map(text).join(" ");
const all = (n) => n && n.children ? [n, ...n.children.flatMap(all)] : [];
const button = (box, label) => all(box).find((n) => n.tag === "button" && !n.removed && n.textContent === label);

function load({ confirmAnswer = true } = {}) {
  const calls = [];
  const document = { createElement: (t) => new FakeNode(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const sb = { rpc: async (name, args) => { calls.push([name, args]); return { data: { status: "queued", changed: true } }; } };
  const src = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n" +
    slice("const LETTER_STATE = {", "};") + "\n" + slice("function draftLetterRow(d, setup) {", "\n}\n");
  const fn = new Function("document", "sb", "confirm", src + "\nreturn { el, draftLetterRow };");
  return { ...fn(document, sb, () => confirmAnswer), calls };
}

const HELD = { id: "e98", to_name: "Earl Moore", to_address: "2541 7th Ave Apt 7K, New York, NY, 10039-3526", status: "held",
  body_html: "<p>Dear Mr. Moore,</p>", created_at: "2026-12-02T18:09:38Z" };

test("a lead outside the pipeline offers Work this lead, which adds it and opens the mailer on a letter", () => {
  const panel = slice("async function renderPipePanel(propertyId, pp) {", "pp.append(el(\"h3\", { text: \"In your pipeline\" }));");
  assert.match(panel, /text: "Work this lead"/);
  assert.match(panel, /add_to_pipeline/);
  assert.match(panel, /if \(letter\) mailFocus = propertyId;/);
  assert.match(panel, /Nothing is mailed until you press Mail it/);
  const mail = slice("async function renderMailSection(", "\nasync function servicePrices(");
  assert.match(mail, /const focus = mailFocus === propertyId; if \(focus\) mailFocus = null;/);
  assert.match(mail, /piece\.value = "letter"/);
  // opening the mailer never mails: the only mail calls stay behind their own buttons
  const focusBlock = mail.slice(mail.indexOf("if (focus) {"));
  assert.doesNotMatch(focusBlock.slice(0, focusBlock.indexOf("\n  }\n")), /mail_queue|mail_letter_approve|doSend/);
});

test("a held drafted letter shows who it goes to, can be read, and mails only after the member confirms", async () => {
  const { el, draftLetterRow, calls } = load();
  const setup = el("div");
  const row = draftLetterRow({ ...HELD }, setup);
  const t = text(row);
  assert.match(t, /Letter to Earl Moore: drafted, waiting for you to mail it/);
  assert.match(t, /2541 7th Ave Apt 7K, New York, NY/);
  button(row, "Read it").onclick();
  const fr = setup.children[0];
  assert.equal(fr.tag, "iframe");
  assert.equal(fr.attrs.sandbox, "", "the letter's HTML is shown sandboxed");
  assert.equal(fr.srcdoc, "<p>Dear Mr. Moore,</p>");
  assert.deepEqual(calls, [], "reading never mails");
  await button(row, "Mail it").onclick();
  assert.deepEqual(calls, [["mail_letter_approve", { p_id: "e98" }]]);
  assert.match(text(row), /approved, it mails within a business day/);
  assert.equal(button(row, "Mail it"), undefined);
});

test("Mail it does nothing when the member says no", async () => {
  const { el, draftLetterRow, calls } = load({ confirmAnswer: false });
  const row = draftLetterRow({ ...HELD }, el("div"));
  await button(row, "Mail it").onclick();
  assert.deepEqual(calls, []);
});

test("a letter that already went out has no Mail it button", () => {
  const { el, draftLetterRow } = load();
  const row = draftLetterRow({ ...HELD, status: "sent", processed_at: "2026-12-03T15:00:00Z" }, el("div"));
  assert.match(text(row), /mailed/);
  assert.equal(button(row, "Mail it"), undefined);
});
