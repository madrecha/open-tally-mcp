/**
 * A stand-in for the background process, for development and tests only. It is not imported by
 * anything under `src`, so it never reaches the built page.
 */
import {
  ApproveRequestSchema,
  defaultSettings,
  DraftEditRequestSchema,
  type ConnectClient,
  type DraftListQuery,
  DraftListQuerySchema,
  DraftSchema,
  LogDeleteRequestSchema,
  LogListQuerySchema,
  NoteCreateRequestSchema,
  NoteUpdateRequestSchema,
  PinRequestSchema,
  type PinResetRecord,
  RejectRequestSchema,
  resolveMode,
  SessionRequestSchema,
  SettingsSchema,
  SettingsUpdateSchema,
  UpdatePreferencesSchema,
  type UpdateState,
  type UpdateStatus,
} from "@otm/shared";

import { riskOf } from "../src/lib/guard.ts";

import { DEMO_COMPANY, demoDrafts, demoLog, demoNotes, OTHER_COMPANY } from "./data.ts";

export const DEMO_CODE = "demo-sign-in-code-0123456789abcdefgh";

const DEMO_LEDGERS: [string, string][] = [
  ["Cash", "Cash-in-Hand"],
  ["Driver Advance", "Loans & Advances (Asset)"],
  ["Example Bank Current A/c", "Bank Accounts"],
  ["Vehicle Expenses", "Indirect Expenses"],
];
const DEMO_PARTIES: [string, string][] = [
  ["Asha Stores", "Sundry Debtors"],
  ["GST Purchase", "Purchase Accounts"],
  ["GST Sales", "Sales Accounts"],
  ["Lotus Wholesale", "Sundry Creditors"],
  ["Output CGST", "Duties & Taxes"],
  ["Output SGST", "Duties & Taxes"],
];
const DEMO_ITEMS = [
  { name: "Bracket", group: "Hardware", unit: "Nos" },
  { name: "Gadget", group: "Hardware", unit: "Box" },
  { name: "Widget", group: "Hardware", unit: "Nos" },
];
const DEMO_STOCK_GROUPS: [string, string][] = [["Hardware", ""]];
const DEMO_UNITS = ["Box", "Kg", "Nos"];
const DEMO_GROUPS: [string, string][] = [
  ["Sundry Creditors", "Current Liabilities"],
  ["Sundry Debtors", "Current Assets"],
];

export type Scenario =
  | "ok"
  | "tally-closed"
  | "no-company"
  | "empty"
  /** Approval finds a likely second copy; Tally saves it differently; a log file stays. */
  | "duplicate"
  | "differs";

const EXE = "C:\\Users\\Demo\\AppData\\Local\\OpenTallyMCP\\bin\\open-tally-mcp.exe";
const SNIPPET = JSON.stringify(
  { mcpServers: { "open-tally": { command: EXE, args: ["mcp"] } } },
  null,
  2,
);

/** One made-up app in each state the Connect page can show. */
export function demoClients(): ConnectClient[] {
  const app = (id: string, name: string, more: Partial<ConnectClient> = {}): ConnectClient => ({
    id,
    name,
    installed: true,
    connected: false,
    canAutoConnect: true,
    needsRepair: false,
    restartNeeded: true,
    restartHint: `Close ${name} completely, then open it again.`,
    steps: [
      `Open the settings file of ${name}.`,
      "Add the text below, save, then restart the app.",
    ],
    snippet: SNIPPET,
    ...more,
  });
  return [
    app("claude-desktop", "Claude Desktop"),
    app("claude-code", "Claude Code", { connected: true }),
    app("opencode", "OpenCode", {
      connected: true,
      needsRepair: true,
      problem: "OpenCode points to an old location of Open Tally MCP. Press Repair.",
    }),
    app("pi", "Pi", {
      problem: "Pi’s settings file has a mistake in it and cannot be read.",
    }),
    app("cursor", "Cursor", { canAutoConnect: false }),
    app("vscode", "VS Code", { installed: false, canAutoConnect: false }),
    app("lm-studio", "LM Studio", { installed: false, canAutoConnect: false }),
  ];
}

const UPDATE_MESSAGES: Record<UpdateState, string> = {
  not_checked: "Updates have not been checked yet.",
  checking: "Checking for updates.",
  up_to_date: "You have the latest version.",
  available: "Version 0.0.2 is available.",
  downloading: "Downloading version 0.0.2.",
  ready: "Version 0.0.2 is ready to install.",
  installing: "Installing version 0.0.2. This takes a few seconds.",
  failed: "Version 0.0.2 could not be downloaded. It will be tried again later.",
};

/** The update status in a given state, as the app would word it. */
export function demoUpdate(state: UpdateState, supported = true): UpdateStatus {
  const newer = ["available", "downloading", "ready", "installing", "failed"].includes(state);
  return {
    supported,
    state,
    currentVersion: "0.0.1-mock",
    newVersion: newer ? "0.0.2" : null,
    releaseNotesUrl: "https://github.com/madrecha/open-tally-mcp/releases",
    message: supported ? UPDATE_MESSAGES[state] : "This copy does not update itself.",
    checkedAt: state === "not_checked" ? null : "2027-01-01T04:30:00.000Z",
    autoUpdate: true,
    startAtLogin: true,
  };
}

const fail = (status: number, message: string) => Response.json({ error: { message } }, { status });

export function createMockApi() {
  const state = {
    signedIn: false,
    scenario: "ok" as Scenario,
    pin: null as string | null,
    /** What the Windows box answers in this demo, and the record of a reset. */
    windowsConfirms: true,
    pinReset: null as PinResetRecord | null,
    drafts: demoDrafts(),
    log: demoLog(),
    notes: demoNotes(),
    settings: defaultSettings(),
    /** Every approval request received, for tests. */
    approvals: [] as { id: string; revision: number }[],
    update: demoUpdate("up_to_date"),
    /** While the made-up app restarts, this many requests get no proper answer. */
    down: 0,
    editingPings: 0,
    clients: demoClients(),
  };
  let clock = Date.UTC(2027, 0, 1, 6);
  const now = () => new Date((clock += 1000)).toISOString();

  function listDrafts(filter: DraftListQuery) {
    const all = (state.scenario === "empty" ? [] : state.drafts).filter(
      (draft) =>
        (!filter.status || draft.status === filter.status) &&
        (!filter.statuses || filter.statuses.includes(draft.status)) &&
        (!filter.company || draft.company === filter.company),
    );
    const drafts = all.slice(filter.offset, filter.offset + filter.limit);
    return Response.json({ drafts, total: all.length });
  }

  function draftRoute(method: string, id: string, action: string, body: unknown): Response {
    const index = state.drafts.findIndex((draft) => draft.id === id);
    const draft = state.drafts[index];
    if (!draft) return fail(404, "That entry was not found.");
    if (action === "duplicates") {
      const entry = draft.target === "voucher" ? draft.after : null;
      const voucher = entry && { ...entry, voucherNumber: "42", narration: "Already entered" };
      return Response.json({ matches: voucher ? [{ source: "tally", voucher }] : [], more: 0 });
    }
    if (method === "GET") return Response.json({ draft });
    const save = (changes: Record<string, unknown>) => {
      const next = DraftSchema.parse({ ...draft, ...changes, updatedAt: now() });
      state.drafts[index] = next;
      return Response.json({ draft: next });
    };
    const unsure = draft.status === "unknown" && action !== "";
    if (draft.status !== "draft" && !unsure) return fail(409, "This entry is no longer waiting.");
    if (action === "reject") {
      const { reason } = RejectRequestSchema.parse(body);
      return save({
        status: "rejected",
        tallyResult: reason ? { ok: false, message: `Reason: ${reason}` } : null,
      });
    }
    if (action === "approve") {
      const request = ApproveRequestSchema.parse(body);
      state.approvals.push({ id, revision: request.revision });
      if (state.pin !== null && request.pin !== state.pin) return fail(403, "That PIN is wrong.");
      if (request.revision !== draft.revision) return fail(409, "This entry was edited.");
      if (state.scenario === "tally-closed") return fail(503, "Tally did not answer.");
      const twin = "This may be a duplicate: Tally already has an entry like it.";
      const warned = draft.validationMessages.some((item) => item.message === twin);
      if (state.scenario === "duplicate" && !warned) {
        const warning = { level: "warning", message: twin };
        save({
          revision: draft.revision + 1,
          validationMessages: [...draft.validationMessages, warning],
        });
        return fail(409, "This may now be a duplicate. Nothing was posted.");
      }
      const differs = state.scenario === "differs";
      const message = differs ? "Tally gave it another date." : "Tally accepted the entry.";
      return save({
        status: "posted",
        tallyResult: { ok: !differs, message, voucherNumber: "31" },
      });
    }
    const edit = DraftEditRequestSchema.safeParse(body);
    if (!edit.success) return fail(400, edit.error.issues[0]?.message ?? "Check the entry.");
    if (edit.data.revision !== draft.revision) return fail(409, "This entry was edited.");
    return save({ after: edit.data.after, revision: draft.revision + 1 });
  }

  function noteRoute(method: string, id: string, action: string, body: unknown): Response {
    if (method === "POST" && !id) {
      const input = NoteCreateRequestSchema.parse(body);
      const time = now();
      const note = {
        id: `n${clock}`,
        ...input,
        status: "accepted" as const,
        suggestedBy: null,
        createdAt: time,
        updatedAt: time,
      };
      state.notes.push(note);
      return Response.json({ note });
    }
    const note = state.notes.find((item) => item.id === id);
    if (!note) return fail(404, "That note was not found.");
    if (method === "DELETE") {
      state.notes = state.notes.filter((item) => item.id !== id);
      return Response.json({ deleted: true });
    }
    if (action === "accept") note.status = "accepted";
    else note.text = NoteUpdateRequestSchema.parse(body).text;
    note.updatedAt = now();
    return Response.json({ note });
  }

  function updateRoute(method: string, action: string, body: unknown): Response {
    const keep = { autoUpdate: state.update.autoUpdate, startAtLogin: state.update.startAtLogin };
    if (action === "editing") state.editingPings++;
    else if (action === "check") state.update = { ...demoUpdate("ready"), ...keep };
    else if (action === "now") {
      state.update = { ...demoUpdate("installing"), ...keep };
      const reply = Response.json(state.update);
      // The app stops, and comes back as the new version.
      state.down = 2;
      state.update = { ...demoUpdate("up_to_date"), ...keep, currentVersion: "0.0.2" };
      return reply;
    } else if (method === "PUT") {
      state.update = { ...state.update, ...UpdatePreferencesSchema.parse(body) };
    }
    return Response.json(state.update);
  }

  function connectRoute(method: string, id: string, action: string): Response {
    if (!id) return Response.json({ clients: state.clients });
    const client = state.clients.find((item) => item.id === id);
    if (!client) return fail(404, "That AI app is not known.");
    if (action === "test") {
      const ok = state.scenario === "ok";
      const message = ok
        ? `Working: Tally was read. Now ask ${client.name} for the Tally status.`
        : "Tally did not answer. Open TallyPrime, then test again.";
      return Response.json({ ok, message });
    }
    if (id === "pi") return fail(409, client.problem!);
    const connected = method === "POST";
    Object.assign(client, { connected, needsRepair: false, problem: undefined });
    const done = connected ? "is now connected." : "is disconnected.";
    return Response.json({
      client,
      message: `${client.name} ${done} ${client.restartHint}`,
      backupPath: `C:\\Users\\Demo\\settings.json.backup-${(clock += 1000)}`,
    });
  }

  function companies() {
    const names = state.scenario === "empty" ? [] : [DEMO_COMPANY, OTHER_COMPANY];
    return names.map((name) => ({
      name,
      open: name === DEMO_COMPANY && state.scenario === "ok",
      effectiveMode: resolveMode(state.settings, name),
      overrideMode: state.settings.companyModes[name] ?? null,
    }));
  }

  function status() {
    const connected = state.scenario !== "tally-closed";
    return {
      version: state.update.currentVersion,
      tally: {
        ...state.settings.tally,
        connected,
        message: connected ? "Tally is answering." : "Tally did not answer. It may be closed.",
      },
      openCompanies: state.scenario === "ok" ? [DEMO_COMPANY] : [],
      mode: state.settings.mode,
      pendingDrafts:
        state.scenario === "empty"
          ? 0
          : state.drafts.filter((draft) => draft.status === "draft").length,
      needsCheck: state.drafts.filter((draft) => draft.status === "unknown").length,
      educationMode: state.scenario === "ok" ? false : null,
      pinReset: state.pinReset,
    };
  }

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method;
    const body: unknown = await request.json().catch(() => undefined);
    const params = Object.fromEntries(url.searchParams);
    if (state.down > 0) {
      state.down--;
      return new Response("Restarting.", { status: 503 });
    }

    if (pathname === "/api/session") {
      if (method === "POST") {
        const parsed = SessionRequestSchema.safeParse(body);
        if (!parsed.success || parsed.data.code !== DEMO_CODE) {
          return fail(401, "This sign-in link is not valid. Open the page again.");
        }
        state.signedIn = true;
      }
      return Response.json({ signedIn: state.signedIn });
    }
    if (!state.signedIn) return fail(401, "Please sign in again.");

    const [, , area = "", id = "", action = ""] = pathname.split("/").map(decodeURIComponent);
    if (area === "status") return Response.json(status());
    if (area === "connect") return connectRoute(method, id, action);
    if (area === "update") return updateRoute(method, id, body);
    if (area === "ledgers" || area === "groups") {
      if (state.scenario === "tally-closed") return fail(503, "Tally did not answer.");
      const wanted = (params["query"] ?? "").toLowerCase();
      const names = area === "ledgers" ? [...DEMO_LEDGERS, ...DEMO_PARTIES] : DEMO_GROUPS;
      const found = names.filter(([name]) => name.toLowerCase().includes(wanted));
      return Response.json(
        area === "ledgers"
          ? { ledgers: found.map(([name, group]) => ({ name, group })) }
          : { groups: found.map(([name, parent]) => ({ name, parent })) },
      );
    }
    if (area === "stock-items" || area === "stock-groups" || area === "units") {
      if (state.scenario === "tally-closed") return fail(503, "Tally did not answer.");
      const wanted = (params["query"] ?? "").toLowerCase();
      const found = (name: string) => name.toLowerCase().includes(wanted);
      if (area === "stock-items") {
        return Response.json({ items: DEMO_ITEMS.filter((item) => found(item.name)) });
      }
      if (area === "units") {
        return Response.json({ units: DEMO_UNITS.filter(found).map((name) => ({ name })) });
      }
      const groups = DEMO_STOCK_GROUPS.filter(([name]) => found(name));
      return Response.json({ groups: groups.map(([name, parent]) => ({ name, parent })) });
    }
    if (area === "companies") return Response.json({ companies: companies() });
    if (area === "drafts") {
      if (!id) return listDrafts(DraftListQuerySchema.parse(params));
      return draftRoute(method, id, action, body);
    }
    if (area === "notes") {
      if (method === "GET") return Response.json({ notes: state.notes });
      return noteRoute(method, id, action, body);
    }
    if (area === "log" && id === "delete") {
      const which = LogDeleteRequestSchema.parse(body);
      if (state.pin !== null && which.pin !== state.pin) return fail(403, "The PIN is not right.");
      const before = state.log.length;
      state.log = state.log.filter((entry) => {
        if ("ids" in which) return !which.ids.includes(entry.id);
        if ("before" in which) return entry.at >= which.before;
        return false;
      });
      const stayed = state.scenario === "differs" ? "An old log file could not be removed." : "";
      const deleted = before - state.log.length;
      return Response.json({ deleted, ...(stayed && { message: stayed }) });
    }
    if (area === "log") {
      const filter = LogListQuerySchema.parse(params);
      const all = state.log.filter(
        (e) =>
          (!filter.company || e.company === filter.company) &&
          (!filter.operation || e.operation === filter.operation) &&
          (!filter.outcome || e.outcome === filter.outcome) &&
          (!filter.from || e.at.slice(0, 10) >= filter.from) &&
          (!filter.to || e.at.slice(0, 10) <= filter.to),
      );
      const entries = all.slice(filter.offset, filter.offset + filter.limit);
      return Response.json({ entries, total: all.length });
    }
    if (area === "settings" && id === "pin" && action === "reset") {
      if (pathname.endsWith("/seen")) {
        if (state.pinReset) state.pinReset = { ...state.pinReset, seen: true };
      } else {
        if (state.pin === null) return fail(409, "No PIN is set.");
        if (!state.windowsConfirms) {
          return fail(403, "The Windows box was closed. The PIN is unchanged.");
        }
        const directWriteTurnedOff = state.settings.mode === "direct";
        if (directWriteTurnedOff) state.settings = { ...state.settings, mode: "approval" };
        state.pin = null;
        state.settings = { ...state.settings, approvalPinEnabled: false };
        state.pinReset = { at: new Date().toISOString(), directWriteTurnedOff, seen: false };
      }
      return Response.json(state.settings);
    }
    if (area === "settings" && id === "pin") {
      const change = PinRequestSchema.parse(body);
      if (state.pin !== null && change.currentPin !== state.pin) {
        return fail(403, "The current PIN is wrong.");
      }
      state.pin = change.newPin;
      state.settings = { ...state.settings, approvalPinEnabled: state.pin !== null };
      return Response.json(state.settings);
    }
    if (area === "settings") {
      if (method === "PUT") {
        const { pin, ...change } = SettingsUpdateSchema.parse(body);
        const risk = riskOf(state.settings, change);
        if (risk.weakens && state.pin !== null && pin !== state.pin) {
          return fail(403, "The PIN is not right.");
        }
        state.settings = SettingsSchema.parse({ ...state.settings, ...change });
      }
      return Response.json(state.settings);
    }
    return fail(404, "Not found.");
  }

  /** Same shape as the page's transport. */
  const transport = (path: string, init: RequestInit) =>
    handle(new Request(`http://127.0.0.1${path}`, init));

  return { state, handle, transport };
}
