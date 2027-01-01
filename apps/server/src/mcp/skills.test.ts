import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { Hono } from "hono";

import { createMcpRoutes } from "./index.ts";
import { INSTRUCTIONS, loadSkills, PROMPTS, SKILL_FILES } from "./skills.ts";
import { testContext, TOKEN, type TestContext } from "./testing/context.ts";
import { redactMessage } from "./text.ts";

const FOLDER = join(import.meta.dir, "../../../../skills/open-tally");
const ROOT = "skill://open-tally/";
const EXTENSION = "io.modelcontextprotocol/skills";

let t: TestContext;
const servers: ReturnType<typeof Bun.serve>[] = [];
const clients: Client[] = [];

function serve(skillFiles?: Record<string, string>): URL {
  const routes = createMcpRoutes(t.ctx, skillFiles ? { skillFiles } : {});
  const app = new Hono().route("/mcp", routes);
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.fetch });
  servers.push(server);
  return new URL(`http://127.0.0.1:${server.port}/mcp`);
}

async function connect(url: URL, era: "modern" | "legacy"): Promise<Client> {
  const client = new Client(
    { name: `test-${era}`, version: "1.0.0" },
    era === "modern" ? { versionNegotiation: { mode: { pin: "2026-07-28" } } } : {},
  );
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } },
    }),
  );
  clients.push(client);
  return client;
}

let url: URL;
beforeAll(() => {
  t = testContext();
  url = serve();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await Promise.all(servers.map((s) => s.stop(true)));
  await t.stop();
});

test("the skill files are accepted without any warning", async () => {
  const warnings: string[] = [];
  const catalog = await loadSkills(SKILL_FILES, {
    strict: true,
    onWarning: (w) => warnings.push(`${w.path}: ${w.message}`),
  });
  expect(warnings).toEqual([]);
  expect(catalog?.entries.map((s) => s.frontmatter.name)).toEqual(["open-tally"]);
});

test("the skill files hold nothing that looks private", () => {
  for (const text of Object.values(SKILL_FILES)) expect(redactMessage(text)).toBe(text);
});

// The older handshake gets the same, as the SDK offers it there too.
describe.each(["modern", "legacy"] as const)("%s protocol", (era) => {
  test("the skill and every topic file can be found and read, as written", async () => {
    const client = await connect(url, era);
    expect(client.getServerCapabilities()?.extensions).toHaveProperty([EXTENSION]);

    const skills = new SkillsClient(client);
    const { skills: entries } = await skills.list();
    expect(entries.map((s) => s.uri)).toEqual([`${ROOT}SKILL.md`]);
    const [skill] = entries;
    const names = readdirSync(FOLDER).toSorted();
    const resources = skill!.resources === "dynamic" ? [] : skill!.resources;
    expect(resources.map((r) => r.uri).toSorted()).toEqual(names.map((n) => ROOT + n));

    for (const name of names) {
      const source = readFileSync(join(FOLDER, name), "utf8");
      // Checked against the published size and digest as well.
      expect((await skills.read(skill!, ROOT + name)).text).toBe(source);
      const { contents } = await client.readResource({ uri: ROOT + name });
      expect(contents).toEqual([{ uri: ROOT + name, mimeType: "text/markdown", text: source }]);
    }
  });

  test("instructions, tools and prompts are as they were", async () => {
    const client = await connect(url, era);
    expect(client.getInstructions()).toBe(INSTRUCTIONS);
    expect(client.getServerCapabilities()).toMatchObject({ tools: {}, prompts: {} });
    expect(client.getServerCapabilities()?.tools).toEqual({});
    expect(client.getServerCapabilities()?.prompts).toEqual({});
    expect((await client.listTools()).tools).toHaveLength(12);
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(PROMPTS.map((p) => p.name));
  });
});

test.each([
  ["has no header", { "SKILL.md": "No header here." }],
  ["cannot be listed", { "SKILL.md": SKILL_FILES["SKILL.md"]!, "../outside.md": "x" }],
])("a skill that %s does not stop the app", async (_, files) => {
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  try {
    const client = await connect(serve(files), "modern");
    expect((await client.listTools()).tools).toHaveLength(12);
    expect((await client.listPrompts()).prompts).toHaveLength(PROMPTS.length);
    const skills = new SkillsClient(client);
    if (client.getServerCapabilities()?.extensions?.[EXTENSION]) {
      expect((await skills.list()).skills).toEqual([]);
    }
    expect(warn).toHaveBeenCalled();
  } finally {
    warn.mockRestore();
  }
});
