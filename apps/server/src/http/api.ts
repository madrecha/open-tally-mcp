/** The web page's API. See `packages/shared/src/api.ts`. */
import {
  ApproveRequestSchema,
  DraftEditRequestSchema,
  DraftListQuerySchema,
  LogDeleteRequestSchema,
  LogListQuerySchema,
  MasterSearchQuerySchema,
  NoteCreateRequestSchema,
  NoteListQuerySchema,
  NoteUpdateRequestSchema,
  PinRequestSchema,
  RejectRequestSchema,
  resolveMode,
  SessionRequestSchema,
  SettingsUpdateSchema,
  UpdatePreferencesSchema,
  type CompaniesResponse,
  type ConnectClientsResponse,
  type Draft,
  type GroupListResponse,
  type LedgerListResponse,
  type LogDeleteResponse,
  type Settings,
  type StatusResponse,
  type StockGroupListResponse,
  type StockItemListResponse,
  type UnitListResponse,
} from "@otm/shared";
import { TallyError } from "@otm/tally";
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";

import { SESSION_SECONDS } from "../auth.ts";
import { ConnectError } from "../connect/files.ts";
import { Connect } from "../connect/service.ts";
import type { Core } from "../core.ts";
import { backupFiles, removeFiles } from "../db/backups.ts";
import { UpdateBlocked, type Updater } from "../update/updater.ts";
import { VERSION } from "../version.ts";
import type { PinReset } from "../windows-confirm/reset.ts";
import { EducationCheck } from "./education.ts";
import { parse, parseBody, RequestError } from "./errors.ts";
import { MasterCache } from "./masters.ts";
import { needsPin } from "./weakens.ts";

const COOKIE = "otm_session";

export function createApi(
  core: Core,
  pinReset: PinReset,
  updates?: Updater,
  connect = new Connect(),
): Hono {
  const { auth, changes, drafts, log, notes, settings } = core;
  const api = new Hono();
  const tallyClient = () => core.tally().client;
  const masters = new MasterCache(tallyClient);
  const education = new EducationCheck(tallyClient);

  api.get("/health", (c) => c.json({ ok: true, version: VERSION }));

  api.get("/session", (c) => c.json({ signedIn: auth.isSignedIn(getCookie(c, COOKIE)) }));
  api.post("/session", async (c) => {
    const { code } = await parseBody(c, SessionRequestSchema);
    const session = auth.signIn(code);
    if (session === null) {
      throw new RequestError(
        401,
        "This sign-in link was already used or has expired. Start Open Tally MCP again to open the page.",
      );
    }
    setCookie(c, COOKIE, session, {
      httpOnly: true,
      sameSite: "Strict",
      path: "/",
      maxAge: SESSION_SECONDS,
    });
    return c.json({ signedIn: true });
  });

  // Everything below needs the cookie. The MCP token is not accepted here.
  api.use("*", async (c, next) => {
    if (!auth.isSignedIn(getCookie(c, COOKIE))) {
      throw new RequestError(401, "Sign in first: start Open Tally MCP again to open the page.");
    }
    // Browsers name the page on every request that changes something; SameSite alone would
    // trust other programs' pages on this PC.
    if (c.req.method !== "GET" && c.req.header("origin") === undefined) {
      return c.json({ error: { message: "Requests from other web pages are not allowed." } }, 403);
    }
    // Someone is at work in the page: an update waits.
    if (c.req.method !== "GET" && !c.req.path.includes("/update")) updates?.editing();
    return next();
  });

  async function openCompanies(): Promise<{ names: string[]; message: string; ok: boolean }> {
    try {
      const { companies } = await core.tally().client.status();
      const message =
        companies.length > 0 ? "Connected to Tally." : "Tally is running. Open a company in it.";
      return { names: companies.map((x) => x.name), message, ok: true };
    } catch (failure) {
      if (!(failure instanceof TallyError)) throw failure;
      return { names: [], message: failure.message, ok: false };
    }
  }

  api.get("/status", async (c) => {
    const { names, message, ok } = await openCompanies();
    const current = settings.get();
    return c.json({
      version: VERSION,
      tally: { ...current.tally, connected: ok, message },
      openCompanies: names,
      mode: current.mode,
      pendingDrafts: drafts.countPending(),
      educationMode: await education.read(names[0]),
      needsCheck: drafts.countUnknown(),
      pinReset: auth.lastReset(),
    } satisfies StatusResponse);
  });

  api.get("/companies", async (c) => {
    const { names } = await openCompanies();
    const current = settings.get();
    const all = new Set([...names, ...Object.keys(current.companyModes), ...notes.companies()]);
    return c.json({
      companies: [...all].toSorted().map((name) => ({
        name,
        open: names.includes(name),
        effectiveMode: resolveMode(current, name),
        overrideMode: current.companyModes[name] ?? null,
      })),
    } satisfies CompaniesResponse);
  });

  api.get("/ledgers", async (c) => {
    const { company, query, limit } = parse(MasterSearchQuerySchema, c.req.query());
    const found = await masters.search("ledger", company, query, limit);
    return c.json({
      ledgers: found.map((m) => ({ name: m.name, group: m.parent })),
    } satisfies LedgerListResponse);
  });
  api.get("/groups", async (c) => {
    const { company, query, limit } = parse(MasterSearchQuerySchema, c.req.query());
    const found = await masters.search("group", company, query, limit);
    return c.json({
      groups: found.map((m) => ({ name: m.name, parent: m.parent })),
    } satisfies GroupListResponse);
  });

  api.get("/stock-items", async (c) => {
    const { company, query, limit } = parse(MasterSearchQuerySchema, c.req.query());
    const found = await masters.search("stockItem", company, query, limit);
    return c.json({
      items: found.map((m) => ({
        name: m.name,
        ...(m.parent ? { group: m.parent } : {}),
        ...(m.unit ? { unit: m.unit } : {}),
      })),
    } satisfies StockItemListResponse);
  });
  api.get("/stock-groups", async (c) => {
    const { company, query, limit } = parse(MasterSearchQuerySchema, c.req.query());
    const found = await masters.search("stockGroup", company, query, limit);
    return c.json({
      groups: found.map((m) => ({ name: m.name, parent: m.parent })),
    } satisfies StockGroupListResponse);
  });
  api.get("/units", async (c) => {
    const { company, query, limit } = parse(MasterSearchQuerySchema, c.req.query());
    const found = await masters.search("unit", company, query, limit);
    return c.json({ units: found.map((m) => ({ name: m.name })) } satisfies UnitListResponse);
  });

  const draftOr404 = (id: string): Draft => {
    const draft = changes.getDraft(id);
    if (!draft) throw new RequestError(404, "That draft does not exist any more.");
    return draft;
  };

  api.get("/drafts", (c) => c.json(drafts.list(parse(DraftListQuerySchema, c.req.query()))));
  api.get("/drafts/:id", async (c) => {
    const id = c.req.param("id");
    if (draftOr404(id).status === "unknown") {
      // The page is not held up by a slow Tally; the look-up carries on.
      const lookUp = changes.resolveUnknown(id).catch(() => undefined);
      await Promise.race([lookUp, Bun.sleep(5000)]);
    }
    return c.json({ draft: draftOr404(id) });
  });
  api.get("/drafts/:id/duplicates", async (c) =>
    c.json(await changes.duplicatesOf(c.req.param("id"))),
  );
  api.put("/drafts/:id", async (c) => {
    const edit = await parseBody(c, DraftEditRequestSchema);
    return c.json({ draft: await changes.edit(c.req.param("id"), edit) });
  });
  api.post("/drafts/:id/approve", async (c) => {
    const { revision, pin } = await parseBody(c, ApproveRequestSchema);
    await auth.requirePin(pin);
    return c.json({ draft: await changes.approve(c.req.param("id"), revision) });
  });
  api.post("/drafts/:id/reject", async (c) => {
    const { reason } = await parseBody(c, RejectRequestSchema);
    return c.json({ draft: await changes.reject(c.req.param("id"), reason) });
  });

  api.get("/log", (c) => c.json(log.list(parse(LogListQuerySchema, c.req.query()))));
  api.post("/log/delete", async (c) => {
    const request = await parseBody(c, LogDeleteRequestSchema);
    await auth.requirePin(request.pin);
    const deleted = log.delete(request);
    const kept = "all" in request ? removeFiles(backupFiles(core.db.dir)) : [];
    return c.json({
      deleted,
      ...(kept.length > 0
        ? {
            message:
              "The log was deleted, but these backup files could not be removed and still hold " +
              `copies. Delete them yourself: ${kept.join(", ")}`,
          }
        : {}),
    } satisfies LogDeleteResponse);
  });

  api.get("/settings", (c) => c.json(settings.get()));
  api.put("/settings", async (c) => {
    const { pin, ...change } = await parseBody(c, SettingsUpdateSchema);
    const before = settings.get();
    const after = { ...before, ...change } as Settings;
    if (needsPin(before, after)) await auth.requirePin(pin);
    const saved = settings.update(change);
    log.cleanUp(saved.logRetentionDays);
    return c.json(saved);
  });
  api.put("/settings/pin", async (c) => {
    await auth.changePin(await parseBody(c, PinRequestSchema));
    return c.json(settings.get());
  });
  // Nothing in the request counts: Windows' answer comes from a process started here.
  api.post("/settings/pin/reset", async (c) => {
    await pinReset.reset();
    return c.json(settings.get());
  });
  api.post("/settings/pin/reset/seen", (c) => {
    auth.markResetSeen();
    return c.json(settings.get());
  });

  api.get("/notes", (c) => {
    const { company } = parse(NoteListQuerySchema, c.req.query());
    return c.json({ notes: notes.list(company) });
  });
  api.post("/notes", async (c) => {
    const { company, text } = await parseBody(c, NoteCreateRequestSchema);
    return c.json({ note: notes.add(company, text) });
  });
  api.put("/notes/:id", async (c) => {
    const { text } = await parseBody(c, NoteUpdateRequestSchema);
    return c.json({ note: notes.update(c.req.param("id"), text) });
  });
  api.post("/notes/:id/accept", (c) => c.json({ note: notes.accept(c.req.param("id")) }));
  api.delete("/notes/:id", (c) => {
    notes.remove(c.req.param("id"));
    return c.json({ deleted: true });
  });

  addConnectRoutes(api, connect);
  // Only the installed program: a run from source or a test must not touch anyone's skills.
  if (Bun.isStandaloneExecutable) connect.refreshSkills();
  if (updates) addUpdateRoutes(api, updates);

  api.all("*", (c) => c.json({ error: { message: "Not found." } }, 404));

  return api;
}

function addConnectRoutes(api: Hono, connect: Connect): void {
  /** What went wrong with a settings file is for the user to read. */
  const plain = async <T>(work: () => T | Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (failure) {
      if (!(failure instanceof ConnectError)) throw failure;
      throw new RequestError(failure.status, failure.message);
    }
  };

  api.get("/connect", async (c) =>
    c.json({ clients: await plain(() => connect.list()) } satisfies ConnectClientsResponse),
  );
  api.post("/connect/:id", async (c) =>
    c.json(await plain(() => connect.connect(c.req.param("id")))),
  );
  api.delete("/connect/:id", async (c) =>
    c.json(await plain(() => connect.disconnect(c.req.param("id")))),
  );
  api.post("/connect/:id/test", async (c) =>
    c.json(await plain(() => connect.test(c.req.param("id")))),
  );
}

function addUpdateRoutes(api: Hono, updates: Updater): void {
  api.get("/update", (c) => c.json(updates.status()));
  api.post("/update/editing", (c) => {
    updates.editing();
    return c.json(updates.status());
  });
  api.post("/update/check", (c) => {
    // A download can take minutes; the page asks again for the result.
    void updates.check(true);
    return c.json(updates.status());
  });
  api.put("/update", async (c) => {
    const change = await parseBody(c, UpdatePreferencesSchema);
    try {
      await updates.setPreferences(change);
    } catch (failure) {
      if (!(failure instanceof UpdateBlocked)) throw failure;
      return c.json({ error: { message: failure.message } }, 409);
    }
    return c.json(updates.status());
  });
  api.post("/update/now", async (c) => {
    try {
      await updates.updateNow();
    } catch (failure) {
      if (!(failure instanceof UpdateBlocked)) throw failure;
      return c.json({ error: { message: failure.message } }, 409);
    }
    return c.json(updates.status());
  });
}
