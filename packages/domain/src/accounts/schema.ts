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
