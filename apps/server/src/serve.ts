/** The background process. */
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import type { Hono } from "hono";

import { createApp } from "./app.ts";
import { newToken } from "./auth.ts";
import { CLOSING } from "./changes/service.ts";
import type { AppContext } from "./changes/types.ts";
import {
  clearQuit,
  markQuit,
  proveListener,
  readConnection,
  removeConnection,
  writeConnection,
} from "./connection.ts";
import { createCore, type Core } from "./core.ts";
import { DatabaseError } from "./db/open.ts";
import { openBrowser, showMessage } from "./desktop.ts";
import { MAX_BODY_BYTES } from "./http/security.ts";
import { logFile } from "./logfile.ts";
import { dataDir } from "./paths.ts";
import { tallyWatch } from "./tally.ts";
import { TraySupervisor } from "./tray/supervisor.ts";
import { PAGE_PATHS, type Page, type TrayStatus } from "./tray/view.ts";
import { refreshBridge } from "./update/bridge-copy.ts";
import { BUILD } from "./update/build.ts";
import { velopackEngine } from "./update/engine.ts";
import { bridgeExe, findInstall } from "./update/locations.ts";
import { setStartAtLogin } from "./update/startup.ts";
import { Updater } from "./update/updater.ts";
import { spawnOutsideTree } from "./mcp/bridge.ts";
import { VERSION } from "./version.ts";
import { embeddedWebFiles, loadWebFiles } from "./web.ts";

const DAY = 24 * 60 * 60 * 1000;
const UNKNOWN_CHECK_MS = 60_000;
/** How often to see whether the icon near the clock is still there. */
const ICON_CHECK_MS = 5000;
/** How often to see whether Tally is still there, for the notification from the icon. */
const TALLY_CHECK_MS = 30_000;
/** How long a second start waits for the first to be ready. */
const OTHER_COPY_WAIT_MS = 15_000;

export interface ServeOptions {
  background: boolean;
  mcpRoutes?: (context: AppContext) => Hono;
}

class StartError extends Error {}

function port(): number {
  const value = Number(process.env.OTM_PORT ?? BUILD.port);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new StartError("OTM_PORT must be a port number.");
  }
  return value;
}

/** For development and tests: print the sign-in link and do not touch the desktop. */
const headless = (): boolean => BUILD.quiet || Boolean(process.env.OTM_NO_BROWSER);
/** How often to see whether a downloaded update can be installed. */
const INSTALL_CHECK_MS = 15_000;
/** The first look for updates, once everything else has started. */
const FIRST_UPDATE_CHECK_MS = 10_000;

export async function serve(options: ServeOptions): Promise<void> {
  const dir = dataDir();
  const note = logFile(dir);
  leaveInstallFolder(dir);
  try {
    await start(dir, note, options);
  } catch (failure) {
    const message =
      failure instanceof StartError || failure instanceof DatabaseError
        ? failure.message
        : `Open Tally MCP could not start (${failure instanceof Error ? failure.message : "unknown"}).`;
    note(message);
    console.error(message);
    if (Bun.isStandaloneExecutable && !headless()) showMessage(message);
    process.exit(1);
  }
}

/**
 * Programs started from here (the browser, a message box) get this process's working folder, and
 * Windows cannot replace or remove a folder that is one. So the installed program leaves its own.
 */
function leaveInstallFolder(dir: string): void {
  if (!findInstall()) return;
  mkdirSync(dir, { recursive: true });
  process.chdir(dir);
}

async function start(
  dir: string,
  note: (message: string) => void,
  { background, mcpRoutes }: ServeOptions,
): Promise<void> {
  const wanted = port();
  // Holding the port comes first: only the copy that has it may open and upgrade the database.
  const server = listen(wanted);
  if (server === null) {
    await handOver(dir, wanted, background);
    return;
  }

  let core: Core;
  try {
    core = createCore({ dataDir: dir, port: () => wanted, note });
    core.changes.recover();
    core.cleanUp();
  } catch (failure) {
    await server.stop(true);
    throw failure;
  }

  const link = (page: Page = "home"): string => {
    const path = PAGE_PATHS[page];
    return `http://127.0.0.1:${wanted}${path}#code=${core.auth.createCode()}`;
  };
  const openPage = (page: Page = "home"): void => {
    const url = link(page);
    // Install tests read the link from the app's own log, as they must not open a browser.
    if (BUILD.quiet) note(`Sign in: ${url}`);
    if (headless()) console.log(`Sign in: ${url}`);
    else openBrowser(url);
  };
  const controlToken = newToken();
  const proofKey = newToken();
  // In the EXE the built web page is embedded (see scripts/build-exe.ts).
  const webFiles = Bun.isStandaloneExecutable
    ? embeddedWebFiles(Bun.embeddedFiles)
    : loadWebFiles(join(import.meta.dir, "../../web/dist"));
  const devOrigin = Bun.isStandaloneExecutable ? undefined : process.env.OTM_DEV_ORIGIN;
  const install = findInstall();
  const updates = new Updater({
    engine: install ? velopackEngine(install, dir, VERSION) : null,
    version: VERSION,
    dataDir: dir,
    // The queue of changes is idle when this wins the race.
    posting: async () =>
      !(await Promise.race([
        core.changes.idle().then(() => true),
        Bun.sleep(100).then(() => false),
      ])),
    holdChanges: async () => {
      const release = core.changes.hold();
      await core.changes.idle();
      return release;
    },
    // Later, so that the reply to "Install and restart" leaves first.
    stop: () => setTimeout(() => void stop(), 500),
    startAtLogin: (on) => (install ? setStartAtLogin(on, install.exe) : Promise.resolve(false)),
    note,
  });
  // A process of its own, and only for the installed program on Windows.
  const icon =
    install && process.platform === "win32"
      ? new TraySupervisor({
          launch: () => {
            const copy = bridgeExe(dir);
            // The copy in the data folder: Velopack ends whatever runs from the install folder.
            spawnOutsideTree([existsSync(copy) ? copy : install.exe, "tray"]);
          },
          note,
        })
      : null;
  const trayStatus = (): TrayStatus => {
    icon?.seen();
    const answering = core.tally().transport.answering;
    return {
      waiting: core.drafts.countPending(),
      unfinished: core.drafts.countUnknown(),
      tally: answering === null ? "unknown" : answering ? "connected" : "not_connected",
    };
  };
  const quit = (): void => {
    note("Quit was chosen.");
    markQuit(dir);
    // Later, so that the reply leaves first.
    setTimeout(() => void stop(), 200);
  };
  const closing = new AbortController();
  const app = createApp({
    closing: closing.signal,
    core,
    updates,
    webFiles,
    port: () => wanted,
    control: { token: controlToken, proofKey, openPage, trayStatus, quit },
    note,
    ...(devOrigin ? { devOrigin } : {}),
    ...(mcpRoutes ? { mcp: mcpRoutes(core.context) } : {}),
  });
  server.reload({ fetch: app.fetch });
  clearQuit(dir);
  writeConnection(
    {
      port: wanted,
      pid: process.pid,
      version: VERSION,
      mcpToken: core.auth.mcpToken,
      controlToken,
      proofKey,
    },
    dir,
  );
  note(`Started version ${VERSION} on port ${wanted}.`);
  console.log(`Open Tally MCP is running at http://127.0.0.1:${wanted}`);
  if (!background) openPage();
  // From source (development), the link is printed even without a browser.
  else if (!Bun.isStandaloneExecutable) console.log(`Sign in: ${link()}`);

  function inBackground(work: () => Promise<void> | void): void {
    Promise.resolve()
      .then(work)
      .catch((failure: unknown) => {
        note(`Background work failed: ${failure instanceof Error ? failure.name : "error"}.`);
      });
  }
  const lookUp = () => inBackground(() => core.changes.resolveUnknown());
  lookUp();
  setInterval(lookUp, UNKNOWN_CHECK_MS);
  setInterval(() => inBackground(() => core.cleanUp()), DAY);

  if (install) {
    inBackground(() => updates.recover());
    // Also done by Velopack's hooks; this repairs a copy that was in use or deleted then.
    inBackground(() => refreshBridge(dir, install.exe));
    if (icon) {
      inBackground(() => icon.start());
      setInterval(() => inBackground(() => icon.tick()), ICON_CHECK_MS);
      const watch = tallyWatch(core.tally);
      setInterval(() => inBackground(watch), TALLY_CHECK_MS);
    }
    const look = () => inBackground(() => updates.check());
    setTimeout(look, FIRST_UPDATE_CHECK_MS);
    setInterval(look, DAY);
    setInterval(() => inBackground(() => updates.installWhenSafe()), INSTALL_CHECK_MS);
  }

  let stopping = false;
  const held = server;
  async function stop(): Promise<void> {
    if (stopping) return;
    stopping = true;
    note("Stopping.");
    icon?.stop();
    closing.abort();
    // Nothing new is sent to Tally, and what is being sent finishes (Tally requests have their
    // own time limits). Should Windows end the program first, the post is looked up at next start.
    core.changes.hold(CLOSING);
    // The port is kept until then, so that no second copy starts while this one is still posting.
    await core.changes.idle();
    void held.stop();
    // Requests already here get their replies. A stream an AI app keeps open would never end,
    // hence the limit.
    const deadline = Date.now() + 10_000;
    while (held.pendingRequests > 0 && Date.now() < deadline) await Bun.sleep(100);
    await core.changes.idle();
    await held.stop(true);
    removeConnection(process.pid, dir);
    core.db.close();
    process.exit(0);
  }
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const) {
    process.on(signal, () => void stop());
  }
}

/**
 * How long a request may take without a byte sent, in seconds (Bun's most). Posting can wait a long
 * while for Tally, and a PIN reset waits for the Windows boxes (`windows-confirm/ask.ts`).
 */
export const IDLE_TIMEOUT_S = 255;

/** `null` when something already has the port. */
export function listen(wanted: number, idleTimeout = IDLE_TIMEOUT_S) {
  try {
    return Bun.serve({
      hostname: "127.0.0.1",
      port: wanted,
      maxRequestBodySize: MAX_BODY_BYTES,
      idleTimeout,
      fetch: () => new Response("Starting.", { status: 503 }),
    });
  } catch (failure) {
    const code = failure instanceof Error && "code" in failure ? failure.code : "";
    if (code === "EADDRINUSE") return null;
    throw failure;
  }
}

/** A second start: show the running copy's page, or say that the port is taken. */
async function handOver(dir: string, wanted: number, background: boolean): Promise<void> {
  const deadline = Date.now() + OTHER_COPY_WAIT_MS;
  while (Date.now() < deadline) {
    const running = readConnection(dir);
    // The token goes only to a listener that has shown it is the app.
    if (running?.port === wanted && (await proveListener(running)) === "ours") {
      if (background) return;
      try {
        const response = await fetch(`http://127.0.0.1:${wanted}/control/open`, {
          method: "POST",
          headers: { Authorization: `Bearer ${running.controlToken}` },
          signal: AbortSignal.timeout(2000),
        });
        if (response.ok) return;
      } catch {
        // It is stopping.
      }
    }
    await Bun.sleep(200);
  }
  throw new StartError(
    `Another program is using port ${wanted}, so Open Tally MCP cannot start. Close that program ` +
      "and try again.",
  );
}
