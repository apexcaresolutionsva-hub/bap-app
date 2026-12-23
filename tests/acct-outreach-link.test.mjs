// Run with: node --test tests/*.test.mjs
// Dec 9 2026: "Accept the calling and texting terms yourself first (Account, Calling and texting)." has to be clickable and
// open Account > Calling and texting. The words come from the server too, so a watcher links any line that shows them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => { const a = html.indexOf(from); assert.ok(a >= 0, from); const b = html.indexOf(to, a); assert.ok(b > a, to); return html.slice(a, b); };

// a tiny DOM: `children` holds elements only, like the browser
class N {
  constructor(tag, text = "", inAcct = false) { this.tag = tag; this.nodeType = 1; this.children = []; this.attrs = {}; this._t = text; this.inAcct = inAcct;
    this.classList = { add() {}, remove() {}, contains: () => false }; }
  get textContent() { return this._t + this.children.map((c) => c.textContent).join(""); }
  set textContent(t) { this._t = t; this.children = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...k) { for (const x of k) { if (typeof x === "string" || x.nodeType === 3) this._t += typeof x === "string" ? x : x.text; else this.children.push(x); } }
  closest(sel) { return sel === "#acct" && this.inAcct ? this : null; }
  querySelectorAll() { return this.children.flatMap((c) => [c, ...c.querySelectorAll()]); }
}
function load() {
  const calls = [], timers = [];
  const document = { createElement: (t) => new N(t), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const code = slice("const el = (tag, attrs = {}, ...kids) => {", "\n};") + "\n};\n" +
    slice("const ACCT_OUTREACH_RE =", "if (typeof MutationObserver");
  const fn = new Function("document", "setView", "$", "setInterval", "clearInterval", code + "\nreturn { acctOutreachLink, acctOutreachScan, openOutreachSettings };");
  const panel = new N("div"); panel.scrollIntoView = () => calls.push(["scroll"]);
  const mod = fn(document, (v) => calls.push(["view", v]), (id) => (id === "acctOutreach" ? panel : null),
    (f) => { timers.push(f); return 1; }, () => {});
  return { ...mod, calls, tick: () => timers.splice(0).forEach((f) => f()) };
}

test("the Consent box's red line gets a link that opens Account > Calling and texting", () => {
  const m = load();
  const line = new N("span", "Accept the calling and texting terms yourself first (Account, Calling and texting).");
  assert.equal(m.acctOutreachLink(line), true);
  const btn = line.children[0];
  assert.equal(btn.textContent, "Open Calling and texting");
  btn.onclick({ preventDefault() {} });
  m.tick();
  assert.deepEqual(m.calls, [["view", "acct"], ["scroll"]]);
});

test("the dialer's and the state message's wording are linked too; other lines are left alone", () => {
  const m = load();
  for (const t of ["Accept the calling and texting terms yourself first.",
    "Your company's owner or an admin needs to accept the calling and texting terms in Account first.",
    "TX isn't one of your calling states. Add it in Account, Calling and texting."]) assert.equal(m.acctOutreachLink(new N("p", t)), true, t);
  assert.equal(m.acctOutreachLink(new N("p", "Calling and texting terms")), false);
  assert.equal(m.acctOutreachLink(new N("p", "Saving…")), false);
});

test("a line is linked once, and never on the Account page itself", () => {
  const m = load();
  const line = new N("span", "Accept the calling and texting terms yourself first.");
  m.acctOutreachLink(line); m.acctOutreachLink(line);
  assert.deepEqual(line.children.map((c) => c.textContent), ["Open Calling and texting", "Show me how"]);
  assert.equal(m.acctOutreachLink(new N("p", "Accept the calling and texting terms yourself first.", true)), false);
});

test("a whole panel added at once is scanned down to the message line", () => {
  const m = load();
  const box = new N("div"), msg = new N("span", "Accept the calling and texting terms yourself first (Account, Calling and texting).");
  box.append(new N("h3", "Consent"), msg);
  m.acctOutreachScan(box);
  assert.equal(msg.children.length, 2);
  assert.equal(box.children.length, 2);
});

test("the watcher is wired to the page", () => {
  assert.match(html, /new MutationObserver\(\(ms\) => \{[\s\S]{0,400}acctOutreachScan\(n\)/);
});

test("Dec 22 2026: Training has the how-to page, and its words never set off the link watcher", () => {
  assert.match(html, /h: "Set up calling and texting", guide: true/);
  const guide = slice("function outreachGuide(", "function openOutreachGuide(") + slice("function outreachTermsNotice(", "\n}\n");
  assert.doesNotMatch(guide.replace(/^\s*\/\/.*$/gm, ""), /accept the calling and texting terms|Account, Calling and texting/i);
});

test("Dec 23 2026: the how-to page matches the one-tick screen and says how to get the AI calling", () => {
  const guide = slice("function outreachGuide(", "function openOutreachGuide(");
  for (const w of [/One tick covers every lead you picked/, /Record permission/, /AI seller calls/, /Optional settings/, /Call with AI/, /Call selected with AI/, /Call selected myself/]) assert.match(guide, w);
  assert.doesNotMatch(guide, /needs their yes in writing|how you got it/);
  assert.match(html, /text: "Optional settings"/); assert.match(html, /text: "Call with AI"/);   // the page names real buttons
});
