import { TallyError } from "./errors.ts";
import { collectionRequest } from "./requests.ts";

const PROBE = collectionRequest({ type: "Company", fetch: "NAME" });

export interface TransportOptions {
  /** Default 127.0.0.1. */
  host?: string;
  /** Default 9000. */
  port?: number;
  /** How long to wait for one reply. Default 60 seconds. */
  timeoutMs?: number;
  /** After a timeout, how long to wait for the light request that asks if Tally is free. */
  probeTimeoutMs?: number;
  /** After that fails, how long to refuse requests before asking again. Default 10 seconds. */
  probeCooldownMs?: number;
}

export interface SendOptions {
  /** A failure after sending then says the change may have reached Tally. */
  write?: boolean;
  timeoutMs?: number;
}

/** Posts XML to Tally, one request at a time, so Tally is never given two things at once. */
export class TallyTransport {
  readonly url: string;
  readonly #timeoutMs: number;
  #tail: Promise<unknown> = Promise.resolve();
  readonly #probeTimeoutMs: number;
  readonly #probeCooldownMs: number;
  /** A request timed out, and Tally is probably still working on it. */
  #busy = false;
  #probeAfter = 0;
  /**
   * Asked at the last moment before the next write is posted, after any waiting. If it throws,
   * nothing is sent. It is asked once: writes that tidy up after that one are not stopped.
   */
  writeGuard: (() => void) | null = null;

  constructor(options: TransportOptions = {}) {
    this.url = `http://${options.host ?? "127.0.0.1"}:${options.port ?? 9000}`;
    this.#timeoutMs = options.timeoutMs ?? 60_000;
    this.#probeTimeoutMs = options.probeTimeoutMs ?? 5000;
    this.#probeCooldownMs = options.probeCooldownMs ?? 10_000;
  }

  send(xml: string, options: SendOptions = {}): Promise<string> {
    if (crashesTally(xml)) {
      const error = new TallyError("invalid", "That request is known to crash Tally.");
      return Promise.reject(error);
    }
    const run = this.#tail.then(async () => {
      await this.#waitUntilFree();
      if (options.write) {
        this.writeGuard?.();
        this.writeGuard = null;
        this.sending();
      }
      try {
        return await this.#post(xml, options);
      } catch (error) {
        if (error instanceof TallyError && error.code === "timeout") this.#busy = true;
        throw error;
      }
    });
    this.#tail = run.catch(() => undefined);
    return run;
  }

  /** A write is about to be posted. */
  protected sending(): void {}

  /**
   * Tally carries on with a request after we stop waiting. Piling more on it keeps its window
   * frozen longer, so nothing else is sent until a very small request gets an answer.
   */
  async #waitUntilFree(): Promise<void> {
    if (!this.#busy) return;
    const stillBusy = new TallyError(
      "busy",
      "Tally is still busy with an earlier request. Wait a little and try again.",
    );
    if (Date.now() < this.#probeAfter) throw stillBusy;
    try {
      await this.#post(PROBE, { timeoutMs: this.#probeTimeoutMs });
    } catch (error) {
      if (error instanceof TallyError && error.code === "not_running") {
        this.#busy = false;
        throw error;
      }
      this.#probeAfter = Date.now() + this.#probeCooldownMs;
      throw stillBusy;
    }
    this.#busy = false;
  }

  async #post(xml: string, options: SendOptions): Promise<string> {
    const write = options.write ?? false;
    let bytes: Buffer;
    let status: number;
    try {
      const response = await fetch(this.url, {
        method: "POST",
        headers: { "Content-Type": "text/xml;charset=utf-16" },
        body: Buffer.from(xml, "utf16le"),
        signal: AbortSignal.timeout(options.timeoutMs ?? this.#timeoutMs),
      });
      status = response.status;
      bytes = Buffer.from(await response.arrayBuffer());
    } catch (error) {
      throw networkError(error, write);
    }
    const text = decodeBody(bytes).trim();
    if (status !== 200 || !text.startsWith("<")) {
      throw new TallyError(
        "wrong_port",
        `Something answered at ${this.url}, but it is not Tally. Check the port in Tally.`,
        write,
      );
    }
    const failure = /^<RESPONSE>([^<]*)<\/RESPONSE>$|<EXCEPTION>([^<]*)<\/EXCEPTION>/.exec(text);
    if (failure) {
      const detail = (failure[1] ?? failure[2] ?? "").trim();
      throw new TallyError(
        "tally_exception",
        `Tally could not process the request: ${detail}`,
        // An exception during a write says nothing about how far Tally got.
        write && failure[2] !== undefined,
      );
    }
    return text;
  }
}

/**
 * Two requests stopped Tally in testing: a master Delete with nothing inside it, and an export of
 * TYPE Object for a voucher.
 *
 * A master delete works with a `NAME.LIST` child, which is why an empty one is refused. The empty
 * delete was seen to stop Tally for a ledger only. UNIT and GODOWN are not covered here yet.
 */
function crashesTally(xml: string): boolean {
  if (/<TYPE>\s*Object\s*<\/TYPE>/i.test(xml)) return true;
  return /<(LEDGER|GROUP|STOCKITEM) [^<>]*ACTION="Delete"[^<>]*?(\/>|>\s*<\/\1>)/i.test(xml);
}

function decodeBody(bytes: Buffer): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.subarray(2).toString("utf16le");
  if (bytes[1] === 0) return bytes.toString("utf16le");
  return bytes.toString("utf8");
}

function networkError(error: unknown, write: boolean): TallyError {
  const name = error instanceof Error ? error.name : "";
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : "";
  if (name === "TimeoutError" || name === "AbortError") {
    return new TallyError(
      "timeout",
      "Tally did not answer in time. Check that no message box is open in Tally.",
      write,
    );
  }
  if (code === "ConnectionRefused" || code === "ECONNREFUSED") {
    return new TallyError(
      "not_running",
      "Could not reach Tally. Open TallyPrime and check that it is set to act as a server.",
    );
  }
  return new TallyError(
    "connection_lost",
    "The connection to Tally broke before it replied. Check that Tally is still running.",
    write,
  );
}
