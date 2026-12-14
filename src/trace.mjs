// Turn a run's activity log into a readable trace.
//
//   npm run trace                 newest log in logs/
//   npm run trace -- <file.jsonl> a given log
//
// Prints markdown: who did what and when, every approval decision, and the
// cost by model. Everything comes from the log; nothing is added.

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// The newest log in logs/; on a fresh clone with no runs yet, the newest saved run in runs/.
function newestLog() {
  const logs = join(ROOT, "logs");
  if (existsSync(logs)) {
    const files = readdirSync(logs).filter((f) => f.endsWith(".jsonl")).sort();
    if (files.length) return join(logs, files.pop());
  }
  const runs = readdirSync(join(ROOT, "runs")).sort();
  return join(ROOT, "runs", runs.pop(), "activity-log.jsonl");
}
const file = process.argv[2] ?? newestLog();
const events = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));

const t0 = Date.parse(events[0].t);
const at = (e) => `+${((Date.parse(e.t) - t0) / 1000).toFixed(1)}s`;
const short = (tool) => tool.replace(/^mcp__crm__/, "crm.");
const start = events.find((e) => e.event === "run_start") ?? {};
const end = events.find((e) => e.event === "run_end") ?? {};

const lines = [];
const say = (s = "") => lines.push(s);

say(`# Run trace`);
say();
say(`Started ${events[0].t} · approvals: ${start.approve} · turn cap ${start.max_turns} · budget $${start.budget_usd}`);
say();
say(`## What happened`);
say();
say(`| When | Who | What |`);
say(`|---|---|---|`);
for (const e of events) {
  if (e.event === "tool_call" && (e.tool === "Agent" || e.tool === "Task")) {
    say(`| ${at(e)} | ${e.agent} | hands to **${e.input?.to}**: ${e.input?.task ?? ""} |`);
  } else if (e.event === "tool_call") {
    const what = e.tool.endsWith("send_followup")
      ? `${short(e.tool)} ${e.input.deal_id} by ${e.input.channel} (${e.input.body_chars} characters)`
      : e.tool === "Skill" ? `uses the ${e.input?.skill} Skill`
      : `${short(e.tool)}${JSON.stringify(e.input ?? {}) === "{}" ? "" : ` ${JSON.stringify(e.input)}`}`;
    say(`| ${at(e)} | ${e.agent} | ${what} |`);
  } else if (e.event === "specialist_start") {
    say(`| ${at(e)} | ${e.agent} | starts |`);
  } else if (e.event === "specialist_stop") {
    say(`| ${at(e)} | ${e.agent} | finishes |`);
  } else if (e.event === "approval") {
    say(`| ${at(e)} | **${e.by}** | **${e.decision}**${e.deal_id ? ` send for ${e.deal_id}` : ""}${e.reason ? ` (${e.reason})` : ""} |`);
  } else if (e.event === "refused") {
    say(`| ${at(e)} | guardrail | refused hand-off to ${e.to}: ${e.reason} |`);
  } else if (e.event === "run_error") {
    say(`| ${at(e)} | run | stopped: ${e.message} |`);
  }
}

const approvals = events.filter((e) => e.event === "approval");
say();
say(`## Approvals`);
say();
if (approvals.length === 0) say(`No send was requested.`);
for (const a of approvals) say(`- ${a.deal_id ?? a.tool}: **${a.decision}** by ${a.by}`);

const usage = events.filter((e) => e.event === "specialist_usage" && e.usage);
if (usage.length) {
  // A specialist's task id is the agent id its start event carried.
  const nameOf = Object.fromEntries(events.filter((e) => e.event === "specialist_start").map((e) => [e.agent_id, e.agent]));
  say();
  say(`## Specialist work`);
  say();
  say(`| Specialist | Status | Tokens | Tool calls | Time |`);
  say(`|---|---|---|---|---|`);
  for (const u of usage) {
    say(`| ${nameOf[u.task_id] ?? u.task_id} | ${u.status} | ${u.usage.total_tokens} | ${u.usage.tool_uses} | ${(u.usage.duration_ms / 1000).toFixed(1)}s |`);
  }
}

// Time spent waiting for a person: from each send request to its decision.
let waitMs = 0;
for (const a of approvals) {
  const asked = events.filter((e) => e.event === "tool_call" && e.tool?.endsWith("send_followup") && e.input?.deal_id === a.deal_id && e.t <= a.t).pop();
  if (asked) waitMs += Date.parse(a.t) - Date.parse(asked.t);
}

say();
say(`## Cost and limits`);
say();
say(`| Model | Input tokens | Output tokens | Cache reads | Cost |`);
say(`|---|---|---|---|---|`);
for (const [model, m] of Object.entries(end.models ?? {})) {
  say(`| ${model} | ${m.input_tokens} | ${m.output_tokens} | ${m.cache_read_tokens} | $${m.cost_usd.toFixed(4)} |`);
}
say();
say(
  `Result: \`${end.subtype}\` · ${end.num_turns} of ${start.max_turns} turns · ${(end.duration_ms / 1000).toFixed(1)} s in all, ` +
    `of which ${(waitMs / 1000).toFixed(1)} s waiting for a person to approve · ` +
    `$${(end.total_cost_usd ?? 0).toFixed(4)} of the $${start.budget_usd} budget`,
);
say();
say(`Costs are the SDK's estimate at API list prices, not a bill.`);
if (end.final) {
  say();
  say(`Final line from the Head of Staff: "${end.final}"`);
}

console.log(lines.join("\n"));
