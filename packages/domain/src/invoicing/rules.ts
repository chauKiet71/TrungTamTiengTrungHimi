/**
 * [VI] Luật hóa đơn điện tử (mục U, G2B-07), hàm thuần không đụng DB:
 *      - Nhà cung cấp: chưa kết nối, môi trường thử nội bộ (chỉ ngoài production, không có giá trị pháp lý), MISA,
 *        Viettel, VNPT (chờ kế toán chốt và tài khoản thử của nhà cung cấp nên chưa chọn được).
 *      - Cài đặt: mã số thuế bên bán bắt buộc khi đã chọn nhà cung cấp; mẫu số; ký hiệu dạng C26TAA (C/K, 2 số năm, 1
 *        chữ loại, 2 chữ); thuế suất (mặc định không chịu thuế); tự phát hành; cho Giáo vụ phát hành.
 *      - Người mua: HV, phụ huynh, hoặc công ty (bắt buộc tên, mã số thuế 10 hoặc 10-3 số, địa chỉ).
 *      - Phát hành: chỉ nháp hoặc lỗi phát hành mới phát hành (lại) được; đang phát hành quá 5 phút coi như treo và được
 *        làm lại (trước đó hỏi nhà cung cấp theo mã tham chiếu để không phát hành trùng). Lỗi quá 24 giờ thì ô tình
 *        trạng đỏ.
 *      - Tệp XML tải về theo cấu trúc dữ liệu hóa đơn (người bán, người mua, dòng hàng, thuế, tổng).
 * [EN] E-invoice rules (section U, G2B-07), pure functions with no DB access:
 *      - Providers: not connected, the built-in sandbox (outside production only, no legal value), MISA, Viettel, VNPT
 *        (awaiting the accountant's choice and a provider test account, so not selectable yet).
 *      - Settings: seller tax code required once a provider is chosen; template code; series like C26TAA (C/K, 2-digit
 *        year, 1 type letter, 2 letters); VAT rate (default not subject to VAT); auto-issue; let staff issue.
 *      - Buyer: the student, a guardian, or a company (name, tax code of 10 or 10-3 digits, and address required).
 *      - Issuing: only drafts or failed invoices can be (re)issued; issuing for over 5 minutes counts as stuck and is
 *        retried (asking the provider by reference first so nothing is issued twice). Failures older than 24 hours turn
 *        the health tile red.
 *      - The downloadable XML follows the invoice data layout (seller, buyer, line, tax, total).
 * @req U, 8.1, 9.1
 */

/** [VI] Nhà cung cấp. / [EN] Providers. */
export const INVOICE_PROVIDERS = ["NONE", "SANDBOX", "MISA", "VIETTEL", "VNPT"] as const;
export type InvoiceProviderId = (typeof INVOICE_PROVIDERS)[number];

/** [VI] Nhãn nhà cung cấp. / [EN] Provider labels. */
export const PROVIDER_LABEL: Readonly<Record<InvoiceProviderId, string>> = {
  NONE: "Chưa kết nối",
  SANDBOX: "Môi trường thử nội bộ",
  MISA: "MISA meInvoice",
  VIETTEL: "Viettel S-Invoice",
  VNPT: "VNPT Invoice",
};

/**
 * [VI] Nhà cung cấp đã có adapter chạy được. MISA/Viettel/VNPT chờ kế toán chốt và tài khoản thử.
 * [EN] Providers with a working adapter. MISA/Viettel/VNPT await the accountant and a test account.
 */
export const READY_PROVIDERS: readonly InvoiceProviderId[] = ["SANDBOX"];

/** [VI] Thuế suất. / [EN] VAT rates. */
export const INVOICE_VAT_RATES = ["KCT", "VAT0", "VAT5", "VAT8", "VAT10"] as const;
export type InvoiceVatRateId = (typeof INVOICE_VAT_RATES)[number];

/** [VI] Nhãn thuế suất. / [EN] VAT rate labels. */
export const VAT_RATE_LABEL: Readonly<Record<InvoiceVatRateId, string>> = {
  KCT: "Không chịu thuế",
  VAT0: "0%",
  VAT5: "5%",
  VAT8: "8%",
  VAT10: "10%",
};

/** [VI] Phần trăm thuế của từng mức. / [EN] Percent of each rate. */
export const VAT_PERCENT: Readonly<Record<InvoiceVatRateId, number>> = {
  KCT: 0,
  VAT0: 0,
  VAT5: 5,
  VAT8: 8,
  VAT10: 10,
};

/** [VI] Trạng thái hóa đơn. / [EN] Invoice statuses. */
export const INVOICE_STATUSES = ["DRAFT", "ISSUING", "ISSUED", "FAILED"] as const;
export type InvoiceStatusId = (typeof INVOICE_STATUSES)[number];

/** [VI] Nhãn trạng thái. / [EN] Status labels. */
export const INVOICE_STATUS_LABEL: Readonly<Record<InvoiceStatusId, string>> = {
  DRAFT: "Nháp",
  ISSUING: "Đang phát hành",
  ISSUED: "Đã phát hành",
  FAILED: "Lỗi phát hành",
};

/** [VI] Loại hóa đơn. / [EN] Invoice kinds. */
export const INVOICE_KINDS = ["ORIGINAL", "ADJUSTMENT"] as const;
export type InvoiceKindId = (typeof INVOICE_KINDS)[number];

/** [VI] Nhãn loại hóa đơn. / [EN] Kind labels. */
export const INVOICE_KIND_LABEL: Readonly<Record<InvoiceKindId, string>> = {
  ORIGINAL: "Hóa đơn",
  ADJUSTMENT: "Hóa đơn điều chỉnh giảm",
};

/** [VI] Người mua. / [EN] Buyer kinds. */
export const BUYER_KINDS = ["STUDENT", "GUARDIAN", "COMPANY"] as const;
export type BuyerKindId = (typeof BUYER_KINDS)[number];

/** [VI] Nhãn người mua. / [EN] Buyer kind labels. */
export const BUYER_KIND_LABEL: Readonly<Record<BuyerKindId, string>> = {
  STUDENT: "Học viên",
  GUARDIAN: "Phụ huynh",
  COMPANY: "Công ty",
};

/** [VI] Mã lỗi phát hành. / [EN] Issue failure codes. */
export const INVOICE_ERRORS = [
  "NOT_CONFIGURED",
  "NETWORK",
  "REJECTED",
  "AUTH",
  "NO_ORIGINAL",
] as const;
export type InvoiceErrorId = (typeof INVOICE_ERRORS)[number];

/** [VI] Lời giải thích lỗi cho Giáo vụ. / [EN] Failure explanations for staff. */
export const INVOICE_ERROR_LABEL: Readonly<Record<InvoiceErrorId, string>> = {
  NOT_CONFIGURED: "Chưa kết nối nhà cung cấp hóa đơn.",
  NETWORK: "Mất kết nối tới nhà cung cấp. Thử phát hành lại.",
  REJECTED: "Nhà cung cấp từ chối hóa đơn. Kiểm tra thông tin người mua rồi phát hành lại.",
  AUTH: "Nhà cung cấp không nhận thông tin đăng nhập. Chủ TT kiểm tra lại cài đặt kết nối.",
  NO_ORIGINAL: "Chưa có hóa đơn gốc đã phát hành để điều chỉnh.",
};

/** [VI] Giới hạn. / [EN] Limits. */
export const INVOICE_LIMITS = {
  companyNameMax: 200,
  addressMax: 300,
  emailMax: 120,
  templateMax: 20,
  usernameMax: 60,
  secretMax: 500,
  /** [VI] Đang phát hành quá chừng này phút thì coi là treo. / [EN] Minutes before "issuing" counts as stuck. */
  stuckMinutes: 5,
  /** [VI] Lỗi phát hành quá chừng này giờ thì ô tình trạng đỏ. / [EN] Hours before a failure turns the tile red. */
  failedRedHours: 24,
  /** [VI] Số hóa đơn tác vụ tự phát hành xử lý mỗi lần. / [EN] Invoices the auto-issue job handles per run. */
  batch: 20,
  pageSize: 30,
} as const;

const TAX_CODE_RE = /^\d{10}(-\d{3})?$/;
const SERIES_RE = /^[CK]\d{2}[TDLMNBGHKX][A-Z]{2}$/;
const TEMPLATE_RE = /^[0-9A-Za-z/]{1,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * [VI] Mã số thuế đúng dạng (10 số, hoặc 10 số - 3 số cho chi nhánh). / [EN] A well-formed Vietnamese tax code.
 * @req U
 */
export function isTaxCode(value: string): boolean {
  return TAX_CODE_RE.test(value);
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** [VI] Lỗi một ô. / [EN] One field issue. */
export type InvoiceFieldIssue = "required" | "invalid" | "too_long" | "not_ready";

/** [VI] Cài đặt đã kiểm. / [EN] Parsed settings. */
export interface InvoiceSettingsData {
  provider: InvoiceProviderId;
  sellerTaxCode: string | null;
  templateCode: string;
  series: string;
  vatRate: InvoiceVatRateId;
  autoIssue: boolean;
  staffMayIssue: boolean;
  /** [VI] Tên đăng nhập API mới (null = giữ nguyên). / [EN] New API username (null = keep). */
  username: string | null;
  /** [VI] Mật khẩu/khóa API mới (null = giữ nguyên). / [EN] New API password/key (null = keep). */
  secret: string | null;
}

/** [VI] Ô nhập cài đặt. / [EN] Settings form fields. */
export type InvoiceSettingsField =
  "provider" | "sellerTaxCode" | "templateCode" | "series" | "vatRate" | "username" | "secret";

/**
 * [VI] Kiểm form cài đặt. Nhà cung cấp chưa có adapter thì báo "not_ready"; thử nội bộ chỉ được khi `allowSandbox`.
 *      Ô tên đăng nhập/khóa API để trống nghĩa là giữ nguyên giá trị cũ.
 * [EN] Validates the settings form. Providers without an adapter report "not_ready"; the sandbox only when
 *      `allowSandbox`. Blank username/key fields keep the stored values.
 * @req U
 */
export function parseInvoiceSettings(
  input: Record<string, unknown>,
  allowSandbox: boolean,
):
  | { ok: true; value: InvoiceSettingsData }
  | { ok: false; errors: Partial<Record<InvoiceSettingsField, InvoiceFieldIssue>> } {
  const errors: Partial<Record<InvoiceSettingsField, InvoiceFieldIssue>> = {};
  const provider = input.provider;
  if (!isOneOf(INVOICE_PROVIDERS, provider)) errors.provider = "invalid";
  else if (provider !== "NONE" && !READY_PROVIDERS.includes(provider))
    errors.provider = "not_ready";
  else if (provider === "SANDBOX" && !allowSandbox) errors.provider = "not_ready";
  const sellerTaxCode = text(input.sellerTaxCode);
  if (sellerTaxCode && !isTaxCode(sellerTaxCode)) errors.sellerTaxCode = "invalid";
  else if (!sellerTaxCode && provider !== "NONE") errors.sellerTaxCode = "required";
  const templateCode = text(input.templateCode);
  if (!templateCode) errors.templateCode = "required";
  else if (!TEMPLATE_RE.test(templateCode)) errors.templateCode = "invalid";
  const series = text(input.series).toUpperCase();
  if (!series) errors.series = "required";
  else if (!SERIES_RE.test(series)) errors.series = "invalid";
  const vatRate = input.vatRate;
  if (!isOneOf(INVOICE_VAT_RATES, vatRate)) errors.vatRate = "invalid";
  const username = text(input.username);
  if (username.length > INVOICE_LIMITS.usernameMax) errors.username = "too_long";
  const secret = typeof input.secret === "string" ? input.secret : "";
  if (secret.length > INVOICE_LIMITS.secretMax) errors.secret = "too_long";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      provider: provider as InvoiceProviderId,
      sellerTaxCode: sellerTaxCode || null,
      templateCode,
      series,
      vatRate: vatRate as InvoiceVatRateId,
      autoIssue: input.autoIssue === true || input.autoIssue === "on",
      staffMayIssue: input.staffMayIssue === true || input.staffMayIssue === "on",
      username: username || null,
      secret: secret.trim() ? secret : null,
    },
  };
}

/** [VI] Thông tin xuất hóa đơn HV chọn. / [EN] The buyer details a student picks. */
export interface BuyerProfile {
  kind: BuyerKindId;
  companyName: string | null;
  taxCode: string | null;
  address: string | null;
  email: string | null;
}

/** [VI] Ô nhập người mua. / [EN] Buyer form fields. */
export type BuyerField = "kind" | "companyName" | "taxCode" | "address" | "email";

/**
 * [VI] Kiểm form người mua: công ty phải có tên, mã số thuế, địa chỉ; email tùy chọn. Không phải công ty thì bỏ các ô
 *      công ty.
 * [EN] Validates the buyer form: a company needs name, tax code and address; email is optional. Non-company kinds
 *      drop the company fields.
 * @req U
 */
export function parseBuyer(
  input: Record<string, unknown>,
):
  | { ok: true; value: BuyerProfile }
  | { ok: false; errors: Partial<Record<BuyerField, InvoiceFieldIssue>> } {
  const errors: Partial<Record<BuyerField, InvoiceFieldIssue>> = {};
  const kind = input.kind;
  if (!isOneOf(BUYER_KINDS, kind)) errors.kind = "invalid";
  const company = kind === "COMPANY";
  const companyName = text(input.companyName);
  const taxCode = text(input.taxCode);
  const address = text(input.address);
  const email = text(input.email).toLowerCase();
  if (company) {
    if (!companyName) errors.companyName = "required";
    else if (companyName.length > INVOICE_LIMITS.companyNameMax) errors.companyName = "too_long";
    if (!taxCode) errors.taxCode = "required";
    else if (!isTaxCode(taxCode)) errors.taxCode = "invalid";
    if (!address) errors.address = "required";
    else if (address.length > INVOICE_LIMITS.addressMax) errors.address = "too_long";
  }
  if (email && (!EMAIL_RE.test(email) || email.length > INVOICE_LIMITS.emailMax)) {
    errors.email = "invalid";
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      kind: kind as BuyerKindId,
      companyName: company ? companyName : null,
      taxCode: company ? taxCode : null,
      address: company ? address : null,
      email: email || null,
    },
  };
}

/** [VI] Người mua chép vào hóa đơn. / [EN] The buyer copied onto an invoice. */
export interface BuyerSnapshot {
  kind: BuyerKindId;
  name: string;
  taxCode: string | null;
  address: string | null;
  email: string | null;
}

/**
 * [VI] Người mua cho một hóa đơn mới: theo lựa chọn của HV; chọn phụ huynh mà chưa có phụ huynh thì ghi tên HV.
 * [EN] The buyer for a new invoice: per the student's choice; a guardian choice without a guardian uses the student.
 * @req U
 */
export function buyerFor(input: {
  profile: BuyerProfile | null;
  studentName: string;
  guardianName: string | null;
}): BuyerSnapshot {
  const { profile, studentName, guardianName } = input;
  const email = profile?.email ?? null;
  if (profile?.kind === "COMPANY" && profile.companyName && profile.taxCode && profile.address) {
    return {
      kind: "COMPANY",
      name: profile.companyName,
      taxCode: profile.taxCode,
      address: profile.address,
      email,
    };
  }
  if (profile?.kind === "GUARDIAN" && guardianName) {
    return { kind: "GUARDIAN", name: guardianName, taxCode: null, address: null, email };
  }
  return { kind: "STUDENT", name: studentName, taxCode: null, address: null, email };
}

/**
 * [VI] Nội dung dòng hàng của hóa đơn gốc: "Học phí lớp X, đợt 1/3" (một đợt thì bỏ phần đợt).
 * [EN] The original invoice line: "Tuition for class X, installment 1/3" (single installments omit the part).
 * @req U
 */
export function paymentDescription(input: {
  className: string;
  seq: number;
  count: number;
}): string {
  const part = input.count > 1 ? `, đợt ${String(input.seq)}/${String(input.count)}` : "";
  return `Học phí lớp ${input.className || "tiếng Trung"}${part}`.slice(0, 300);
}

/**
 * [VI] Nội dung hóa đơn điều chỉnh giảm khi hoàn phí. / [EN] The adjustment line for a refund.
 * @req U
 */
export function refundDescription(): string {
  return "Điều chỉnh giảm học phí do hoàn phí";
}

/** [VI] Lý do không phát hành được ngay. / [EN] Why an invoice cannot be issued now. */
export type IssueBlocker = "not_configured" | "already_issued" | "busy";

/**
 * [VI] Kiểm trước khi phát hành: chưa kết nối nhà cung cấp; đã phát hành; đang phát hành (chưa treo).
 * [EN] Pre-issue check: no provider; already issued; being issued (not stuck yet).
 * @req U
 */
export function issueBlocker(input: {
  status: InvoiceStatusId;
  provider: InvoiceProviderId;
  claimedAt: Date | null;
  now: Date;
}): IssueBlocker | null {
  if (input.status === "ISSUED") return "already_issued";
  if (input.status === "ISSUING" && !isStuck(input.claimedAt, input.now)) return "busy";
  if (input.provider === "NONE" || !READY_PROVIDERS.includes(input.provider)) {
    return "not_configured";
  }
  return null;
}

/**
 * [VI] Đang phát hành quá 5 phút (tiến trình chết giữa chừng). / [EN] Issuing for over 5 minutes (process died).
 * @req U
 */
export function isStuck(claimedAt: Date | null, now: Date): boolean {
  return !claimedAt || now.getTime() - claimedAt.getTime() >= INVOICE_LIMITS.stuckMinutes * 60_000;
}

/**
 * [VI] Lỗi phát hành đã quá 24 giờ (ô tình trạng đỏ). / [EN] Failed for over 24 hours (red health tile).
 * @req U, 9.1
 */
export function failedTooLong(failedSince: Date | null, now: Date): boolean {
  return (
    failedSince !== null &&
    now.getTime() - failedSince.getTime() >= INVOICE_LIMITS.failedRedHours * 3_600_000
  );
}

/**
 * [VI] Mã nội bộ của hóa đơn: HĐ-000123. / [EN] Internal invoice code: HĐ-000123.
 * @req U
 */
export function invoiceCode(number: number): string {
  return `HĐ-${String(number).padStart(6, "0")}`;
}

/**
 * [VI] Tách tiền trước thuế và tiền thuế từ tổng đã gồm thuế (làm tròn đồng). / [EN] Splits a tax-inclusive total.
 * @req U
 */
export function vatSplit(
  totalVnd: number,
  rate: InvoiceVatRateId,
): { netVnd: number; vatVnd: number } {
  const percent = VAT_PERCENT[rate];
  if (percent === 0) return { netVnd: totalVnd, vatVnd: 0 };
  const netVnd = Math.round((totalVnd * 100) / (100 + percent));
  return { netVnd, vatVnd: totalVnd - netVnd };
}

/** [VI] Dữ liệu để in XML. / [EN] Data for the XML file. */
export interface InvoiceXmlData {
  kind: InvoiceKindId;
  code: string;
  provider: InvoiceProviderId;
  templateCode: string;
  series: string;
  providerNumber: string;
  issuedAt: Date;
  seller: { name: string; taxCode: string };
  buyer: BuyerSnapshot;
  description: string;
  amountVnd: number;
  vatRate: InvoiceVatRateId;
  original: { series: string; providerNumber: string; issuedAt: Date } | null;
}

const xmlEscape = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const tag = (name: string, value: string | number | null): string =>
  value === null || value === "" ? "" : `<${name}>${xmlEscape(String(value))}</${name}>`;

/**
 * [VI] Tệp XML của hóa đơn đã phát hành (UTF-8). Bản thử nội bộ có cờ <MoiTruongThu>; không có chữ ký số.
 * [EN] The XML file of an issued invoice (UTF-8). Sandbox copies carry <MoiTruongThu>; there is no digital signature.
 * @req U
 */
export function invoiceXml(data: InvoiceXmlData): string {
  const { netVnd, vatVnd } = vatSplit(data.amountVnd, data.vatRate);
  const day = data.issuedAt.toISOString().slice(0, 10);
  const original = data.original
    ? `<HDonLQuan>${tag("KHHDon", data.original.series)}${tag("SHDon", data.original.providerNumber)}${tag("NLap", data.original.issuedAt.toISOString().slice(0, 10))}</HDonLQuan>`
    : "";
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<HDon>",
    "<DLHDon>",
    "<TTChung>",
    tag("KHMSHDon", data.templateCode),
    tag("KHHDon", data.series),
    tag("SHDon", data.providerNumber),
    tag("NLap", day),
    tag("TCHDon", data.kind === "ADJUSTMENT" ? "2" : null),
    tag("MaNoiBo", data.code),
    tag("MoiTruongThu", data.provider === "SANDBOX" ? "1" : null),
    "</TTChung>",
    original,
    "<NDHDon>",
    `<NBan>${tag("Ten", data.seller.name)}${tag("MST", data.seller.taxCode)}</NBan>`,
    `<NMua>${tag("Ten", data.buyer.name)}${tag("MST", data.buyer.taxCode)}${tag("DChi", data.buyer.address)}${tag("DCTDTu", data.buyer.email)}</NMua>`,
    `<DSHHDVu><HHDVu>${tag("STT", 1)}${tag("THHDVu", data.description)}${tag("SLuong", 1)}${tag("DGia", netVnd)}${tag("ThTien", netVnd)}${tag("TSuat", VAT_RATE_LABEL[data.vatRate])}</HHDVu></DSHHDVu>`,
    `<TToan>${tag("TgTCThue", netVnd)}${tag("TgTThue", vatVnd)}${tag("TgTTTBSo", data.amountVnd)}</TToan>`,
    "</NDHDon>",
    "</DLHDon>",
    "</HDon>",
  ]
    .filter(Boolean)
    .join("\n");
}
