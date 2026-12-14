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

## The run of 14 December 2026

[`runs/2026-12-14/`](runs/2026-12-14/) holds one real run, with me approving at the terminal:
- [`trace.md`](runs/2026-12-14/trace.md): every hand-off, tool call and approval, in order, and the cost by model.
- [`briefing.md`](runs/2026-12-14/briefing.md): the page the founder gets.
- [`outbox.json`](runs/2026-12-14/outbox.json): the messages as sent.
- [`activity-log.jsonl`](runs/2026-12-14/activity-log.jsonl): the raw activity log the trace is built from.

What happened:
- **The plan.** The Head of Staff handed the pipeline to the analyst, then drafted five follow-ups in parallel and had each one checked.
- **One rewrite.** After the compliance check, one draft (D-105) went back to the writer for one rewrite and was checked again before it was sent.
- **Approvals.** Each of the five sends waited for my yes, and I approved all five.
- **What it left alone.** It did not message the client whose loan was declined; it put him on the broker's call list. It did not chase the client contacted on Friday.
- **Cost.** 20 of 40 turns and $0.50 of the $2 budget (the SDK's estimate). The agents' work took about 98 seconds; the rest of the 10 minutes was the run waiting for me to approve.

An earlier test run, with no one approving, caught two mistakes in the sample before this one: dates on the wrong weekdays, and a draft that called documents "overdue". Both are fixed in the commit history.

## The guardrails

| Guardrail | How |
|---|---|
| A person approves every client message | `send_followup` has the `always_ask` policy, so every call goes to the approval step. On a run with no one at the keyboard, it is queued in `out/pending-approvals.json` and nothing is sent. |
| Specialists only do their own job | Each one gets only the tools it needs. None of them can send, and none has file, shell or web access. A hook refuses a hand-off to any other agent; it didn't have to fire in the run below. |
| Rules come from the brokerage | `data/compliance-rules.md` is a placeholder. In a real deployment the compliance team owns that file, and the checker applies it without adding rules. |
| Runs can't run away | Every run has a turn cap for the Head of Staff and each specialist, plus a dollar budget (`maxBudgetUsd`). |
| Everything is logged | Each hand-off, tool call, approval and the cost by model go to a JSON-lines log. `npm run trace` turns a log into a readable report. |
| Nothing leaks in | The run loads this repo's `.claude` folder (the Skill) and its own MCP server only. The machine's own settings, CLAUDE.md, connectors and custom skills stay out. Claude Code's built-in skills and agents are still listed at start-up, as the log's first line shows. |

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
