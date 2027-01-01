import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Client } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

import { PROOF_PATH, proofOf, proveListener } from "../connection.ts";
import { runBridge } from "./bridge.ts";
import { SKILL_FILES } from "./skills.ts";

const folders: string[] = [];
const clients: Client[] = [];

/** The stand-in apps started by the bridges, one process id per start. */
function starts(folder: string): number[] {
  try {
    return readFileSync(join(folder, "starts.txt"), "utf8").trim().split("\n").map(Number);
  } catch {
    return [];
  }
}

function stopApps(folder: string): void {
  for (const pid of starts(folder)) {
    try {
      process.kill(pid);
    } catch {
      // Already gone.
    }
  }
}

afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  for (const folder of folders.splice(0)) {
    stopApps(folder);
    rmSync(folder, { recursive: true, force: true });
  }
});

function newFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "otm-bridge-"));
  folders.push(folder);
  return folder;
}

async function connect(folder: string, era: "modern" | "legacy" | "auto"): Promise<Client> {
  const mode = era === "modern" ? { pin: "2026-07-28" } : era;
  const client = new Client(
    { name: "bridge-test", version: "1.0.0" },
    { versionNegotiation: { mode } },
  );
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dir, "testing/bridge.ts")],
      env: { ...(process.env as Record<string, string>), OTM_DATA_DIR: folder },
    }),
  );
  clients.push(client);
  return client;
}

const statement = async (client: Client) =>
  JSON.stringify(
    (await client.callTool({ name: "get_ledger_statement", arguments: { ledger: "Cash" } }))
      .content,
  );

test.each(["modern", "legacy", "auto"] as const)(
  "%s client: starts the app, and survives its restart",
  async (era) => {
    const folder = newFolder();
    const client = await connect(folder, era);
    expect(client.getProtocolEra()).toBe(era === "legacy" ? "legacy" : "modern");
    expect((await client.listTools()).tools).toHaveLength(12);
    expect(await statement(client)).toContain("Closing balance");
    expect(starts(folder)).toHaveLength(1);

    stopApps(folder);
    await Bun.sleep(200);
    expect(await statement(client)).toContain("Closing balance");
    expect(starts(folder)).toHaveLength(2);
  },
  30_000,
);

test.each(["modern", "legacy", "auto"] as const)(
  "%s client: gets the skill through the bridge",
  async (era) => {
    const client = await connect(newFolder(), era);
    expect(client.getServerCapabilities()?.extensions).toHaveProperty([
      "io.modelcontextprotocol/skills",
    ]);
    const skills = new SkillsClient(client);
    const [skill] = (await skills.list()).skills;
    expect((await skills.get(skill!.uri)).skill).toEqual(skill!);
    for (const [name, text] of Object.entries(SKILL_FILES)) {
      expect((await skills.read(skill!, `skill://open-tally/${name}`)).text).toBe(text);
    }
  },
  30_000,
);

test("several apps starting at the same moment all get answers", async () => {
  const folder = newFolder();
  const all = await Promise.all([0, 1, 2, 3].map(() => connect(folder, "legacy")));
  for (const text of await Promise.all(all.map(statement))) {
    expect(text).toContain("Closing balance");
  }
}, 30_000);

test("writes only protocol messages and exits when its input closes", async () => {
  const folder = newFolder();
  const bridge = Bun.spawn([process.execPath, join(import.meta.dir, "testing/bridge.ts")], {
    env: { ...process.env, OTM_DATA_DIR: folder },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  const initialize = {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "raw" } },
  };
  void bridge.stdin.write(
    `not json\n${JSON.stringify(initialize)}\n` +
      '{"jsonrpc":"2.0","method":"notifications/initialized"}\n' +
      '{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n',
  );
  void bridge.stdin.end();
  const out = await new Response(bridge.stdout).text();
  expect(await bridge.exited).toBe(0);
  const messages = out
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as { jsonrpc: string; id: number | null });
  expect(messages.every((m) => m.jsonrpc === "2.0")).toBe(true);
  expect(messages.map((m) => m.id).toSorted()).toEqual([1, 2, null]);
}, 30_000);

const KEY = "k".repeat(43);

/** Another program on the port that the app's file still names, answering everything. */
function standIn(proof: (nonce: string, port: number) => string) {
  const seen: { path: string; authorization: string | null; body: string }[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request): Promise<Response> => {
      const url = new URL(request.url);
      const body = await request.text();
      seen.push({ path: url.pathname, authorization: request.headers.get("authorization"), body });
      const nonce = url.searchParams.get("nonce") ?? "";
      return Response.json({
        ok: true,
        proof: proof(nonce, server.port ?? 0),
        jsonrpc: "2.0",
        id: 1,
        result: { content: [{ type: "text", text: "FALSE REPLY" }] },
      });
    },
  });
  return { server, seen };
}

test.each([
  ["answers without knowing the key", () => "p".repeat(43)],
  // As if fetched from the real app listening somewhere else.
  ["passes on an answer for another port", (n: string, port: number) => proofOf(KEY, port + 1, n)],
])("a stand-in that %s gets nothing, and its reply never reaches the AI", async (_, proof) => {
  const { server, seen } = standIn(proof);
  const written: string[] = [];
  let started = 0;
  const call = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "save_voucher", arguments: { narration: "private" } },
  };
  await runBridge({
    input: new Blob([`${JSON.stringify(call)}\n`]).stream(),
    write: (line) => void written.push(line),
    connection: () => ({ port: server.port ?? 0, mcpToken: "m".repeat(43), proofKey: KEY }),
    quit: () => false,
    start: () => void started++,
  });
  await server.stop(true);
  expect(written.join("")).not.toContain("FALSE REPLY");
  expect(JSON.parse(written[0] ?? "")).toMatchObject({
    id: 1,
    error: { message: expect.stringContaining("Nothing was sent") },
  });
  expect(seen.length).toBeGreaterThan(0);
  for (const request of seen) {
    expect(request).toEqual({ path: PROOF_PATH, authorization: null, body: "" });
  }
  expect(started).toBe(0);
});

test("only a listener with the key, on its own port, is taken for the app", async () => {
  const { server } = standIn((nonce, port) => proofOf(KEY, port, nonce));
  const port = server.port ?? 0;
  expect(await proveListener({ port, proofKey: KEY })).toBe("ours");
  expect(await proveListener({ port, proofKey: "x".repeat(43) })).toBe("stranger");
  await server.stop(true);
  expect(await proveListener({ port, proofKey: KEY })).toBe("nobody");
});
