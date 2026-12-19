/**
 * [VI] Hoàn phí (mục R, G2-21): Giáo vụ đề xuất (khi HV nghỉ học, hoặc job khi hết hạn bảo lưu với cách "hoàn một
 *      phần"), Chủ TT duyệt hay từ chối, Giáo vụ ghi nhận đã chi và in phiếu hoàn. Chỉ khi đã chi mới trừ sổ số dư
 *      (bút toán "Đã hoàn" và "Phí hủy"), phát `refund.paid`. Từ chối thì tiền vẫn nằm trong số dư.
 * [EN] Refunds (section R, G2-21): staff propose (on withdrawal, or the job on reservation expiry with "partial refund"),
 *      an owner approves or rejects, staff record the payout and print a slip. Only the payout debits the balance
 *      ledger (a "refunded" and a "fee" entry) and emits `refund.paid`. A rejection leaves the money in the balance.
 * @req R, 7
 * @see ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { z } from "zod";
import { accountsWithRole, toActor, userDisplayNames, type SessionView } from "../accounts";
import { emitEvent } from "../kernel/events";
import type { DbClient, TxClient } from "../kernel/runtime";
import { notify } from "../notifications";
import { studentBriefs, studentIdOfUser } from "../students";
import type { MoneyActor } from "./balance-service";
import * as repo from "./repo";
import { refundCode, vndInWords } from "./rules";
import type { TuitionDeps } from "./service";

const Uuid = z.uuid();

/** [VI] Trang việc học vụ (đề xuất, duyệt, chi hoàn). / [EN] The academic desk page. */
export const REFUND_DESK_HREF = "/quan-tri/hoc-vu";

const vnd = (value: number) => `${value.toLocaleString("vi-VN")}đ`;

/** [VI] Trạng thái khoản hoàn. / [EN] Refund state. */
export type RefundStatusId = "PROPOSED" | "APPROVED" | "REJECTED" | "PAID";

/**
 * [VI] Tạo đề xuất hoàn phí trong transaction của người gọi và báo mọi Chủ TT. `baseVnd` = tiền chưa dùng (đã đóng −
 *      buổi đã học × đơn giá); số đề xuất phải trong (0, baseVnd].
 * [EN] Creates a refund proposal inside the caller's transaction and alerts every owner. `baseVnd` = unused money
 *      (paid − held × price); the amount must be within (0, baseVnd].
 * @req R
 */
export async function proposeRefund(
  tx: TxClient,
  input: {
    studentId: string;
    enrollmentId: string | null;
    source: "WITHDRAWAL" | "RESERVATION_EXPIRY";
    paidVnd: number;
    sessionsUsed: number;
    sessionPriceVnd: number;
    feePercent: number;
    feeVnd: number;
    baseVnd: number;
    amountVnd: number;
    proposedById: string;
    by: MoneyActor | null;
    at: Date;
  },
): Promise<{ id: string; number: number }> {
  if (input.amountVnd <= 0 || input.amountVnd > input.baseVnd) {
    throw new Error("[tuition] số hoàn ngoài giới hạn / refund out of range");
  }
  const row = await repo.insertRefund(tx, {
    studentId: input.studentId,
    enrollmentId: input.enrollmentId,
    source: input.source,
    paidVnd: Math.max(input.paidVnd, input.amountVnd),
    sessionsUsed: input.sessionsUsed,
    sessionPriceVnd: input.sessionPriceVnd,
    feePercent: input.feePercent,
    feeVnd: input.feeVnd,
    suggestedVnd: input.baseVnd - input.feeVnd,
    amountVnd: input.amountVnd,
    proposedById: input.proposedById,
    proposedAt: input.at,
  });
  await recordAudit(tx, {
    actor: input.by
      ? { kind: "user", userId: input.by.userId, role: input.by.role }
      : { kind: "system", job: "academic.sweep" },
    action: "refund.proposed",
    resource: { type: "Refund", id: row.id },
    metadata: {
      studentId: input.studentId,
      source: input.source,
      amountVnd: input.amountVnd,
      feeVnd: input.feeVnd,
    },
  });
  const owners = await accountsWithRole(tx, "OWNER", input.by ? [input.by.userId] : []);
  const name = (await studentBriefs(tx, [input.studentId])).get(input.studentId)?.fullName ?? "HV";
  await notify(tx, {
    userIds: owners.map((owner) => owner.id),
    kind: "GENERAL",
    title: "Đề xuất hoàn phí chờ duyệt",
    body: `${refundCode(row.number)} · ${name}: đề xuất hoàn ${vnd(input.amountVnd)}.`,
    href: REFUND_DESK_HREF,
    dedupeKey: `hoan:${row.id}`,
  });
  return row;
}

/** [VI] Một khoản hoàn để hiện. / [EN] A refund for display. */
export interface RefundView {
  id: string;
  code: string;
  status: RefundStatusId;
  source: "WITHDRAWAL" | "RESERVATION_EXPIRY";
  studentId: string;
  studentName: string;
  studentCode: string;
  paidVnd: number;
  sessionsUsed: number;
  sessionPriceVnd: number;
  feePercent: number;
  feeVnd: number;
  suggestedVnd: number;
  amountVnd: number;
  proposedByName: string;
  proposedAt: Date;
  decidedByName: string | null;
  decidedAt: Date | null;
  paidByName: string | null;
  paidAt: Date | null;
}

async function refundViews(db: DbClient, rows: readonly repo.RefundRow[]): Promise<RefundView[]> {
  const [students, names] = await Promise.all([
    studentBriefs(
      db,
      rows.map((row) => row.studentId),
    ),
    userDisplayNames(
      db,
      rows.flatMap((row) => [row.proposedById, row.decidedById, row.paidById]),
    ),
  ]);
  return rows.map((row) => {
    const student = students.get(row.studentId);
    return {
      id: row.id,
      code: refundCode(row.number),
      status: row.status,
      source: row.source,
      studentId: row.studentId,
      studentName: student?.fullName ?? "HV đã ẩn danh",
      studentCode: student?.code ?? "",
      paidVnd: row.paidVnd,
      sessionsUsed: row.sessionsUsed,
      sessionPriceVnd: row.sessionPriceVnd,
      feePercent: row.feePercent,
      feeVnd: row.feeVnd,
      suggestedVnd: row.suggestedVnd,
      amountVnd: row.amountVnd,
      proposedByName: names.get(row.proposedById) ?? "",
      proposedAt: row.proposedAt,
      decidedByName: row.decidedById ? (names.get(row.decidedById) ?? "") : null,
      decidedAt: row.decidedAt,
      paidByName: row.paidById ? (names.get(row.paidById) ?? "") : null,
      paidAt: row.paidAt,
    };
  });
}

/** [VI] Bàn hoàn phí. / [EN] The refund desk. */
export interface RefundBoard {
  proposed: RefundView[];
  approved: RefundView[];
  canDecide: boolean;
  canPay: boolean;
}

/** [VI] Số khoản hoàn mỗi nhóm hiện tối đa. / [EN] Most refunds shown per group. */
export const REFUND_BOARD_TAKE = 50;

/**
 * [VI] Các khoản hoàn chờ duyệt và đã duyệt chờ chi (Chủ TT, Giáo vụ).
 * [EN] Refunds awaiting approval and approved ones awaiting payout (owners, staff).
 * @req R
 */
export async function refundBoard(
  deps: TuitionDeps,
  session: SessionView,
): Promise<{ ok: true; board: RefundBoard } | { ok: false; reason: "forbidden" }> {
  const actor = toActor(session, deps.now());
  const canPay = can(actor, "refund.propose").allowed;
  if (!canPay) return { ok: false, reason: "forbidden" };
  const rows = await repo.refundsByStatus(deps.db, ["PROPOSED", "APPROVED"], REFUND_BOARD_TAKE * 2);
  const views = await refundViews(deps.db, rows);
  return {
    ok: true,
    board: {
      proposed: views.filter((row) => row.status === "PROPOSED").slice(0, REFUND_BOARD_TAKE),
      approved: views.filter((row) => row.status === "APPROVED").slice(0, REFUND_BOARD_TAKE),
      canDecide: can(actor, "refund.approve").allowed,
      canPay,
    },
  };
}

/**
 * [VI] Số việc hoàn phí cho trang chủ: chờ duyệt, chờ chi. / [EN] Refund task counts for the home page.
 * @req R
 */
export async function refundTaskCounts(
  db: DbClient,
): Promise<{ proposed: number; approved: number }> {
  const rows = await repo.refundCounts(db);
  const count = (status: RefundStatusId) =>
    rows.find((row) => row.status === status)?._count._all ?? 0;
  return { proposed: count("PROPOSED"), approved: count("APPROVED") };
}

/** [VI] Lý do thao tác hoàn phí thất bại. / [EN] Refund action failures. */
export type RefundFailure = "forbidden" | "not_found" | "conflict" | "balance_short";

/**
 * [VI] Chủ TT duyệt hoặc từ chối đề xuất hoàn phí; báo người đề xuất. Ghi audit.
 * [EN] An owner approves or rejects a refund proposal; tells the proposer. Audited.
 * @req R, 7
 */
export async function decideRefund(
  deps: TuitionDeps,
  session: SessionView,
  input: { refundId: string; approve: boolean },
): Promise<{ ok: true } | { ok: false; reason: RefundFailure }> {
  const actor = toActor(session, deps.now());
  if (!can(actor, "refund.approve").allowed) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(input.refundId).success) return { ok: false, reason: "not_found" };
  const row = await repo.findRefund(deps.db, input.refundId);
  if (!row) return { ok: false, reason: "not_found" };
  if (row.status !== "PROPOSED") return { ok: false, reason: "conflict" };
  const at = deps.now();
  return deps.transact(async (tx) => {
    const done = await repo.decideRefundRow(tx, row.id, {
      approve: input.approve,
      byId: session.user.id,
      at,
    });
    if (!done) return { ok: false as const, reason: "conflict" as const };
    await recordAudit(tx, {
      actor: { kind: "user", userId: session.user.id, role: "OWNER" },
      action: input.approve ? "refund.approved" : "refund.rejected",
      resource: { type: "Refund", id: row.id },
      metadata: { studentId: row.studentId, amountVnd: row.amountVnd },
    });
    if (row.proposedById !== session.user.id) {
      await notify(tx, {
        userIds: [row.proposedById],
        kind: "GENERAL",
        title: input.approve ? "Đã duyệt hoàn phí" : "Không duyệt hoàn phí",
        body: input.approve
          ? `${refundCode(row.number)}: Chủ TT đã duyệt hoàn ${vnd(row.amountVnd)}. Chi tiền xong thì bấm "Đã chi".`
          : `${refundCode(row.number)}: Chủ TT không duyệt. Tiền vẫn nằm trong số dư của HV.`,
        href: REFUND_DESK_HREF,
        dedupeKey: `hoan-duyet:${row.id}`,
      });
    }
    return { ok: true as const };
  });
}

/**
 * [VI] Giáo vụ ghi nhận đã chi tiền hoàn (khoản đã duyệt). Trừ sổ số dư: "Đã hoàn" = số hoàn, "Phí hủy" = phần phí còn
 *      lại trong tiền chưa dùng; số dư không đủ thì từ chối. Phát `refund.paid`, báo HV, ghi audit.
 * [EN] Staff record paying out an approved refund. Debits the ledger: "refunded" = the amount, "fee" = the fee left in
 *      the unused money; refuses when the balance is short. Emits `refund.paid`, tells the student, audited.
 * @req R, U
 */
export async function payRefund(
  deps: TuitionDeps,
  session: SessionView,
  input: { refundId: string },
): Promise<{ ok: true; code: string } | { ok: false; reason: RefundFailure }> {
  const actor = toActor(session, deps.now());
  if (!can(actor, "refund.propose").allowed) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(input.refundId).success) return { ok: false, reason: "not_found" };
  const row = await repo.findRefund(deps.db, input.refundId);
  if (!row) return { ok: false, reason: "not_found" };
  if (row.status !== "APPROVED") return { ok: false, reason: "conflict" };
  const role = session.user.roles.includes("OWNER") ? "OWNER" : "STAFF";
  const at = deps.now();
  return deps.transact(async (tx) => {
    const balance = await repo.balanceOf(tx, row.studentId);
    if (balance < row.amountVnd) return { ok: false as const, reason: "balance_short" as const };
    if (!(await repo.payRefundRow(tx, row.id, { byId: session.user.id, at }))) {
      return { ok: false as const, reason: "conflict" as const };
    }
    const baseVnd = row.suggestedVnd + row.feeVnd;
    const feeVnd = Math.min(
      row.feeVnd,
      Math.max(0, baseVnd - row.amountVnd),
      balance - row.amountVnd,
    );
    await repo.insertBalanceEntry(tx, {
      studentId: row.studentId,
      kind: "REFUND_PAID",
      amountVnd: -row.amountVnd,
      sessions: 0,
      refId: row.id,
      createdById: session.user.id,
    });
    if (feeVnd > 0) {
      await repo.insertBalanceEntry(tx, {
        studentId: row.studentId,
        kind: "CANCELLATION_FEE",
        amountVnd: -feeVnd,
        sessions: 0,
        refId: row.id,
        createdById: session.user.id,
      });
    }
    await emitEvent(tx, {
      type: "refund.paid",
      aggregateId: row.id,
      payload: {
        refundId: row.id,
        studentId: row.studentId,
        amountVnd: row.amountVnd,
        source: row.source === "WITHDRAWAL" ? "withdrawal" : "reservationExpiry",
      },
      actor: { kind: "user", id: session.user.id },
      occurredAt: at,
    });
    await recordAudit(tx, {
      actor: { kind: "user", userId: session.user.id, role },
      action: "refund.paid",
      resource: { type: "Refund", id: row.id },
      metadata: { studentId: row.studentId, amountVnd: row.amountVnd, feeVnd },
    });
    const userId = (await studentBriefs(tx, [row.studentId])).get(row.studentId)?.userId;
    if (userId) {
      await notify(tx, {
        userIds: [userId],
        kind: "GENERAL",
        title: "Trung tâm đã hoàn học phí",
        body: `${refundCode(row.number)}: đã hoàn ${vnd(row.amountVnd)}.`,
        href: "/hoc-phi",
        dedupeKey: `hoan-chi:${row.id}`,
      });
    }
    return { ok: true as const, code: refundCode(row.number) };
  });
}

/** [VI] Phiếu hoàn để in. / [EN] A printable refund slip. */
export interface RefundSlipView extends RefundView {
  amountInWords: string;
}

/**
 * [VI] Phiếu hoàn: Chủ TT, Giáo vụ xem mọi phiếu; HV chỉ xem phiếu đã chi của mình.
 * [EN] A refund slip: owners and staff see any; a student sees only their own paid slips.
 * @req R, 7
 */
export async function refundSlip(
  deps: TuitionDeps,
  session: SessionView,
  refundId: string,
): Promise<{ ok: true; view: RefundSlipView } | { ok: false; reason: "forbidden" | "not_found" }> {
  if (!Uuid.safeParse(refundId).success) return { ok: false, reason: "not_found" };
  const row = await repo.findRefund(deps.db, refundId);
  if (!row) return { ok: false, reason: "not_found" };
  const actor = toActor(session, deps.now());
  if (!can(actor, "refund.propose").allowed) {
    const own = session.user.roles.includes("STUDENT")
      ? await studentIdOfUser(deps.db, session.user.id)
      : null;
    if (own !== row.studentId || row.status !== "PAID") return { ok: false, reason: "not_found" };
  }
  const [view] = await refundViews(deps.db, [row]);
  if (!view) return { ok: false, reason: "not_found" };
  return { ok: true, view: { ...view, amountInWords: vndInWords(row.amountVnd) } };
}

/**
 * [VI] Các khoản hoàn của một HV (trang HV của admin, trang học phí của HV). / [EN] A student's refunds.
 * @req R
 */
export async function studentRefunds(db: DbClient, studentId: string): Promise<RefundView[]> {
  return refundViews(db, await repo.refundsOfStudent(db, studentId, 20));
}
