/**
 * [VI] View của phiên đăng nhập trả ra cho app. Không có passwordHash, tokenHash hay trạng thái nội bộ khác.
 * [EN] Sign-in session view handed to apps. No passwordHash, tokenHash or other internal state.
 * @req 3A
 * @see ADR-0002
 */
import type { Actor, Grant } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { RECENT_TWO_FACTOR_SECONDS, requiresTwoFactor } from "./rules";

/**
 * [VI] Bước bắt buộc còn thiếu trước khi dùng app (3A), theo đúng thứ tự phải làm. Đã bật 2FA thì nhập mã trước tiên
 *      (G1-09); tài khoản mới: đổi mật khẩu, đồng ý điều khoản (G1-08), rồi admin bật 2FA.
 * [EN] Mandatory steps still missing before the app can be used (3A), in the order they must be done. With 2FA on, the
 *      code comes first (G1-09); a new account: password change, terms (G1-08), then admins set up 2FA.
 */
export type OnboardingStep =
  "verify_two_factor" | "change_password" | "accept_terms" | "setup_two_factor";

/** [VI] Người đang đăng nhập. / [EN] The signed-in user. */
export interface SessionUserView {
  id: string;
  username: string;
  displayName: string;
  /** [VI] Ảnh đại diện đã duyệt đang dùng (G2-09). / [EN] The approved avatar in use (G2-09). */
  photoId?: string | null;
  /** [VI] Lần đầu đăng nhập phải đổi mật khẩu (G1-08). / [EN] Must change password on first sign-in (G1-08). */
  mustChangePassword: boolean;
  /** [VI] Rỗng thì được vào app. / [EN] Empty means the app may be used. */
  pendingSteps: OnboardingStep[];
  /** [VI] Đã bật 2FA. / [EN] 2FA is enabled. */
  twoFactorEnabled: boolean;
  roles: Role[];
  grants: Grant[];
}

/** [VI] Phiên còn sống. / [EN] A live session. */
export interface SessionView {
  sessionId: string;
  user: SessionUserView;
  idleTimeoutSeconds: number;
  lastSeenAt: Date;
  expiresAt: Date;
  /** [VI] Lần cuối nhập đúng mã 2FA trong phiên. / [EN] Last correct 2FA code in this session. */
  twoFactorVerifiedAt: Date | null;
}

/** [VI] Dữ liệu thô repo trả về cho một phiên. / [EN] Raw session data as the repo returns it. */
export interface SessionRecord {
  id: string;
  idleTimeoutSeconds: number;
  lastSeenAt: Date;
  expiresAt: Date;
  twoFactorVerifiedAt: Date | null;
  user: {
    id: string;
    username: string;
    displayName: string;
    mustChangePassword: boolean;
    /** [VI] Ảnh đang dùng (G2-09). / [EN] Current avatar (G2-09). */
    avatarPhotoId?: string | null;
    roleGrants: { role: Role; branchId: string | null }[];
    /** [VI] Lần đồng ý bản điều khoản hiện hành (0 hoặc 1 dòng). / [EN] Acceptance of the current terms (0 or 1 row). */
    termsAcceptances: { id: string }[];
    /** [VI] Bí mật TOTP nếu có (chỉ mốc xác nhận). / [EN] TOTP secret if any (confirmation time only). */
    totpSecret: { confirmedAt: Date | null } | null;
  };
}

/**
 * [VI] Chiếu bản ghi phiên thành view. Vai trò xếp theo thứ tự cố định để giao diện hiện ổn định.
 * [EN] Projects a session record into a view. Roles are sorted in a fixed order so the UI stays stable.
 * @req 3A
 */
export function toSessionView(record: SessionRecord, lastSeenAt = record.lastSeenAt): SessionView {
  const order: Role[] = ["OWNER", "STAFF", "TEACHER", "STUDENT"];
  const grants = [...record.user.roleGrants].sort(
    (a, b) => order.indexOf(a.role) - order.indexOf(b.role),
  );
  const roles = grants.map((grant) => grant.role);
  const twoFactorEnabled = Boolean(record.user.totpSecret?.confirmedAt);
  const pendingSteps: OnboardingStep[] = [];
  if (twoFactorEnabled && !record.twoFactorVerifiedAt) pendingSteps.push("verify_two_factor");
  if (record.user.mustChangePassword) pendingSteps.push("change_password");
  if (record.user.termsAcceptances.length === 0) pendingSteps.push("accept_terms");
  if (!twoFactorEnabled && requiresTwoFactor(roles)) pendingSteps.push("setup_two_factor");
  return {
    sessionId: record.id,
    user: {
      id: record.user.id,
      username: record.user.username,
      displayName: record.user.displayName,
      photoId: record.user.avatarPhotoId ?? null,
      mustChangePassword: record.user.mustChangePassword,
      pendingSteps,
      twoFactorEnabled,
      roles,
      grants: grants.map((grant) => ({ role: grant.role, branchId: grant.branchId })),
    },
    idleTimeoutSeconds: record.idleTimeoutSeconds,
    lastSeenAt,
    expiresAt: record.expiresAt,
    twoFactorVerifiedAt: record.twoFactorVerifiedAt,
  };
}

/**
 * [VI] Actor cho lớp policy từ phiên: `recentTwoFactor` đúng khi phiên vừa nhập mã 2FA trong 10 phút gần nhất.
 * [EN] The policy actor for a session: `recentTwoFactor` is true when the session entered a 2FA code in the last
 *      10 minutes.
 * @req 3A, 7
 */
export function toActor(session: SessionView, now: Date): Actor {
  const verifiedAt = session.twoFactorVerifiedAt;
  return {
    userId: session.user.id,
    grants: session.user.grants,
    recentTwoFactor:
      verifiedAt !== null &&
      now.getTime() - verifiedAt.getTime() <= RECENT_TWO_FACTOR_SECONDS * 1000,
  };
}
