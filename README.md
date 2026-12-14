# Head of Staff: a sample agent team for a loan brokerage

A Head of Staff agent that runs a brokerage's morning. It hands work to three specialist agents, checks what they return, sends client follow-ups only after a person approves each one, and writes the founder a one-page briefing. Built on the Claude Agent SDK (TypeScript).

> **What this is, plainly.** I built this sample on 14 December 2026 for a job application. The brokerage, its clients and the lenders are made up, and nothing is ever sent: a "sent" message is written to a local file. My production agents run on Claude Code and its GitHub Action; this sample uses the Agent SDK directly. I wrote it with Claude Code, under my direction. — Qamar Abbas

## What a morning run does

```
Head of Staff (Sonnet)
 ├─ pipeline-analyst (Haiku)     reads the CRM: who needs a message, who needs a call, settlements this week
 ├─ follow-up-writer (Sonnet)    drafts each message with the broker-follow-up Skill; cannot send
 ├─ compliance-checker (Sonnet)  checks each draft against the brokerage's rules and the deal record
 ├─ send_followup                one call per draft that passed; a person says yes or no to each
 └─ save_briefing                the founder's page: today's three things, sent and held, calls, settlements
```

The sample pipeline has eight deals. They were chosen to test judgement, not just drafting:
- a client who asks for a guarantee that the loan settles on Tuesday,
- a client who asked for a rate we never sent,
- a decline that the client hasn't been told about,
- a client contacted yesterday who shouldn't be chased yet.

## The guardrails

| Guardrail | How |
|---|---|
| A person approves every client message | `send_followup` has the `always_ask` policy, so every call goes to the approval step. On a run with no one at the keyboard, it is queued in `out/pending-approvals.json` and nothing is sent. |
| Specialists only do their own job | Each one gets only the tools it needs. None of them can send, and none has file, shell or web access. A hand-off to any other agent is refused by a hook. |
| Rules come from the brokerage | `data/compliance-rules.md` is a placeholder. In a real deployment the compliance team owns that file, and the checker applies it without adding rules. |
| Runs can't run away | Every run has a turn cap for the Head of Staff and each specialist, plus a dollar budget (`maxBudgetUsd`). |
| Everything is logged | Each hand-off, tool call, approval and the cost by model go to a JSON-lines log. `npm run trace` turns a log into a readable report. |
| Nothing leaks in | The run loads only this repo's `.claude` folder (the Skill) and only its own MCP server, never the machine's own Claude set-up. |

## Run it

Node 20 or later, and either a Claude Code login on the machine or `ANTHROPIC_API_KEY` set.

```
npm install
npm start             # you approve each send in the terminal
npm run queue         # unattended: sends wait for approval
npm run trace         # report on the newest run
```

## What changes for a real brokerage

- **The CRM tools** call your CRM's API, read-only at first. `send_followup` goes through Microsoft 365 for email and your phone system for SMS. The agents stay the same.
- **Approvals** move from the terminal to wherever the broker already works, such as Teams or an inbox, with the same yes or no.
- **The schedule.** A daily job runs it in queue mode before the office opens, so the drafts are waiting.
- **The Skill** is written with your best broker, from their real messages.
- **Logs and keys** live in your systems, and the API key is on your account.

## Files

| Path | What |
|---|---|
| `src/run.mjs` | One morning run: options, limits, approvals, log |
| `src/agents.mjs` | The Head of Staff prompt and the three specialists |
| `src/crm-server.mjs` | The CRM connector (an in-process MCP server) |
| `src/guardrails.mjs` | Activity log, approval step, hand-off guard |
| `src/trace.mjs` | Log to readable report |
| `.claude/skills/broker-follow-up/SKILL.md` | How the brokerage writes a follow-up |
| `data/` | The made-up pipeline and the placeholder rules |
