/**
 * [VI] Adapter nhà cung cấp hóa đơn điện tử (mục U, G2B-07). Mỗi nhà cung cấp làm 2 việc:
 *      - `issue`: phát hành một hóa đơn, gửi kèm `ref` (mã hóa đơn nội bộ) làm khóa chống trùng phía nhà cung cấp.
 *      - `find`: hỏi lại theo `ref` xem hóa đơn đã phát hành chưa. Dùng trước khi phát hành lại sau lỗi mạng hoặc khi
 *        tiến trình chết giữa chừng, để không phát hành trùng.
 *      Hiện có môi trường thử nội bộ (SANDBOX): phát hành ngay, số hóa đơn theo số nội bộ, không gọi ra ngoài, không có
 *      giá trị pháp lý. MISA/Viettel/VNPT thêm vào đây khi kế toán chốt và có tài khoản môi trường thử của họ.
 *      Lỗi trả về chỉ là mã (NETWORK/REJECTED/AUTH), không chép lời nhà cung cấp để không lộ dữ liệu vào log.
 * [EN] E-invoice provider adapters (section U, G2B-07). Each provider does two things:
 *      - `issue`: issues one invoice, sending `ref` (the internal invoice id) as the provider-side dedupe key.
 *      - `find`: asks by `ref` whether the invoice was already issued. Used before re-issuing after a network error or
 *        a crash mid-way, so nothing is issued twice.
 *      Today there is the built-in sandbox (SANDBOX): issues at once, numbers follow the internal number, makes no
 *      outside calls, has no legal value. MISA/Viettel/VNPT join here once the accountant decides and their test
 *      accounts exist. Errors are codes only (NETWORK/REJECTED/AUTH); provider wording is never copied into logs.
 * @req U
 */
import type { BuyerSnapshot, InvoiceKindId, InvoiceProviderId, InvoiceVatRateId } from "./rules";

/** [VI] Thông tin đăng nhập đã giải mã. / [EN] Decrypted credentials. */
export interface ProviderCredentials {
  sellerTaxCode: string;
  username: string | null;
  secret: string | null;
}

/** [VI] Yêu cầu phát hành. / [EN] An issue request. */
export interface IssueRequest {
  /** [VI] Mã hóa đơn nội bộ, khóa chống trùng. / [EN] The internal invoice id, the dedupe key. */
  ref: string;
  /** [VI] Số nội bộ tăng dần. / [EN] The increasing internal number. */
  sequence: number;
  kind: InvoiceKindId;
  templateCode: string;
  series: string;
  vatRate: InvoiceVatRateId;
  issuedAt: Date;
  buyer: BuyerSnapshot;
  description: string;
  amountVnd: number;
  /** [VI] Hóa đơn gốc khi điều chỉnh. / [EN] The original when adjusting. */
  original: { providerRef: string; providerNumber: string; series: string; issuedAt: Date } | null;
}

/** [VI] Kết quả từ nhà cung cấp. / [EN] A provider outcome. */
export type ProviderOutcome =
  | { ok: true; providerRef: string; providerNumber: string; issuedAt: Date }
  | { ok: false; error: "NETWORK" | "REJECTED" | "AUTH" };

/** [VI] Một adapter. / [EN] One adapter. */
export interface InvoiceProviderAdapter {
  id: InvoiceProviderId;
  issue(request: IssueRequest, credentials: ProviderCredentials): Promise<ProviderOutcome>;
  find(
    ref: string,
    credentials: ProviderCredentials,
  ): Promise<Extract<ProviderOutcome, { ok: true }> | null>;
}

/**
 * [VI] Môi trường thử nội bộ: luôn phát hành được, số hóa đơn = số nội bộ 8 chữ số, mã tham chiếu "SANDBOX-<ref>".
 * [EN] The built-in sandbox: always issues, number = the 8-digit internal number, reference "SANDBOX-<ref>".
 * @req U
 */
export function sandboxProvider(): InvoiceProviderAdapter {
  return {
    id: "SANDBOX",
    issue: (request) =>
      Promise.resolve({
        ok: true,
        providerRef: `SANDBOX-${request.ref}`,
        providerNumber: String(request.sequence).padStart(8, "0"),
        issuedAt: request.issuedAt,
      }),
    // [VI] Thử nội bộ không bao giờ mất câu trả lời nên không có gì để tra lại.
    // [EN] The sandbox never loses an answer, so there is nothing to look up.
    find: () => Promise.resolve(null),
  };
}

/** [VI] Bảng adapter theo nhà cung cấp. / [EN] Adapters by provider. */
export type ProviderRegistry = Partial<Record<InvoiceProviderId, InvoiceProviderAdapter>>;

/**
 * [VI] Các adapter đang có. / [EN] The adapters available today.
 * @req U
 */
export function defaultProviders(): ProviderRegistry {
  return { SANDBOX: sandboxProvider() };
}
