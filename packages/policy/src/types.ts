/**
 * [VI] Kiểu dữ liệu của lớp phân quyền: người thực hiện (actor), dữ kiện về đối tượng (context) và kết quả.
 *      Policy không đọc DB. Service của module tự tính dữ kiện rồi truyền vào; dữ kiện nào thiếu
 *      thì coi như "không", nên thiếu dữ kiện luôn dẫn tới từ chối (fail closed).
 * [EN] Types of the authorization layer: the actor, facts about the resource (context), and the decision.
 *      Policy never reads the DB. Module services compute the facts and pass them in; a missing fact counts
 *      as "no", so missing facts always lead to a denial (fail closed).
 * @req 2, 7, 9
 */
import type { Role } from "@ttt/shared";

/** [VI] Một vai trò được cấp, kèm cơ sở (null = mọi cơ sở). / [EN] A granted role with its branch (null = all branches). */
export interface Grant {
  role: Role;
  branchId: string | null;
}

/** [VI] Người đang thực hiện thao tác. / [EN] The user performing the operation. */
export interface Actor {
  userId: string;
  grants: readonly Grant[];
  /** [VI] Vừa xác nhận lại 2FA (cho thao tác nhạy cảm). / [EN] Re-verified 2FA recently (for sensitive operations). */
  recentTwoFactor: boolean;
}

/** [VI] Bộ dữ liệu được xuất Excel. / [EN] Dataset exported to Excel. */
export type ExportDataset =
  "tuition" | "attendance" | "grades" | "students" | "teachers" | "leads" | "finance";

/**
 * [VI] Dữ kiện về đối tượng, do service tính. Mọi trường đều tùy chọn; thiếu nghĩa là "không".
 * [EN] Facts about the resource, computed by the service. Every field is optional; missing means "no".
 */
export interface PolicyContext {
  /** [VI] Cơ sở của đối tượng. / [EN] Branch of the resource. */
  branchId?: string;
  /** [VI] Tài khoản sở hữu đối tượng (HV của hồ sơ, GV của bảng lương, người gửi tin). / [EN] User who owns the resource. */
  ownerUserId?: string;
  /** [VI] Actor là GV đang dạy lớp liên quan. / [EN] Actor teaches the class involved. */
  teachesClass?: boolean;
  /** [VI] Actor là HV đang học lớp liên quan. / [EN] Actor is enrolled in the class involved. */
  enrolledInClass?: boolean;
  /** [VI] Actor và người kia đang chung ít nhất một lớp. / [EN] Actor and the other person share a class. */
  sharesClass?: boolean;
  /** [VI] Hai người đã là bạn bè. / [EN] The two users are friends. */
  isFriend?: boolean;
  /** [VI] Cặp GV ↔ HV dưới ngưỡng tuổi (mặc định 16): cấm kết bạn và chat 1-1. / [EN] Teacher ↔ minor pair below the age threshold. */
  ageRestricted?: boolean;
  /** [VI] Mức giảm nằm trong giới hạn Chủ TT cho Giáo vụ. / [EN] Discount is within the staff limit set by the owner. */
  withinStaffDiscountLimit?: boolean;
  /** [VI] Chủ TT đã cho Giáo vụ phát hành hóa đơn. / [EN] The owner allows staff to issue invoices. */
  staffInvoicingEnabled?: boolean;
  /** [VI] Bộ dữ liệu xuất Excel. / [EN] Dataset being exported. */
  exportDataset?: ExportDataset;
  /** [VI] GV đã cho HV chia sẻ màn hình. / [EN] The teacher granted screen sharing to the student. */
  screenShareGranted?: boolean;
  /** [VI] Đang trong khung giờ buổi học ±15 phút. / [EN] Within the lesson window ±15 minutes. */
  withinCallWindow?: boolean;
  /** [VI] Đối tượng do chính Giáo vụ này phụ trách (lead, báo cáo). / [EN] Resource is assigned to this staff member. */
  assignedToActor?: boolean;
}

/** [VI] Lý do từ chối, để giao diện biết nên làm gì tiếp. / [EN] Denial reason, so the UI knows what to do next. */
export type DenyReason =
  /** [VI] Không vai trò nào có quyền này. / [EN] No granted role has this permission. */
  | "notPermitted"
  /** [VI] Có vai trò nhưng điều kiện chưa đạt (không phải của mình, không phải lớp mình…). / [EN] Role allowed but a condition failed. */
  | "condition"
  /** [VI] Đối tượng thuộc cơ sở khác. / [EN] Resource belongs to another branch. */
  | "branch"
  /** [VI] Cần xác nhận lại 2FA rồi thử lại. / [EN] Re-verify 2FA and retry. */
  | "twoFactorRequired";

/** [VI] Kết quả kiểm quyền. / [EN] Authorization decision. */
export type Decision =
  | {
      allowed: true;
      /** [VI] Phải ghi audit log cùng transaction. / [EN] Must write an audit entry in the same transaction. */
      audit: boolean;
      /** [VI] Phải có lý do do người dùng nhập. / [EN] A user-entered reason is required. */
      requireReason: boolean;
      /** [VI] Vai trò đã cho phép. / [EN] The role that granted access. */
      via: Role;
    }
  | { allowed: false; reason: DenyReason };
