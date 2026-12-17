/**
 * [VI] Dữ liệu vào của module tài khoản, kiểm bằng Zod. Service là ranh giới: app gửi gì cũng được parse lại ở đây.
 * [EN] Inputs of the accounts module, validated with Zod. The service is the boundary: whatever an app sends is
 *      parsed again here.
 * @req 3A
 * @see ADR-0002
 */
import { z } from "zod";

/** [VI] Ô đăng nhập: tên và mật khẩu, có giới hạn độ dài. / [EN] Sign-in form: username and password, length-capped. */
export const SignInInput = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
  ipAddress: z.string().max(45).optional(),
  userAgent: z.string().optional(),
});

/** [VI] Kiểu dữ liệu đăng nhập. / [EN] Sign-in input type. */
export type SignInInput = z.input<typeof SignInInput>;

/**
 * [VI] Form đổi mật khẩu. Luật độ mạnh nằm ở password-policy.ts; ở đây chỉ chặn dữ liệu sai dạng.
 * [EN] Change-password form. Strength rules live in password-policy.ts; this only rejects malformed data.
 */
export const ChangePasswordInput = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(1).max(256),
  ipAddress: z.string().max(45).optional(),
});

/** [VI] Kiểu dữ liệu đổi mật khẩu. / [EN] Change-password input type. */
export type ChangePasswordInput = z.input<typeof ChangePasswordInput>;

/** [VI] Bấm đồng ý điều khoản, kèm phiên bản người dùng đã đọc. / [EN] Terms acceptance with the version that was read. */
export const AcceptTermsInput = z.object({
  termsVersion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ipAddress: z.string().max(45).optional(),
  userAgent: z.string().optional(),
});

/** [VI] Kiểu dữ liệu đồng ý điều khoản. / [EN] Terms acceptance input type. */
export type AcceptTermsInput = z.input<typeof AcceptTermsInput>;

/**
 * [VI] Mã 6 số từ ứng dụng xác thực, dùng khi bật 2FA. Cho phép khoảng trắng giữa các số (người dùng hay gõ "123 456").
 * [EN] A 6-digit authenticator code, used when turning 2FA on. Spaces are allowed ("123 456" is a common way to type it).
 */
export const ConfirmTwoFactorInput = z.object({
  code: z
    .string()
    .max(16)
    .transform((code) => code.replace(/\s/g, ""))
    .pipe(z.string().regex(/^\d{6}$/)),
  ipAddress: z.string().max(45).optional(),
});

/** [VI] Kiểu dữ liệu bật 2FA. / [EN] 2FA confirmation input type. */
export type ConfirmTwoFactorInput = z.input<typeof ConfirmTwoFactorInput>;

/**
 * [VI] Mã khi đăng nhập hoặc xác nhận lại: mã 6 số, hoặc mã dự phòng `xxxx-xxxx-xxxx`.
 * [EN] Code at sign-in or re-verification: a 6-digit code or an `xxxx-xxxx-xxxx` recovery code.
 */
export const VerifyTwoFactorInput = z.object({
  code: z.string().trim().min(1).max(32),
  ipAddress: z.string().max(45).optional(),
});

/** [VI] Kiểu dữ liệu nhập mã 2FA. / [EN] 2FA verification input type. */
export type VerifyTwoFactorInput = z.input<typeof VerifyTwoFactorInput>;
