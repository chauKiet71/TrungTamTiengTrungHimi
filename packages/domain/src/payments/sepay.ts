/**
 * [VI] Adapter SePay (I.5, G2-16, G2-17), theo tài liệu chính thức docs.sepay.vn (đã đối chiếu 20/12/2026):
 *      - Webhook: POST JSON `{ id, gateway, transactionDate "YYYY-MM-DD HH:mm:ss", accountNumber, subAccount, code,
 *        content, transferType "in"|"out", description, transferAmount, accumulated, referenceCode }`; xác thực API Key
 *        bằng header `Authorization: Apikey <key>`; trả 200 + `{"success": true}` thì SePay coi là đã nhận.
 *      - API đối soát: `GET https://my.sepay.vn/userapi/transactions/list` với `Authorization: Bearer <token>`, mỗi giao
 *        dịch có `id, bank_brand_name, account_number, transaction_date, amount_in, amount_out, transaction_content,
 *        reference_number, code` (số tiền dạng chuỗi).
 *      Hai nguồn đổi về cùng một dạng `IncomingTransfer`. Giờ giao dịch của SePay là giờ Việt Nam. Không đụng DB.
 * [EN] SePay adapter (I.5, G2-16, G2-17), following the official docs at docs.sepay.vn (checked 20/12/2026):
 *      - Webhook: POST JSON with the fields above; API Key auth via `Authorization: Apikey <key>`; replying 200 +
 *        `{"success": true}` tells SePay it was received.
 *      - Reconciliation API: `GET https://my.sepay.vn/userapi/transactions/list` with `Authorization: Bearer <token>`;
 *        amounts come as strings.
 *      Both become one `IncomingTransfer` shape. SePay timestamps are Vietnam time. No DB access.
 * @req I.5
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** [VI] Một giao dịch ngân hàng đã chuẩn hóa. / [EN] One normalized bank transaction. */
export interface IncomingTransfer {
  sepayId: bigint;
  direction: "IN" | "OUT";
  amountVnd: number;
  content: string;
  /** [VI] Mã SePay tự nhận diện (nếu có cấu hình). / [EN] Code SePay detected itself (when configured). */
  code: string | null;
  referenceCode: string | null;
  gateway: string;
  accountNumber: string;
  transactionAt: Date;
  /** [VI] Dữ liệu thô nguyên vẹn để đối soát. / [EN] The untouched raw data for reconciliation. */
  raw: Record<string, unknown>;
}

/** [VI] Giới hạn độ dài khi lưu. / [EN] Storage length limits. */
const LIMITS = { content: 1000, reference: 100, gateway: 100, account: 40 } as const;

const VN_STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

/**
 * [VI] "YYYY-MM-DD HH:mm:ss" giờ Việt Nam → thời điểm; sai dạng thì null.
 * [EN] "YYYY-MM-DD HH:mm:ss" Vietnam time → an instant; null when malformed.
 * @req I.5
 */
export function parseVnStamp(text: string): Date | null {
  const value = text.trim();
  if (!VN_STAMP.test(value)) return null;
  const at = new Date(`${value.replace(" ", "T")}+07:00`);
  return Number.isNaN(at.getTime()) ? null : at;
}

const clip = (text: string | null | undefined, max: number): string =>
  (text ?? "").trim().slice(0, max);
const clipOrNull = (text: string | null | undefined, max: number): string | null => {
  const value = clip(text, max);
  return value.length > 0 ? value : null;
};

const WebhookSchema = z.object({
  id: z.number().int().positive(),
  gateway: z.string(),
  transactionDate: z.string(),
  accountNumber: z.string(),
  code: z.string().nullish(),
  content: z.string().nullish(),
  transferType: z.enum(["in", "out"]),
  transferAmount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  referenceCode: z.string().nullish(),
});

/**
 * [VI] Đọc body webhook SePay; thiếu trường hay sai kiểu thì null (trả 400, không lưu gì).
 * [EN] Reads a SePay webhook body; missing or mistyped fields give null (answer 400, store nothing).
 * @req I.5
 */
export function parseSepayWebhook(body: unknown): IncomingTransfer | null {
  const parsed = WebhookSchema.safeParse(body);
  if (!parsed.success) return null;
  const data = parsed.data;
  const at = parseVnStamp(data.transactionDate);
  if (!at) return null;
  return {
    sepayId: BigInt(data.id),
    direction: data.transferType === "in" ? "IN" : "OUT",
    amountVnd: data.transferAmount,
    content: clip(data.content, LIMITS.content),
    code: clipOrNull(data.code, 40),
    referenceCode: clipOrNull(data.referenceCode, LIMITS.reference),
    gateway: clip(data.gateway, LIMITS.gateway),
    accountNumber: clip(data.accountNumber, LIMITS.account),
    transactionAt: at,
    raw: body as Record<string, unknown>,
  };
}

const Money = z.union([z.string(), z.number()]).transform((value, ctx) => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > Number.MAX_SAFE_INTEGER) {
    ctx.addIssue({ code: "custom", message: "amount" });
    return z.NEVER;
  }
  return Math.round(amount);
});

const ApiSchema = z.object({
  id: z.union([z.string().regex(/^\d+$/), z.number().int().positive()]),
  bank_brand_name: z.string().nullish(),
  account_number: z.string().nullish(),
  transaction_date: z.string(),
  amount_in: Money,
  amount_out: Money,
  transaction_content: z.string().nullish(),
  reference_number: z.string().nullish(),
  code: z.string().nullish(),
});

/**
 * [VI] Đọc một giao dịch từ API danh sách giao dịch của SePay (G2-17); sai dạng thì null.
 * [EN] Reads one transaction from SePay's transaction list API (G2-17); null when malformed.
 * @req I.5
 */
export function parseSepayApiTransaction(row: unknown): IncomingTransfer | null {
  const parsed = ApiSchema.safeParse(row);
  if (!parsed.success) return null;
  const data = parsed.data;
  const at = parseVnStamp(data.transaction_date);
  if (!at) return null;
  const sepayId = BigInt(data.id);
  if (sepayId <= 0n) return null;
  const incoming = data.amount_in > 0;
  return {
    sepayId,
    direction: incoming ? "IN" : "OUT",
    amountVnd: incoming ? data.amount_in : data.amount_out,
    content: clip(data.transaction_content, LIMITS.content),
    code: clipOrNull(data.code, 40),
    referenceCode: clipOrNull(data.reference_number, LIMITS.reference),
    gateway: clip(data.bank_brand_name, LIMITS.gateway),
    accountNumber: clip(data.account_number, LIMITS.account),
    transactionAt: at,
    raw: row as Record<string, unknown>,
  };
}

const digest = (text: string): Buffer => createHash("sha256").update(text, "utf8").digest();

/**
 * [VI] Header `Authorization` có đúng `Apikey <key>` không. So sánh thời gian hằng (băm trước để độ dài bằng nhau);
 *      khóa cấu hình rỗng thì luôn từ chối.
 * [EN] Whether the `Authorization` header is exactly `Apikey <key>`. Constant-time comparison (hashed first so lengths
 *      match); an empty configured key always rejects.
 * @req I.5, 9
 */
export function sepayKeyMatches(header: string | null, configuredKey: string): boolean {
  if (configuredKey.length === 0 || !header) return false;
  const match = /^apikey\s+(.+)$/i.exec(header.trim());
  const given = match?.[1]?.trim() ?? "";
  return timingSafeEqual(digest(given), digest(configuredKey));
}

/**
 * [VI] IP có trong danh sách cho phép không; danh sách rỗng thì không lọc theo IP.
 * [EN] Whether the IP is allowed; an empty list means no IP filtering.
 * @req I.5, 9
 */
export function ipAllowed(ip: string | undefined, allowList: readonly string[]): boolean {
  if (allowList.length === 0) return true;
  return ip !== undefined && allowList.includes(ip);
}

/**
 * [VI] Đọc danh sách IP từ biến môi trường (phân cách bằng dấu phẩy hoặc khoảng trắng).
 * [EN] Reads an IP allow-list from an env value (comma or space separated).
 * @req I.5
 */
export function parseIpList(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * [VI] Thời điểm → "YYYY-MM-DD HH:mm:ss" giờ Việt Nam (tham số `transaction_date_min` của API SePay).
 * [EN] An instant → "YYYY-MM-DD HH:mm:ss" in Vietnam time (the SePay API `transaction_date_min` parameter).
 * @req I.5
 */
export function formatVnStamp(at: Date): string {
  const local = new Date(at.getTime() + 7 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 19).replace("T", " ");
}

/** [VI] Số ngày im lặng của webhook thì cảnh báo. / [EN] Days of webhook silence before alerting. */
export const WEBHOOK_SILENCE_DAYS = 3;
/** [VI] Số ngày lùi lại mỗi lần đối soát. / [EN] Days each reconciliation run looks back. */
export const RECONCILE_LOOKBACK_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * [VI] Webhook có "im lặng" đáng cảnh báo không: đang bật chuyển khoản, còn khoản thu mở, và đã hơn 3 ngày kể từ lần
 *      nhận webhook gần nhất (chưa từng nhận thì tính từ lúc lưu tài khoản ngân hàng, để trung tâm mới không bị báo
 *      ngay).
 * [EN] Whether webhook silence warrants an alert: transfers on, open charges left, and more than 3 days since the last
 *      webhook (never received → counted from when the bank account was saved, so a new centre is not alerted at once).
 * @req I.5, 9.1
 */
export function webhookSilent(input: {
  lastWebhookAt: Date | null;
  bankSavedAt: Date | null;
  openCharges: boolean;
  now: Date;
}): boolean {
  if (!input.openCharges || input.bankSavedAt === null) return false;
  const since = input.lastWebhookAt ?? input.bankSavedAt;
  return input.now.getTime() - since.getTime() > WEBHOOK_SILENCE_DAYS * DAY_MS;
}
