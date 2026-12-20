/**
 * [VI] Test: mọi model có đúng một chủ, chủ là module có thật, và ModuleDb chỉ để lộ model của chủ đó.
 * [EN] Tests: every model has exactly one owner, owners are real modules, and ModuleDb exposes only their models.
 * @req 7, 9
 * @see ADR-0002
 */
import { readFileSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import { Prisma } from "./generated/prisma/client";
import { DOMAIN_MODULES, modelOwner, type ModelsOf, type ModuleDb } from "./model-owner";

interface TierFile {
  tiers: string[][];
}

const tierFile = JSON.parse(
  readFileSync(new URL("../../domain/module-tiers.json", import.meta.url), "utf8"),
) as TierFile;

describe("modelOwner", () => {
  it("covers every Prisma model exactly once", () => {
    expect(Object.keys(modelOwner).sort()).toEqual(Object.values(Prisma.ModelName).sort());
  });

  it("lists the same modules as module-tiers.json", () => {
    expect([...DOMAIN_MODULES].sort()).toEqual(tierFile.tiers.flat().sort());
  });

  it("only names real modules, kernel, audit or ops", () => {
    const allowed = new Set<string>([...DOMAIN_MODULES, "kernel", "audit", "ops"]);
    for (const owner of Object.values(modelOwner)) expect(allowed.has(owner)).toBe(true);
  });
});

describe("ModuleDb", () => {
  it("exposes only the owner's models", () => {
    expectTypeOf<keyof ModuleDb<"students">>().toEqualTypeOf<
      "student" | "studentStatusChange" | "guardian" | "parentalConsent"
    >();
    expectTypeOf<keyof ModuleDb<"kernel">>().toEqualTypeOf<
      "outbox" | "consumedEvent" | "deadLetter"
    >();
    expectTypeOf<keyof ModuleDb<"ops">>().toEqualTypeOf<"jobHeartbeat" | "errorEvent">();
    expectTypeOf<keyof ModuleDb<"materials">>().toEqualTypeOf<"material">();
    // [VI] G2-07: tuition có bảng học phí riêng. / [EN] G2-07: tuition owns its tuition tables.
    expectTypeOf<ModelsOf<"tuition">>().toEqualTypeOf<
      | "tuitionSettings"
      | "charge"
      | "installment"
      | "chargeDiscount"
      | "approvalRequest"
      | "tuitionPayment"
      | "receipt"
      | "bankAccount"
      | "balanceEntry"
      | "refund"
    >();
    // [VI] G2-20, G2-21: academic có quy định, học bù, chuyển lớp, bảo lưu. / [EN] G2-20/21 academic tables.
    expectTypeOf<ModelsOf<"academic">>().toEqualTypeOf<
      "academicPolicy" | "makeupBooking" | "classTransfer" | "reservation"
    >();
    // [VI] G2-22: imports giữ lô nhập và từng dòng đã nhập. / [EN] G2-22: imports owns batches and their items.
    expectTypeOf<ModelsOf<"imports">>().toEqualTypeOf<"importBatch" | "importItem">();
    // [VI] G2B-01: leads giữ hồ sơ người đang tư vấn. / [EN] G2B-01: leads owns the counselling records.
    // [VI] G2B-02, G2B-03: thêm lịch hẹn và test xếp lớp. / [EN] G2B-02, G2B-03: adds appointments and placement tests.
    expectTypeOf<ModelsOf<"leads">>().toEqualTypeOf<
      "lead" | "leadAppointment" | "placementTest" | "trialLesson" | "waitlistEntry"
    >();
    // [VI] G2B-07: invoicing giữ cài đặt, thông tin người mua, hóa đơn. / [EN] G2B-07: settings, buyers, invoices.
    expectTypeOf<ModelsOf<"invoicing">>().toEqualTypeOf<
      "invoiceSettings" | "invoiceBuyer" | "invoice"
    >();
  });

  it("has no raw SQL escape hatch", () => {
    expectTypeOf<ModuleDb<"accounts">>().not.toHaveProperty("$queryRaw");
    expectTypeOf<ModuleDb<"accounts">>().not.toHaveProperty("$executeRawUnsafe");
  });
});
