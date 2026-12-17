import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createHealthServer } from "./health";

describe("máy chủ sức khỏe / health server", () => {
  const server = createHealthServer("realtime");
  afterEach(() => {
    server.close();
  });

  it("answers /healthz with 200 and 404 elsewhere", async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;

    const ok = await fetch(`http://127.0.0.1:${String(port)}/healthz`);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, service: "realtime" });

    const missing = await fetch(`http://127.0.0.1:${String(port)}/secret`);
    expect(missing.status).toBe(404);
  });
});
