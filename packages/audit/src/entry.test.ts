/**
 * [VI] Test kiểm tra dòng audit: tên hành động, người làm, metadata không chứa bí mật và không quá lớn.
 * [EN] Tests for audit entry validation: action names, actors, secret-free and size-capped metadata.
 * @req 3M, 9
 */
import { describe, expect, it } from "vitest";
import {
  AuditEntryError,
  MAX_AUDIT_METADATA_BYTES,
  findSecretKey,
  validateAuditEntry,
  type AuditEntry,
} from "./entry";

const USER_ID = "01933b8e-7a1c-7cc2-9f41-2a7b9d3c4e5f";

const base: AuditEntry = {
  actor: { kind: "user", userId: USER_ID, role: "STAFF" },
  action: "student.contactViewed",
  resource: { type: "Student", id: "HV0001" },
};

describe("validateAuditEntry", () => {
  it("accepts a well-formed user entry", () => {
    expect(() => {
      validateAuditEntry(base);
    }).not.toThrow();
  });

  it("accepts a system entry", () => {
    expect(() => {
      validateAuditEntry({ ...base, actor: { kind: "system", job: "worker.retention" } });
    }).not.toThrow();
  });

  it.each(["viewed", "Student.viewed", "student viewed", "a.b.c.d.e", ""])(
    "rejects action %j",
    (action) => {
      expect(() => {
        validateAuditEntry({ ...base, action });
      }).toThrow(AuditEntryError);
    },
  );

  it("rejects a non-PascalCase resource type", () => {
    expect(() => {
      validateAuditEntry({ ...base, resource: { type: "student" } });
    }).toThrow(/resource.type/);
  });

  it("rejects a user actor without a UUID", () => {
    expect(() => {
      validateAuditEntry({ ...base, actor: { kind: "user", userId: "admin", role: "OWNER" } });
    }).toThrow(/UUID/);
  });

  it("rejects metadata carrying a secret, even nested", () => {
    expect(() => {
      validateAuditEntry({ ...base, metadata: { change: { newPassword: "x" } } });
    }).toThrow(/change.newPassword/);
  });

  it("rejects metadata over the size cap", () => {
    const big = "x".repeat(MAX_AUDIT_METADATA_BYTES);
    expect(() => {
      validateAuditEntry({ ...base, metadata: { note: big } });
    }).toThrow(/4096/);
  });
});

describe("findSecretKey", () => {
  it("finds keys inside arrays", () => {
    expect(findSecretKey({ items: [{ ok: 1 }, { otpCode: "1" }] })).toBe("items[1].otpCode");
  });

  it("returns undefined for clean metadata", () => {
    expect(findSecretKey({ field: "phone", count: 2, list: ["a"] })).toBeUndefined();
  });
});
