// Run with: node --test tests/*.test.mjs
// "Your counties" (daily county email) is for Pro and Team members only (owner's call, Dec 1 2026). The database enforces it
// (bap-scraper migration 088); this checks the Account page shows it: Pro and Team can add counties, everyone else sees a lock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const slice = (from, to) => {
  const a = html.indexOf(from); assert.ok(a >= 0, from + " not found");
  const b = html.indexOf(to, a); assert.ok(b > a, to + " not found");
  return html.slice(a, b);
};
const fn = (name) => slice("function " + name + "(", "\n}\n") + "\n}";

// a tiny stand-in for the DOM: enough for el() and countiesPanel()
function fakeDoc() {
  const node = (tag) => {
    const n = { tag, nodeType: 1, kids: [], attrs: {}, className: "", _text: "", classList: { add() {}, remove() {} },
      append(...ks) { for (const k of ks) if (k != null) n.kids.push(typeof k === "string" ? { tag: "#text", _text: k, kids: [] } : k); },
      setAttribute(k, v) { n.attrs[k] = v; }, scrollIntoView() {},
      set textContent(v) { n._text = v; n.kids = []; }, get textContent() { return n._text + n.kids.map((k) => k.textContent ?? k._text).join(""); } };
    return n;
  };
  return { createElement: node, createTextNode: (t) => ({ tag: "#text", nodeType: 3, _text: t, kids: [], textContent: t }) };
}
const all = (n, out = []) => { out.push(n); for (const k of n.kids || []) all(k, out); return out; };

async function panel({ allowed, mine = [], pro088 = true, plan = "free", native = false }) {
  const document = fakeDoc();
  const host = document.createElement("div"), bill = document.createElement("div");
  const writes = [];
  const q = () => {
    const c = { select: () => c, eq: () => c, limit: () => c, maybeSingle: async () => ({ data: { org_id: "o1", role: "owner" } }),
      delete: () => c, upsert: async (row) => { writes.push(row); return { error: null }; } };
    return c;
  };
  const sb = {
    rpc: async (name) => {
      if (name === "my_county_preview") return { data: mine, error: null };
      if (name === "my_county_alerts") return pro088 ? { data: allowed, error: null } : { data: null, error: { message: "function not found" } };
      if (name === "my_billing") return { data: { plan }, error: null };
      if (name === "lead_counties") return { data: [{ county: "Tarrant", states: "TX", value: "TX|Tarrant" }], error: null };
      if (name === "my_mail_proposals") return { data: [], error: null };
      throw new Error("unexpected rpc " + name);
    },
    from: q,
  };
  const src = slice("const el = (tag", "\n};\n") + "\n};\n" +
    "const WATCH_KINDS = [];\nconst KINDS = {};\nasync " + fn("countyAlertsAllowed") + "\nasync " + fn("countiesPanel") +
    "\nreturn countiesPanel;";
  const $ = (id) => id === "acctCounties" ? host : id === "billPanel" ? bill : null;
  const countiesPanel = new Function("document", "sb", "$", "NATIVE", "rpcErr", "readFailed", "title", "daysUntil", src)(
    document, sb, $, native, (e) => String(e.error && e.error.message), () => false, (s) => s, () => 0);
  await countiesPanel("u1");
  const nodes = all(host);
  return {
    text: host.textContent,
    buttons: nodes.filter((n) => n.tag === "button").map((n) => n._text),
    hasPicker: nodes.some((n) => n.tag === "input" && n.attrs.list === "acctCountyList"),
  };
}

test("a Pro or Team member can pick counties", async () => {
  const p = await panel({ allowed: true });
  assert.ok(p.hasPicker);
  assert.ok(p.buttons.includes("Add county"));
  assert.doesNotMatch(p.text, /Locked/);
});

test("anyone else sees the lock and an upgrade button, with no picker and no mail autopilot", async () => {
  const p = await panel({ allowed: false });
  assert.equal(p.hasPicker, false);
  assert.match(p.text, /Locked: county emails are for Pro and Team members/);
  assert.deepEqual(p.buttons, ["Upgrade to Pro"]);
  assert.doesNotMatch(p.text, /Mail autopilot/);
});

test("in the iPhone app the lock shows without an upgrade button", async () => {
  const p = await panel({ allowed: false, native: true });
  assert.match(p.text, /Locked/);
  assert.deepEqual(p.buttons, []);
});

test("a member who dropped Pro still sees old counties and can remove them, but can't add", async () => {
  const p = await panel({ allowed: false, mine: [{ state: "TX", county: "Dallas", new_7d: 3, upcoming_sales: 1 }] });
  assert.match(p.text, /Dallas, TX/);
  assert.deepEqual(p.buttons, ["Upgrade to Pro", "Remove"]);
  assert.equal(p.hasPicker, false);
});

test("before migration 088 is in, the page goes by the plan", async () => {
  assert.ok((await panel({ pro088: false, plan: "pro" })).hasPicker);
  assert.ok((await panel({ pro088: false, plan: "team" })).hasPicker);
  assert.equal((await panel({ pro088: false, plan: "starter" })).hasPicker, false);
});

test("the Pro plan card lists the county email", () => {
  assert.match(slice("for (const p of plans) {", "grid.append(card)"), /if \(p\.county_alerts\) lines\.push\("Daily email of new filings in the counties you pick"\)/);
});
