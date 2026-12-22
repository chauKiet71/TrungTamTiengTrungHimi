/**
 * [VI] Kiểm bằng máy quy tắc payload của ADR-0003 mục 6: mọi schema `.strict()`, mỗi trường chuỗi là uuid, ngày, thời
 *      điểm hoặc enum (không có chỗ cho tên, lý do gõ tay hay dữ liệu cá nhân).
 * [EN] Machine check of ADR-0003 section 6 payload rules: every schema is `.strict()`, and every string field is a
 *      uuid, date, datetime or enum (no room for names, typed reasons or personal data).
 * @req 8.1, 11
 * @see ADR-0003
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  checkEventPayload,
  CURRENT_VERSION,
  EVENT_CONTRACTS,
  EventContractError,
  parseEventEnvelope,
  type EventType,
} from "./index";

const contracts = Object.entries(EVENT_CONTRACTS).flatMap(([type, versions]) =>
  Object.entries(versions as Record<string, z.ZodObject>).map(
    ([version, schema]) => [`${type}@${version}`, schema] as const,
  ),
);

/**
 * [VI] Bỏ lớp tùy chọn và lớp mảng (mảng enum như `findings[]`, `flags[]` vẫn hợp lệ). / [EN] Peels optional and array
 *      wrappers (enum arrays such as `findings[]`, `flags[]` stay allowed).
 */
const unwrap = (field: z.ZodType): z.ZodType => {
  if (field instanceof z.ZodOptional) return unwrap(field.unwrap() as z.ZodType);
  if (field instanceof z.ZodArray) return unwrap(field.element as z.ZodType);
  return field;
};

const ALLOWED = [z.ZodUUID, z.ZodISODate, z.ZodISODateTime, z.ZodEnum, z.ZodNumber, z.ZodBoolean];

describe("hợp đồng sự kiện / event contracts", () => {
  it.each(contracts)("%s chỉ có trường được phép / %s only has allowed fields", (_name, schema) => {
    for (const [key, field] of Object.entries(schema.shape)) {
      const inner = unwrap(field as z.ZodType);
      expect(
        ALLOWED.some((kind) => inner instanceof kind),
        `${key} phải là uuid/date/datetime/enum/số / must be uuid/date/datetime/enum/number`,
      ).toBe(true);
    }
  });

  it.each(contracts)("%s từ chối trường lạ / %s rejects unknown keys", (_name, schema) => {
    const sample = Object.fromEntries(Object.keys(schema.shape).map((key) => [key, undefined]));
    const result = schema.safeParse({ ...sample, fullName: "Nguyễn Văn A" });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("unrecognized_keys");
  });

  it("mỗi sự kiện có version đang phát / every event has an emitted version", () => {
    for (const type of Object.keys(EVENT_CONTRACTS) as EventType[]) {
      expect(EVENT_CONTRACTS[type]).toHaveProperty(String(CURRENT_VERSION[type]));
    }
  });

  it("checkEventPayload nhận payload đúng, ném lỗi khi sai / accepts valid, throws on invalid", () => {
    const id = "0192f0c1-7a2b-7c3d-8e4f-0123456789ab";
    expect(checkEventPayload("class.opened", { classId: id, openedOn: "2026-12-19" })).toEqual({
      classId: id,
      openedOn: "2026-12-19",
    });
    expect(() =>
      checkEventPayload("class.opened", { classId: id, openedOn: "19/12/2026" }),
    ).toThrow();
    expect(() =>
      checkEventPayload("enrollment.removed", {
        enrollmentId: id,
        classId: id,
        studentId: id,
        userId: id,
        reason: "Gia đình chuyển nhà",
      }),
    ).toThrow();
  });

  it("parseEventEnvelope nhận phong bì đúng, từ chối phong bì sai / accepts valid envelopes, rejects bad ones", () => {
    const id = "0192f0c1-7a2b-7c3d-8e4f-0123456789ab";
    const envelope = {
      eventId: id,
      type: "class.cancelled",
      version: 1,
      aggregateId: id,
      occurredAt: "2026-12-19T03:00:00.000Z",
      actor: { kind: "user", id },
      correlationId: "req-1",
      payload: { classId: id, cancelledOn: "2026-12-19" },
    };
    expect(parseEventEnvelope(envelope)).toEqual(envelope);
    const bad = [
      null,
      { ...envelope, type: "class.exploded" },
      { ...envelope, version: 9 },
      { ...envelope, eventId: "1" },
      { ...envelope, occurredAt: "19/12/2026" },
      { ...envelope, actor: { kind: "robot", id } },
      { ...envelope, payload: { classId: id, cancelledOn: "2026-12-19", note: "Nguyễn Văn A" } },
    ];
    for (const raw of bad) expect(() => parseEventEnvelope(raw)).toThrow(EventContractError);
    // [VI] Lỗi chỉ nêu tên trường, không lộ giá trị. / [EN] Errors name fields, never values.
    expect(() =>
      parseEventEnvelope({ ...envelope, payload: { classId: "Nguyễn Văn A", cancelledOn: "x" } }),
    ).toThrow(/payload \(classId, cancelledOn\)$/);
  });
});
