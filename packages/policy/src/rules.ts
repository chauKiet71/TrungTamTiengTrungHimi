/**
 * [VI] Bảng luật theo ma trận phân quyền mục 7. Mỗi hành động ghi: vai trò nào được làm, với điều kiện gì,
 *      có ghi audit, có cần 2FA, có cần lý do; và task nào sẽ chặn ở API. Vai trò không có trong bảng = cấm.
 *      Quyết định 17/12/2026: GV được xem lương của chính mình (theo ma trận mục 7, thay cho câu ở mục 3C).
 * [EN] Rule table following the section 7 permission matrix. Each action lists which roles may perform it,
 *      under which condition, whether it is audited, needs 2FA or a reason, and which task enforces it at the API.
 *      A role absent from the table is denied. Decision 17/12/2026: teachers may see their own pay (matrix wins over 3C).
 * @req 7, 3C, 3M, 9
 */
import type { Role } from "@ttt/shared";
import type { Actor, PolicyContext } from "./types";

/** [VI] Luật cho một vai trò. / [EN] Rule for one role. */
export interface RoleRule {
  /** [VI] Điều kiện thêm; không có nghĩa là luôn được. / [EN] Extra condition; absent means always. */
  when?: (ctx: PolicyContext, actor: Actor) => boolean;
  audit?: boolean;
  twoFactor?: boolean;
  requireReason?: boolean;
}

/** [VI] Luật của một hành động. / [EN] Rule set for one action. */
export interface ActionRule {
  /** [VI] Task sẽ thực thi luật này ở API. / [EN] Task that enforces this rule at the API. */
  enforcedBy: string;
  roles: Partial<Record<Role, RoleRule>>;
}

const own = (ctx: PolicyContext, actor: Actor): boolean => ctx.ownerUserId === actor.userId;
const teaches = (ctx: PolicyContext): boolean => ctx.teachesClass === true;
const enrolled = (ctx: PolicyContext): boolean => ctx.enrolledInClass === true;

const ALWAYS: RoleRule = {};
const OWN: RoleRule = { when: own };
const TEACHES: RoleRule = { when: teaches };
const ADMINS = { OWNER: ALWAYS, STAFF: ALWAYS } as const;

/** [VI] Toàn bộ luật, khóa là tên hành động. / [EN] Every rule, keyed by action name. */
export const RULES = {
  // ── Tài khoản, hồ sơ / Accounts, profiles ──
  "account.manage": { enforcedBy: "G1-11", roles: ADMINS },
  // [VI] Chốt 17/12/2026 (G1-11): chỉ Chủ TT tạo, khóa, reset tài khoản Chủ TT/Giáo vụ và đặt lại 2FA. Giáo vụ quản lý
  //      tài khoản GV và HV, để Giáo vụ không chiếm được tài khoản Chủ TT bằng cách reset mật khẩu.
  // [EN] Decided 17/12/2026 (G1-11): only owners create, lock and reset owner/staff accounts and reset 2FA. Staff manage
  //      teacher and student accounts, so staff cannot take over an owner account by resetting its password.
  "account.manageAdmin": { enforcedBy: "G1-11", roles: { OWNER: ALWAYS } },
  "account.resetTwoFactor": { enforcedBy: "G1-11", roles: { OWNER: { audit: true } } },
  "student.viewFull": {
    enforcedBy: "G2-01",
    // [VI] Mục 3M: mọi lần xem liên lạc của HV đều ghi log, kể cả Chủ TT. / [EN] 3M: every contact view is audited, owner included.
    roles: { OWNER: { audit: true }, STAFF: { audit: true }, STUDENT: OWN },
  },
  // [VI] Sửa hồ sơ, đổi trạng thái HV (G2-01). Xem liên lạc vẫn theo `student.viewFull` (ghi audit).
  // [EN] Edit a student profile and change status (G2-01). Seeing contacts still follows `student.viewFull` (audited).
  "student.manage": { enforcedBy: "G2-01", roles: ADMINS },
  "student.viewMinimal": {
    enforcedBy: "G2-01",
    roles: {
      OWNER: ALWAYS,
      STAFF: ALWAYS,
      TEACHER: TEACHES,
      STUDENT: { when: (c, a) => own(c, a) || c.sharesClass === true },
    },
  },
  "teacher.viewProfile": {
    enforcedBy: "G2-02",
    // [VI] Giáo vụ xem hồ sơ GV nhưng không xem lương (payroll.view). / [EN] Staff see profiles but not pay (payroll.view).
    roles: { OWNER: ALWAYS, STAFF: ALWAYS, TEACHER: OWN },
  },
  // [VI] G2-02: sửa hồ sơ GV, bằng cấp, đổi trạng thái (nghỉ việc / quay lại). / [EN] G2-02: edit teacher profiles,
  //      qualifications, change status (left / back).
  "teacher.manage": { enforcedBy: "G2-02", roles: ADMINS },
  // [VI] Chốt (tạm) 19/12/2026: file hợp đồng thường ghi mức lương, nên chỉ Chủ TT tải lên và mở; GV mở hợp đồng của
  //      mình. Giáo vụ chỉ thấy tình trạng hợp đồng (loại, ngày, có cam kết), không thấy file. Mỗi lần mở ghi audit.
  // [EN] Decided (provisional) 19/12/2026: contract files usually state pay, so only owners upload and open them;
  //      teachers open their own. Staff only see the contract status (kind, dates, clause), never the file. Every
  //      opening is audited.
  "teacher.viewContract": {
    enforcedBy: "G2-02",
    roles: { OWNER: { audit: true }, TEACHER: { when: own, audit: true } },
  },
  "teacher.manageContract": { enforcedBy: "G2-02", roles: { OWNER: { audit: true } } },
  // [VI] Mức lương theo giờ/buổi (3C): Chủ TT xem và đặt, GV xem của mình, Giáo vụ không (ma trận mục 7).
  // [EN] Pay rate per hour/session (3C): owners see and set it, teachers see their own, staff never (section 7).
  "teacher.viewPayRate": { enforcedBy: "G2-02", roles: { OWNER: ALWAYS, TEACHER: OWN } },
  "teacher.setPayRate": { enforcedBy: "G2-02", roles: { OWNER: { audit: true } } },
  "teacher.viewPublicProfile": {
    enforcedBy: "G2-02",
    roles: {
      OWNER: ALWAYS,
      STAFF: ALWAYS,
      TEACHER: { when: (c, a) => own(c, a) || c.sharesClass === true },
      STUDENT: { when: (c) => c.sharesClass === true },
    },
  },
  "avatar.approve": { enforcedBy: "G2-09", roles: ADMINS },

  // ── Lớp, lịch, điểm danh, điểm, tài liệu / Classes, schedule, attendance, grades, materials ──
  "class.manage": { enforcedBy: "G2-03", roles: ADMINS },
  // [VI] G2-03: xem lớp. GV xem lớp mình dạy, HV xem lớp mình học (mục 2: phạm vi dữ liệu); Chủ TT, Giáo vụ xem mọi lớp.
  // [EN] G2-03: view a class. Teachers see classes they teach, students the classes they attend (section 2 data
  //      scope); owners and staff see every class.
  "class.view": {
    enforcedBy: "G2-03",
    roles: { OWNER: ALWAYS, STAFF: ALWAYS, TEACHER: TEACHES, STUDENT: { when: enrolled } },
  },
  "schedule.manage": { enforcedBy: "G2-05", roles: ADMINS },
  "attendance.view": {
    enforcedBy: "G2-06",
    roles: { OWNER: ALWAYS, STAFF: ALWAYS, TEACHER: TEACHES, STUDENT: OWN },
  },
  "attendance.record": { enforcedBy: "G2-06", roles: { OWNER: ALWAYS, TEACHER: TEACHES } },
  "attendance.confirm": { enforcedBy: "G2-06", roles: ADMINS },
  "grade.view": {
    enforcedBy: "G6-01",
    roles: { OWNER: ALWAYS, STAFF: ALWAYS, TEACHER: TEACHES, STUDENT: OWN },
  },
  "grade.record": { enforcedBy: "G6-01", roles: { OWNER: ALWAYS, TEACHER: TEACHES } },
  "material.upload": {
    enforcedBy: "G2-08",
    roles: { OWNER: ALWAYS, STAFF: ALWAYS, TEACHER: TEACHES },
  },
  "material.download": {
    enforcedBy: "G2-08",
    roles: { OWNER: ALWAYS, STAFF: ALWAYS, TEACHER: TEACHES, STUDENT: { when: enrolled } },
  },

  // ── Học phí, thanh toán / Tuition, payments ──
  "tuitionSettings.update": { enforcedBy: "G2-12", roles: { OWNER: { audit: true } } },
  "bankAccount.update": {
    enforcedBy: "G2-12",
    roles: { OWNER: { audit: true, twoFactor: true } },
  },
  "charge.manage": { enforcedBy: "G2-07", roles: ADMINS },
  "discount.apply": {
    enforcedBy: "G2-07",
    roles: { OWNER: ALWAYS, STAFF: { when: (c) => c.withinStaffDiscountLimit === true } },
  },
  "refund.propose": { enforcedBy: "G2-21", roles: ADMINS },
  "refund.approve": { enforcedBy: "G2-21", roles: { OWNER: ALWAYS } },
  "charge.voidPropose": { enforcedBy: "G2-07", roles: ADMINS },
  "charge.voidApprove": { enforcedBy: "G2-07", roles: { OWNER: ALWAYS } },
  "tuition.view": { enforcedBy: "G2-07", roles: { OWNER: ALWAYS, STAFF: ALWAYS, STUDENT: OWN } },
  "tuition.payOnline": { enforcedBy: "G2-15", roles: { STUDENT: OWN } },
  "tuitionReminder.receive": { enforcedBy: "G2-14", roles: { STUDENT: OWN } },
  "payment.reconcile": {
    enforcedBy: "G2-18",
    roles: { OWNER: ALWAYS, STAFF: { audit: true } },
  },
  "sepaySettings.update": {
    enforcedBy: "G2-16",
    roles: { OWNER: { audit: true, twoFactor: true } },
  },
  "invoiceSettings.update": {
    enforcedBy: "G2B-07",
    roles: { OWNER: { audit: true, twoFactor: true } },
  },
  "invoice.issue": {
    enforcedBy: "G2B-07",
    roles: { OWNER: ALWAYS, STAFF: { when: (c) => c.staffInvoicingEnabled === true } },
  },
  "invoice.view": {
    enforcedBy: "G2B-07",
    roles: { OWNER: ALWAYS, STAFF: ALWAYS, STUDENT: OWN },
  },

  // ── Tuyển sinh / Enrolment ──
  "lead.manage": { enforcedBy: "G2B-01", roles: ADMINS },
  "lead.viewContact": { enforcedBy: "G2B-04", roles: ADMINS },
  "trialLesson.review": {
    enforcedBy: "G2B-04",
    roles: { OWNER: ALWAYS, STAFF: ALWAYS, TEACHER: TEACHES },
  },
  "enrollmentReport.view": {
    enforcedBy: "G2B-06",
    roles: { OWNER: ALWAYS, STAFF: { when: (c) => c.assignedToActor === true } },
  },

  // ── Học vụ, nghỉ lễ, nhập liệu / Academic, holidays, imports ──
  "academicPolicy.update": { enforcedBy: "G2-20", roles: { OWNER: { audit: true } } },
  "academic.manage": { enforcedBy: "G2-20", roles: ADMINS },
  "academic.view": {
    enforcedBy: "G2-20",
    roles: { OWNER: ALWAYS, STAFF: ALWAYS, STUDENT: OWN },
  },
  "holiday.manage": { enforcedBy: "G2-19", roles: ADMINS },
  "import.manage": {
    enforcedBy: "G2-22",
    roles: { OWNER: { audit: true }, STAFF: { audit: true } },
  },

  // ── Lương, báo cáo, hệ thống / Payroll, reports, system ──
  "payroll.view": { enforcedBy: "G6-02", roles: { OWNER: ALWAYS, TEACHER: OWN } },
  "payroll.manage": { enforcedBy: "G6-02", roles: { OWNER: ALWAYS } },
  "export.excel": {
    enforcedBy: "G6-04",
    roles: {
      OWNER: { audit: true },
      STAFF: {
        audit: true,
        when: (c) => c.exportDataset === "tuition" || c.exportDataset === "attendance",
      },
    },
  },
  "finance.viewReports": { enforcedBy: "G6-03", roles: { OWNER: ALWAYS } },
  "auditLog.view": { enforcedBy: "G6-03", roles: { OWNER: ALWAYS } },
  "systemHealth.view": { enforcedBy: "G1-15", roles: { OWNER: ALWAYS } },

  // ── Giao tiếp / Communication ──
  // [VI] Gửi thông báo cho toàn trung tâm, lớp, cá nhân (3K). Gửi nhầm không rút lại được nên mọi lần đều ghi audit.
  // [EN] Notify the whole centre, a class or a person (3K). A send cannot be undone, so each one is audited.
  "notification.broadcast": {
    enforcedBy: "G6-05",
    roles: { OWNER: { audit: true }, STAFF: { audit: true } },
  },
  "friend.request": {
    enforcedBy: "G3-05",
    roles: {
      TEACHER: { when: (c) => c.sharesClass === true && c.ageRestricted !== true },
      STUDENT: { when: (c) => c.sharesClass === true && c.ageRestricted !== true },
    },
  },
  "friendship.revokeOthers": { enforcedBy: "G3-05", roles: { OWNER: { audit: true } } },
  // [VI] Ngưỡng tuổi GV ↔ HV (mặc định 16), chỉ Chủ TT đổi (4N). / [EN] Teacher ↔ minor age threshold, owner only (4N).
  "friendshipSettings.update": { enforcedBy: "G3-05", roles: { OWNER: { audit: true } } },
  "chat.direct": {
    enforcedBy: "G3-06",
    roles: {
      TEACHER: { when: (c) => c.isFriend === true && c.ageRestricted !== true },
      STUDENT: { when: (c) => c.isFriend === true && c.ageRestricted !== true },
    },
  },
  "centerInbox.send": { enforcedBy: "G3-06", roles: { TEACHER: ALWAYS, STUDENT: ALWAYS } },
  "centerInbox.reply": { enforcedBy: "G3-06", roles: ADMINS },
  "chat.readOthers": { enforcedBy: "G3-12", roles: { OWNER: { audit: true } } },
  // [VI] Tạm khóa / mở khóa chat của người vi phạm (mục 6.5, G3-12). / [EN] Suspend / lift someone's chat (6.5).
  "chat.suspend": {
    enforcedBy: "G3-12",
    roles: { OWNER: { audit: true, requireReason: true } },
  },
  "message.recallOwn": {
    enforcedBy: "G3-10",
    roles: { OWNER: OWN, STAFF: OWN, TEACHER: OWN, STUDENT: OWN },
  },
  "message.recallAny": {
    enforcedBy: "G3-10",
    roles: { OWNER: { audit: true, requireReason: true } },
  },
  "call.start": {
    enforcedBy: "G4-02",
    roles: {
      OWNER: { when: (c) => c.withinCallWindow === true },
      STAFF: { when: (c) => c.withinCallWindow === true },
      TEACHER: { when: (c) => teaches(c) && c.withinCallWindow === true },
    },
  },
  "call.join": {
    enforcedBy: "G4-02",
    roles: {
      OWNER: ALWAYS,
      STAFF: ALWAYS,
      TEACHER: TEACHES,
      STUDENT: { when: (c) => enrolled(c) && c.withinCallWindow === true },
    },
  },
  "call.shareScreen": {
    enforcedBy: "G4-03",
    roles: {
      OWNER: ALWAYS,
      STAFF: ALWAYS,
      TEACHER: ALWAYS,
      STUDENT: { when: (c) => c.screenShareGranted === true },
    },
  },
} as const satisfies Record<string, ActionRule>;

/** [VI] Tên mọi hành động. / [EN] Every action name. */
export type Action = keyof typeof RULES;

/** [VI] Danh sách hành động, để duyệt và kiểm tra. / [EN] Action list, for iteration and validation. */
export const ACTIONS = Object.keys(RULES) as Action[];
