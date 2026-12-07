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
