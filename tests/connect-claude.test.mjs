// Connect BAP to Claude (Dec 7 2026): the sign-in documents Claude reads, the consent page's safety checks, the Account panel,
// and the service worker no longer saving other pages as the app's offline copy.
// Run: node --test tests/connect-claude.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const FN = "https://rpcdrgzcaarggupctede.supabase.co/functions/v1/bap-connect";

test("GitHub Pages serves .well-known (no Jekyll) and the metadata points at BAP's own sign-in", () => {
  assert.ok(existsSync(new URL("../.nojekyll", import.meta.url)));
  for (const f of [".well-known/oauth-authorization-server", ".well-known/openid-configuration"]) {
    const m = JSON.parse(read(f));
    assert.equal(m.issuer, "https://app.buybap.com");
    assert.equal(m.authorization_endpoint, "https://app.buybap.com/connect/");
    assert.equal(m.token_endpoint, FN + "/token");
    assert.equal(m.registration_endpoint, FN + "/register");
    assert.deepEqual(m.code_challenge_methods_supported, ["S256"]);
    assert.deepEqual(m.response_types_supported, ["code"]);
  }
});

test("consent page: checks the client and redirect with BAP before any redirect, refuses frames, needs PKCE S256", () => {
  const h = read("connect/index.html");
  const check = h.indexOf('sb.rpc("connect_client_info"'), firstBack = h.indexOf("deny(\"unsupported_response_type\"");
  assert.ok(check > 0 && firstBack > check, "client_info must come before the first redirect");
  assert.match(h, /window\.top !== window\.self/);
  assert.match(h, /P\.method !== "S256"/);
  assert.match(h, /user\.is_anonymous/);
  assert.match(h, /sb\.rpc\("connect_authorize"/);
  assert.doesNotMatch(h, /location\.(href|replace)\s*=?\s*\(?\s*P\.redirect_uri/);   // only via backTo(redirect) after the check
  assert.match(h, /<meta name="referrer" content="no-referrer">/);
});

test("Account shows the Connect BAP to Claude panel with the same address, and Disconnect", () => {
  const h = read("index.html");
  assert.match(h, /const CLAUDE_MCP_URL = "https:\/\/rpcdrgzcaarggupctede\.supabase\.co\/functions\/v1\/bap-connect\/mcp";/);
  assert.match(h, /id="acctClaude"/);
  assert.match(h, /claudePanel\(\);\n\s*ambassadorPanels/);
  assert.match(h, /sb\.rpc\("connect_my_connections"\)/);
  assert.match(h, /sb\.rpc\("connect_disconnect", \{ p_id: c\.id \}\)/);
  const i = h.indexOf("function agoText("), agoText = Function(h.slice(i, h.indexOf("\n}\n", i) + 2) + "return agoText;")();
  assert.equal(agoText(null), "not used yet");
  assert.equal(agoText(new Date(Date.now() - 30_000).toISOString()), "used just now");
  assert.equal(agoText(new Date(Date.now() - 5 * 60_000).toISOString()), "used 5 min ago");
  assert.equal(agoText(new Date(Date.now() - 3 * 86400_000).toISOString()), "used 3 days ago");
});

test("service worker keeps only the app as its offline copy", () => {
  const s = read("sw.js");
  assert.match(s, /const isApp = url\.pathname === "\/" \|\| url\.pathname === "\/index\.html";/);
  assert.match(s, /if \(isApp && res\.ok\)/);
});

// v2 (Dec 7 2026): copy, setup help, Test connection, starter prompts, and the team's daily spending limit for Claude
const fnOf = (h, name) => { const i = h.indexOf("function " + name + "("); assert.ok(i >= 0, name); return h.slice(i, h.indexOf("\n}\n", i) + 2); };

test("metadata and consent page describe what new connections can do", () => {
  for (const f of [".well-known/oauth-authorization-server", ".well-known/openid-configuration"])
    assert.deepEqual(JSON.parse(read(f)).scopes_supported, ["bap.read", "bap.write", "bap.spend"]);
  const h = read("connect/index.html");
  assert.match(h, /daily limit for Claude/);
  assert.match(h, /charged to your own BAP credits/);
  assert.match(h, /never texts, calls or mails anyone/);
  assert.doesNotMatch(h, /can't change anything in BAP/);
});

test("Account panel: copy button, plan-by-plan help, test, prompts and spending limit", () => {
  const h = read("index.html");
  assert.match(h, /text: "Copy address"/);
  assert.match(h, /https:\/\/claude\.ai\/customize\/connectors/);
  assert.match(h, /https:\/\/claude\.ai\/admin-settings\/connectors/);
  assert.doesNotMatch(h, /claude\.ai\/settings\/connectors/);
  assert.match(h, /isn't verified by Anthropic/);
  assert.match(h, /On a phone: /);
  assert.match(h, /only an owner of your Claude organization can add it/);
  assert.match(h, /sb\.rpc\("connect_my_status"\)/);
  assert.match(h, /sb\.rpc\("connect_my_status", \{ p_since: since \}\)/);
  assert.match(h, /sb\.rpc\("connect_spend_settings"\)/);
  assert.match(h, /sb\.rpc\("connect_set_cap", \{ p_cap: v \}\)/);
  assert.match(h, /"Build me a follow-up agent", "Build me a follow-up agent using BAP\./);
  // the window opens inside the tap (before any await), so pop-up blockers allow it
  const ask = h.slice(h.indexOf("const ask = (label"), h.indexOf("const test = el("));
  assert.ok(ask.indexOf("window.open(") > 0 && ask.indexOf("window.open(") < ask.indexOf("copyText(prompt)"));
  assert.doesNotMatch(ask.slice(0, ask.indexOf("window.open(")), /await/);
});

test("starter prompt links prefill Claude and encode the prompt", () => {
  const h = read("index.html");
  const url = Function(fnOf(h, "claudeNewChatUrl") + "return claudeNewChatUrl;")();
  assert.equal(url("Is BAP connected? Yes & no"), "https://claude.ai/new?q=Is%20BAP%20connected%3F%20Yes%20%26%20no");
  const P = Function(h.slice(h.indexOf("const CLAUDE_PROMPTS"), h.indexOf("];", h.indexOf("const CLAUDE_PROMPTS")) + 2) + "return CLAUDE_PROMPTS;")();
  assert.ok(P.length >= 4);
  for (const [, p] of P) assert.ok(encodeURIComponent(p).length < 1500);
  assert.match(P.find(([l]) => l === "Build me a follow-up agent")[1], /Don't skip trace or spend anything without asking me first/);
});

test("Test connection says plainly whether Claude can see the leads", () => {
  const h = read("index.html");
  const say = Function(fnOf(h, "agoText") + fnOf(h, "claudeStatusText") + "return claudeStatusText;")();
  const now = Date.now(), ago = (m) => new Date(now - m * 60_000).toISOString();
  assert.equal(say(null).ok, false);
  assert.match(say({ connections: 0 }).text, /^Not connected yet/);
  const good = say({ connections: 1, on_team: true, full_access: true, team: "Acme", last_ok_at: ago(5) });
  assert.equal(good.ok, true); assert.match(good.text, /^Working\. Claude last read your BAP \(Acme\) 5 min ago\./);
  const bad = say({ connections: 1, on_team: true, full_access: true, last_ok_at: ago(60), last_fail_at: ago(1), last_fail: "BAP couldn't sign you in" });
  assert.equal(bad.ok, false); assert.match(bad.text, /last try failed: BAP couldn't sign you in/);
  assert.match(say({ connections: 1, on_team: true, full_access: true }).text, /hasn't used BAP yet/);
  assert.match(say({ connections: 1, on_team: false, full_access: false, last_ok_at: ago(1) }).text, /not on a BAP team.*can only read/);
});
