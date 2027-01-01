/** What the icon knows about Tally, and the small check that keeps it up to date. */
import { expect, test } from "bun:test";

import { FakeTally } from "@otm/tally/fake";

import { tallyProvider, tallyWatch } from "../tally.ts";

test("remembers whether Tally answered the last time it was asked", async () => {
  const fake = new FakeTally();
  const port = fake.start();
  const tally = tallyProvider(() => ({ host: "127.0.0.1", port }));
  expect(tally().transport.answering).toBeNull();
  await tally().client.status();
  expect(tally().transport.answering).toBe(true);
  await fake.stop();
  await expect(tally().client.status()).rejects.toThrow();
  expect(tally().transport.answering).toBe(false);
});

test("the watch asks nothing before a first request, then notices Tally closing and returning", async () => {
  const fake = new FakeTally();
  const port = fake.start();
  const tally = tallyProvider(() => ({ host: "127.0.0.1", port }));
  const watch = tallyWatch(tally);
  await watch();
  expect(fake.requests).toHaveLength(0);

  await tally().client.status();
  await Promise.all([watch(), watch()]);
  expect(fake.requests).toHaveLength(2);

  await fake.stop();
  await watch();
  expect(tally().transport.answering).toBe(false);

  fake.start(port);
  await watch();
  expect(tally().transport.answering).toBe(true);
  await fake.stop();
});
