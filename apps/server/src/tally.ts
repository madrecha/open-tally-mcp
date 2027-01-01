/** One Tally client per address, so that all requests go through one queue. */
import type { TallyAddress } from "@otm/shared";
import {
  TallyClient,
  TallyError,
  TallyTransport,
  type SendOptions,
  type TallyErrorCode,
} from "@otm/tally";

/** Failures that mean Tally is not there to talk to. */
const GONE: readonly TallyErrorCode[] = ["not_running", "wrong_port", "connection_lost"];

export class CountingTransport extends TallyTransport {
  /** Goes up whenever a write is posted: "was anything sent?". */
  writes = 0;

  /** Whether Tally answered the last time it was asked; `null` before that. */
  answering: boolean | null = null;

  override send(xml: string, options: SendOptions = {}): Promise<string> {
    const reply = super.send(xml, options);
    // Watches the reply without changing what the caller gets. A slow or busy Tally says nothing.
    void reply.then(
      () => (this.answering = true),
      (failure: unknown) => {
        if (failure instanceof TallyError && GONE.includes(failure.code)) this.answering = false;
      },
    );
    return reply;
  }

  protected override sending(): void {
    this.writes++;
  }
}

export interface TallyConnection {
  client: TallyClient;
  transport: CountingTransport;
}

export function tallyProvider(
  address: () => TallyAddress,
  timeoutMs?: number,
): () => TallyConnection {
  let current: (TallyConnection & { key: string }) | undefined;
  return () => {
    const { host, port } = address();
    const key = `${host}:${port}`;
    if (current?.key !== key) {
      const transport = new CountingTransport({
        host,
        port,
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
      });
      current = { key, transport, client: new TallyClient(transport) };
    }
    return current;
  };
}

/**
 * Asks Tally for a very little, to notice that it was closed or has come back while nobody is
 * using it. Never before the first real request, and never a second one while one is waiting.
 */
export function tallyWatch(tally: () => TallyConnection): () => Promise<void> {
  let asking = false;
  return async () => {
    const { client, transport } = tally();
    if (asking || transport.answering === null) return;
    asking = true;
    try {
      await client.status();
    } catch (failure) {
      // The transport has noted what it says about Tally.
      if (!(failure instanceof TallyError)) throw failure;
    } finally {
      asking = false;
    }
  };
}
