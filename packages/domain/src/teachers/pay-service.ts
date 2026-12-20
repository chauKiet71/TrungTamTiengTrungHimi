/**
 * [VI] Mức lương GV theo giờ hoặc theo buổi (3C, G2-02). Chỉ Chủ TT đặt (ghi audit cả mức cũ và mức mới); GV xem mức của
 *      mình trong hồ sơ; Giáo vụ không bao giờ nhận được dữ liệu lương. Đặt mức cho một ngày đã có mức thì thay mức đó
 *      (sửa gõ nhầm), lịch sử các ngày khác giữ nguyên. Bảng lương (G6-02) sẽ khóa các mức đã dùng để chốt lương.
 * [EN] Teacher pay per hour or per session (3C, G2-02). Only owners set it (audited with old and new amounts);
 *      teachers see their own in their profile; staff never receive pay data. Setting a rate on a date that already has
 *      one replaces it (fixes typos); other dates stay as history. Payroll (G6-02) will lock rates used in a payroll.
 * @req 3C, 3J, 7
 */
import { recordAudit } from "@ttt/audit";
import { z } from "zod";
import type { SessionView } from "../accounts";
import { vnToday } from "../kernel/vn";
import * as repo from "./repo";
import { parsePayRate, type FieldIssue, type PayRateInput } from "./rules";
import { allows, auditActor, type TeachersDeps } from "./service";

/** [VI] Kết quả đặt mức lương. / [EN] Pay rate outcome. */
export type SetPayRateResult =
  | { ok: true; replaced: boolean }
  | { ok: false; reason: "forbidden" | "not_found" }
  | { ok: false; reason: "invalid"; errors: Record<string, FieldIssue> };

/**
 * [VI] Đặt mức lương áp dụng từ một ngày (chỉ Chủ TT). / [EN] Sets the pay rate from a date (owners only).
 * @req 3C, 3J
 */
export async function setPayRate(
  deps: TeachersDeps,
  session: SessionView,
  input: { teacherId: string; rate: PayRateInput; ipAddress?: string },
): Promise<SetPayRateResult> {
  if (!z.uuid().safeParse(input.teacherId).success) return { ok: false, reason: "not_found" };
  const teacher = await repo.findTeacherMinimal(deps.db, input.teacherId);
  if (!teacher) return { ok: false, reason: "not_found" };
  if (!allows(deps, session, "teacher.setPayRate", teacher.userId)) {
    return { ok: false, reason: "forbidden" };
  }
  const parsed = parsePayRate(input.rate, vnToday(deps.now()));
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const rate = parsed.value;

  const replaced = await deps.transact(async (tx) => {
    const previous = await repo.findPayRateOn(tx, teacher.id, rate.effectiveFrom);
    const saved = await repo.upsertPayRate(tx, {
      teacherId: teacher.id,
      ...rate,
      createdById: session.user.id,
    });
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "teacher.payRateSet",
      resource: { type: "Teacher", id: teacher.id },
      ip: input.ipAddress,
      metadata: {
        payRateId: saved.id,
        unit: rate.unit,
        amountVnd: rate.amountVnd,
        effectiveFrom: rate.effectiveFrom.toISOString().slice(0, 10),
        previous: previous ? { unit: previous.unit, amountVnd: previous.amountVnd } : null,
      },
    });
    return previous !== null;
  });
  return { ok: true, replaced };
}

/** [VI] Một mức lương trong lịch sử. / [EN] One pay rate in history. */
export interface PayRateEntry {
  unit: "HOUR" | "SESSION";
  amountVnd: number;
  effectiveFrom: Date;
}

/**
 * [VI] Lịch sử mức lương (áp dụng tới ngày `until`) của nhiều GV, mới trước, cho module payroll (G6-02) tính lương. Hàm
 *      nhận DB và không kiểm quyền: chỉ payroll gọi, sau khi đã kiểm `payroll.view`/`payroll.manage`.
 * [EN] Pay rate history (effective up to `until`) of several teachers, newest first, for payroll (G6-02). Takes the DB
 *      and checks no rights: only payroll calls it, after checking `payroll.view`/`payroll.manage`.
 * @req 3J
 */
export async function payRateHistory(
  db: repo.TeachersDb,
  teacherIds: readonly string[],
  until: Date,
): Promise<Map<string, PayRateEntry[]>> {
  const out = new Map<string, PayRateEntry[]>();
  if (teacherIds.length === 0) return out;
  const rows = await repo.listPayRatesFor(db, [...new Set(teacherIds)], until);
  for (const row of rows) {
    const list = out.get(row.teacherId) ?? [];
    list.push({ unit: row.unit, amountVnd: row.amountVnd, effectiveFrom: row.effectiveFrom });
    out.set(row.teacherId, list);
  }
  return out;
}
