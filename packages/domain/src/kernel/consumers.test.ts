/**
 * [VI] Test khung consumer: tên phải dạng module.việc, version nguyên dương, trùng tên báo lỗi, định tuyến theo
 *      (type, version), hai loại lỗi giữ đúng mã.
 * [EN] Consumer frame tests: names look like module.task, versions are positive integers, duplicates fail, routing by
 *      (type, version), and both error types keep their codes.
 * @req 11
 * @see ADR-0003
 */
import { describe, expect, it } from "vitest";
import { PermanentError, RetryableError, consumerRoutes, defineConsumer } from "./consumers";

const noop = () => Promise.resolve();

describe("khung consumer / consumer frame", () => {
  it("checks names and versions when declared", () => {
    expect(() =>
      defineConsumer({
        name: "chat.syncClassMembers",
        type: "class.cancelled",
        version: 1,
        handle: noop,
      }),
    ).not.toThrow();
    for (const name of ["chat", "Chat.sync", "chat.sync.more", "chat:sync", "chat.sync-x"]) {
      expect(() =>
        defineConsumer({ name, type: "class.cancelled", version: 1, handle: noop }),
      ).toThrow(/module\.task/);
    }
    for (const version of [0, 1.5, -1]) {
      expect(() =>
        defineConsumer({ name: "a.b", type: "class.cancelled", version, handle: noop }),
      ).toThrow(/version/);
    }
  });

  it("routes by name and by (type, version), rejecting duplicate names", () => {
    const first = defineConsumer({
      name: "chat.sync",
      type: "class.cancelled",
      version: 1,
      handle: noop,
    });
    const second = defineConsumer({
      name: "tuition.stop",
      type: "class.cancelled",
      version: 1,
      handle: noop,
    });
    const routes = consumerRoutes([first, second]);
    expect(routes.all).toEqual([first, second]);
    expect(routes.byName("tuition.stop")).toBe(second);
    expect(routes.byName("nope.nope")).toBeUndefined();
    expect(routes.forEvent("class.cancelled", 1)).toEqual([first, second]);
    expect(routes.forEvent("class.cancelled", 2)).toEqual([]);
    expect(() => consumerRoutes([first, first])).toThrow(/duplicate consumer: chat\.sync/);
  });

  it("keeps the permanent error code", () => {
    const permanent = new PermanentError("class_missing");
    expect(permanent.code).toBe("class_missing");
    expect(permanent.message).toBe("class_missing");
    expect(permanent).toBeInstanceOf(Error);
    expect(new RetryableError("later")).toBeInstanceOf(Error);
  });
});
