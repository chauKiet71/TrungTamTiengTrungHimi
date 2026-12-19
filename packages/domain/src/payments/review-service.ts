/**
 * [VI] Giáo vụ và Chủ TT xử lý giao dịch ngân hàng (I.5, I.2, G2-18):
 *      - "Giao dịch chưa khớp" (sai/thiếu mã): gán tay vào một đợt còn nợ → ghi khoản đóng như webhook (biên nhận, báo
 *        HV), ghi người gán; hoặc đánh dấu "không phải tiền học phí" kèm lý do.
 *      - "Cần xử lý" (tiền thừa, đợt đã đóng, khoản đã hủy): trừ phần thừa vào đợt khác của cùng HV, hoặc đề xuất hoàn
 *        tiền; Chủ TT xác nhận đã hoàn hay từ chối. (Biên nhận hoàn và sổ số dư làm ở G2-21.)
 *      - Bảng giao dịch theo ngày (giờ VN) để đối chiếu sao kê, kèm tổng tiền vào/ra.
 *      Quyền: `payment.reconcile` (Giáo vụ có audit), `refund.propose`, `refund.approve` (chỉ Chủ TT). Mọi thao tác ghi
 *      audit log trong cùng transaction; hai người bấm cùng lúc thì người sau nhận "state" (đã có người xử lý).
 * [EN] Staff and owners handle bank transactions (I.5, I.2, G2-18):
 *      - "Unmatched" (wrong/missing code): assign by hand to an owing installment → recorded like a webhook (receipt,
 *        student notice) with the assigner stored; or mark "not tuition money" with a reason.
 *      - "Needs review" (excess, paid installment, cancelled charge): apply the excess to another installment of the
 *        same student, or propose a refund; an owner confirms it was refunded or rejects it. (Refund receipts and the
 *        balance ledger come in G2-21.)
 *      - A per-day table (Vietnam time) to reconcile against the bank statement, with money in/out totals.
 *      Rights: `payment.reconcile` (staff audited), `refund.propose`, `refund.approve` (owners only). Every action is
 *      audited in the same transaction; when two people act at once the later one gets "state" (already handled).
 * @req I.5, I.2, 7
 * @see ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can, type Action } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { accountsWithRole, toActor, userDisplayNames, type SessionView } from "../accounts";
import { emitEvent } from "../kernel/events";
import type { TxClient } from "../kernel/runtime";
import { parseIsoDate, vnToday } from "../kernel/vn";
import { notify } from "../notifications";
import { studentBriefs } from "../students";
import {
  BankPaymentConflict,
  installmentBrief,
  openInstallmentChoices,
  recordBankPayment,
  type InstallmentBrief,
  type InstallmentChoice,
} from "../tuition";
import * as repo from "./repo";
import type { PaymentsDeps } from "./service";

/** [VI] Lý do thao tác không làm được. / [EN] Why an action could not be done. */
export type BankReviewFailure =
  "forbidden" | "not_found" | "state" | "closed" | "other_student" | "note_required";

type Fail = { ok: false; reason: BankReviewFailure };
const fail = (reason: BankReviewFailure): Fail => ({ ok: false, reason });

/** [VI] Một giao dịch để hiện. / [EN] One transaction for display. */
export interface BankTransactionView {
  id: string;
  sepayId: string;
  source: "WEBHOOK" | "RECONCILE";
  direction: "IN" | "OUT";
  amountVnd: number;
  content: string;
  referenceCode: string | null;
  gateway: string;
  transactionAt: Date;
  receivedAt: Date;
  status: "MATCHED" | "UNMATCHED" | "NEEDS_REVIEW" | "IGNORED";
  issue:
    | "NO_CODE"
    | "UNKNOWN_CODE"
    | "MANY_CODES"
    | "OVERPAID"
    | "CLOSED_INSTALLMENT"
    | "CANCELLED_CHARGE"
    | null;
  installmentId: string | null;
  matchedVnd: number;
  excessVnd: number;
  resolution: "APPLIED" | "REFUND_PROPOSED" | "REFUNDED" | "DISMISSED" | null;
  resolutionNote: string | null;
  /** [VI] Giáo vụ gán tay. / [EN] Assigned by hand. */
  manual: boolean;
  proposedAt: Date | null;
  resolvedAt: Date | null;
}

type Row = NonNullable<Awaited<ReturnType<typeof repo.findTransaction>>>;

function toView(row: Row): BankTransactionView {
  return {
    id: row.id,
    sepayId: row.sepayId.toString(),
    source: row.source,
    direction: row.direction,
    amountVnd: Number(row.amountVnd),
    content: row.content,
    referenceCode: row.referenceCode,
    gateway: row.gateway,
    transactionAt: row.transactionAt,
    receivedAt: row.receivedAt,
    status: row.status,
    issue: row.issue,
    installmentId: row.installmentId,
    matchedVnd: row.matchedVnd,
    excessVnd: Number(row.excessVnd),
    resolution: row.resolution,
    resolutionNote: row.resolutionNote,
    manual: row.matchedById !== null,
    proposedAt: row.proposedAt,
    resolvedAt: row.resolvedAt,
  };
}

/** [VI] Giới hạn. / [EN] Limits. */
export const BANK_REVIEW_LIMITS = {
  listSize: 100,
  dayRows: 500,
  noteMin: 5,
  noteMax: 300,
} as const;

// ───────────── Người xem / Viewer ─────────────

interface Viewer {
  userId: string;
  role: Role;
  allowed: (action: Action) => boolean;
}

function viewerOf(deps: PaymentsDeps, session: SessionView): Viewer {
  const role = session.user.roles[0];
  if (!role) throw new Error("[payments] phiên không có vai trò / session without a role");
  const actor = toActor(session, deps.now());
  return { userId: session.user.id, role, allowed: (action) => can(actor, action).allowed };
}

const auditActor = (viewer: Viewer) => ({
  kind: "user" as const,
  userId: viewer.userId,
  role: viewer.role,
});

const cleanNote = (text: string): string | null => {
  const note = text.trim().replace(/\s+/g, " ");
  return note.length >= BANK_REVIEW_LIMITS.noteMin
    ? note.slice(0, BANK_REVIEW_LIMITS.noteMax)
    : null;
};

// ───────────── Đọc / Reads ─────────────

/** [VI] Số việc đang chờ. / [EN] Pending work counts. */
export interface BankReviewCounts {
  unmatched: number;
  review: number;
  /** [VI] Đề xuất hoàn chờ Chủ TT (nằm trong `review`). / [EN] Refunds awaiting an owner (part of `review`). */
  refundPending: number;
}

/**
 * [VI] Số giao dịch chưa khớp, cần xử lý, chờ duyệt hoàn (trang chủ, các thẻ). Người không có quyền nhận null.
 * [EN] Counts of unmatched, needs-review and refund-pending transactions (home, tabs). Others get null.
 * @req I.5, 2
 */
export async function bankReviewCounts(
  deps: PaymentsDeps,
  session: SessionView,
): Promise<BankReviewCounts | null> {
  if (!viewerOf(deps, session).allowed("payment.reconcile")) return null;
  return countsOf(deps);
}

async function countsOf(deps: PaymentsDeps): Promise<BankReviewCounts> {
  const counts: BankReviewCounts = { unmatched: 0, review: 0, refundPending: 0 };
  for (const group of await repo.countOpen(deps.db)) {
    const n = group._count._all;
    if (group.status === "UNMATCHED") counts.unmatched += n;
    if (group.status === "NEEDS_REVIEW") counts.review += n;
    if (group.resolution === "REFUND_PROPOSED") counts.refundPending += n;
  }
  return counts;
}

/** [VI] Một dòng danh sách kèm tên HV (nếu biết). / [EN] A list row with the student name (when known). */
export interface BankListRow {
  tx: BankTransactionView;
  studentName: string | null;
}

/**
 * [VI] Danh sách "Giao dịch chưa khớp" hoặc "Cần xử lý" (chưa xong), mới trước, tối đa 100 dòng.
 * [EN] The "Unmatched" or "Needs review" list (not yet handled), newest first, at most 100 rows.
 * @req I.5
 */
export async function bankTransactionList(
  deps: PaymentsDeps,
  session: SessionView,
  view: "unmatched" | "review",
): Promise<{ ok: true; rows: BankListRow[]; counts: BankReviewCounts } | Fail> {
  if (!viewerOf(deps, session).allowed("payment.reconcile")) return fail("forbidden");
  const rows = await repo.openTransactions(
    deps.db,
    view === "unmatched" ? "UNMATCHED" : "NEEDS_REVIEW",
    BANK_REVIEW_LIMITS.listSize,
  );
  const names = await studentNamesOf(
    deps,
    rows.map((row) => row.installmentId),
  );
  return {
    ok: true,
    rows: rows.map((row) => ({
      tx: toView(row),
      studentName: row.installmentId ? (names.get(row.installmentId) ?? null) : null,
    })),
    counts: await countsOf(deps),
  };
}

/** [VI] Tên HV theo đợt. / [EN] Student names per installment. */
async function studentNamesOf(
  deps: PaymentsDeps,
  installmentIds: readonly (string | null)[],
): Promise<Map<string, string>> {
  const ids = [...new Set(installmentIds.filter((id): id is string => id !== null))];
  const briefs = (await Promise.all(ids.map((id) => installmentBrief(deps.db, id)))).filter(
    (brief): brief is InstallmentBrief => brief !== null,
  );
  const students = await studentBriefs(
    deps.db,
    briefs.map((brief) => brief.studentId),
  );
  return new Map(
    briefs.map((brief) => [brief.id, students.get(brief.studentId)?.fullName ?? "—"] as const),
  );
}

/** [VI] Bảng giao dịch một ngày. / [EN] One day's transaction table. */
export interface BankDayView {
  /** [VI] "YYYY-MM-DD" theo giờ VN. / [EN] "YYYY-MM-DD" in Vietnam time. */
  day: string;
  rows: BankListRow[];
  totals: {
    inVnd: number;
    outVnd: number;
    count: number;
    matched: number;
    unmatched: number;
    review: number;
  };
  /** [VI] Còn nhiều hơn số dòng hiện. / [EN] More rows than shown. */
  truncated: boolean;
}

/**
 * [VI] Mọi giao dịch của một ngày (giờ VN; mặc định hôm nay) để đối chiếu sao kê, kèm tổng.
 * [EN] Every transaction of one day (Vietnam time; today by default) for statement reconciliation, with totals.
 * @req I.5
 */
export async function bankTransactionsByDay(
  deps: PaymentsDeps,
  session: SessionView,
  input: { day?: string },
): Promise<{ ok: true; view: BankDayView } | Fail> {
  if (!viewerOf(deps, session).allowed("payment.reconcile")) return fail("forbidden");
  const date = parseIsoDate(input.day ?? "") ?? vnToday(deps.now());
  const day = date.toISOString().slice(0, 10);
  const from = new Date(`${day}T00:00:00+07:00`);
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000);
  const rows = await repo.transactionsBetween(deps.db, from, to, BANK_REVIEW_LIMITS.dayRows + 1);
  const shown = rows.slice(0, BANK_REVIEW_LIMITS.dayRows);
  const names = await studentNamesOf(
    deps,
    shown.map((row) => row.installmentId),
  );
  const views = shown.map((row) => toView(row));
  const sum = (direction: "IN" | "OUT") =>
    views.filter((tx) => tx.direction === direction).reduce((total, tx) => total + tx.amountVnd, 0);
  return {
    ok: true,
    view: {
      day,
      rows: views.map((tx) => ({
        tx,
        studentName: tx.installmentId ? (names.get(tx.installmentId) ?? null) : null,
      })),
      totals: {
        inVnd: sum("IN"),
        outVnd: sum("OUT"),
        count: views.length,
        matched: views.filter((tx) => tx.status === "MATCHED").length,
        unmatched: views.filter((tx) => tx.status === "UNMATCHED").length,
        review: views.filter((tx) => tx.status === "NEEDS_REVIEW").length,
      },
      truncated: rows.length > shown.length,
    },
  };
}

/** [VI] Trang một giao dịch. / [EN] One transaction page. */
export interface BankTransactionDetail {
  tx: BankTransactionView;
  /** [VI] Đợt đã khớp (nếu có) kèm tên HV. / [EN] The matched installment (if any) with the student name. */
  installment: (InstallmentBrief & { studentName: string; studentCode: string }) | null;
  /** [VI] Đợt còn nợ có thể chọn. / [EN] Owing installments to pick from. */
  choices: InstallmentChoice[];
  search: string;
  names: { matchedBy: string | null; proposedBy: string | null; resolvedBy: string | null };
  can: {
    assign: boolean;
    dismiss: boolean;
    apply: boolean;
    proposeRefund: boolean;
    decideRefund: boolean;
  };
}

/**
 * [VI] Chi tiết một giao dịch cho Giáo vụ/Chủ TT, kèm các đợt có thể chọn: giao dịch chưa khớp thì tìm theo tên/mã
 *      HV; cần xử lý thì các đợt còn nợ khác của cùng HV.
 * [EN] One transaction for staff/owners with installments to pick: search by student name/code for unmatched ones;
 *      the same student's other owing installments for needs-review ones.
 * @req I.5, I.2
 */
export async function bankTransactionDetail(
  deps: PaymentsDeps,
  session: SessionView,
  input: { id: string; search?: string },
): Promise<{ ok: true; detail: BankTransactionDetail } | Fail> {
  const viewer = viewerOf(deps, session);
  if (!viewer.allowed("payment.reconcile")) return fail("forbidden");
  const row = await repo.findTransaction(deps.db, input.id).catch(() => null);
  if (!row) return fail("not_found");
  const tx = toView(row);
  const brief = tx.installmentId ? await installmentBrief(deps.db, tx.installmentId) : null;
  const student = brief
    ? (await studentBriefs(deps.db, [brief.studentId])).get(brief.studentId)
    : undefined;
  const open = tx.resolvedAt === null;
  const unmatched = open && tx.status === "UNMATCHED" && tx.direction === "IN";
  const review = open && tx.status === "NEEDS_REVIEW" && tx.excessVnd > 0;
  const search = (input.search ?? "").trim().slice(0, 64);
  const choices = unmatched
    ? await openInstallmentChoices(deps.db, { search })
    : review && tx.resolution === null && brief
      ? (await openInstallmentChoices(deps.db, { studentId: brief.studentId })).filter(
          (choice) => choice.installmentId !== tx.installmentId,
        )
      : [];
  const names = await userDisplayNames(
    deps.db,
    [row.matchedById, row.proposedById, row.resolvedById].filter((id): id is string => id !== null),
  );
  const nameOf = (id: string | null) => (id ? (names.get(id) ?? "—") : null);
  return {
    ok: true,
    detail: {
      tx,
      installment: brief
        ? { ...brief, studentName: student?.fullName ?? "—", studentCode: student?.code ?? "" }
        : null,
      choices,
      search,
      names: {
        matchedBy: nameOf(row.matchedById),
        proposedBy: nameOf(row.proposedById),
        resolvedBy: nameOf(row.resolvedById),
      },
      can: {
        assign: unmatched,
        dismiss: unmatched,
        apply: review && tx.resolution === null && brief !== null,
        proposeRefund: review && tx.resolution === null && viewer.allowed("refund.propose"),
        decideRefund:
          review && tx.resolution === "REFUND_PROPOSED" && viewer.allowed("refund.approve"),
      },
    },
  };
}

// ───────────── Thao tác / Actions ─────────────

/** [VI] Thao tác đã bị người khác làm trước: hủy transaction. / [EN] Someone acted first: roll the transaction back. */
class StateChanged extends Error {
  override name = "StateChanged";
}

/** [VI] Chạy trong transaction, đổi xung đột thành "state". / [EN] Runs in a transaction; conflicts become "state". */
async function inTx<T>(
  deps: PaymentsDeps,
  work: (tx: TxClient) => Promise<T | Fail>,
): Promise<T | Fail> {
  try {
    return await deps.transact(work);
  } catch (error) {
    if (error instanceof StateChanged || error instanceof BankPaymentConflict) return fail("state");
    throw error;
  }
}

/** [VI] Đọc lại giao dịch trong transaction. / [EN] Re-reads the transaction inside the transaction. */
function loadRow(tx: TxClient, id: string): Promise<Row | null> {
  return repo.findTransaction(tx, id).catch(() => null);
}

/** [VI] Kết quả gán tay. / [EN] Manual assignment outcome. */
export type AssignResult =
  { ok: true; receiptId: string; excessVnd: number; partial: boolean } | Fail;

/**
 * [VI] Gán tay một giao dịch chưa khớp vào một đợt còn nợ: ghi khoản đóng (biên nhận, báo HV), giao dịch thành "Đã
 *      khớp" (hoặc "Cần xử lý" nếu thừa), phát `payment.matched` (manual), ghi audit.
 * [EN] Assigns an unmatched transaction to an owing installment: records the payment (receipt, student notice), the
 *      transaction becomes matched (or needs review when over), emits `payment.matched` (manual), audits.
 * @req I.5, I.2, 7
 */
export async function assignBankTransaction(
  deps: PaymentsDeps,
  session: SessionView,
  input: { bankTransactionId: string; installmentId: string },
): Promise<AssignResult> {
  const viewer = viewerOf(deps, session);
  if (!viewer.allowed("payment.reconcile")) return fail("forbidden");
  const now = deps.now();
  return inTx(deps, async (tx) => {
    const row = await loadRow(tx, input.bankTransactionId);
    if (!row) return fail("not_found");
    if (row.status !== "UNMATCHED" || row.resolvedAt !== null || row.direction !== "IN") {
      return fail("state");
    }
    const outcome = await recordBankPayment(tx, {
      installmentId: input.installmentId,
      amountVnd: Number(row.amountVnd),
      bankTransactionId: row.id,
      receivedAt: row.transactionAt,
      by: { userId: viewer.userId, role: viewer.role },
    });
    if (outcome.status === "missing") return fail("not_found");
    if (outcome.status === "closed") return fail("closed");
    const over = outcome.excessVnd > 0;
    const changed = await repo.updateIfUnchanged(tx, row, {
      status: over ? "NEEDS_REVIEW" : "MATCHED",
      issue: over ? "OVERPAID" : null,
      installmentId: input.installmentId,
      matchedVnd: outcome.appliedVnd,
      excessVnd: BigInt(outcome.excessVnd),
      matchedById: viewer.userId,
    });
    if (changed === 0) throw new StateChanged();
    const actor = { kind: "user" as const, id: viewer.userId };
    await emitEvent(tx, {
      type: "payment.matched",
      aggregateId: row.id,
      payload: {
        bankTransactionId: row.id,
        installmentId: input.installmentId,
        amountVnd: outcome.appliedVnd,
        matchedBy: "manual",
        receivedAt: row.transactionAt.toISOString(),
      },
      actor,
      occurredAt: now,
    });
    if (over) {
      await emitEvent(tx, {
        type: "payment.overpaid",
        aggregateId: row.id,
        payload: {
          bankTransactionId: row.id,
          studentId: outcome.studentId,
          installmentId: input.installmentId,
          excessAmountVnd: outcome.excessVnd,
          kind: "excess",
        },
        actor,
        occurredAt: now,
      });
    }
    await recordAudit(tx, {
      actor: auditActor(viewer),
      action: "payments.assigned",
      resource: { type: "BankTransaction", id: row.id },
      metadata: {
        installmentId: input.installmentId,
        paymentId: outcome.paymentId,
        amountVnd: outcome.appliedVnd,
        excessVnd: outcome.excessVnd,
      },
    });
    return {
      ok: true as const,
      receiptId: outcome.receiptId,
      excessVnd: outcome.excessVnd,
      partial: outcome.installmentStatus === "partial",
    };
  });
}

/** [VI] Kết quả trừ tiền thừa. / [EN] Excess application outcome. */
export type ApplyResult =
  { ok: true; receiptId: string; appliedVnd: number; leftVnd: number } | Fail;

/**
 * [VI] Trừ tiền thừa của một giao dịch "Cần xử lý" vào một đợt còn nợ khác của cùng HV. Đợt nhận ít hơn số thừa thì
 *      phần còn lại vẫn nằm trong "Cần xử lý"; hết thừa thì giao dịch xong (APPLIED).
 * [EN] Applies a needs-review transaction's excess to another owing installment of the same student. When the
 *      installment takes less than the excess the rest stays in "Needs review"; no excess left means done (APPLIED).
 * @req I.5, I.2, 7
 */
export async function applyBankExcess(
  deps: PaymentsDeps,
  session: SessionView,
  input: { bankTransactionId: string; installmentId: string },
): Promise<ApplyResult> {
  const viewer = viewerOf(deps, session);
  if (!viewer.allowed("payment.reconcile")) return fail("forbidden");
  const now = deps.now();
  return inTx(deps, async (tx) => {
    const row = await loadRow(tx, input.bankTransactionId);
    if (!row) return fail("not_found");
    if (
      row.status !== "NEEDS_REVIEW" ||
      row.resolvedAt !== null ||
      row.resolution !== null ||
      row.excessVnd <= 0n ||
      row.installmentId === null
    ) {
      return fail("state");
    }
    if (row.installmentId === input.installmentId) return fail("closed");
    const source = await installmentBrief(tx, row.installmentId);
    if (!source) return fail("state");
    const reference = row.referenceCode ?? row.sepayId.toString();
    const outcome = await recordBankPayment(tx, {
      installmentId: input.installmentId,
      amountVnd: Number(row.excessVnd),
      bankTransactionId: null,
      receivedAt: now,
      by: { userId: viewer.userId, role: viewer.role },
      note: `Tiền thừa từ giao dịch ${reference}`.slice(0, 200),
      studentId: source.studentId,
    });
    if (outcome.status === "missing") return fail("other_student");
    if (outcome.status === "closed") return fail("closed");
    const left = Number(row.excessVnd) - outcome.appliedVnd;
    const changed = await repo.updateIfUnchanged(tx, row, {
      excessVnd: BigInt(left),
      matchedVnd: row.matchedVnd + outcome.appliedVnd,
      ...(left === 0
        ? { resolution: "APPLIED", resolvedAt: now, resolvedById: viewer.userId }
        : {}),
    });
    if (changed === 0) throw new StateChanged();
    await recordAudit(tx, {
      actor: auditActor(viewer),
      action: "payments.excessApplied",
      resource: { type: "BankTransaction", id: row.id },
      metadata: {
        installmentId: input.installmentId,
        paymentId: outcome.paymentId,
        amountVnd: outcome.appliedVnd,
        leftVnd: left,
      },
    });
    return {
      ok: true as const,
      receiptId: outcome.receiptId,
      appliedVnd: outcome.appliedVnd,
      leftVnd: left,
    };
  });
}

/**
 * [VI] Giáo vụ đề xuất hoàn phần tiền thừa (kèm lý do); báo mọi Chủ TT để duyệt.
 * [EN] Staff propose refunding the excess (with a reason); every owner is notified to decide.
 * @req I.5, I.2, I.1, 7
 */
export async function proposeBankRefund(
  deps: PaymentsDeps,
  session: SessionView,
  input: { bankTransactionId: string; note: string },
): Promise<{ ok: true } | Fail> {
  const viewer = viewerOf(deps, session);
  if (!viewer.allowed("payment.reconcile") || !viewer.allowed("refund.propose")) {
    return fail("forbidden");
  }
  const note = cleanNote(input.note);
  if (note === null) return fail("note_required");
  const now = deps.now();
  return inTx(deps, async (tx) => {
    const row = await loadRow(tx, input.bankTransactionId);
    if (!row) return fail("not_found");
    if (row.status !== "NEEDS_REVIEW" || row.resolution !== null || row.excessVnd <= 0n) {
      return fail("state");
    }
    const changed = await repo.updateIfUnchanged(tx, row, {
      resolution: "REFUND_PROPOSED",
      resolutionNote: note,
      proposedById: viewer.userId,
      proposedAt: now,
    });
    if (changed === 0) throw new StateChanged();
    await recordAudit(tx, {
      actor: auditActor(viewer),
      action: "payments.refundProposed",
      resource: { type: "BankTransaction", id: row.id },
      metadata: { amountVnd: Number(row.excessVnd) },
    });
    const owners = await accountsWithRole(tx, "OWNER", [viewer.userId]);
    await notify(tx, {
      userIds: owners.map((owner) => owner.id),
      kind: "GENERAL",
      title: "Có đề xuất hoàn tiền thừa cần duyệt",
      body: `Giáo vụ đề xuất hoàn ${new Intl.NumberFormat("vi-VN").format(Number(row.excessVnd))}đ chuyển thừa. Bấm để xem và xác nhận.`,
      href: `/quan-tri/hoc-phi/giao-dich/${row.id}`,
      dedupeKey: `hoan:${row.id}:${now.getTime().toString()}`,
    });
    return { ok: true as const };
  });
}

/**
 * [VI] Chủ TT xác nhận đã hoàn tiền (giao dịch xong) hoặc từ chối (về lại "Cần xử lý").
 * [EN] An owner confirms the refund was paid out (done) or rejects it (back to "Needs review").
 * @req I.5, I.1, 7
 */
export async function decideBankRefund(
  deps: PaymentsDeps,
  session: SessionView,
  input: { bankTransactionId: string; approve: boolean; note?: string },
): Promise<{ ok: true } | Fail> {
  const viewer = viewerOf(deps, session);
  if (!viewer.allowed("refund.approve")) return fail("forbidden");
  const now = deps.now();
  const note = cleanNote(input.note ?? "");
  return inTx(deps, async (tx) => {
    const row = await loadRow(tx, input.bankTransactionId);
    if (!row) return fail("not_found");
    if (row.status !== "NEEDS_REVIEW" || row.resolution !== "REFUND_PROPOSED") return fail("state");
    const changed = await repo.updateIfUnchanged(
      tx,
      row,
      input.approve
        ? {
            resolution: "REFUNDED",
            resolvedAt: now,
            resolvedById: viewer.userId,
            ...(note ? { resolutionNote: note } : {}),
          }
        : { resolution: null, resolutionNote: null, proposedAt: null, proposedById: null },
    );
    if (changed === 0) throw new StateChanged();
    await recordAudit(tx, {
      actor: auditActor(viewer),
      action: "payments.refundDecided",
      resource: { type: "BankTransaction", id: row.id },
      metadata: { approved: input.approve, amountVnd: Number(row.excessVnd) },
    });
    return { ok: true as const };
  });
}

/**
 * [VI] Đánh dấu giao dịch chưa khớp là "không phải tiền học phí" (kèm lý do); giao dịch rời danh sách chưa khớp.
 * [EN] Marks an unmatched transaction as "not tuition money" (with a reason); it leaves the unmatched list.
 * @req I.5, 7
 */
export async function dismissBankTransaction(
  deps: PaymentsDeps,
  session: SessionView,
  input: { bankTransactionId: string; note: string },
): Promise<{ ok: true } | Fail> {
  const viewer = viewerOf(deps, session);
  if (!viewer.allowed("payment.reconcile")) return fail("forbidden");
  const note = cleanNote(input.note);
  if (note === null) return fail("note_required");
  const now = deps.now();
  return inTx(deps, async (tx) => {
    const row = await loadRow(tx, input.bankTransactionId);
    if (!row) return fail("not_found");
    if (row.status !== "UNMATCHED" || row.resolvedAt !== null) return fail("state");
    const changed = await repo.updateIfUnchanged(tx, row, {
      resolution: "DISMISSED",
      resolutionNote: note,
      resolvedAt: now,
      resolvedById: viewer.userId,
    });
    if (changed === 0) throw new StateChanged();
    await recordAudit(tx, {
      actor: auditActor(viewer),
      action: "payments.dismissed",
      resource: { type: "BankTransaction", id: row.id },
      metadata: { amountVnd: Number(row.amountVnd) },
    });
    return { ok: true as const };
  });
}
