/**
 * [VI] Client API giao dịch của SePay cho tác vụ đối soát (I.5, G2-17), theo tài liệu docs.sepay.vn:
 *      `GET https://my.sepay.vn/userapi/transactions/list?transaction_date_min=…&account_number=…&limit=…` với header
 *      `Authorization: Bearer <SEPAY_API_TOKEN>`, trả `{ status, error, messages, transactions: [...] }`. Hết 20 giây
 *      thì bỏ (lần chạy sau thử lại). Token chỉ lấy từ biến môi trường, không bao giờ ghi log.
 * [EN] SePay transaction API client for the reconciliation job (I.5, G2-17), per docs.sepay.vn: the GET above with
 *      `Authorization: Bearer <SEPAY_API_TOKEN>`, answering `{ status, error, messages, transactions: [...] }`. Gives
 *      up after 20 seconds (the next run retries). The token only comes from the environment and is never logged.
 * @req I.5
 */

/** [VI] Cổng tới API danh sách giao dịch. / [EN] Port to the transaction list API. */
export interface SepayApi {
  /**
   * [VI] Giao dịch từ `fromVn` ("YYYY-MM-DD HH:mm:ss" giờ VN), lọc theo số tài khoản nếu có. Trả từng dòng thô.
   * [EN] Transactions since `fromVn` (Vietnam time), filtered by account when given. Returns the raw rows.
   */
  listTransactions(input: { fromVn: string; accountNumber: string | null }): Promise<unknown[]>;
}

/** [VI] Địa chỉ API chính thức. / [EN] The official API address. */
export const SEPAY_API_URL = "https://my.sepay.vn/userapi/transactions/list";
/** [VI] Số dòng tối đa mỗi lần (SePay cho tối đa 5000). / [EN] Max rows per call (SePay allows 5000). */
export const SEPAY_API_LIMIT = 5000;

/** [VI] Lỗi gọi API SePay (không chứa token). / [EN] A SePay API failure (never carries the token). */
export class SepayApiError extends Error {
  override name = "SepayApiError";
}

/**
 * [VI] Client thật dùng `fetch`; `fetchImpl` cho test thay thế.
 * [EN] The real client over `fetch`; `fetchImpl` lets tests swap it.
 * @req I.5
 */
export function createSepayApi(
  token: string,
  fetchImpl: typeof fetch = fetch,
  baseUrl: string = SEPAY_API_URL,
): SepayApi {
  return {
    async listTransactions({ fromVn, accountNumber }) {
      const url = new URL(baseUrl);
      url.searchParams.set("transaction_date_min", fromVn);
      url.searchParams.set("limit", String(SEPAY_API_LIMIT));
      if (accountNumber) url.searchParams.set("account_number", accountNumber);
      const response = await fetchImpl(url, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new SepayApiError(`SePay API HTTP ${String(response.status)}`);
      const body = (await response.json()) as { transactions?: unknown };
      if (!Array.isArray(body.transactions)) {
        throw new SepayApiError("SePay API: thiếu transactions / missing transactions");
      }
      return body.transactions as unknown[];
    },
  };
}

/**
 * [VI] Client từ biến môi trường `SEPAY_API_TOKEN`; chưa đặt thì null (tác vụ báo "chưa cấu hình").
 * [EN] A client from `SEPAY_API_TOKEN`; null when unset (the job reports "not configured").
 * @req I.5
 */
export function sepayApiFromEnv(): SepayApi | null {
  const token = (process.env.SEPAY_API_TOKEN ?? "").trim();
  return token.length > 0 ? createSepayApi(token) : null;
}
