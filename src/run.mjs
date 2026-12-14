// One morning run of the Head of Staff.
//
//   npm start            a person approves each send in the terminal
//   npm run queue        unattended (for a schedule): sends wait in out/pending-approvals.json
//
// Limits on every run: a turn cap for the Head of Staff and for each specialist,
// a dollar budget for the whole run, and no tools beyond the ones listed here.
// The run loads this repo's project settings (the Skill) and its own MCP
// server. The machine's user settings, CLAUDE.md, connectors and custom
// skills stay out. Claude Code's built-in skills and agents are still listed
// at start-up; the hand-off guard refuses the built-in agents.

import { query } from "@anthropic-ai/claude-agent-sdk";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import { makeCrmServer } from "./crm-server.mjs";
import { HEAD_OF_STAFF, AGENTS } from "./agents.mjs";
import { makeLog, makeHooks, makeApprover, SEND_TOOL } from "./guardrails.mjs";

// The SDK warns that pre-approved tools skip canUseTool. Here that is the
// design: reads and hand-offs are pre-approved, and only send_followup asks.
process.removeAllListeners("warning");
process.on("warning", (w) => {
  if (w.code !== "CLAUDE_SDK_CAN_USE_TOOL_SHADOWED") console.warn(w);
});

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? fallback;

const MODE = arg("approve", "ask");
const BUDGET_USD = Number(arg("budget", "2"));
const MAX_TURNS = Number(arg("turns", "40"));
const OUT = join(ROOT, "out");
const STAMP = new Date().toISOString().replace(/[:.]/g, "-");
const LOG_FILE = join(ROOT, "logs", `run-${STAMP}.jsonl`);

const log = makeLog(LOG_FILE);
const crm = makeCrmServer({ root: ROOT, outDir: OUT });

const options = {
  cwd: ROOT,
  settingSources: ["project"], // this repo's .claude only, not the user's own settings
  strictMcpConfig: true, // no MCP servers except the ones below
  systemPrompt: HEAD_OF_STAFF,
  model: "sonnet",
  tools: ["Agent", "Skill"], // no file, shell or web tools for anyone
  skills: ["broker-follow-up"], // the brokerage's own Skill, nothing else
  allowedTools: [
    "Agent",
    "Task", // older name of the same hand-off tool
    "Skill",
    "mcp__crm__list_deals",
    "mcp__crm__get_deal",
    "mcp__crm__get_message_rules",
    "mcp__crm__save_briefing",
  ],
  mcpServers: {
    crm: { ...crm, tools: [{ name: "send_followup", permission_policy: "always_ask" }] },
  },
  agents: AGENTS,
  canUseTool: makeApprover({ mode: MODE, log, outDir: OUT }),
  hooks: makeHooks(log, Object.keys(AGENTS)),
  maxTurns: MAX_TURNS,
  maxBudgetUsd: BUDGET_USD,
};

log({ event: "run_start", approve: MODE, max_turns: MAX_TURNS, budget_usd: BUDGET_USD, specialists: Object.keys(AGENTS) });
console.log(`Head of Staff: morning run (approvals: ${MODE}, budget $${BUDGET_USD}, ${MAX_TURNS} turns)\n`);

let result;
try {
for await (const m of query({ prompt: "Run this morning's follow-ups and write the founder's briefing.", options })) {
  if (m.type === "system" && m.subtype === "init") {
    log({ event: "init", model: m.model, tools: m.tools, mcp_servers: m.mcp_servers, skills: m.skills, agents: m.agents });
  }
  if (m.type === "system" && m.subtype === "task_notification") {
    log({ event: "specialist_usage", task_id: m.task_id, status: m.status, usage: m.usage });
  }
  if (m.type === "assistant" && !m.parent_tool_use_id) {
    for (const block of m.message?.content ?? []) {
      if (block.type === "tool_use" && (block.name === "Agent" || block.name === "Task")) console.log(`→ hands to ${block.input?.subagent_type}`);
      if (block.type === "tool_use" && block.name === SEND_TOOL) console.log(`→ asks to send ${block.input?.deal_id}`);
    }
  }
  if (m.type === "result") result = m;
}
} catch (err) {
  // An error result (turn cap, budget cap, sign-in) also ends the stream with a throw.
  // The result message, if any, was already captured above; log the rest.
  log({ event: "run_error", message: String(err?.message ?? err).slice(0, 300) });
  process.exitCode = 1;
}

const models = Object.fromEntries(
  Object.entries(result?.modelUsage ?? {}).map(([name, u]) => [
    name,
    { cost_usd: u.costUSD, input_tokens: u.inputTokens, output_tokens: u.outputTokens, cache_read_tokens: u.cacheReadInputTokens },
  ]),
);
log({
  event: "run_end",
  subtype: result?.subtype,
  is_error: result?.is_error,
  num_turns: result?.num_turns,
  duration_ms: result?.duration_ms,
  total_cost_usd: result?.total_cost_usd,
  models,
  permission_denials: (result?.permission_denials ?? []).map((d) => d.tool_name),
  final: typeof result?.result === "string" ? result.result.slice(0, 400) : undefined,
});

console.log(`\n${result?.result ?? "(no result)"}`);
console.log(`\n${result?.subtype} · ${result?.num_turns} turns · $${result?.total_cost_usd?.toFixed(4)} · log: ${relative(ROOT, LOG_FILE)}`);
