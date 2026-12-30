// Stacked lists (Dec 30 2026, migration 172): filter by how many lists a home is on, and by likely paid off, money trouble,
// long-time landlord and estate. Picks travel inside p_flags. Run: node --test tests/list-stack.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
function grab(start, end = "\n}\n") { const i = html.indexOf(start); assert.ok(i >= 0, "missing: " + start); return html.slice(i, html.indexOf(end, i) + end.length); }
const consts = grab("const STACK = {", "overnight.\";\n");
const el = (tag, a, ...kids) => ({ tag, ...a, kids });
const { listChips, listNames, STACK } = Function("el", consts + grab("function listChips(") + "return { listChips, listNames, STACK };")(el);

test("a home's chips say how many lists and which", () => {
  const c = listChips({ n: 3, m: 1 | 32 | 128 | 256 });
  assert.deepEqual(c.map((x) => x.text), ["On 3 lists", "Likely paid off (est.)", "Long-time landlord"]);
  assert.equal(c[0].title, "Taxes, Absentee owner, Likely paid off (estimate)");
  assert.deepEqual(listChips({ n: 1, m: 16 }).map((x) => x.text), ["Estate or heirs"]);
  assert.deepEqual(listChips(undefined), []);
});
test("the landlord mark is not a ninth list", () => assert.deepEqual(listNames(32 | 256), ["Absentee owner"]));
test("paid off is always called an estimate, and nobody is said to have bad credit or a low income", () => {
  assert.match(STACK.paid_off[0], /estimate/); assert.match(STACK.high_equity[0], /estimate/);
  assert.doesNotMatch(consts, /credit score|bad credit|low income/i);
});
test("filters carry the picks in flags, and saved lists put them back", () => {
  const box = { fStack: { kids: ["paid_off"] }, fLists: { value: "3" } };
  const flags = Function("$", "checked", grab("const stackFlags = ", ": [];\n") + "return stackFlags();")((id) => box[id], (id) => box[id].kids);
  assert.deepEqual(flags, ["paid_off", "lists_3"]);
  assert.match(html, /flags: \[\.\.\.checked\("fFlags"\), \.\.\.stackFlags\(\)\]/);
  assert.match(html, /\["fStack", f\.flags\]/);
  const back = (fl) => ((fl || []).map((x) => /^lists_([2-5])$/.exec(x)).find(Boolean) || [])[1] || "";
  assert.equal(back(["absentee", "lists_4"]), "4"); assert.equal(back(undefined), "");
  assert.ok(html.includes('$("fLists").value = ((f.flags || []).map((x) => /^lists_([2-5])$/.exec(x)).find(Boolean) || [])[1] || "";'));
});
test("the section stays hidden until the server supports it", () => {
  assert.match(html, /<div id="fStackBox" class="hidden">/); assert.match(html, /STACK_OK = data\.includes\("stack"\)/);
  assert.match(html, /"lead_stack_for", "dscr_basis"\]\);/);
});
