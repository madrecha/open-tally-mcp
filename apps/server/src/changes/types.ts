/** The contract between the server core and the MCP routes. */
import type {
  Draft,
  Ledger,
  Note,
  Settings,
  StockItem,
  TallyResult,
  ValidationMessage,
  Voucher,
} from "@otm/shared";
import type { TallyClient } from "@otm/tally";

export interface ChangeOrigin {
  /** The AI app's name. */
  client: string;
}

export type ChangeRequest =
  | { target: "voucher"; operation: "create"; company: string; after: Voucher }
  | {
      target: "voucher";
      operation: "alter";
      company: string;
      /** Tally's identifier of the entry. */
      targetId: string;
      /** The entry's present date, if known. Makes finding it much faster. */
      date?: string;
      after: Voucher;
    }
  | { target: "voucher"; operation: "delete"; company: string; targetId: string; date?: string }
  | { target: "ledger"; operation: "create"; company: string; after: Ledger }
  | {
      target: "ledger";
      operation: "alter";
      company: string;
      /** The ledger's present name. */
      targetId: string;
      date?: string;
      after: Ledger;
    }
  | { target: "ledger"; operation: "delete"; company: string; targetId: string; date?: string }
  | { target: "stock_item"; operation: "create"; company: string; after: StockItem }
  | {
      target: "stock_item";
      operation: "alter";
      company: string;
      /** The item's present name. */
      targetId: string;
      date?: string;
      after: StockItem;
    }
  | { target: "stock_item"; operation: "delete"; company: string; targetId: string; date?: string };

export type ChangeOutcome =
  /** Nothing was stored or sent. The messages say how to fix the request. */
  | { status: "refused"; messages: ValidationMessage[] }
  /** Waiting for the user to approve at `url`. Warnings are in `draft.validationMessages`. */
  | { status: "draft"; draft: Draft; url: string }
  | { status: "posted"; draft: Draft; result: TallyResult }
  /** `unknown`: it may or may not be in Tally. Do not send the same change again. */
  | { status: "failed" | "unknown"; draft: Draft; message: string };

export interface ChangeService {
  submit(request: ChangeRequest, origin: ChangeOrigin): Promise<ChangeOutcome>;
  getDraft(id: string): Draft | null;
}

export interface NoteService {
  /** The notes to give to the AI. */
  accepted(company: string): Note[];
  /** Stored as pending. Throws an `Error` with a plain message when refused (length, count). */
  suggest(company: string, text: string, origin: ChangeOrigin): Note;
}

export interface AppContext {
  settings(): Settings;
  /** A client for the Tally address in the settings. Call each time; do not keep it. */
  tally(): TallyClient;
  changes: ChangeService;
  notes: NoteService;
  /** The web page where the user approves this draft, on the port served now. */
  draftUrl(id: string): string;
  version: string;
  /** Checks the token of an `Authorization: Bearer` header. */
  verifyMcpToken(token: string): boolean;
}
