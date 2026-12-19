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
import { checkEventPayload, CURRENT_VERSION, EVENT_CONTRACTS, type EventType } from "./index";

const contracts = Object.entries(EVENT_CONTRACTS).flatMap(([type, versions]) =>
  Object.entries(versions as Record<string, z.ZodObject>).map(
    ([version, schema]) => [`${type}@${version}`, schema] as const,
  ),
);

/** [VI] Bỏ lớp tùy chọn. / [EN] Peels the optional wrapper. */
const unwrap = (field: z.ZodType): z.ZodType =>
  field instanceof z.ZodOptional ? unwrap(field.unwrap() as z.ZodType) : field;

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
});
