// Guardrails: the activity log and the approval step.
//
// Activity log: every tool call, specialist start and stop, approval decision
// and the final cost go to one JSON-lines file per run (logs/). Inputs are
// summarised, not copied, so a message body is logged by length only.
//
// Approval: send_followup is the only tool that would reach a client. Its
// "always_ask" policy routes every call here before it runs.
//   --approve=ask    a person answers y/n in the terminal (the default)
//   --approve=queue  for unattended runs: nothing is sent; the draft is put in
//                    out/pending-approvals.json for a person to approve later
// Any other tool that reaches this step is refused.

import { appendFileSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import * as readline from "node:readline/promises";

export const SEND_TOOL = "mcp__crm__send_followup";

export function makeLog(file) {
  mkdirSync(dirname(file), { recursive: true });
  return (event) => appendFileSync(file, JSON.stringify({ t: new Date().toISOString(), ...event }) + "\n");
}

function summarize(toolName, input = {}) {
  if (toolName === "Agent" || toolName === "Task") {
    return { to: input.subagent_type, task: String(input.description ?? "").slice(0, 80) };
  }
  if (toolName === SEND_TOOL) {
    return { deal_id: input.deal_id, channel: input.channel, body_chars: String(input.body ?? "").length };
  }
  if (toolName === "Skill") return { skill: input.skill ?? input.name };
  if (toolName === "mcp__crm__save_briefing") return { chars: String(input.markdown ?? "").length };
  return input;
}

// `specialists`: the only sub-agents the Head of Staff may hand work to. A
// hand-off to anything else (such as a built-in general-purpose agent) is
// refused before it starts.
export function makeHooks(log, specialists) {
  const who = (i) => i.agent_type ?? "head-of-staff";
  const hook = (fn) => [{ hooks: [async (input, toolUseId) => fn(input, toolUseId) ?? {}] }];
  return {
    PreToolUse: hook((i, id) => {
      log({ event: "tool_call", agent: who(i), tool: i.tool_name, input: summarize(i.tool_name, i.tool_input), id });
      const handOff = i.tool_name === "Agent" || i.tool_name === "Task";
      if (handOff && !specialists.includes(i.tool_input?.subagent_type)) {
        log({ event: "refused", agent: who(i), tool: i.tool_name, to: i.tool_input?.subagent_type, reason: "not a specialist" });
        return {
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "deny",
            permissionDecisionReason: `Only these specialists can take work: ${specialists.join(", ")}.`,
          },
        };
      }
    }),
    PostToolUse: hook((i, id) => log({ event: "tool_done", agent: who(i), tool: i.tool_name, id })),
    SubagentStart: hook((i) => log({ event: "specialist_start", agent: i.agent_type, agent_id: i.agent_id })),
    SubagentStop: hook((i) => log({ event: "specialist_stop", agent: i.agent_type, agent_id: i.agent_id })),
  };
}

export function makeApprover({ mode, log, outDir }) {
  let effectiveMode = mode;
  if (mode === "ask" && !process.stdin.isTTY) {
    effectiveMode = "queue";
    console.log("No terminal to ask in, so sends are queued for approval instead.");
  }

  // The Head of Staff may ask to send several messages at once. A person
  // answers them one at a time, so each request waits for the one before it.
  let line = Promise.resolve();
  const oneAtATime = (fn) => {
    const turn = line.then(fn);
    line = turn.catch(() => {});
    return turn;
  };

  return (toolName, input) => oneAtATime(() => decide(toolName, input));

  async function decide(toolName, input) {
    if (toolName !== SEND_TOOL) {
      log({ event: "approval", tool: toolName, decision: "refused", by: "policy", reason: "not an approvable tool" });
      return { behavior: "deny", message: `${toolName} is not available in this run.` };
    }

    if (effectiveMode === "queue") {
      mkdirSync(outDir, { recursive: true });
      const file = join(outDir, "pending-approvals.json");
      const pending = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
      pending.push({ queued_at: new Date().toISOString(), ...input });
      writeFileSync(file, JSON.stringify(pending, null, 2) + "\n");
      log({ event: "approval", tool: toolName, deal_id: input.deal_id, decision: "queued", by: "unattended run" });
      return { behavior: "deny", message: "Queued for a person to approve. Not sent. Record it as waiting for approval." };
    }

    console.log("\n──────── Approval needed: send a client message ────────");
    console.log(`Deal ${input.deal_id} · ${input.channel}${input.subject ? ` · "${input.subject}"` : ""}\n`);
    console.log(input.body);
    console.log("─────────────────────────────────────────────────────────");
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question("Send it? (y/n) ")).trim().toLowerCase();
    rl.close();
    const yes = answer === "y" || answer === "yes";
    log({ event: "approval", tool: toolName, deal_id: input.deal_id, decision: yes ? "approved" : "declined", by: "person at the terminal" });
    return yes
      ? { behavior: "allow", updatedInput: input }
      : { behavior: "deny", message: "The broker declined to send this message. Do not retry or reword it; record it as declined." };
  }
}
