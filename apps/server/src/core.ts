/** Puts the services together. Used by the running app and by tests. */
import { Auth } from "./auth.ts";
import { Changes } from "./changes/service.ts";
import type { AppContext } from "./changes/types.ts";
import { removeOldBackups } from "./db/backups.ts";
import { openDatabase, type Db } from "./db/open.ts";
import { Notes } from "./notes/service.ts";
import { DraftStore } from "./store/drafts.ts";
import { LogStore } from "./store/log.ts";
import { OwnLedgers } from "./store/own.ts";
import { SecretStore } from "./store/secrets.ts";
import { SettingsStore } from "./store/settings.ts";
import { tallyProvider } from "./tally.ts";
import { VERSION } from "./version.ts";

export interface CoreOptions {
  dataDir: string;
  /** The port the app is served on, for links to the approval page. */
  port(): number;
  tallyTimeoutMs?: number;
  note?(message: string): void;
}

export interface Core {
  db: Db;
  auth: Auth;
  settings: SettingsStore;
  drafts: DraftStore;
  log: LogStore;
  notes: Notes;
  changes: Changes;
  tally: ReturnType<typeof tallyProvider>;
  context: AppContext;
  /** At start and daily. */
  cleanUp(): void;
  close(): Promise<void>;
}

export function createCore(options: CoreOptions): Core {
  const db = openDatabase(options.dataDir);
  const secrets = new SecretStore(db.sqlite);
  const auth = new Auth(db, secrets);
  const settings = new SettingsStore(db, secrets);
  const drafts = new DraftStore(db.sqlite);
  const log = new LogStore(db, drafts);
  const notes = new Notes(db);
  const tally = tallyProvider(() => settings.get().tally, options.tallyTimeoutMs);
  const draftUrl = (id: string): string =>
    `http://127.0.0.1:${options.port()}/approvals?draft=${id}`;
  const changes = new Changes({
    drafts,
    log,
    own: new OwnLedgers(db),
    settings: () => settings.get(),
    tally,
    draftUrl,
    ...(options.note ? { note: options.note } : {}),
  });
  const context: AppContext = {
    settings: () => settings.get(),
    tally: () => tally().client,
    changes,
    notes,
    draftUrl,
    version: VERSION,
    verifyMcpToken: auth.verifyMcpToken,
  };
  return {
    db,
    auth,
    settings,
    drafts,
    log,
    notes,
    changes,
    tally,
    context,
    cleanUp: () => {
      log.cleanUp(settings.get().logRetentionDays);
      if (removeOldBackups(options.dataDir).length > 0) {
        options.note?.("An old backup could not be removed.");
      }
    },
    close: async () => {
      await changes.idle();
      db.close();
    },
  };
}
