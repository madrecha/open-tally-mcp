/** MCP over HTTP: protocol 2026-07-28, and the older `initialize` handshake current apps use. */
import { createMcpHandler, McpServer, type McpServerFactory } from "@modelcontextprotocol/server";
import { resolveMode, stripHidden } from "@otm/shared";
import { TallyError, type TallyErrorCode } from "@otm/tally";
import { Hono } from "hono";

import type { AppContext } from "../changes/types.ts";
import { READ_DEADLINE_MS, type Call } from "./call.ts";
import { ToolError } from "./errors.ts";
import { Args } from "./input.ts";
import { localToday } from "./period.ts";
import { INSTRUCTIONS, loadSkills, PROMPTS } from "./skills.ts";
import { redactMessage, Shown } from "./text.ts";
import type { Tool } from "./tool.ts";
import { READ_TOOLS } from "./read.ts";
import { OTHER_TOOLS, WRITE_TOOLS } from "./write.ts";

export const TOOLS: readonly Tool[] = [...READ_TOOLS, ...WRITE_TOOLS, ...OTHER_TOOLS];

export interface McpOptions {
  /** Today as YYYY-MM-DD; for tests. */
  today?: () => string;
  /** The skill to serve over MCP; for tests. */
  skillFiles?: Readonly<Record<string, string>>;
}

const NEXT: Partial<Record<TallyErrorCode, string>> = {
  not_running: " Ask the user to start TallyPrime, then call tally_status.",
  wrong_port: " Ask the user to check the Tally port in Settings.",
  no_company_open: " Then call tally_status.",
  company_not_open: " Call tally_status to see the open companies.",
  timeout: " Ask the user to look at Tally, then call tally_status.",
  connection_lost: " Call tally_status before trying again.",
  tally_exception: " Tell the user. Do not repeat a change without checking.",
  not_found: " Use find_master or search_vouchers to find it.",
  changed: " Read the entry again, then retry.",
  invalid: " Correct the input and try again.",
  busy: " Do not call again at once: wait a minute, or tell the user that Tally is busy.",
  incomplete: " Do not repeat the same call: ask for a shorter period, or give the date.",
};

/** Listing tools must not wait long for Tally. */
const LIST_WAIT_MS = 3000;

/** Write tools are left out only when nothing that is open can be changed. */
async function writesOffered(ctx: AppContext): Promise<boolean> {
  const settings = ctx.settings();
  if (!settings.perCompanyModesEnabled) return settings.mode !== "read_only";
  const companies = await Promise.race([
    ctx
      .tally()
      .status()
      .then((status) => status.companies)
      .catch(() => []),
    Bun.sleep(LIST_WAIT_MS).then(() => []),
  ]);
  // Unknown: offer them. A call is still checked against the company's mode.
  if (companies.length === 0) return true;
  return companies.some((c) => resolveMode(settings, c.name) !== "read_only");
}

function explain(error: unknown, hide: boolean): string {
  let message: string;
  if (error instanceof ToolError) message = error.message;
  else if (error instanceof TallyError) message = `${error.message}${NEXT[error.code] ?? ""}`;
  else {
    const detail = error instanceof Error ? error.message : String(error);
    message = `Something went wrong in Open Tally MCP: ${detail} Tell the user.`;
  }
  return hide ? redactMessage(message) : message;
}

function decodeHeader(value: string): string {
  const base64 = /^=\?base64\?(.*)\?=$/.exec(value)?.[1];
  return base64 === undefined ? value : Buffer.from(base64, "base64").toString("utf8");
}

export function createMcpRoutes(ctx: AppContext, options: McpOptions = {}): Hono {
  const today = options.today ?? (() => localToday());

  // Read and hashed once; every request's server shares it.
  const skills = loadSkills(options.skillFiles);

  const factory: McpServerFactory = async (context) => {
    const catalog = await skills;
    // `McpServer` only because the skills extension needs one. Tools and prompts are handled on the
    // server inside it, so their capabilities are declared there and not to `McpServer`.
    const mcp = new McpServer(
      { name: "open-tally-mcp", title: "Open Tally MCP", version: ctx.version },
      { instructions: INSTRUCTIONS, extensions: catalog ? [catalog] : [] },
    );
    // The SDK offers the extension on the older handshake too. Left so: it changes nothing in what
    // those clients see of tools and prompts.
    const { server } = mcp;
    server.registerCapabilities({ tools: {}, prompts: {} });

    server.setRequestHandler("tools/list", async () => {
      const writes = await writesOffered(ctx);
      return {
        tools: TOOLS.filter((tool) => writes || !tool.write).map((tool) => ({
          name: tool.name,
          title: tool.title,
          description: tool.description,
          inputSchema: {
            type: "object" as const,
            properties: tool.properties,
            required: tool.required,
          },
          annotations: tool.annotations,
        })),
      };
    });

    server.setRequestHandler("tools/call", async (request, extra) => {
      const { name, arguments: input } = request.params;
      const tool = TOOLS.find((t) => t.name === name);
      let hide = true;
      try {
        if (!tool) {
          throw new ToolError(
            `There is no tool "${name}". The tools are: ${TOOLS.map((t) => t.name).join(", ")}.`,
          );
        }
        const settings = ctx.settings();
        hide = settings.hideSensitive;
        const headers = context.requestInfo?.headers;
        const client =
          headers?.get("x-otm-client") ??
          server.getClientVersion()?.name ??
          headers?.get("user-agent")?.split("/")[0] ??
          "Unknown app";
        const call: Call = {
          ctx,
          tally: ctx.tally(),
          shown: new Shown(hide),
          today: today(),
          origin: { client: decodeHeader(client).slice(0, 100) },
          read: { deadlineMs: READ_DEADLINE_MS, signal: extra.mcpReq.signal },
        };
        const text = await tool.run(new Args(input, Object.keys(tool.properties)), call);
        return { content: [{ type: "text" as const, text: stripHidden(text) }] };
      } catch (error) {
        const text = stripHidden(explain(error, hide));
        return { content: [{ type: "text" as const, text }], isError: true };
      }
    });

    server.setRequestHandler("prompts/list", () => ({
      prompts: PROMPTS.map(({ name, description }) => ({ name, description })),
    }));
    server.setRequestHandler("prompts/get", (request) => {
      const prompt = PROMPTS.find((p) => p.name === request.params.name);
      if (!prompt) throw new Error(`There is no prompt "${request.params.name}".`);
      return {
        description: prompt.description,
        messages: [
          { role: "user" as const, content: { type: "text" as const, text: prompt.text } },
        ],
      };
    });
    return mcp;
  };

  const handler = createMcpHandler(factory);
  const app = new Hono();
  app.all("/", (c) => {
    const token = /^Bearer (.+)$/i.exec(c.req.header("authorization") ?? "")?.[1];
    if (token === undefined || !ctx.verifyMcpToken(token)) {
      return c.json({ error: { message: "A valid token is needed." } }, 401);
    }
    return handler.fetch(c.req.raw);
  });
  return app;
}
