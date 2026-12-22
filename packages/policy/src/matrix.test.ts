/**
 * [VI] Khung test ma trận phân quyền mục 7. Bảng dưới chép tay từ requirement, KHÔNG đọc từ rules.ts,
 *      nên sửa nhầm luật sẽ làm test đỏ. Mỗi ô kiểm cả hai chiều: được làm khi đủ điều kiện, bị chặn khi thiếu.
 *      Ô "❌" và "—" bị chặn kể cả khi mọi dữ kiện đều thuận lợi.
 *      Mỗi hành động còn một `todo`: kiểm lại ở API khi module tương ứng xong (task ghi trong RULES).
 * [EN] Test harness for the section 7 permission matrix. The table below is transcribed from the requirement, NOT
 *      read from rules.ts, so a wrong rule turns the test red. Each cell is checked both ways: allowed when its
 *      condition holds, denied when it does not. "❌" and "—" cells are denied even with every fact in favour.
 *      Each action also gets a `todo`: re-check at the API once its module ships (task listed in RULES).
 * @req 7
 */
import type { Role } from "@ttt/shared";
import { describe, expect, it } from "vitest";
import { can } from "./can";
import { ACTIONS, RULES, type Action } from "./rules";
import type { Actor, PolicyContext } from "./types";

/**
 * [VI] "Y" = được. "L" = được và ghi log. "N" = ❌. "-" = — (không áp dụng). Object = được khi có dữ kiện.
 * [EN] "Y" = allowed. "L" = allowed and audited. "N" = ❌. "-" = — (n/a). Object = allowed given the facts.
 */
type Cell = "Y" | "L" | "N" | "-" | { need: PolicyContext | "own"; audit?: boolean };

interface Row {
  /** [VI] Dòng trong ma trận mục 7. / [EN] Row label in the section 7 matrix. */
  label: string;
  action: Action;
  OWNER: Cell;
  STAFF: Cell;
  TEACHER: Cell;
  STUDENT: Cell;
}

const OWN = { need: "own" } as const;
const TEACHES = { need: { teachesClass: true } } as const;

// [VI] Giữ dạng bảng cho dễ đối chiếu với requirement. / [EN] Keep the table layout for easy comparison.
// prettier-ignore
const MATRIX: Row[] = [
  { label: "Tạo/khóa tài khoản", action: "account.manage", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Tạo/khóa tài khoản Chủ TT, Giáo vụ (chốt G1-11)", action: "account.manageAdmin", OWNER: "Y", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Đặt lại 2FA của người khác (chốt G1-11)", action: "account.resetTwoFactor", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Xem hồ sơ HV (đầy đủ, có liên lạc)", action: "student.viewFull", OWNER: "L", STAFF: "L", TEACHER: "N", STUDENT: OWN },
  { label: "Sửa hồ sơ, đổi trạng thái HV (G2-01)", action: "student.manage", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Xem hồ sơ HV tối thiểu", action: "student.viewMinimal", OWNER: "Y", STAFF: "Y", TEACHER: TEACHES, STUDENT: { need: { sharesClass: true } } },
  { label: "Xem hồ sơ GV", action: "teacher.viewProfile", OWNER: "Y", STAFF: "Y", TEACHER: OWN, STUDENT: "N" },
  { label: "Sửa hồ sơ, bằng cấp, trạng thái GV (G2-02)", action: "teacher.manage", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Mở file hợp đồng GV (chốt tạm G2-02)", action: "teacher.viewContract", OWNER: "L", STAFF: "N", TEACHER: { need: "own", audit: true }, STUDENT: "N" },
  { label: "Lưu hợp đồng GV (chốt tạm G2-02)", action: "teacher.manageContract", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Mức lương GV (xem)", action: "teacher.viewPayRate", OWNER: "Y", STAFF: "N", TEACHER: OWN, STUDENT: "N" },
  { label: "Mức lương GV (đặt)", action: "teacher.setPayRate", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Xem hồ sơ GV (công khai)", action: "teacher.viewPublicProfile", OWNER: "Y", STAFF: "Y", TEACHER: { need: { sharesClass: true } }, STUDENT: { need: { sharesClass: true } } },
  { label: "Tạo lớp, gán GV, thêm HV", action: "class.manage", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Xem lớp (mục 2, G2-03)", action: "class.view", OWNER: "Y", STAFF: "Y", TEACHER: TEACHES, STUDENT: { need: { enrolledInClass: true } } },
  { label: "Xếp lịch, dạy bù", action: "schedule.manage", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Điểm danh (ghi)", action: "attendance.record", OWNER: "Y", STAFF: "N", TEACHER: TEACHES, STUDENT: "N" },
  { label: "Điểm danh (xác nhận)", action: "attendance.confirm", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Điểm danh (xem)", action: "attendance.view", OWNER: "Y", STAFF: "Y", TEACHER: TEACHES, STUDENT: OWN },
  { label: "Nhập điểm, nhận xét", action: "grade.record", OWNER: "Y", STAFF: "N", TEACHER: TEACHES, STUDENT: "N" },
  { label: "Xem điểm, nhận xét", action: "grade.view", OWNER: "Y", STAFF: "Y", TEACHER: TEACHES, STUDENT: OWN },
  { label: "Tải lên tài liệu", action: "material.upload", OWNER: "Y", STAFF: "Y", TEACHER: TEACHES, STUDENT: "N" },
  { label: "Tải về tài liệu", action: "material.download", OWNER: "Y", STAFF: "Y", TEACHER: TEACHES, STUDENT: { need: { enrolledInClass: true } } },
  { label: "Cài đặt học phí", action: "tuitionSettings.update", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Sửa tài khoản ngân hàng nhận tiền", action: "bankAccount.update", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Tạo khoản thu, ghi nhận đóng tiền, gia hạn", action: "charge.manage", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Áp giảm giá", action: "discount.apply", OWNER: "Y", STAFF: { need: { withinStaffDiscountLimit: true } }, TEACHER: "N", STUDENT: "N" },
  { label: "Hoàn tiền (đề xuất)", action: "refund.propose", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Hoàn tiền (duyệt)", action: "refund.approve", OWNER: "Y", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Xóa khoản thu (đề xuất)", action: "charge.voidPropose", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Xóa khoản thu (duyệt)", action: "charge.voidApprove", OWNER: "Y", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Xem học phí, biên nhận", action: "tuition.view", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: OWN },
  { label: "Đóng học phí online (VietQR)", action: "tuition.payOnline", OWNER: "-", STAFF: "-", TEACHER: "N", STUDENT: OWN },
  { label: "Quản lý lead", action: "lead.manage", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Xem SĐT lead (GV không thấy)", action: "lead.viewContact", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Nhận xét buổi học thử", action: "trialLesson.review", OWNER: "Y", STAFF: "Y", TEACHER: TEACHES, STUDENT: "N" },
  { label: "Báo cáo tuyển sinh", action: "enrollmentReport.view", OWNER: "Y", STAFF: { need: { assignedToActor: true } }, TEACHER: "N", STUDENT: "N" },
  { label: "Cài quy định học bù, bảo lưu, phí hủy", action: "academicPolicy.update", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Xếp học bù, chuyển lớp, bảo lưu", action: "academic.manage", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Xem học bù, chuyển lớp, bảo lưu", action: "academic.view", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: OWN },
  { label: "Nhập lịch nghỉ lễ, dời buổi", action: "holiday.manage", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Nhập dữ liệu từ Excel, hủy lô nhập", action: "import.manage", OWNER: "L", STAFF: "L", TEACHER: "N", STUDENT: "N" },
  { label: "Cài đặt kết nối hóa đơn điện tử", action: "invoiceSettings.update", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Phát hành hóa đơn điện tử", action: "invoice.issue", OWNER: "Y", STAFF: { need: { staffInvoicingEnabled: true } }, TEACHER: "N", STUDENT: "N" },
  { label: "Xem, tải hóa đơn", action: "invoice.view", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: OWN },
  { label: "Xem ô Tình trạng hệ thống", action: "systemHealth.view", OWNER: "Y", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Gán giao dịch chưa khớp, xử lý tiền thừa", action: "payment.reconcile", OWNER: "Y", STAFF: "L", TEACHER: "N", STUDENT: "N" },
  { label: "Cấu hình kết nối SePay", action: "sepaySettings.update", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Nhận nhắc học phí", action: "tuitionReminder.receive", OWNER: "-", STAFF: "-", TEACHER: "-", STUDENT: OWN },
  { label: "Lương GV (xem; chốt 17/12/2026: GV xem của mình)", action: "payroll.view", OWNER: "Y", STAFF: "N", TEACHER: OWN, STUDENT: "N" },
  { label: "Lương GV (chốt bảng lương)", action: "payroll.manage", OWNER: "Y", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Gửi lời mời kết bạn", action: "friend.request", OWNER: "-", STAFF: "-", TEACHER: { need: { sharesClass: true } }, STUDENT: { need: { sharesClass: true } } },
  { label: "Hủy quan hệ bạn bè của người khác", action: "friendship.revokeOthers", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Đổi ngưỡng tuổi GV ↔ HV (chốt tạm G3-05)", action: "friendshipSettings.update", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Chat 1-1", action: "chat.direct", OWNER: "-", STAFF: "-", TEACHER: { need: { isFriend: true } }, STUDENT: { need: { isFriend: true } } },
  { label: "Hộp thư Trung tâm (gửi)", action: "centerInbox.send", OWNER: "N", STAFF: "N", TEACHER: "Y", STUDENT: "Y" },
  { label: "Hộp thư Trung tâm (trả lời)", action: "centerInbox.reply", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Mở cuộc gọi lớp (trong khung giờ)", action: "call.start", OWNER: { need: { withinCallWindow: true } }, STAFF: { need: { withinCallWindow: true } }, TEACHER: { need: { teachesClass: true, withinCallWindow: true } }, STUDENT: "N" },
  { label: "Tham gia cuộc gọi lớp", action: "call.join", OWNER: "Y", STAFF: "Y", TEACHER: TEACHES, STUDENT: { need: { enrolledInClass: true, withinCallWindow: true } } },
  { label: "Chia sẻ màn hình", action: "call.shareScreen", OWNER: "Y", STAFF: "Y", TEACHER: "Y", STUDENT: { need: { screenShareGranted: true } } },
  { label: "Gửi thông báo cho trung tâm, lớp, cá nhân (mục 3K)", action: "notification.broadcast", OWNER: "L", STAFF: "L", TEACHER: "N", STUDENT: "N" },
  { label: "Đọc tin nhắn của người khác", action: "chat.readOthers", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Tạm khóa chat người vi phạm (mục 6.5)", action: "chat.suspend", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Thu hồi tin (bất kỳ, ghi lý do)", action: "message.recallAny", OWNER: "L", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Thu hồi tin (của mình)", action: "message.recallOwn", OWNER: OWN, STAFF: OWN, TEACHER: OWN, STUDENT: OWN },
  { label: "Duyệt ảnh đại diện", action: "avatar.approve", OWNER: "Y", STAFF: "Y", TEACHER: "N", STUDENT: "N" },
  { label: "Xuất Excel", action: "export.excel", OWNER: "L", STAFF: { need: { exportDataset: "tuition" }, audit: true }, TEACHER: "N", STUDENT: "N" },
  { label: "Doanh thu, báo cáo tài chính", action: "finance.viewReports", OWNER: "Y", STAFF: "N", TEACHER: "N", STUDENT: "N" },
  { label: "Xem audit log", action: "auditLog.view", OWNER: "Y", STAFF: "N", TEACHER: "N", STUDENT: "N" },
];

const ROLES: Role[] = ["OWNER", "STAFF", "TEACHER", "STUDENT"];

/** [VI] Actor một vai trò, đã xác nhận 2FA (2FA kiểm riêng ở can.test.ts). / [EN] Single-role actor with 2FA verified. */
function actorFor(role: Role): Actor {
  return {
    userId: `user-${role.toLowerCase()}`,
    grants: [{ role, branchId: null }],
    recentTwoFactor: true,
  };
}

/** [VI] Mọi dữ kiện đều thuận lợi. / [EN] Every fact in favour. */
function allFacts(actor: Actor): PolicyContext {
  return {
    ownerUserId: actor.userId,
    teachesClass: true,
    enrolledInClass: true,
    sharesClass: true,
    isFriend: true,
    ageRestricted: false,
    withinStaffDiscountLimit: true,
    staffInvoicingEnabled: true,
    exportDataset: "tuition",
    screenShareGranted: true,
    withinCallWindow: true,
    assignedToActor: true,
  };
}

describe("section 7 matrix", () => {
  for (const row of MATRIX) {
    describe(`${row.label} → ${row.action}`, () => {
      for (const role of ROLES) {
        const cell = row[role];
        const actor = actorFor(role);
        it(`${role}: ${typeof cell === "string" ? cell : "điều kiện / conditional"}`, () => {
          if (cell === "N" || cell === "-") {
            expect(can(actor, row.action, allFacts(actor)).allowed).toBe(false);
            return;
          }
          if (cell === "Y" || cell === "L") {
            const decision = can(actor, row.action, {});
            expect(decision).toMatchObject({ allowed: true });
            if (cell === "L") expect(decision).toMatchObject({ audit: true });
            return;
          }
          const ctx: PolicyContext =
            cell.need === "own" ? { ownerUserId: actor.userId } : cell.need;
          expect(can(actor, row.action, {})).toEqual({ allowed: false, reason: "condition" });
          const decision = can(actor, row.action, ctx);
          expect(decision).toMatchObject({ allowed: true });
          if (cell.audit === true) expect(decision).toMatchObject({ audit: true });
          if (cell.need === "own") {
            expect(can(actor, row.action, { ownerUserId: "someone-else" }).allowed).toBe(false);
          }
        });
      }
    });
  }

  it("covers every action in RULES and nothing else", () => {
    expect([...new Set(MATRIX.map((r) => r.action))].sort()).toEqual([...ACTIONS].sort());
  });
});

describe("special rows", () => {
  it("Chat 1-1, kết bạn GV ↔ HV dưới 16 tuổi: always denied", () => {
    for (const role of ["TEACHER", "STUDENT"] as const) {
      const actor = actorFor(role);
      const ctx = { ...allFacts(actor), ageRestricted: true };
      expect(can(actor, "friend.request", ctx).allowed).toBe(false);
      expect(can(actor, "chat.direct", ctx).allowed).toBe(false);
    }
  });

  it("Xuất Excel: staff limited to tuition and attendance", () => {
    const staff = actorFor("STAFF");
    expect(can(staff, "export.excel", { exportDataset: "attendance" }).allowed).toBe(true);
    for (const dataset of ["grades", "students", "teachers", "leads", "finance"] as const) {
      expect(can(staff, "export.excel", { exportDataset: dataset }).allowed).toBe(false);
    }
  });

  it("Thu hồi tin của người khác cần lý do", () => {
    expect(can(actorFor("OWNER"), "message.recallAny")).toMatchObject({
      allowed: true,
      audit: true,
      requireReason: true,
    });
  });

  it("Giáo vụ xem hồ sơ GV nhưng không xem lương", () => {
    const staff = actorFor("STAFF");
    expect(can(staff, "teacher.viewProfile").allowed).toBe(true);
    expect(can(staff, "payroll.view", allFacts(staff)).allowed).toBe(false);
  });
});

describe("API enforcement (filled in by each module's task)", () => {
  for (const action of ACTIONS) {
    it.todo(
      `${action}: API chặn đúng theo ma trận / API enforces the matrix — ${RULES[action].enforcedBy}`,
    );
  }
});
