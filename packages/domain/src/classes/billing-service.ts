/**
 * [VI] Cổng của classes cho tuition (G2-07): dữ kiện tính học phí của một lượt xếp lớp và các lượt cần tính khi lớp
 *      mở. Hàm nhận DB hoặc transaction của consumer, không nhận phiên: tuition gọi từ consumer sự kiện (ADR-0003).
 * [EN] The classes port for tuition (G2-07): billing facts of an enrollment and the enrollments to bill when a class
 *      opens. Functions take the DB or the consumer's transaction, not a session: tuition calls them from event
 *      consumers (ADR-0003).
 * @req I.2, Q
 * @see ADR-0002, ADR-0003
 */
import type { DbClient, TxClient } from "../kernel/runtime";
import * as repo from "./repo";

/** [VI] Dữ kiện tính học phí. / [EN] Billing facts. */
export interface EnrollmentBillingFacts {
  enrollmentId: string;
  studentId: string;
  classId: string;
  /** [VI] Lượt xếp lớp còn hiệu lực. / [EN] Whether the enrollment is still active. */
  active: boolean;
  /** [VI] `false` khi HV nhập kèm công nợ đầu kỳ. / [EN] `false` for imports that carry opening debt. */
  autoBilling: boolean;
  joinedOn: Date;
  /** [VI] Lớp đang học (đã mở, chưa kết thúc). / [EN] The class is running (opened, not ended). */
  classActive: boolean;
  tuitionVnd: number;
  openedOn: Date | null;
  endsOn: Date;
}

type BillingRow = NonNullable<Awaited<ReturnType<typeof repo.enrollmentBilling>>>;

function factsOf(row: BillingRow): EnrollmentBillingFacts {
  return {
    enrollmentId: row.id,
    studentId: row.studentId,
    classId: row.classId,
    active: row.status === "ACTIVE",
    autoBilling: row.billing === "AUTO",
    joinedOn: row.joinedOn,
    classActive: row.class.status === "ACTIVE",
    tuitionVnd: row.class.tuitionVnd,
    openedOn: row.class.openedOn,
    endsOn: row.class.endsOn,
  };
}

/**
 * [VI] Dữ kiện tính học phí của một lượt xếp lớp; không có thì null.
 * [EN] Billing facts of one enrollment; null when missing.
 * @req I.2
 */
export async function enrollmentBillingFacts(
  db: DbClient | TxClient,
  enrollmentId: string,
): Promise<EnrollmentBillingFacts | null> {
  const row = await repo.enrollmentBilling(db, enrollmentId);
  return row ? factsOf(row) : null;
}

/**
 * [VI] Các lượt đang học, tự tính học phí của một lớp (khi lớp vừa mở). / [EN] Auto-billed active enrollments of a class.
 * @req I.2, Q
 */
export async function billableEnrollmentsOf(
  db: DbClient | TxClient,
  classId: string,
): Promise<EnrollmentBillingFacts[]> {
  return (await repo.billableEnrollments(db, classId)).map(factsOf);
}
