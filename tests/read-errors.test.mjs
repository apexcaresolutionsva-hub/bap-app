// Run with: node --test tests/*.test.mjs
// Guards the Dec 2026 audit item: about 14 screens read `const { data } = await sb.rpc(...)` and dropped the error, so a failed
// call drew an empty or wrong screen ("No ambassadors yet", "$0.00" usage, "That code isn't valid", a $0 contract price,
// a missing state licensing warning) and some caches kept the empty answer for the rest of the session.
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

function harness(answers) {
  const flashed = [];
  const sb = { rpc: async (name) => { const a = answers[name]; if (!a) throw new Error("unexpected rpc " + name); return a(); } };
  const src = fn("readFailed") + "\nlet svcCache = null, bizCache = null, targetsCache = null;\nconst TARGET_DEFAULTS = { mao_pct: 70, fee: 10000 };\n" +
    "async " + fn("servicePrices") + "\nasync " + fn("biz") + "\nasync " + fn("dealTargets") +
    "\nreturn { readFailed, servicePrices, biz, dealTargets, state: () => ({ svcCache, bizCache, targetsCache }) };";
  const api = new Function("sb", "flashMsg", "console", src)(sb, (t) => flashed.push(t), { warn() {} });
  return { api, flashed };
}
const fail = () => ({ data: null, error: { message: "network down" } });

test("readFailed says so on an error and stays quiet otherwise", () => {
  const { api, flashed } = harness({});
  assert.equal(api.readFailed(null, "x"), false);
  assert.equal(flashed.length, 0);
  assert.equal(api.readFailed({ message: "boom" }, "your saved lists"), true);
  assert.match(flashed[0], /Couldn't load your saved lists/);
});

test("a failed price read is marked failed, lists nothing, and isn't cached", async () => {
  let ok = false;
  const { api } = harness({ my_services: () => ok ? { data: [{ key: "contract_template", my_price: 4.99 }], error: null } : fail() });
  const bad = await api.servicePrices();
  assert.equal(bad.failed, true);
  assert.deepEqual(Object.values(bad), []);
  assert.equal(api.state().svcCache, null);
  ok = true;
  const good = await api.servicePrices();
  assert.equal(good.failed, undefined);
  assert.equal(good.contract_template.my_price, 4.99);
});

test("a contract is never offered at $0 because the price didn't load", () => {
  const gen = slice("const svc = await servicePrices();\n  if (svc.failed)", "Preparing documents");
  assert.match(gen, /if \(svc\.failed\) \{ msg\.textContent = "Couldn't load the contract price/);
});

test("the business profile and deal targets aren't cached after a failure", async () => {
  let ok = false;
  const { api } = harness({
    my_business: () => ok ? { data: { business_name: "Acme Homes" }, error: null } : fail(),
    my_deal_targets: () => ok ? { data: { mao_pct: 75 }, error: null } : fail(),
  });
  assert.deepEqual(await api.biz(), {});
  assert.equal(api.state().bizCache, null);
  assert.equal((await api.dealTargets()).mao_pct, 70);
  assert.equal(api.state().targetsCache, null);
  ok = true;
  assert.equal((await api.biz()).business_name, "Acme Homes");
  assert.equal((await api.dealTargets()).mao_pct, 75);
});

test("every screen read named in the audit keeps the error", () => {
  const reads = ["my_business", "rehab_for_lead", "pending_deals", "lead_counties", "list_states", "my_services", "code_entry",
    "admin_employees", "admin_ambassadors", "watchdog_status", "my_usage", "my_deal_targets", "my_deal_models"];
  for (const r of reads) {
    const re = new RegExp("const \\{ data(?:: \\w+)? \\} = await sb\\.rpc\\(\"" + r + "\"");
    assert.ok(!re.test(html), r + " still drops the error");
    assert.ok(new RegExp("const \\{ data(?:: \\w+)?, error(?:: \\w+)? \\} = await sb\\.rpc\\(\"" + r + "\"").test(html), r + " should read the error");
  }
  assert.ok(!/const \{ data \} = await sb\.from\("saved_lists"\)/.test(html));
  assert.ok(!/const \{ data \} = await sb\.rpc\("lead_map"/.test(html), "both map reads keep the error");
});

test("failures read as failures, not as empty answers", () => {
  assert.match(slice('sb.rpc("code_entry"', "if (code === stored)"), /Couldn't check the code just now/);
  assert.match(slice('sb.rpc("admin_ambassadors"', "No ambassadors yet"), /Couldn't load ambassadors/);
  assert.match(slice('sb.rpc("my_usage"', 'el("b", { text: "Total" })'), /Couldn't load this month's usage/);
  assert.match(slice('const showRule = async', "const msgs"), /Couldn't check this state's wholesaling rules/);
  assert.match(slice('sb.rpc("rehab_for_lead"', "let items"), /saving now could overwrite it/);
  // the code typed in stays saved when the check itself failed
  const code = slice('sb.rpc("code_entry"', 'r.kind === "join"');
  assert.ok(code.indexOf("if (error)") < code.indexOf("localStorage.removeItem"));
});
