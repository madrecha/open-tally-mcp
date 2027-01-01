import { afterEach, beforeEach, expect, test } from "bun:test";

import {
  DraftListResponseSchema,
  GroupListResponseSchema,
  StockGroupListResponseSchema,
  StockItemListResponseSchema,
  UnitListResponseSchema,
  HealthResponseSchema,
  LogListResponseSchema,
  SettingsSchema,
  StatusResponseSchema,
} from "@otm/shared";
import { Hono } from "hono";

import { createApp } from "./app.ts";
import { Auth } from "./auth.ts";
import { PROOF_PATH, proofOf } from "./connection.ts";
import { harness, PORT, voucher, type Harness } from "./testing.ts";
import { SecretStore } from "./store/secrets.ts";
import type { Updater } from "./update/updater.ts";
import { embeddedWebFiles } from "./web.ts";

let h: Harness;
let app: Hono;
let opened: string[];
let quits: number;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://${HOST}`;

beforeEach(() => {
  h = harness();
  opened = [];
  quits = 0;
  const mcp = new Hono().all("/", (c) => c.text("mcp"));
  app = createApp({
    core: h.core,
    webFiles: new Map([["/index.html", new Blob(["page"], { type: "text/html" })]]),
    port: () => PORT,
    mcp,
    control: {
      token: "control-token",
      proofKey: "proof-key",
      openPage: (page) => void opened.push(page),
      trayStatus: () => ({
        waiting: h.core.drafts.countPending(),
        unfinished: 0,
        tally: "unknown",
      }),
      quit: () => void quits++,
    },
  });
});
afterEach(async () => {
  await h.stop();
});

interface Call {
  method?: string;
  body?: unknown;
  cookie?: string;
  headers?: Record<string, string>;
}

async function call(path: string, options: Call = {}): Promise<Response> {
  const method = options.method ?? "GET";
  return app.request(path, {
    method,
    headers: {
      host: HOST,
      ...(method === "GET" ? {} : { origin: ORIGIN }),
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...options.headers,
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

async function signIn(): Promise<string> {
  const response = await call("/api/session", {
    method: "POST",
    body: { code: h.core.auth.createCode() },
  });
  return response.headers.get("set-cookie")?.split(";")[0] ?? "";
}

test("health check answers and unknown paths do not serve the web page", async () => {
  const health = await call("/api/health");
  expect(HealthResponseSchema.parse(await health.json()).ok).toBe(true);
  expect((await call("/approvals")).status).toBe(200);
  expect((await call("/missing.js")).status).toBe(404);
  const page = await call("/");
  expect(page.headers.get("content-security-policy")).toContain("script-src 'self'");
  expect(page.headers.get("x-frame-options")).toBe("DENY");
});

test("a restart replaces the MCP token and ends every sign-in", async () => {
  const token = h.core.auth.mcpToken;
  const session = h.core.auth.signIn(h.core.auth.createCode()) ?? "";
  expect(h.core.auth.isSignedIn(session)).toBe(true);
  // As an earlier build left it.
  h.core.db.sqlite.query("INSERT INTO secrets (name, value) VALUES ('mcp_token', ?)").run(token);
  const { auth, db } = h.restart();
  expect(auth.mcpToken).not.toBe(token);
  expect(auth.verifyMcpToken(token)).toBe(false);
  expect(auth.isSignedIn(session)).toBe(false);
  expect(db.sqlite.query("SELECT * FROM secrets WHERE name = 'mcp_token'").all()).toEqual([]);
});

test("a sign-in code works once and gives a strict, HttpOnly cookie", async () => {
  const code = h.core.auth.createCode();
  const first = await call("/api/session", { method: "POST", body: { code } });
  expect(first.status).toBe(200);
  const cookie = first.headers.get("set-cookie") ?? "";
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("SameSite=Strict");
  expect((await call("/api/session", { method: "POST", body: { code } })).status).toBe(401);
  // Only the hash is stored.
  const stored = JSON.stringify(h.core.db.sqlite.query("SELECT * FROM sessions").all());
  expect(stored).not.toContain(cookie.split(";")[0]?.split("=")[1] ?? "?");
});

test.each([
  ["GET", "/api/status"],
  ["GET", "/api/companies"],
  ["GET", "/api/ledgers?company=x"],
  ["GET", "/api/groups?company=x"],
  ["GET", "/api/drafts"],
  ["GET", "/api/drafts/x"],
  ["GET", "/api/drafts/x/duplicates"],
  ["PUT", "/api/drafts/x"],
  ["POST", "/api/drafts/x/approve"],
  ["POST", "/api/drafts/x/reject"],
  ["GET", "/api/log"],
  ["POST", "/api/log/delete"],
  ["GET", "/api/settings"],
  ["PUT", "/api/settings"],
  ["PUT", "/api/settings/pin"],
  ["GET", "/api/connect"],
  ["POST", "/api/connect/x"],
  ["GET", "/api/notes"],
  ["POST", "/api/notes"],
  ["POST", "/api/notes/x/accept"],
  ["DELETE", "/api/notes/x"],
])("%s %s needs the cookie, and the MCP token is no substitute", async (method, path) => {
  expect((await call(path, { method })).status).toBe(401);
  const headers = { authorization: `Bearer ${h.core.auth.mcpToken}` };
  expect((await call(path, { method, headers })).status).toBe(401);
  expect((await call(path, { method, cookie: "otm_session=made-up" })).status).toBe(401);
});

test("other sites, other hosts and missing Origin are turned away", async () => {
  const cookie = await signIn();
  const token = { authorization: `Bearer ${h.core.auth.mcpToken}` };
  for (const path of ["/api/health", "/api/settings", "/mcp", "/"]) {
    const rebound = await call(path, { cookie, headers: { ...token, host: `evil.test:${PORT}` } });
    expect(rebound.status).toBe(403);
    for (const origin of ["https://evil.test", "http://127.0.0.1:3000", "null"]) {
      const crossSite = await call(path, { cookie, headers: { ...token, origin } });
      expect(crossSite.status).toBe(403);
    }
  }
  const noOrigin = await app.request("/api/settings", {
    method: "PUT",
    headers: { host: HOST, cookie },
    body: JSON.stringify({ mode: "direct" }),
  });
  expect(noOrigin.status).toBe(403);
  expect(h.core.settings.get().mode).toBe("approval");
});

test("/mcp needs its token, and a web session is not one", async () => {
  const cookie = await signIn();
  expect((await call("/mcp", { method: "POST", cookie })).status).toBe(401);
  const headers = { authorization: `Bearer ${h.core.auth.mcpToken}` };
  const allowed = await app.request("/mcp", {
    method: "POST",
    headers: { host: HOST, ...headers },
  });
  expect(await allowed.text()).toBe("mcp");
});

test("a second start can ask for the page only with the control token", async () => {
  const post = (token: string) =>
    app.request("/control/open", {
      method: "POST",
      headers: { host: HOST, authorization: `Bearer ${token}` },
    });
  expect((await post(h.core.auth.mcpToken)).status).toBe(401);
  expect((await post("control-token")).status).toBe(200);
  expect(opened).toEqual(["home"]);
});

test("the icon's routes take only the control token", async () => {
  const signedIn = await signIn();
  const ask = (path: string, method: string, headers: Record<string, string>) =>
    app.request(path, { method, headers: { host: HOST, ...headers } });
  const routes = [
    ["/control/tray", "GET"],
    ["/control/quit", "POST"],
    ["/control/open?page=approvals", "POST"],
  ] as const;
  for (const [path, method] of routes) {
    const refused = [
      {},
      { authorization: `Bearer ${h.core.auth.mcpToken}` },
      { cookie: signedIn, origin: ORIGIN },
    ] as Record<string, string>[];
    for (const headers of refused) expect((await ask(path, method, headers)).status).toBe(401);
    // A web page on another site cannot reach them even with the token.
    const foreign = { authorization: "Bearer control-token", origin: "http://example.com" };
    expect((await ask(path, method, foreign)).status).toBe(403);
  }
  expect(opened).toEqual([]);
  expect(quits).toBe(0);
});

test("the icon reads the status, opens a page and quits", async () => {
  const headers = { host: HOST, authorization: "Bearer control-token" };
  const status = await app.request("/control/tray", { headers });
  expect(await status.json()).toEqual({ waiting: 0, unfinished: 0, tally: "unknown" });
  const open = (page: string) =>
    app.request(`/control/open?page=${page}`, { method: "POST", headers });
  expect((await open("approvals")).status).toBe(200);
  expect((await open("updates")).status).toBe(200);
  expect((await open("https://example.com")).status).toBe(400);
  expect(opened).toEqual(["approvals", "updates"]);
  expect((await app.request("/control/quit", { headers })).status).toBe(404);
  expect((await app.request("/control/quit", { method: "POST", headers })).status).toBe(200);
  expect(quits).toBe(1);
});

test("the listener proves it is the app, without giving anything away", async () => {
  const nonce = "n".repeat(43);
  const answer = await call(`${PROOF_PATH}?nonce=${nonce}`);
  expect(answer.headers.get("cache-control")).toBe("no-store");
  expect(await answer.json()).toEqual({ proof: proofOf("proof-key", PORT, nonce) });
  // It answers only a well-formed question, and only this app's own pages and programs.
  for (const bad of ["", "short", `${nonce}x`, "%0A".repeat(43)]) {
    expect((await call(`${PROOF_PATH}?nonce=${bad}`)).status).toBe(404);
  }
  const foreign: Record<string, string>[] = [
    { host: "evil.test" },
    { origin: "https://evil.test" },
  ];
  for (const headers of foreign) {
    expect((await call(`${PROOF_PATH}?nonce=${nonce}`, { headers })).status).toBe(403);
  }
});

test('"Check for updates" on the icon\'s menu opens the page and starts the check', async () => {
  const asked: boolean[] = [];
  const updates = { check: async (own: boolean) => void asked.push(own) };
  const withUpdates = createApp({
    core: h.core,
    webFiles: new Map(),
    port: () => PORT,
    control: {
      token: "control-token",
      openPage: (page) => void opened.push(page),
      trayStatus: () => ({ waiting: 0, unfinished: 0, tally: "unknown" }),
      quit: () => {},
    },
    updates: updates as unknown as Updater,
  });
  for (const page of ["home", "updates"]) {
    await withUpdates.request(`/control/open?page=${page}`, {
      method: "POST",
      headers: { host: HOST, authorization: "Bearer control-token" },
    });
  }
  expect(opened).toEqual(["home", "updates"]);
  expect(asked).toEqual([true]);
});

test("a large or broken body is refused", async () => {
  const cookie = await signIn();
  const big = await call("/api/notes", {
    method: "POST",
    cookie,
    body: { company: "A", text: "x".repeat(1_100_000) },
  });
  expect(big.status).toBe(413);
  const broken = await app.request("/api/notes", {
    method: "POST",
    headers: { host: HOST, origin: ORIGIN, cookie },
    body: "{",
  });
  expect(broken.status).toBe(400);
});

test("drafts are listed, approved and reported through the API", async () => {
  const cookie = await signIn();
  const outcome = await h.core.changes.submit(
    { target: "voucher", operation: "create", company: h.company, after: voucher() },
    { client: "Test app" },
  );
  if (outcome.status !== "draft") throw new Error(outcome.status);
  const listed = await call("/api/drafts?status=draft", { cookie });
  expect(DraftListResponseSchema.parse(await listed.json()).total).toBe(1);
  const status = StatusResponseSchema.parse(await (await call("/api/status", { cookie })).json());
  expect(status).toMatchObject({ pendingDrafts: 1, openCompanies: [h.company] });

  const path = `/api/drafts/${outcome.draft.id}/approve`;
  const stale = await call(path, { method: "POST", cookie, body: { revision: 2 } });
  expect(stale.status).toBe(409);
  const done = await call(path, { method: "POST", cookie, body: { revision: 1 } });
  expect(done.status).toBe(200);
  expect(h.fake.vouchers).toHaveLength(1);
});

test("with a PIN, approval, Direct Write and a new Tally address need it", async () => {
  const cookie = await signIn();
  const put = (path: string, body: unknown) => call(path, { method: "PUT", cookie, body });
  expect((await put("/api/settings/pin", { newPin: "1234" })).status).toBe(200);
  expect((await put("/api/settings/pin", { newPin: null })).status).toBe(403);
  expect((await put("/api/settings/pin", { currentPin: "0000", newPin: null })).status).toBe(403);
  expect((await put("/api/settings", { mode: "direct" })).status).toBe(403);
  const moved = { tally: { host: "192.168.1.9", port: 9000 } };
  expect((await put("/api/settings", moved)).status).toBe(403);
  const perCompany = { perCompanyModesEnabled: true, companyModes: { A: "direct" } };
  expect((await put("/api/settings", perCompany)).status).toBe(403);
  // Tightening needs no PIN.
  expect((await put("/api/settings", { mode: "read_only" })).status).toBe(200);
  const allowed = await put("/api/settings", { mode: "direct", pin: "1234" });
  expect(SettingsSchema.parse(await allowed.json())).toMatchObject({
    mode: "direct",
    approvalPinEnabled: true,
  });
  const row = h.core.db.sqlite.query("SELECT data FROM settings").get();
  expect(JSON.stringify(row)).not.toContain("1234");
  expect(JSON.stringify(h.core.db.sqlite.query("SELECT * FROM secrets").all())).not.toContain(
    '"1234"',
  );
  const approve = await call("/api/drafts/x/approve", {
    method: "POST",
    cookie,
    body: { revision: 1 },
  });
  expect(approve.status).toBe(403);
});

test("a Direct Write override stored earlier needs the PIN to take effect", async () => {
  const cookie = await signIn();
  const put = (body: unknown) => call("/api/settings", { method: "PUT", cookie, body });
  // Stored while per-company modes are off, so nothing changes yet.
  expect((await put({ companyModes: { A: "direct" } })).status).toBe(200);
  await h.core.auth.changePin({ newPin: "1234" });
  expect((await put({ perCompanyModesEnabled: true })).status).toBe(403);
  expect((await put({ companyModes: { A: "direct", B: "read_only" } })).status).toBe(200);
  expect((await put({ perCompanyModesEnabled: true, pin: "1234" })).status).toBe(200);
  expect((await put({ companyModes: { A: "direct", B: "direct" } })).status).toBe(403);
});

test("with a PIN, loosening or removing evidence needs it; tightening does not", async () => {
  const cookie = await signIn();
  const put = (body: unknown) => call("/api/settings", { method: "PUT", cookie, body });
  await put({ mode: "read_only", hideSensitive: true, editScope: "own" });
  await h.core.auth.changePin({ newPin: "1234" });
  for (const change of [
    { mode: "approval" },
    { hideSensitive: false },
    { editScope: "any" },
    { logRetentionDays: 30 },
    { perCompanyModesEnabled: true, companyModes: { A: "approval" } },
  ]) {
    expect((await put(change)).status).toBe(403);
  }
  expect((await put({ logRetentionDays: null })).status).toBe(200);
  expect((await put({ logRetentionDays: 180 })).status).toBe(403);
  expect((await put({ logRetentionDays: 180, pin: "1234" })).status).toBe(200);

  const remove = (body: unknown) => call("/api/log/delete", { method: "POST", cookie, body });
  expect((await remove({ all: true })).status).toBe(403);
  expect((await remove({ all: true, pin: "1111" })).status).toBe(403);
  expect((await remove({ all: true, pin: "1234" })).status).toBe(200);
});

test("ledger and group pickers read Tally once for many keystrokes", async () => {
  const cookie = await signIn();
  const find = async (path: string, query: string): Promise<unknown> => {
    const company = encodeURIComponent(h.company);
    return (await call(`${path}?company=${company}&query=${query}`, { cookie })).json();
  };
  expect(await find("/api/ledgers", "hdfc")).toEqual({
    ledgers: [{ name: "HDFC Bank A/c", group: "Bank Accounts" }],
  });
  const sent = h.fake.requests.length;
  await find("/api/ledgers", "hdf");
  await find("/api/ledgers", "");
  expect(h.fake.requests.length).toBe(sent);
  const groups = GroupListResponseSchema.parse(await find("/api/groups", "sundry"));
  expect(groups.groups.map((g) => g.name)).toContain("Sundry Debtors");
});

test("stock item, stock group and unit pickers", async () => {
  const cookie = await signIn();
  h.fake.addGstDemo();
  const find = async (path: string, query: string): Promise<unknown> => {
    const company = encodeURIComponent(h.company);
    return (await call(`${path}?company=${company}&query=${query}`, { cookie })).json();
  };
  expect(StockItemListResponseSchema.parse(await find("/api/stock-items", "widg"))).toEqual({
    items: [{ name: "Widget", group: "Electronics", unit: "Nos" }],
  });
  expect(StockGroupListResponseSchema.parse(await find("/api/stock-groups", ""))).toEqual({
    groups: [{ name: "Electronics", parent: "" }],
  });
  expect(UnitListResponseSchema.parse(await find("/api/units", ""))).toEqual({
    units: [{ name: "Kg" }, { name: "Nos" }],
  });
  expect((await call("/api/units?company=x")).status).toBe(401);
});

test("status tells Education mode and how many entries need checking", async () => {
  const cookie = await signIn();
  h.fake.educationMode = true;
  const status = StatusResponseSchema.parse(await (await call("/api/status", { cookie })).json());
  expect(status).toMatchObject({ educationMode: true, needsCheck: 0 });
});

test("drafts can be listed by several statuses and the log filtered", async () => {
  const cookie = await signIn();
  const request = {
    target: "voucher",
    operation: "create",
    company: h.company,
    after: voucher(),
  } as const;
  const posted = await h.core.changes.submit(request, { client: "Test app" });
  const rejected = await h.core.changes.submit(request, { client: "Test app" });
  await h.core.changes.submit(request, { client: "Test app" });
  if (posted.status !== "draft" || rejected.status !== "draft") throw new Error("no draft");
  await h.core.changes.approve(posted.draft.id, 1);
  await h.core.changes.reject(rejected.draft.id);

  const listed = await call("/api/drafts?statuses=posted,rejected", { cookie });
  expect(DraftListResponseSchema.parse(await listed.json()).total).toBe(2);

  const count = async (query: string): Promise<number> => {
    const response = await call(`/api/log?${query}`, { cookie });
    return LogListResponseSchema.parse(await response.json()).total;
  };
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
  expect(await count(`from=${today}&to=${today}&operation=create&outcome=posted`)).toBe(1);
  expect(await count("to=2001-01-01")).toBe(0);
  expect(await count("outcome=failed")).toBe(0);
});

test("wrong PINs lock, even when sent all at once", async () => {
  await h.core.auth.changePin({ newPin: "1234" });
  const guesses = await Promise.allSettled(
    Array.from({ length: 12 }, () => h.core.auth.requirePin("0000")),
  );
  const locked = guesses.filter(
    (g) => g.status === "rejected" && (g.reason as { status?: number }).status === 429,
  );
  expect(locked).toHaveLength(7);
  await expect(h.core.auth.requirePin("1234")).rejects.toMatchObject({ status: 429 });
});

test("each further round of wrong PINs locks twice as long, up to a day", async () => {
  let now = 1_000_000_000;
  const secrets = new SecretStore(h.core.db.sqlite);
  const auth = new Auth(h.core.db, secrets, () => now);
  await auth.changePin({ newPin: "1234" });
  const round = async (): Promise<string> => {
    for (let i = 0; i < 5; i++) {
      await expect(auth.requirePin("0000")).rejects.toMatchObject({ status: 403 });
    }
    return auth.requirePin("1234").then(
      () => "",
      (error: Error) => error.message.replace("Too many wrong PINs. Try again in ", ""),
    );
  };
  const waits: string[] = [];
  for (let i = 0; i < 9; i++) {
    waits.push(await round());
    now += 24 * 60 * 60 * 1000;
  }
  expect(waits).toEqual([
    "15 minutes.",
    "30 minutes.",
    "60 minutes.",
    "2 hours.",
    "4 hours.",
    "8 hours.",
    "16 hours.",
    "24 hours.",
    "24 hours.",
  ]);
  // The right PIN starts the count again.
  await auth.requirePin("1234");
  expect(await round()).toBe("15 minutes.");

  // As stored before locks were counted.
  secrets.set("pin_attempts", JSON.stringify({ count: 4, lockedUntil: 0 }));
  await expect(auth.requirePin("0000")).rejects.toMatchObject({ status: 403 });
  await expect(auth.requirePin("1234")).rejects.toThrow("15 minutes");
}, 30_000);

test.each(["dist/", "web/dist/"])("finds web files embedded under %p", (prefix) => {
  const files = embeddedWebFiles([new File(["js"], `${prefix}assets/a.js`), new Blob(["other"])]);
  expect([...files.keys()]).toEqual(["/assets/a.js"]);
});
