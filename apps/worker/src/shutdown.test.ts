import { describe, expect, it } from "vitest";
import { createShutdown } from "./shutdown";

describe("tắt worker / worker shutdown", () => {
  it("runs tasks in reverse order, once, and reports every error", async () => {
    const calls: string[] = [];
    const shutdown = createShutdown();
    shutdown.add(() => {
      calls.push("redis");
    });
    shutdown.add(() => {
      throw new Error("queue close failed");
    });
    shutdown.add(async () => {
      calls.push("http");
      await Promise.resolve();
    });

    const [first, second] = await Promise.all([shutdown.run(), shutdown.run()]);

    expect(calls).toEqual(["http", "redis"]);
    expect(first).toHaveLength(1);
    expect(second).toBe(first);
  });
});
