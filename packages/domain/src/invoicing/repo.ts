/**
 * [VI] Truy cập DB của module invoicing (mục U, G2B-07): InvoiceSettings, InvoiceBuyer, Invoice. Chỉ service và
 *      consumer của module gọi file này. Chống phát hành trùng bằng cập nhật có điều kiện (`claimInvoice`).
 * [EN] DB access of the invoicing module (section U, G2B-07): InvoiceSettings, InvoiceBuyer, Invoice. Only the
 *      module's services and consumers call it. Double issuing is blocked by a conditional update (`claimInvoice`).
 * @req U, 8.1
 */
import type { ModuleDb } from "../kernel/runtime";
import type {
  BuyerKindId,
  BuyerProfile,
  BuyerSnapshot,
  InvoiceErrorId,
  InvoiceKindId,
  InvoiceProviderId,
  InvoiceStatusId,
  InvoiceVatRateId,
} from "./rules";

/** [VI] Phần DB của module. / [EN] The module's DB slice. */
export type InvoicingDb = ModuleDb<"invoicing">;

/** [VI] Dòng cài đặt. / [EN] The settings row. */
export interface SettingsRow {
  provider: InvoiceProviderId;
  sellerTaxCode: string | null;
  templateCode: string;
  series: string;
  vatRate: InvoiceVatRateId;
  autoIssue: boolean;
  staffMayIssue: boolean;
  credentialsBox: string | null;
  credentialsHint: string | null;
  updatedAt: Date;
}

/**
 * [VI] Cài đặt hiện tại (null khi chưa lưu lần nào). / [EN] The current settings (null if never saved).
 * @req U
 */
export function findSettings(db: InvoicingDb): Promise<SettingsRow | null> {
  return db.invoiceSettings.findUnique({
    where: { id: 1 },
    select: {
      provider: true,
      sellerTaxCode: true,
      templateCode: true,
      series: true,
      vatRate: true,
      autoIssue: true,
      staffMayIssue: true,
      credentialsBox: true,
      credentialsHint: true,
      updatedAt: true,
    },
  });
}

/**
 * [VI] Lưu cài đặt (tạo dòng 1 nếu chưa có). / [EN] Saves the settings (creates row 1 if missing).
 * @req U
 */
export async function saveSettings(
  db: InvoicingDb,
  data: Omit<SettingsRow, "updatedAt">,
  userId: string,
): Promise<void> {
  await db.invoiceSettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...data, updatedById: userId },
    update: { ...data, updatedById: userId },
  });
}

/**
 * [VI] Thông tin xuất hóa đơn HV đã chọn. / [EN] The student's chosen buyer details.
 * @req U
 */
export function findBuyer(db: InvoicingDb, studentId: string): Promise<BuyerProfile | null> {
  return db.invoiceBuyer.findUnique({
    where: { studentId },
    select: { kind: true, companyName: true, taxCode: true, address: true, email: true },
  });
}

/**
 * [VI] Lưu thông tin xuất hóa đơn của HV. / [EN] Saves a student's buyer details.
 * @req U
 */
export async function saveBuyer(
  db: InvoicingDb,
  studentId: string,
  profile: BuyerProfile,
): Promise<void> {
  await db.invoiceBuyer.upsert({
    where: { studentId },
    create: { studentId, ...profile },
    update: profile,
  });
}

/** [VI] Dữ liệu một hóa đơn nháp mới. / [EN] Data for a new draft. */
export interface DraftData {
  kind: InvoiceKindId;
  studentId: string;
  paymentId: string | null;
  refundId: string | null;
  originalId: string | null;
  amountVnd: number;
  description: string;
  vatRate: InvoiceVatRateId;
  buyer: BuyerSnapshot;
}

const buyerColumns = (buyer: BuyerSnapshot) => ({
  buyerKind: buyer.kind,
  buyerName: buyer.name,
  buyerTaxCode: buyer.taxCode,
  buyerAddress: buyer.address,
  buyerEmail: buyer.email,
});

/**
 * [VI] Tạo nháp; đã có hóa đơn cho khoản đóng/lần hoàn phí này thì giữ nguyên (khóa duy nhất). Trả id.
 * [EN] Creates a draft; an invoice already made for this payment/refund is kept (unique key). Returns the id.
 * @req U
 */
export async function insertDraft(db: InvoicingDb, data: DraftData): Promise<string> {
  const create = {
    kind: data.kind,
    studentId: data.studentId,
    paymentId: data.paymentId,
    refundId: data.refundId,
    originalId: data.originalId,
    amountVnd: data.amountVnd,
    description: data.description,
    vatRate: data.vatRate,
    ...buyerColumns(data.buyer),
  };
  const row = data.paymentId
    ? await db.invoice.upsert({
        where: { paymentId: data.paymentId },
        create,
        update: {},
        select: { id: true },
      })
    : await db.invoice.upsert({
        where: { refundId: data.refundId ?? "" },
        create,
        update: {},
        select: { id: true },
      });
  return row.id;
}

/**
 * [VI] Hóa đơn gốc đã phát hành gần nhất của HV (để lập hóa đơn điều chỉnh). / [EN] The student's latest issued original.
 * @req U
 */
export function latestIssuedOriginal(db: InvoicingDb, studentId: string) {
  return db.invoice.findFirst({
    where: { studentId, kind: "ORIGINAL", status: "ISSUED" },
    orderBy: { issuedAt: "desc" },
    select: { id: true },
  });
}

const INVOICE_SELECT = {
  id: true,
  number: true,
  kind: true,
  status: true,
  studentId: true,
  paymentId: true,
  refundId: true,
  originalId: true,
  amountVnd: true,
  description: true,
  vatRate: true,
  buyerKind: true,
  buyerName: true,
  buyerTaxCode: true,
  buyerAddress: true,
  buyerEmail: true,
  provider: true,
  templateCode: true,
  series: true,
  providerRef: true,
  providerNumber: true,
  issuedAt: true,
  issuedById: true,
  attempts: true,
  lastError: true,
  failedSince: true,
  claimedAt: true,
  createdAt: true,
  original: {
    select: {
      id: true,
      number: true,
      providerRef: true,
      providerNumber: true,
      series: true,
      issuedAt: true,
    },
  },
} as const;

/** [VI] Một hóa đơn đầy đủ. / [EN] One full invoice. */
export interface InvoiceRow {
  id: string;
  number: number;
  kind: InvoiceKindId;
  status: InvoiceStatusId;
  studentId: string;
  paymentId: string | null;
  refundId: string | null;
  originalId: string | null;
  amountVnd: number;
  description: string;
  vatRate: InvoiceVatRateId;
  buyerKind: BuyerKindId;
  buyerName: string;
  buyerTaxCode: string | null;
  buyerAddress: string | null;
  buyerEmail: string | null;
  provider: InvoiceProviderId | null;
  templateCode: string | null;
  series: string | null;
  providerRef: string | null;
  providerNumber: string | null;
  issuedAt: Date | null;
  issuedById: string | null;
  attempts: number;
  lastError: InvoiceErrorId | null;
  failedSince: Date | null;
  claimedAt: Date | null;
  createdAt: Date;
  original: {
    id: string;
    number: number;
    providerRef: string | null;
    providerNumber: string | null;
    series: string | null;
    issuedAt: Date | null;
  } | null;
}

/**
 * [VI] Một hóa đơn theo id. / [EN] One invoice by id.
 * @req U
 */
export function findInvoice(db: InvoicingDb, id: string): Promise<InvoiceRow | null> {
  return db.invoice.findUnique({ where: { id }, select: INVOICE_SELECT });
}

/**
 * [VI] Nhận việc phát hành: chỉ nháp, lỗi phát hành, hoặc đang phát hành đã treo (nhận trước `stuckBefore`). Trả true
 *      khi nhận được; hai người bấm cùng lúc thì chỉ một người được.
 * [EN] Claims an invoice for issuing: only drafts, failures, or stuck "issuing" rows (claimed before `stuckBefore`).
 *      Returns true when claimed; of two simultaneous clicks only one wins.
 * @req U
 */
export async function claimInvoice(
  db: InvoicingDb,
  id: string,
  now: Date,
  stuckBefore: Date,
): Promise<boolean> {
  const result = await db.invoice.updateMany({
    where: {
      id,
      OR: [
        { status: { in: ["DRAFT", "FAILED"] } },
        { status: "ISSUING", OR: [{ claimedAt: null }, { claimedAt: { lt: stuckBefore } }] },
      ],
    },
    data: { status: "ISSUING", claimedAt: now, attempts: { increment: 1 } },
  });
  return result.count === 1;
}

/**
 * [VI] Ghi đã phát hành (chỉ khi đang phát hành). / [EN] Marks issued (only while issuing).
 * @req U
 */
export async function markIssued(
  db: InvoicingDb,
  id: string,
  data: {
    provider: InvoiceProviderId;
    templateCode: string;
    series: string;
    providerRef: string;
    providerNumber: string;
    issuedAt: Date;
    issuedById: string | null;
    originalId: string | null;
  },
): Promise<boolean> {
  const result = await db.invoice.updateMany({
    where: { id, status: "ISSUING" },
    data: { ...data, status: "ISSUED", lastError: null, failedSince: null, claimedAt: null },
  });
  return result.count === 1;
}

/**
 * [VI] Ghi lỗi phát hành, giữ thời điểm lỗi đầu tiên. / [EN] Marks failed, keeping the first failure time.
 * @req U
 */
export async function markFailed(
  db: InvoicingDb,
  id: string,
  error: InvoiceErrorId,
  failedSince: Date,
  provider: InvoiceProviderId,
): Promise<void> {
  await db.invoice.updateMany({
    where: { id, status: "ISSUING" },
    data: { status: "FAILED", lastError: error, failedSince, claimedAt: null, provider },
  });
}

/**
 * [VI] Sửa người mua của hóa đơn chưa phát hành. / [EN] Edits the buyer of an unissued invoice.
 * @req U
 */
export async function updateDraftBuyer(
  db: InvoicingDb,
  id: string,
  buyer: BuyerSnapshot,
): Promise<boolean> {
  const result = await db.invoice.updateMany({
    where: { id, status: { in: ["DRAFT", "FAILED"] } },
    data: buyerColumns(buyer),
  });
  return result.count === 1;
}

/**
 * [VI] Áp người mua mới cho mọi hóa đơn chưa phát hành của HV. / [EN] Applies a new buyer to a student's unissued invoices.
 * @req U
 */
export async function updateUnissuedBuyers(
  db: InvoicingDb,
  studentId: string,
  buyer: BuyerSnapshot,
): Promise<number> {
  const result = await db.invoice.updateMany({
    where: { studentId, status: { in: ["DRAFT", "FAILED"] } },
    data: buyerColumns(buyer),
  });
  return result.count;
}

const LIST_SELECT = {
  id: true,
  number: true,
  kind: true,
  status: true,
  studentId: true,
  amountVnd: true,
  description: true,
  buyerKind: true,
  buyerName: true,
  providerNumber: true,
  issuedAt: true,
  lastError: true,
  failedSince: true,
  createdAt: true,
} as const;

/**
 * [VI] Danh sách hóa đơn (mới trước), lọc trạng thái, kèm tổng. / [EN] Invoice list (newest first) with a total.
 * @req U
 */
export async function listInvoices(
  db: InvoicingDb,
  filter: { statuses: readonly InvoiceStatusId[]; skip: number; take: number },
) {
  const where = { status: { in: [...filter.statuses] } };
  const [rows, total] = await Promise.all([
    db.invoice.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { number: "desc" }],
      skip: filter.skip,
      take: filter.take,
      select: LIST_SELECT,
    }),
    db.invoice.count({ where }),
  ]);
  return { rows, total };
}

/**
 * [VI] Số hóa đơn theo trạng thái. / [EN] Invoice counts per status.
 * @req U
 */
export async function countByStatus(
  db: InvoicingDb,
): Promise<{ status: InvoiceStatusId; count: number }[]> {
  const rows = await db.invoice.groupBy({ by: ["status"], _count: { _all: true } });
  return rows.map((row) => ({ status: row.status, count: row._count._all }));
}

/**
 * [VI] Hóa đơn đã phát hành của một HV (mới trước). / [EN] A student's issued invoices (newest first).
 * @req U
 */
export function issuedOfStudent(db: InvoicingDb, studentId: string) {
  return db.invoice.findMany({
    where: { studentId, status: "ISSUED" },
    orderBy: { issuedAt: "desc" },
    take: 100,
    select: LIST_SELECT,
  });
}

/**
 * [VI] Số hóa đơn của HV chưa phát hành (để báo "đang chờ"). / [EN] A student's unissued invoice count.
 * @req U
 */
export function countPendingOfStudent(db: InvoicingDb, studentId: string): Promise<number> {
  return db.invoice.count({ where: { studentId, status: { not: "ISSUED" } } });
}

/**
 * [VI] Việc cho tác vụ tự phát hành: nháp cũ nhất và hóa đơn treo. / [EN] Work for the auto-issue job.
 * @req U
 */
export function pendingForAuto(db: InvoicingDb, take: number, stuckBefore: Date) {
  return db.invoice.findMany({
    where: {
      OR: [
        { status: "DRAFT" },
        { status: "ISSUING", OR: [{ claimedAt: null }, { claimedAt: { lt: stuckBefore } }] },
      ],
    },
    orderBy: { createdAt: "asc" },
    take,
    select: { id: true },
  });
}

/**
 * [VI] Hóa đơn lỗi phát hành từ trước `before`, kèm lần lỗi sớm nhất (ô tình trạng). / [EN] Failures older than `before`.
 * @req U, 9.1
 */
export async function failedBefore(
  db: InvoicingDb,
  before: Date,
): Promise<{ count: number; oldest: Date | null }> {
  const result = await db.invoice.aggregate({
    where: { status: "FAILED", failedSince: { lte: before } },
    _count: { _all: true },
    _min: { failedSince: true },
  });
  return { count: result._count._all, oldest: result._min.failedSince };
}
