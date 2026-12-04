// Run with: node --test tests/*.test.mjs
// Dec 2026: people who signed up but never clicked the confirmation link got "Email not confirmed" with no way
// to get a new email. The sign-in screen now shows a Resend confirmation email button for that case and after sign-up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("the sign-in form has a hidden resend button", () => {
  assert.match(html, /<p class="note hidden" id="authResendRow"><button class="link" id="authResend" type="button">Resend confirmation email<\/button><\/p>/);
});

test("notConfirmed spots Supabase's unconfirmed-email error and nothing else", () => {
  const line = html.split("\n").find((l) => l.startsWith("const notConfirmed"));
  const notConfirmed = new Function(line.replace("const notConfirmed =", "return"))();
  assert.equal(notConfirmed({ code: "email_not_confirmed", message: "Email not confirmed" }), true);
  assert.equal(notConfirmed({ message: "Email not confirmed" }), true);
  assert.equal(notConfirmed({ code: "invalid_credentials", message: "Invalid login credentials" }), false);
  assert.equal(notConfirmed(null), false);
});

test("the resend button asks Supabase for a new sign-up email for the typed address", () => {
  const a = html.indexOf('$("authResend").onclick'); assert.ok(a > 0);
  const body = html.slice(a, html.indexOf("\n};", a));
  assert.match(body, /resendConfirm\(email\)/);
  assert.match(html, /async function resendConfirm\(email\) \{ return sb\.auth\.resend\(\{ type: "signup", email/);
});

test("signing in with the right password but an unconfirmed email sends a fresh link straight away", () => {
  const a = html.indexOf("if (notConfirmed(res.error)) {"); assert.ok(a > 0);
  const body = html.slice(a, html.indexOf("\n  }", a));
  assert.match(body, /showResend\(true\)/);
  assert.match(body, /await resendConfirm\(email\)/);
});

test("an expired confirmation link lands on a clear message with the resend button", () => {
  assert.ok(html.indexOf("let authLinkErr") < html.indexOf("window.supabase.createClient"), "read the hash before Supabase clears it");
  assert.match(html, /function showAuth\(\) \{ showLinkErr\(\);/);
  const a = html.indexOf("function showLinkErr()");
  const body = html.slice(a, html.indexOf("\n}\n", a));
  assert.match(body, /otp_expired/);
  assert.match(body, /showResend\(true\)/);
});
