// Dec 22 2026: two quick taps on Work these leads drew two menus in the same place, each with its own Run, so every lead was analyzed twice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const cut = (a, b) => { const s = html.indexOf(a); assert.ok(s >= 0, a); return html.slice(s, html.indexOf(b, s) + b.length); };
class N { constructor() { this.kids = []; this.classList = { add() {}, remove() {}, contains: () => false }; this.style = {}; }
  append(...k) { this.kids.push(...k.filter((x) => x != null)); }
  set textContent(v) { this.t = v; this.kids = []; } get textContent() { return this.t || ""; }
  all(f) { return [...(f(this) ? [this] : []), ...this.kids.flatMap((k) => k instanceof N ? k.all(f) : [])]; } }
const el = (tag, a = {}, ...k) => { const n = new N(); n.tag = tag; n.t = a.text; n.a = a; n.append(...k); return n; };
const src = cut("const BLITZ = [", "\n];") + "\n" + cut("function blitzPlan(", "\n}\n") + "\n" + cut("const usd = ", ";\n") + "\n" +
  cut("function blitzPriceWords(", "\n}\n") + cut("function blitzTotalWords(", "\n}\n") + cut("async function openBlitz(", "\n}\n");
const setup = () => { const runs = []; let finish; const gate = new Promise((r) => { finish = r; });
  const q = { select: () => q, maybeSingle: async () => ({ data: null }) };
  const f = new Function("el", "sb", "blitzFacts", "blitzCosts", "biz", "confirm", "blitzRun", "mailReady", "callTeamForm", src + "\nreturn openBlitz;")(
    el, { from: () => q }, async (r) => r.map((x) => ({ ...x, emails: [], mailed: new Set(), phones: 0 })), async () => ({ mode: "owner", prices: { ai_analysis: 0.05 }, incl: {} }),
    async () => {}, () => true, async (facts) => { runs.push(facts.length); await gate; return { facts, lines: ["done"] }; }, () => true, () => el("div"));
  return { open: f, runs, finish }; };
const runBtns = (h) => h.all((n) => n.tag === "button" && /^Run( |$)/.test(n.t || ""));
const rows = [1, 2, 3].map((i) => ({ lead_id: "L" + i, property_id: "P" + i, label: i + " Main" }));
test("two quick taps leave one menu with one Run", async () => { const { open } = setup(); const h = new N(); await Promise.all([open(h, rows, {}), open(h, rows, {})]); assert.equal(runBtns(h).length, 1); });
test("opening it again while it runs changes nothing, and it opens again afterwards", async () => { const s = setup(); const h = new N(); await s.open(h, rows, {});
  const ai = h.all((n) => n.a && n.a["data-blitz"] === "ai")[0]; ai.checked = true; ai.onchange(); runBtns(h)[0].onclick(); runBtns(h)[0].onclick();
  await s.open(h, rows, {}); assert.deepEqual(s.runs, [3]); assert.equal(runBtns(h).length, 1);
  s.finish(); await new Promise((r) => setTimeout(r, 20)); await s.open(h, rows, {}); assert.equal(runBtns(h).length, 1); });
