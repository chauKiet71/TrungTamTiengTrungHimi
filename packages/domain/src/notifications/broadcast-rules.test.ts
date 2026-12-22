/**
 * [VI] Test luật gửi thông báo (G6-05): đích thừa bị bỏ khi đổi phạm vi, thiếu đích thì báo lỗi đúng ô, chữ dài đúng
 *      giới hạn thì được còn dài hơn thì báo lỗi, mã lần gửi sai dạng bị từ chối.
 * [EN] Broadcast rule tests (G6-05): leftover targets are dropped when the scope changes, a missing target flags the
 *      right field, text at the limit passes while longer text errors, a malformed broadcast id is refused.
 * @req 3K
 */
import { describe, expect, it } from "vitest";
import { BROADCAST_LIMITS, parseBroadcast } from "./broadcast-rules";

const ID = "01890000-0000-7000-8000-000000000001";
const CLASS = "01890000-0000-7000-8000-000000000002";
const USER = "01890000-0000-7000-8000-000000000003";
const base = { id: ID, scope: "CENTER", title: "Nghỉ Tết", body: "Nghỉ từ 28 Tết." };

describe("parseBroadcast", () => {
  it("bỏ đích thừa để không gửi nhầm phạm vi / drops leftover targets", () => {
    const targets = { classId: CLASS, userId: USER };
    expect(parseBroadcast({ ...base, ...targets })).toMatchObject({
      ok: true,
      draft: { scope: "CENTER", classId: null, targetUserId: null },
    });
    expect(parseBroadcast({ ...base, ...targets, scope: "CLASS" })).toMatchObject({
      draft: { scope: "CLASS", classId: CLASS, targetUserId: null },
    });
    expect(parseBroadcast({ ...base, ...targets, scope: "PERSON" })).toMatchObject({
      draft: { scope: "PERSON", classId: null, targetUserId: USER },
    });
  });

  it("thiếu lớp, thiếu người, thiếu chữ thì báo đúng ô / flags the missing field", () => {
    expect(parseBroadcast({ ...base, scope: "CLASS" })).toEqual({
      ok: false,
      errors: { classId: "missing" },
    });
    expect(parseBroadcast({ ...base, scope: "PERSON", userId: "abc" })).toEqual({
      ok: false,
      errors: { userId: "missing" },
    });
    expect(parseBroadcast({ ...base, title: "  ", body: "\n" })).toEqual({
      ok: false,
      errors: { title: "missing", body: "missing" },
    });
  });

  it("đúng giới hạn thì được, dài hơn thì lỗi chứ không cắt / errors past the limit, never cuts", () => {
    const full = parseBroadcast({
      ...base,
      title: "a".repeat(BROADCAST_LIMITS.title),
      body: "b".repeat(BROADCAST_LIMITS.body),
    });
    expect(full.ok).toBe(true);
    expect(
      parseBroadcast({
        ...base,
        title: "a".repeat(BROADCAST_LIMITS.title + 1),
        body: "b".repeat(BROADCAST_LIMITS.body + 1),
      }),
    ).toEqual({ ok: false, errors: { title: "too_long", body: "too_long" } });
  });

  it("phạm vi lạ hoặc mã lần gửi sai thì từ chối / refuses an unknown scope or bad id", () => {
    expect(parseBroadcast({ ...base, scope: "EVERYONE" })).toMatchObject({ ok: false });
    expect(parseBroadcast({ ...base, id: "1" })).toMatchObject({
      ok: false,
      errors: { scope: "invalid" },
    });
  });
});
