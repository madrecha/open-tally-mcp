export type TallyErrorCode =
  | "not_running"
  | "wrong_port"
  | "no_company_open"
  | "company_not_open"
  | "tally_exception"
  | "timeout"
  | "connection_lost"
  | "rejected"
  | "not_found"
  | "already_exists"
  | "changed"
  | "unsupported"
  | "invalid"
  | "busy"
  | "incomplete";

/** For what the interface names but this package cannot do yet. */
export const notYet = (what: string): TallyError =>
  new TallyError("unsupported", `${what} is not available yet.`);

/** An entry that may have been left behind and should be looked at in Tally. */
export interface NeedsCheck {
  voucherTypeName: string;
  date: string;
  masterId: number;
}

/** Every failure of this package. `message` is plain English and safe to show to a user. */
export class TallyError extends Error {
  readonly code: TallyErrorCode;
  /** A write was sent and no usable reply came back: look for the entry before sending it again. */
  readonly mayHaveReachedTally: boolean;
  /** Set when something may have been left in Tally. */
  readonly needsCheck: NeedsCheck | undefined;

  constructor(
    code: TallyErrorCode,
    message: string,
    mayHaveReachedTally = false,
    needsCheck?: NeedsCheck,
  ) {
    super(message);
    this.name = "TallyError";
    this.code = code;
    this.mayHaveReachedTally = mayHaveReachedTally;
    this.needsCheck = needsCheck;
  }
}
