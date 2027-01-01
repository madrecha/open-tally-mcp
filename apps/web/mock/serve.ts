/**
 * `bun run mock` in apps/web: serves the built page (if any) with a strict content security policy,
 * and the mock API. With `bun run dev`, the Vite server forwards /api here.
 */
import { join, normalize } from "node:path";

import type { UpdateState } from "@otm/shared";

import { createMockApi, DEMO_CODE, demoUpdate, type Scenario } from "./api.ts";
import { demoInvoiceDrafts } from "./data.ts";

const port = Number(process.env["MOCK_PORT"] ?? 47800);
const dist = join(import.meta.dir, "../dist");
const api = createMockApi();
api.state.drafts.push(...demoInvoiceDrafts());
const POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; " +
  "connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

const server = Bun.serve({
  hostname: "127.0.0.1",
  port,
  async fetch(request) {
    const url = new URL(request.url);
    // Switches the made-up situation: /api/mock?scenario=tally-closed&pin=1234&update=ready
    if (url.pathname === "/api/mock") {
      const scenario = url.searchParams.get("scenario");
      if (scenario) api.state.scenario = scenario as Scenario;
      const pin = url.searchParams.get("pin");
      if (pin !== null) {
        api.state.pin = pin || null;
        api.state.settings = { ...api.state.settings, approvalPinEnabled: !!pin };
      }
      const update = url.searchParams.get("update");
      if (update === "unsupported") api.state.update = demoUpdate("not_checked", false);
      else if (update) api.state.update = demoUpdate(update as UpdateState);
      return new Response("ok");
    }
    if (url.pathname.startsWith("/api/")) return api.handle(request);
    const path = normalize(url.pathname);
    const name = path.slice(path.lastIndexOf("/")).includes(".") ? path : "/index.html";
    const file = Bun.file(join(dist, name));
    if (!(await file.exists())) return new Response("Not found.", { status: 404 });
    return new Response(file, { headers: { "Content-Security-Policy": POLICY } });
  },
});

console.log(`Demo page: http://127.0.0.1:${server.port}/#code=${DEMO_CODE}`);
