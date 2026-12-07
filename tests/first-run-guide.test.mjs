// Run with: node --test tests/*.test.mjs
// Dec 2026: a new member (Aaron) got lost. Today's checklist dropped him on the Pipeline page without saying which
// property or button, and a skip trace that found nobody redrew the card exactly as before, so it looked broken
// (he tried 3 times; misses are free). Guards the first-time guide and the skip trace miss message.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
function grab(name) {
  const start = html.indexOf("function " + name + "(");
  assert.ok(start >= 0, name + "() not found");
  return html.slice(start, html.indexOf("\n}\n", start) + 2);
}

test("Do this now opens the right property and points at the exact button", () => {
  const calls = [];
  const make = new Function("setView", "openDetail", "coach", grab("guideStep") + "\nreturn guideStep;");
  const guideStep = make((v) => calls.push(["view", v]), (id) => calls.push(["open", id]), (id) => calls.push(["coach", id]));
  const rows = [{ property_id: "a", phones: 2 }, { property_id: "b", phones: 0 }];
  guideStep("skiptrace", rows);
  assert.deepEqual(calls, [["view", "pipe"], ["open", "b"], ["coach", "ppTrace"]], "skip trace goes to a property with no phones yet");
  calls.length = 0; guideStep("analysis", rows);
  assert.deepEqual(calls, [["view", "pipe"], ["open", "a"], ["coach", "ppAiRun"]]);
  calls.length = 0; guideStep("contact", rows);
  assert.deepEqual(calls.at(-1), ["coach", "ppWork"]);
  calls.length = 0; guideStep("skiptrace", []);
  assert.deepEqual(calls, [["view", "leads"], ["coach", "vLeads"]], "nothing saved yet: show where to find and save one");
  calls.length = 0; guideStep("profile", rows);
  assert.deepEqual(calls, [["view", "svc"]]);
  assert.match(html, /text: "Do this now" \}\); go\.onclick = \(\) => guideStep\(next\[0\], lr\.data\)/);
});

test("every button a coach mark points at exists", () => {
  for (const id of ["ppTrace", "ppAiRun", "ppWork"]) assert.match(html, new RegExp('id: "' + id + '"'), id);
  for (const id of ["vToday", "vLeads", "vPipe", "vSvc", "vMore", "tourBtn"]) assert.match(html, new RegExp('id="' + id + '"'), id);
});

test("the member tour is short and can be opened again", () => {
  const steps = html.slice(html.indexOf("const MEMBER_STEPS"), html.indexOf("function memberTour("));
  const n = (steps.match(/title: "/g) || []).length;
  assert.ok(n >= 3 && n <= 4, "3-4 stops, got " + n);
  assert.match(steps, /view: "svc", target: "vSvc", alt: "vMore"/, "last stop shows Services");
  assert.doesNotMatch(steps, /Help any time/, "no Help stop");
  assert.match(html, /\$\("tourBtn"\)\.onclick = \(\) => \{ tourOfferClose\(\); memberTour\(0\); \}/);
  assert.match(grab("tourOffer"), /14 \* 86400e3/, "offered to new accounts only");
});

test("a skip trace that finds nobody says so and says nothing was charged", () => {
  assert.match(html, /if \(r\.data && r\.data\.hit === false\) \{ tmsg\.className = "msg err"; tmsg\.textContent = traceMissText\(\); return; \}/);
  assert.match(grab("traceMissText"), /weren't charged/);
  assert.match(html, /notes\.push\("Skip trace: no owner found \(no charge\)\."\)/, "Research this lead");
  assert.match(html, /no owner found \(no charge\)" : ok \+ " done"\)/, "Work this lead counts misses");
  assert.match(html, /eq\("status", "skiptrace"\)/, "the card shows the last lookup");
});
