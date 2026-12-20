/**
 * [VI] Chuyển lead thành học viên trong một thao tác (mục Q, G2B-05), chỉ Chủ TT và Giáo vụ (`lead.manage`):
 *      - Lấy họ tên, SĐT, email từ lead và trình độ từ lần test mới nhất (không gõ lại); Giáo vụ chỉ nhập ngày sinh, tên
 *        đăng nhập (gợi ý sẵn) và phụ huynh nếu HV dưới 18 tuổi.
 *      - Tạo hồ sơ HV + tài khoản (module students: dưới 18 tuổi thì tài khoản chờ phụ huynh đồng ý), đánh dấu lead "Đã
 *        đăng ký" và gắn HV, chuyển các dòng danh sách chờ của lead sang HV.
 *      - Có chọn lớp: lớp còn chỗ thì xếp vào lớp (module classes phát `enrollment.added`; lớp "Đang học" thì tuition
 *        sinh khoản học phí, lớp "Đang tuyển" chưa sinh học phí tới khi mở lớp đủ sĩ số tối thiểu); lớp đã đầy thì vào
 *        danh sách chờ.
 *      Các bước chạy nối tiếp qua API công khai của từng module; bước xếp lớp lỗi thì HV vẫn được tạo và lời báo nói rõ.
 *      Audit `lead.converted` chỉ có mã HV, mã lớp và kết quả xếp lớp.
 * [EN] Turns a lead into a student in one action (section Q, G2B-05), owners and staff only (`lead.manage`):
 *      - Name, phone and email come from the lead and the level from the latest test (nothing retyped); staff only
 *        enter the birth date, the username (pre-suggested) and a guardian when under 18.
 *      - Creates the student profile + account (students module: under-18 accounts await parental consent), marks the
 *        lead enrolled and links the student, and moves the lead's waiting-list rows to the student.
 *      - With a class: one with seats takes the student (classes emits `enrollment.added`; an active class gets a
 *        tuition charge from tuition, a recruiting class is billed only once it opens with its minimum size); a full one
 *        puts the student on its waiting list.
 *      The steps run in order through each module's public API; if the class step fails the student still exists and
 *      the notice says so. The `lead.converted` audit holds only the student id, class id and placement outcome.
 * @req Q, 3A, 3D, I.2
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { freeUsernameFor, toActor, type SessionView } from "../accounts";
import {
  addStudent,
  classSeatsOf,
  enrolmentClassChoices,
  type AddStudentResult,
  type ClassesDeps,
  type ClassSeatFacts,
  type EnrolmentClassChoice,
} from "../classes";
import { isUniqueViolation } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import {
  createStudentAccount,
  type CreateStudentAccountResult,
  type StudentsDeps,
} from "../students";
import {
  classTakesEnrolment,
  leadConvertible,
  placementFor,
  type EnrolPlacement,
} from "./enrol-rules";
import type { PlacementLevelId } from "./placement-rules";
import * as repo from "./repo";
import type { LeadsDeps } from "./service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const mayManage = (session: SessionView, now: Date) =>
  can(toActor(session, now), "lead.manage").allowed;

const actorOf = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] ?? "STAFF",
});

/** [VI] Phụ thuộc khi chuyển lead: ba module cùng tham gia. / [EN] Conversion deps: three modules take part. */
export interface EnrolDeps {
  leads: LeadsDeps;
  students: StudentsDeps;
  classes: ClassesDeps;
}

/** [VI] Một lớp chọn được khi đăng ký. / [EN] One class to pick on enrolment. */
export interface EnrolClassOption extends EnrolmentClassChoice {
  /** [VI] Đúng trình độ của lần test mới nhất. / [EN] Matches the latest test's level. */
  levelMatch: boolean;
}

/** [VI] Khối đăng ký học của một lead. / [EN] A lead's enrolment block. */
export interface EnrolOverview {
  /** [VI] Lead còn chuyển được không. / [EN] Whether the lead can still be converted. */
  convertible: boolean;
  suggestedUsername: string;
  birthYear: number | null;
  level: PlacementLevelId | null;
  classes: EnrolClassOption[];
  /** [VI] Các lớp lead đang chờ. / [EN] Classes the lead is waiting for. */
  waiting: { entryId: string; classId: string; className: string; seatsLeft: number }[];
}

/**
 * [VI] Dữ liệu cho form đăng ký: tên đăng nhập gợi ý, năm sinh, trình độ, các lớp nhận đăng ký (đúng trình độ trước).
 *      Không có quyền hoặc id sai thì null.
 * [EN] Data for the enrolment form: a suggested username, birth year, level and the classes taking enrolments
 *      (matching level first). Null without permission or for a bad id.
 * @req Q
 */
export async function enrolOverview(
  deps: LeadsDeps,
  session: SessionView,
  leadId: string,
): Promise<EnrolOverview | null> {
  const now = deps.now();
  if (!mayManage(session, now) || !UUID_RE.test(leadId)) return null;
  const lead = await repo.findLead(deps.db, leadId);
  if (!lead) return null;
  const convertible = leadConvertible(lead);
  const [latest, choices, username, waitRows] = await Promise.all([
    repo.placementsOfLead(deps.db, leadId, 1),
    convertible ? enrolmentClassChoices(deps.db, vnToday(now)) : Promise.resolve([]),
    convertible ? freeUsernameFor(deps.db, lead.fullName, "STUDENT") : Promise.resolve(""),
    repo.waitlistOfLead(deps.db, leadId),
  ]);
  const seats = await classSeatsOf(
    deps.db,
    waitRows.map((row) => row.classId),
  );
  const level = latest[0]?.recommendedLevel ?? null;
  const classes = choices
    .map((choice) => ({ ...choice, levelMatch: level !== null && choice.level === level }))
    .sort((a, b) => Number(b.levelMatch) - Number(a.levelMatch));
  return {
    convertible,
    suggestedUsername: username,
    birthYear: lead.birthYear,
    level,
    classes,
    waiting: waitRows.map((row) => ({
      entryId: row.id,
      classId: row.classId,
      className: seats.get(row.classId)?.name ?? "—",
      seatsLeft: seats.get(row.classId)?.seatsLeft ?? 0,
    })),
  };
}

/** [VI] Ô form đăng ký (chuỗi thô). / [EN] Enrolment form fields (raw strings). */
export interface ConvertLeadInput {
  dateOfBirth: string;
  username: string;
  /** [VI] Mã lớp, rỗng = chưa xếp lớp. / [EN] Class id, empty = no class yet. */
  classId: string;
  guardianName: string;
  guardianRelationship: string;
  guardianPhone: string;
}

/** [VI] Lỗi tạo tài khoản HV (từ module students). / [EN] Student account failures (from students). */
export type ConvertAccountFailure = Extract<CreateStudentAccountResult, { ok: false }>;

/** [VI] Kết quả chuyển lead. / [EN] Conversion outcome. */
export type ConvertLeadResult =
  | {
      ok: true;
      studentId: string;
      studentCode: string;
      username: string;
      temporaryPassword: string;
      pendingConsent: boolean;
      placement: EnrolPlacement;
      className: string | null;
      /** [VI] Lớp còn "Đang tuyển" (chưa sinh học phí). / [EN] The class is still recruiting (no charge yet). */
      recruiting: boolean;
      /** [VI] Bước xếp lớp không thành (HV vẫn được tạo). / [EN] The class step failed (the student exists). */
      classFailure: Exclude<AddStudentResult, { ok: true }>["reason"] | null;
    }
  | { ok: false; reason: "forbidden" | "not_found" | "already_enrolled" | "class_unavailable" }
  | { ok: false; reason: "account"; failure: ConvertAccountFailure };

/**
 * [VI] Chuyển lead thành HV: tạo hồ sơ + tài khoản, đánh dấu lead "Đã đăng ký", xếp lớp hoặc vào danh sách chờ.
 * [EN] Converts a lead: creates the profile + account, marks the lead enrolled, enrols or waitlists the student.
 * @req Q, 3A, 3D, I.2
 */
export async function convertLead(
  deps: EnrolDeps,
  session: SessionView,
  leadId: string,
  input: ConvertLeadInput,
): Promise<ConvertLeadResult> {
  const now = deps.leads.now();
  if (!mayManage(session, now)) return { ok: false, reason: "forbidden" };
  const lead = UUID_RE.test(leadId) ? await repo.findLead(deps.leads.db, leadId) : null;
  if (!lead) return { ok: false, reason: "not_found" };
  if (!leadConvertible(lead)) return { ok: false, reason: "already_enrolled" };
  const classId = input.classId.trim();
  let target: { name: string; seatsLeft: number; recruiting: boolean } | null = null;
  if (classId) {
    const seats = UUID_RE.test(classId)
      ? await classSeatsOf(deps.leads.db, [classId])
      : new Map<string, ClassSeatFacts>();
    const facts = seats.get(classId);
    if (!facts || !classTakesEnrolment(facts.status)) {
      return { ok: false, reason: "class_unavailable" };
    }
    target = {
      name: facts.name,
      seatsLeft: facts.seatsLeft,
      recruiting: facts.status === "RECRUITING",
    };
  }
  const level =
    (await repo.placementsOfLead(deps.leads.db, lead.id, 1))[0]?.recommendedLevel ?? null;

  const account = await createStudentAccount(deps.students, session, {
    fullName: lead.fullName,
    username: input.username,
    dateOfBirth: input.dateOfBirth,
    guardian: {
      fullName: input.guardianName,
      relationship: input.guardianRelationship,
      phone: input.guardianPhone,
    },
    profile: { phone: lead.phone, email: lead.email, level },
  });
  if (!account.ok) return { ok: false, reason: "account", failure: account };

  await deps.leads.transact(async (tx) => {
    const marked = await repo.markLeadEnrolled(tx, lead.id, {
      from: lead.status,
      studentId: account.studentId,
      at: now,
    });
    if (marked === 1) {
      await recordAudit(tx, {
        actor: actorOf(session),
        action: "lead.statusChanged",
        resource: { type: "Lead", id: lead.id },
        metadata: { from: lead.status, to: "ENROLLED" },
      });
    }
    await repo.moveLeadWaitlist(tx, lead.id, account.studentId);
  });

  let placement: EnrolPlacement = "none";
  let classFailure: Exclude<AddStudentResult, { ok: true }>["reason"] | null = null;
  if (classId && target) {
    if (placementFor(target.seatsLeft) === "enrol") {
      const added = await addStudent(deps.classes, session, {
        classId,
        studentId: account.studentId,
      });
      if (added.ok) {
        placement = "enrolled";
        await repo.deleteStudentWaitlist(deps.leads.db, classId, account.studentId);
      } else if (added.reason === "class_full") {
        placement = (await waitlistStudent(deps.leads, session, classId, account.studentId))
          ? "waitlisted"
          : "none";
      } else {
        classFailure = added.reason;
      }
    } else {
      placement = (await waitlistStudent(deps.leads, session, classId, account.studentId))
        ? "waitlisted"
        : "none";
    }
  }

  await recordAudit(deps.leads.db, {
    actor: actorOf(session),
    action: "lead.converted",
    resource: { type: "Lead", id: lead.id },
    metadata: {
      studentId: account.studentId,
      classId: classId || null,
      placement,
    },
  });

  return {
    ok: true,
    studentId: account.studentId,
    studentCode: account.studentCode,
    username: account.username,
    temporaryPassword: account.temporaryPassword,
    pendingConsent: account.pendingConsent,
    placement,
    className: target?.name ?? null,
    recruiting: target?.recruiting ?? false,
    classFailure,
  };
}

/** [VI] Đưa HV vào danh sách chờ (trùng thì coi như đã có). / [EN] Waitlists a student (a duplicate counts as done). */
async function waitlistStudent(
  deps: LeadsDeps,
  session: SessionView,
  classId: string,
  studentId: string,
): Promise<boolean> {
  try {
    await repo.insertWaitlist(deps.db, {
      classId,
      leadId: null,
      studentId,
      createdById: session.user.id,
    });
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) return true;
    throw error;
  }
}
