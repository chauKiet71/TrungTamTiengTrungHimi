/**
 * [VI] Luật thuần cho đăng ký học và danh sách chờ (mục Q, G2B-05): lead nào chuyển thành HV được, lớp còn chỗ thì xếp
 *      thẳng còn đầy thì vào danh sách chờ, lớp nào nhận đăng ký, và chữ thông báo khi lớp có chỗ trống (chỉ tên lớp và
 *      số người chờ, không tên người).
 * [EN] Pure rules for enrolment and waiting lists (section Q, G2B-05): which leads can become students, classes with
 *      seats take them directly while full ones put them on the waiting list, which classes take enrolments, and the
 *      seat-freed notice text (class name and waiting count only, never a person's name).
 * @req Q
 */
import type { LeadStatusId } from "./rules";

/** [VI] Kết quả xếp lớp khi đăng ký. / [EN] Placement outcome on enrolment. */
export const ENROL_PLACEMENTS = ["enrolled", "waitlisted", "none"] as const;
export type EnrolPlacement = (typeof ENROL_PLACEMENTS)[number];

/** [VI] Trạng thái lớp nhận đăng ký. / [EN] Class statuses that take enrolments. */
export const ENROLLABLE_CLASS_STATUSES = ["RECRUITING", "ACTIVE"] as const;

/**
 * [VI] Lead chuyển thành HV được khi chưa đăng ký và chưa gắn HV nào (lead "Không đăng ký" vẫn mở lại được).
 * [EN] A lead can become a student while not enrolled and not linked to a student ("lost" leads may come back).
 * @req Q
 */
export function leadConvertible(lead: { status: LeadStatusId; studentId: string | null }): boolean {
  return lead.status !== "ENROLLED" && lead.studentId === null;
}

/**
 * [VI] Lớp có nhận đăng ký không: đang tuyển hoặc đang học. / [EN] Whether a class takes enrolments.
 * @req Q
 */
export function classTakesEnrolment(status: string): boolean {
  return (ENROLLABLE_CLASS_STATUSES as readonly string[]).includes(status);
}

/**
 * [VI] Còn chỗ thì xếp thẳng, hết chỗ thì vào danh sách chờ. / [EN] Seats left → enrol, none → waiting list.
 * @req Q
 */
export function placementFor(seatsLeft: number): "enrol" | "waitlist" {
  return seatsLeft > 0 ? "enrol" : "waitlist";
}

/**
 * [VI] Chữ báo Giáo vụ khi lớp có chỗ trống. / [EN] The notice telling staff a seat is free.
 * @req Q
 */
export function seatFreedText(
  className: string,
  waiting: number,
  seatsLeft: number,
): { title: string; body: string } {
  return {
    title: `Lớp ${className} vừa có chỗ trống`,
    body: `Còn ${String(seatsLeft)} chỗ, ${String(waiting)} người đang trong danh sách chờ. Mở trang lớp để xếp người chờ vào.`,
  };
}
