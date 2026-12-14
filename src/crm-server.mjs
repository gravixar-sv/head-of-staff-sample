// The CRM connector: an in-process MCP server over the sample pipeline.
//
// In a real deployment these tools would call the brokerage's CRM and
// messaging APIs; the agents would not change. Here they read data/crm.json
// and write to out/, so nothing ever leaves the machine.
//
// Read tools are marked read-only. send_followup is the only tool that would
// reach a client, so run.mjs gives it the "always_ask" policy: every call
// goes to a person before it runs.

import { tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const text = (value) => ({
  content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }],
});

export function makeCrmServer({ root, outDir }) {
  const load = () => JSON.parse(readFileSync(join(root, "data", "crm.json"), "utf8"));
  mkdirSync(outDir, { recursive: true });

  const listDeals = tool(
    "list_deals",
    "List the brokerage's deals with their stage, last contact, outstanding documents and settlement date. Read only.",
    { stage: z.string().optional().describe("Only deals at this stage, e.g. 'docs requested'") },
    async ({ stage }) => {
      const { as_of, deals } = load();
      const rows = deals
        .filter((d) => !stage || d.stage === stage)
        .map(({ id, client, product, amount_aud, stage, lender, last_contact, docs_outstanding, settlement_due }) => ({
          id, client, product, amount_aud, stage, lender, last_contact, docs_outstanding, settlement_due,
        }));
      return text({ as_of, deals: rows });
    },
    { annotations: { readOnlyHint: true, openWorldHint: false } },
  );

  const getDeal = tool(
    "get_deal",
    "Get one deal in full: contact preference, lender approval (if any), notes. Read only.",
    { id: z.string().describe("Deal id, e.g. D-101") },
    async ({ id }) => {
      const deal = load().deals.find((d) => d.id === id);
      return deal ? text(deal) : text(`No deal ${id}.`);
    },
    { annotations: { readOnlyHint: true, openWorldHint: false } },
  );

  const getRules = tool(
    "get_message_rules",
    "Get the brokerage's message rules (owned by its compliance team). Read only.",
    {},
    async () => text(readFileSync(join(root, "data", "compliance-rules.md"), "utf8")),
    { annotations: { readOnlyHint: true, openWorldHint: false } },
  );

  const sendFollowup = tool(
    "send_followup",
    "Send a follow-up to a client. A person approves every call before it runs. In this sample the message is written to out/outbox.json and nothing is sent.",
    {
      deal_id: z.string(),
      channel: z.enum(["email", "sms"]),
      subject: z.string().optional().describe("Email only"),
      body: z.string(),
    },
    async (args) => {
      const deal = load().deals.find((d) => d.id === args.deal_id);
      if (!deal) return text(`No deal ${args.deal_id}; nothing sent.`);
      const file = join(outDir, "outbox.json");
      const outbox = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
      const to = args.channel === "email" ? deal.contact.email : deal.contact.mobile;
      outbox.push({ at: new Date().toISOString(), to, client: deal.client, ...args });
      writeFileSync(file, JSON.stringify(outbox, null, 2) + "\n");
      return text(`Sent to ${deal.client} by ${args.channel} (sample: written to the outbox, not delivered).`);
    },
    { annotations: { destructiveHint: true, openWorldHint: true } },
  );

  const saveBriefing = tool(
    "save_briefing",
    "Save the founder's morning briefing as markdown.",
    { markdown: z.string() },
    async ({ markdown }) => {
      const { as_of } = load();
      const file = join(outDir, `briefing-${as_of}.md`);
      writeFileSync(file, markdown.trim() + "\n");
      return text(`Briefing saved (${markdown.length} characters).`);
    },
    { annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  );

  return createSdkMcpServer({
    name: "crm",
    version: "0.1.0",
    instructions: "The brokerage's CRM. Sample data only.",
    tools: [listDeals, getDeal, getRules, sendFollowup, saveBriefing],
  });
}
