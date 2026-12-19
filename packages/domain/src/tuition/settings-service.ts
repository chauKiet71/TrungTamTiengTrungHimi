/**
 * [VI] Use case Cài đặt học phí (I.1, G2-12), chỉ Chủ TT:
 *      - Xem và lưu cài đặt (chia đợt, mức Giáo vụ tự giảm, % giảm gợi ý, nhắc trước hạn + giờ gửi, phương thức). Ghi
 *        audit `tuitionSettings.updated` với tên các ô đã đổi. Bật chuyển khoản cần có tài khoản nhận tiền.
 *      - Sửa tài khoản ngân hàng nhận tiền: phải vừa nhập mã 2FA (10 phút), ghi audit `bankAccount.updated` (chỉ 4 số
 *        cuối), phát `bankAccount.changed` để báo mọi Chủ TT (G2-13).
 *      Cài đặt mới chỉ áp cho khoản thu tạo sau (khoản cũ đã chốt số đợt, hạn, giá).
 * [EN] Tuition settings use cases (I.1, G2-12), owners only:
 *      - View and save settings (installments, the staff discount limit, suggested discounts, reminder lead time + send
 *        hour, payment methods). Audits `tuitionSettings.updated` with the changed field names. Turning transfers on
 *        needs a receiving account.
 *      - Edit the receiving bank account: needs a 2FA code entered in the last 10 minutes, audits
 *        `bankAccount.updated` (last 4 digits only) and emits `bankAccount.changed` so every owner is alerted (G2-13).
 *      New settings only affect charges created afterwards (existing ones keep their installments, dues and price).
 * @req I.1, I.4, I.5, 7
 * @see ADR-0002, ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { toActor, type SessionView } from "../accounts";
import { emitEvent } from "../kernel/events";
import * as repo from "./repo";
import type { TuitionSettingsData } from "./rules";
import { loadSettings, type TuitionDeps } from "./service";
import {
  accountTail,
  bankByBin,
  changedSettings,
  parseBankAccount,
  parseSettings,
  type BankAccountData,
  type BankIssue,
  type SettingsInput,
  type SettingsIssue,
  type SettingsNumberField,
} from "./settings-rules";

/** [VI] Tài khoản nhận tiền để hiện. / [EN] The receiving account for display. */
export interface BankAccountView extends BankAccountData {
  bankShort: string;
  bankName: string;
  accountTail: string;
  updatedAt: Date;
}

/** [VI] Dữ liệu trang cài đặt. / [EN] Settings page data. */
export interface TuitionSettingsPage {
  settings: TuitionSettingsData;
  bank: BankAccountView | null;
  /** [VI] Phiên vừa nhập mã 2FA (không cần hỏi lại khi sửa tài khoản). / [EN] 2FA entered recently. */
  twoFactorFresh: boolean;
}

const primaryRoleOf = (session: SessionView) => {
  const role = session.user.roles[0];
  if (!role) throw new Error("[tuition] phiên không có vai trò / session without a role");
  return role;
};

const auditActor = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: primaryRoleOf(session),
});

const mayEdit = (deps: TuitionDeps, session: SessionView) =>
  can(toActor(session, deps.now()), "tuitionSettings.update").allowed;

function toBankView(row: NonNullable<Awaited<ReturnType<typeof repo.findBankAccount>>>) {
  const bank = bankByBin(row.bankBin);
  return {
    bankBin: row.bankBin,
    accountNumber: row.accountNumber,
    accountName: row.accountName,
    bankShort: bank?.short ?? row.bankBin,
    bankName: bank?.name ?? "",
    accountTail: accountTail(row.accountNumber),
    updatedAt: row.updatedAt,
  };
}

/**
 * [VI] Dữ liệu trang Cài đặt học phí (chỉ Chủ TT). / [EN] Data for the Tuition settings page (owners only).
 * @req I.1
 */
export async function tuitionSettingsPage(
  deps: TuitionDeps,
  session: SessionView,
): Promise<{ ok: true; page: TuitionSettingsPage } | { ok: false; reason: "forbidden" }> {
  if (!mayEdit(deps, session)) return { ok: false, reason: "forbidden" };
  const [settings, bank] = await Promise.all([
    loadSettings(deps.db),
    repo.findBankAccount(deps.db),
  ]);
  return {
    ok: true,
    page: {
      settings,
      bank: bank ? toBankView(bank) : null,
      twoFactorFresh: toActor(session, deps.now()).recentTwoFactor,
    },
  };
}

/** [VI] Kết quả lưu cài đặt. / [EN] Save outcome. */
export type SaveSettingsResult =
  | { ok: true; changed: number }
  | { ok: false; reason: "forbidden" | "bank_required" }
  | {
      ok: false;
      reason: "invalid";
      errors: Partial<Record<SettingsNumberField | "methods", SettingsIssue>>;
    };

/**
 * [VI] Lưu cài đặt học phí; audit tên các ô đã đổi. Bật chuyển khoản khi chưa có tài khoản nhận tiền thì từ chối.
 * [EN] Saves the tuition settings; audits the changed field names. Turning transfers on without a receiving account is
 *      refused.
 * @req I.1, I.4
 */
export async function updateTuitionSettings(
  deps: TuitionDeps,
  session: SessionView,
  input: SettingsInput,
  ipAddress?: string,
): Promise<SaveSettingsResult> {
  if (!mayEdit(deps, session)) return { ok: false, reason: "forbidden" };
  const parsed = parseSettings(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const next = parsed.value;
  return deps.transact(async (tx) => {
    const before = await loadSettings(tx);
    if (next.onlineEnabled && !before.onlineEnabled && !(await repo.findBankAccount(tx))) {
      return { ok: false as const, reason: "bank_required" as const };
    }
    const fields = changedSettings(before, next);
    if (fields.length === 0) return { ok: true as const, changed: 0 };
    await repo.saveSettings(tx, next, session.user.id);
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "tuitionSettings.updated",
      resource: { type: "TuitionSettings", id: "1" },
      ip: ipAddress,
      metadata: { fields },
    });
    return { ok: true as const, changed: fields.length };
  });
}

/** [VI] Kết quả lưu tài khoản ngân hàng. / [EN] Bank account save outcome. */
export type SaveBankResult =
  | { ok: true; changed: boolean }
  | { ok: false; reason: "forbidden" | "two_factor_required" }
  | { ok: false; reason: "invalid"; errors: Partial<Record<keyof BankAccountData, BankIssue>> };

/**
 * [VI] Sửa tài khoản nhận tiền. Chủ TT phải vừa nhập mã 2FA (10 phút); không thì `two_factor_required` để giao diện
 *      hỏi mã. Đổi thật thì ghi audit và phát `bankAccount.changed`.
 * [EN] Edits the receiving account. The owner must have entered a 2FA code in the last 10 minutes; otherwise
 *      `two_factor_required` so the UI asks for one. A real change audits and emits `bankAccount.changed`.
 * @req I.1, 7
 */
export async function updateBankAccount(
  deps: TuitionDeps,
  session: SessionView,
  input: { bankBin: string; accountNumber: string; accountName: string },
  ipAddress?: string,
): Promise<SaveBankResult> {
  const decision = can(toActor(session, deps.now()), "bankAccount.update");
  if (!decision.allowed) {
    return {
      ok: false,
      reason: decision.reason === "twoFactorRequired" ? "two_factor_required" : "forbidden",
    };
  }
  const parsed = parseBankAccount(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const next = parsed.value;
  const now = deps.now();
  return deps.transact(async (tx) => {
    const before = await repo.findBankAccount(tx);
    if (
      before &&
      before.bankBin === next.bankBin &&
      before.accountNumber === next.accountNumber &&
      before.accountName === next.accountName
    ) {
      return { ok: true as const, changed: false };
    }
    await repo.saveBankAccount(tx, next, session.user.id);
    const tail = accountTail(next.accountNumber);
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "bankAccount.updated",
      resource: { type: "BankAccount", id: "1" },
      ip: ipAddress,
      metadata: {
        bankBin: next.bankBin,
        accountTail: tail,
        previousBankBin: before?.bankBin ?? null,
        previousAccountTail: before ? accountTail(before.accountNumber) : null,
      },
    });
    await emitEvent(tx, {
      type: "bankAccount.changed",
      aggregateId: session.user.id,
      payload: { changedById: session.user.id },
      actor: { kind: "user", id: session.user.id },
      occurredAt: now,
    });
    return { ok: true as const, changed: true };
  });
}

/** [VI] Cách thanh toán đang mở cho HV. / [EN] Payment options open to students. */
export interface PaymentOptions {
  cashEnabled: boolean;
  /** [VI] Chỉ có khi bật chuyển khoản và đã có tài khoản. / [EN] Only when transfers are on and an account exists. */
  bank: BankAccountView | null;
}

/**
 * [VI] Phương thức thanh toán đang mở (G2-15 dùng để hiện VietQR). Hàm nhận deps: bên gọi tự kiểm quyền.
 * [EN] The open payment options (G2-15 uses them to show VietQR). Takes deps: the caller checks permissions.
 * @req I.5
 */
export async function paymentOptions(deps: Pick<TuitionDeps, "db">): Promise<PaymentOptions> {
  const [settings, bank] = await Promise.all([
    loadSettings(deps.db),
    repo.findBankAccount(deps.db),
  ]);
  return {
    cashEnabled: settings.cashEnabled,
    bank: settings.onlineEnabled && bank ? toBankView(bank) : null,
  };
}
