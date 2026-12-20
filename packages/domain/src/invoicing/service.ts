/**
 * [VI] Nghiệp vụ hóa đơn điện tử (mục U, G2B-07):
 *      - Cài đặt kết nối: chỉ Chủ TT, phải vừa nhập mã 2FA, ghi audit (không ghi thông tin đăng nhập). Thông tin đăng
 *        nhập nhà cung cấp mã hóa AES-256-GCM; ô để trống thì giữ giá trị cũ.
 *      - Phát hành: Chủ TT luôn được; Giáo vụ khi Chủ TT bật "Cho Giáo vụ phát hành" (`invoice.issue`). Nhận việc bằng
 *        cập nhật có điều kiện nên hai lần bấm cùng lúc chỉ phát hành một lần; phát hành lại sau lỗi thì hỏi nhà cung
 *        cấp theo mã tham chiếu trước. Lỗi thì "Lỗi phát hành", giữ thời điểm lỗi đầu tiên cho ô tình trạng.
 *      - Tác vụ tự phát hành (khi Chủ TT bật) xử lý nháp và hóa đơn treo; lỗi thì báo Chủ TT và Giáo vụ.
 *      - Xem: Chủ TT, Giáo vụ xem mọi hóa đơn; HV chỉ xem và tải hóa đơn đã phát hành của mình (`invoice.view`).
 *      - Người mua: HV chọn HV/phụ huynh/công ty cho các khoản đóng sau (áp luôn cho hóa đơn của mình chưa phát hành);
 *        người được phát hành sửa được người mua của hóa đơn chưa phát hành.
 * [EN] E-invoice operations (section U, G2B-07):
 *      - Connection settings: owner only, with a fresh 2FA code, audited (credentials never logged). Provider
 *        credentials are AES-256-GCM encrypted; blank fields keep the stored values.
 *      - Issuing: owners always; staff when the owner enables "let staff issue" (`invoice.issue`). Claimed with a
 *        conditional update so two simultaneous clicks issue once; re-issuing after a failure asks the provider by
 *        reference first. Failures become "failed", keeping the first failure time for the health tile.
 *      - The auto-issue job (when enabled) handles drafts and stuck invoices; failures notify owners and staff.
 *      - Viewing: owners and staff see every invoice; students only view and download their own issued ones.
 *      - Buyer: students pick student/guardian/company for future payments (also applied to their unissued invoices);
 *        whoever may issue can edit the buyer of an unissued invoice.
 * @req U, 3A, 3M, 7, 9.1
 */
import { recordAudit } from "@ttt/audit";
import { openSecret, sealSecret } from "@ttt/crypto";
import { can } from "@ttt/policy";
import { accountsWithRole, toActor, type SessionView } from "../accounts";
import type { DbClient, Transact, TxClient } from "../kernel/runtime";
import { notify } from "../notifications";
import { firstGuardianName, studentBriefs, studentIdOfUser } from "../students";
import type { ProviderCredentials, ProviderOutcome, ProviderRegistry } from "./provider";
import * as repo from "./repo";
import {
  buyerFor,
  failedTooLong,
  INVOICE_LIMITS,
  INVOICE_STATUSES,
  invoiceCode,
  invoiceXml,
  issueBlocker,
  parseBuyer,
  parseInvoiceSettings,
  READY_PROVIDERS,
  type BuyerField,
  type BuyerProfile,
  type InvoiceErrorId,
  type InvoiceFieldIssue,
  type InvoiceKindId,
  type InvoiceProviderId,
  type InvoiceSettingsField,
  type InvoiceStatusId,
  type InvoiceVatRateId,
  type IssueBlocker,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface InvoicingDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
  /** [VI] Khóa mã hóa thông tin đăng nhập nhà cung cấp. / [EN] Key encrypting provider credentials. */
  secretKey: Buffer;
  /** [VI] Cho chọn môi trường thử nội bộ (ngoài production). / [EN] Sandbox allowed (outside production). */
  allowSandbox: boolean;
  providers: ProviderRegistry;
  /** [VI] Tên đơn vị bán in trên hóa đơn. / [EN] Seller name printed on invoices. */
  sellerName: string;
}

const CREDENTIALS_AAD = "invoice-settings:credentials";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SYSTEM_JOB = "invoicing.autoIssue";

const auditActor = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] ?? "STAFF",
});

const stuckBefore = (now: Date) => new Date(now.getTime() - INVOICE_LIMITS.stuckMinutes * 60_000);

const providerOf = (settings: repo.SettingsRow | null): InvoiceProviderId =>
  settings?.provider ?? "NONE";

const mayIssue = (session: SessionView, now: Date, settings: repo.SettingsRow | null) =>
  can(toActor(session, now), "invoice.issue", {
    staffInvoicingEnabled: settings?.staffMayIssue === true,
  }).allowed;

const isAdmin = (session: SessionView, now: Date) =>
  can(toActor(session, now), "invoice.view").allowed;

const openCredentials = (
  deps: Pick<InvoicingDeps, "secretKey">,
  box: string | null,
): { username: string | null; secret: string | null } => {
  if (!box) return { username: null, secret: null };
  const parsed = JSON.parse(openSecret(box, deps.secretKey, CREDENTIALS_AAD)) as {
    username?: string | null;
    secret?: string | null;
  };
  return { username: parsed.username ?? null, secret: parsed.secret ?? null };
};

/** [VI] Cài đặt để hiện (không có thông tin đăng nhập). / [EN] Settings for display (no credentials). */
export interface InvoiceSettingsView {
  provider: InvoiceProviderId;
  sellerTaxCode: string | null;
  templateCode: string;
  series: string;
  vatRate: InvoiceVatRateId;
  autoIssue: boolean;
  staffMayIssue: boolean;
  /** [VI] Đã lưu thông tin đăng nhập. / [EN] Credentials are stored. */
  hasCredentials: boolean;
  /** [VI] Tên đăng nhập đã lưu (không phải mật khẩu). / [EN] The stored username (not the password). */
  credentialsHint: string | null;
  allowSandbox: boolean;
  /** [VI] Cần nhập mã 2FA trước khi lưu. / [EN] A 2FA code is needed before saving. */
  needsTwoFactor: boolean;
  updatedAt: Date | null;
}

/**
 * [VI] Trang cài đặt hóa đơn điện tử; null nếu không phải Chủ TT.
 * [EN] The e-invoice settings page; null unless the viewer is the owner.
 * @req U, 3A
 */
export async function invoiceSettingsView(
  deps: InvoicingDeps,
  session: SessionView,
): Promise<InvoiceSettingsView | null> {
  const decision = can(toActor(session, deps.now()), "invoiceSettings.update");
  if (!decision.allowed && decision.reason !== "twoFactorRequired") return null;
  const row = await repo.findSettings(deps.db);
  return {
    provider: providerOf(row),
    sellerTaxCode: row?.sellerTaxCode ?? null,
    templateCode: row?.templateCode ?? "1",
    series: row?.series ?? "C26TAA",
    vatRate: row?.vatRate ?? "KCT",
    autoIssue: row?.autoIssue ?? false,
    staffMayIssue: row?.staffMayIssue ?? false,
    hasCredentials: Boolean(row?.credentialsBox),
    credentialsHint: row?.credentialsHint ?? null,
    allowSandbox: deps.allowSandbox,
    needsTwoFactor: !decision.allowed,
    updatedAt: row?.updatedAt ?? null,
  };
}

/** [VI] Kết quả lưu cài đặt. / [EN] Settings save result. */
export type SaveInvoiceSettingsResult =
  | { ok: true }
  | {
      ok: false;
      reason: "forbidden" | "two_factor_required" | "invalid";
      errors?: Partial<Record<InvoiceSettingsField, InvoiceFieldIssue>>;
    };

/**
 * [VI] Lưu cài đặt hóa đơn điện tử: Chủ TT vừa nhập mã 2FA; ghi audit "invoiceSettings.updated" với nhà cung cấp, thuế
 *      suất, hai công tắc và cờ "đổi thông tin đăng nhập" (không ghi giá trị).
 * [EN] Saves the e-invoice settings: owner with a fresh 2FA code; audits "invoiceSettings.updated" with the provider,
 *      VAT rate, both switches and a "credentials changed" flag (never the values).
 * @req U, 3A, 3M
 */
export async function saveInvoiceSettings(
  deps: InvoicingDeps,
  session: SessionView,
  input: Record<string, unknown>,
  ipAddress?: string,
): Promise<SaveInvoiceSettingsResult> {
  const decision = can(toActor(session, deps.now()), "invoiceSettings.update");
  if (!decision.allowed) {
    return {
      ok: false,
      reason: decision.reason === "twoFactorRequired" ? "two_factor_required" : "forbidden",
    };
  }
  const parsed = parseInvoiceSettings(input, deps.allowSandbox);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const next = parsed.value;
  await deps.transact(async (tx) => {
    const before = await repo.findSettings(tx);
    const credentialsChanged = next.username !== null || next.secret !== null;
    let credentialsBox = before?.credentialsBox ?? null;
    let credentialsHint = before?.credentialsHint ?? null;
    if (credentialsChanged) {
      const old = openCredentials(deps, credentialsBox);
      const merged = {
        username: next.username ?? old.username,
        secret: next.secret ?? old.secret,
      };
      credentialsBox = sealSecret(JSON.stringify(merged), deps.secretKey, CREDENTIALS_AAD);
      credentialsHint = merged.username;
    }
    await repo.saveSettings(
      tx,
      {
        provider: next.provider,
        sellerTaxCode: next.sellerTaxCode,
        templateCode: next.templateCode,
        series: next.series,
        vatRate: next.vatRate,
        autoIssue: next.autoIssue,
        staffMayIssue: next.staffMayIssue,
        credentialsBox,
        credentialsHint,
      },
      session.user.id,
    );
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "invoiceSettings.updated",
      resource: { type: "InvoiceSettings", id: "1" },
      ip: ipAddress,
      metadata: {
        provider: next.provider,
        previousProvider: before?.provider ?? null,
        vatRate: next.vatRate,
        autoIssue: next.autoIssue,
        staffMayIssue: next.staffMayIssue,
        credentialsChanged,
      },
    });
  });
  return { ok: true };
}

/** [VI] Kết quả một lần phát hành. / [EN] The outcome of one issue attempt. */
export type IssueOutcome =
  | { status: "issued"; providerNumber: string }
  | { status: "failed"; error: InvoiceErrorId }
  | { status: "busy" };

/**
 * [VI] Một lần phát hành: nhận việc, (nếu đã thử trước đó) hỏi nhà cung cấp theo mã tham chiếu, rồi phát hành; ghi
 *      kết quả và audit trong một transaction. `actor` null = tác vụ tự phát hành.
 * [EN] One issue attempt: claim, ask the provider by reference (if tried before), then issue; records the outcome and
 *      the audit in one transaction. `actor` null = the auto-issue job.
 */
async function attemptIssue(
  deps: InvoicingDeps,
  invoiceId: string,
  actor: SessionView | null,
): Promise<IssueOutcome> {
  const now = deps.now();
  if (!(await repo.claimInvoice(deps.db, invoiceId, now, stuckBefore(now)))) {
    return { status: "busy" };
  }
  const [row, settings] = await Promise.all([
    repo.findInvoice(deps.db, invoiceId),
    repo.findSettings(deps.db),
  ]);
  if (!row) return { status: "busy" };
  const provider = providerOf(settings);
  const adapter = deps.providers[provider];

  let outcome: ProviderOutcome | { ok: false; error: InvoiceErrorId };
  let originalId = row.originalId;
  if (!settings || !adapter || !READY_PROVIDERS.includes(provider) || !settings.sellerTaxCode) {
    outcome = { ok: false, error: "NOT_CONFIGURED" };
  } else {
    let original = row.original?.providerNumber ? row.original : null;
    if (row.kind === "ADJUSTMENT" && !original) {
      const latest = await repo.latestIssuedOriginal(deps.db, row.studentId);
      const found = latest ? await repo.findInvoice(deps.db, latest.id) : null;
      original = found
        ? {
            id: found.id,
            number: found.number,
            providerRef: found.providerRef,
            providerNumber: found.providerNumber,
            series: found.series,
            issuedAt: found.issuedAt,
          }
        : null;
      originalId = original?.id ?? null;
    }
    if (row.kind === "ADJUSTMENT" && !original?.providerRef) {
      outcome = { ok: false, error: "NO_ORIGINAL" };
    } else {
      const credentials: ProviderCredentials = {
        sellerTaxCode: settings.sellerTaxCode,
        ...openCredentials(deps, settings.credentialsBox),
      };
      try {
        // [VI] Đã thử trước đó: hỏi lại trước để không phát hành trùng. / [EN] Tried before: look up first, never twice.
        const found = row.attempts > 1 ? await adapter.find(row.id, credentials) : null;
        outcome =
          found ??
          (await adapter.issue(
            {
              ref: row.id,
              sequence: row.number,
              kind: row.kind,
              templateCode: settings.templateCode,
              series: settings.series,
              vatRate: row.vatRate,
              issuedAt: now,
              buyer: {
                kind: row.buyerKind,
                name: row.buyerName,
                taxCode: row.buyerTaxCode,
                address: row.buyerAddress,
                email: row.buyerEmail,
              },
              description: row.description,
              amountVnd: row.amountVnd,
              original:
                original?.providerRef && original.providerNumber && original.issuedAt
                  ? {
                      providerRef: original.providerRef,
                      providerNumber: original.providerNumber,
                      series: original.series ?? settings.series,
                      issuedAt: original.issuedAt,
                    }
                  : null,
            },
            credentials,
          ));
      } catch {
        outcome = { ok: false, error: "NETWORK" };
      }
    }
  }

  const audit = actor ? auditActor(actor) : ({ kind: "system", job: SYSTEM_JOB } as const);
  return deps.transact(async (tx) => {
    if (outcome.ok) {
      await repo.markIssued(tx, row.id, {
        provider,
        templateCode: settings?.templateCode ?? "",
        series: settings?.series ?? "",
        providerRef: outcome.providerRef,
        providerNumber: outcome.providerNumber,
        issuedAt: outcome.issuedAt,
        issuedById: actor?.user.id ?? null,
        originalId,
      });
      await recordAudit(tx, {
        actor: audit,
        action: "invoice.issued",
        resource: { type: "Invoice", id: row.id },
        metadata: { kind: row.kind, provider, attempt: row.attempts },
      });
      return { status: "issued" as const, providerNumber: outcome.providerNumber };
    }
    await repo.markFailed(tx, row.id, outcome.error, row.failedSince ?? now, provider);
    await recordAudit(tx, {
      actor: audit,
      action: "invoice.issueFailed",
      resource: { type: "Invoice", id: row.id },
      metadata: { kind: row.kind, provider, error: outcome.error, attempt: row.attempts },
    });
    return { status: "failed" as const, error: outcome.error };
  });
}

/** [VI] Kết quả bấm phát hành. / [EN] Result of an issue click. */
export type IssueInvoiceResult =
  | { ok: true; providerNumber: string }
  | { ok: false; reason: "forbidden" | "not_found" | IssueBlocker }
  | { ok: false; reason: "failed"; error: InvoiceErrorId };

/**
 * [VI] Chủ TT hoặc Giáo vụ (khi được cho phép) bấm phát hành / phát hành lại một hóa đơn.
 * [EN] The owner, or staff when allowed, issues / re-issues one invoice.
 * @req U, 7
 */
export async function issueInvoice(
  deps: InvoicingDeps,
  session: SessionView,
  invoiceId: string,
): Promise<IssueInvoiceResult> {
  const now = deps.now();
  const settings = await repo.findSettings(deps.db);
  if (!mayIssue(session, now, settings)) return { ok: false, reason: "forbidden" };
  const row = UUID_RE.test(invoiceId) ? await repo.findInvoice(deps.db, invoiceId) : null;
  if (!row) return { ok: false, reason: "not_found" };
  const blocker = issueBlocker({
    status: row.status,
    provider: providerOf(settings),
    claimedAt: row.claimedAt,
    now,
  });
  if (blocker) return { ok: false, reason: blocker };
  const outcome = await attemptIssue(deps, row.id, session);
  if (outcome.status === "issued") return { ok: true, providerNumber: outcome.providerNumber };
  if (outcome.status === "busy") return { ok: false, reason: "busy" };
  return { ok: false, reason: "failed", error: outcome.error };
}

/** [VI] Kết quả tác vụ tự phát hành. / [EN] Auto-issue job result. */
export interface AutoIssueResult {
  checked: number;
  issued: number;
  failed: number;
  /** [VI] Tác vụ không làm gì vì Chủ TT chưa bật tự phát hành. / [EN] Skipped: auto-issue is off. */
  skipped: boolean;
}

/**
 * [VI] Tác vụ worker mỗi phút: khi Chủ TT bật tự phát hành và đã kết nối nhà cung cấp, phát hành tối đa 20 nháp cũ nhất
 *      và hóa đơn treo. Lỗi thì báo Chủ TT và Giáo vụ (chỉ mã hóa đơn, không tên người).
 * [EN] Worker job every minute: with auto-issue on and a provider connected, issues up to 20 oldest drafts and stuck
 *      invoices. Failures notify owners and staff (invoice code only, no names).
 * @req U, 9.1
 */
export async function issuePendingInvoices(deps: InvoicingDeps): Promise<AutoIssueResult> {
  const settings = await repo.findSettings(deps.db);
  const provider = providerOf(settings);
  if (!settings?.autoIssue || !READY_PROVIDERS.includes(provider)) {
    return { checked: 0, issued: 0, failed: 0, skipped: true };
  }
  const now = deps.now();
  const work = await repo.pendingForAuto(deps.db, INVOICE_LIMITS.batch, stuckBefore(now));
  let issued = 0;
  const failedIds: string[] = [];
  for (const item of work) {
    const outcome = await attemptIssue(deps, item.id, null);
    if (outcome.status === "issued") issued += 1;
    else if (outcome.status === "failed") failedIds.push(item.id);
  }
  if (failedIds.length > 0) {
    const [owners, staff] = await Promise.all([
      accountsWithRole(deps.db, "OWNER", []),
      accountsWithRole(deps.db, "STAFF", []),
    ]);
    const rows = await Promise.all(failedIds.map((id) => repo.findInvoice(deps.db, id)));
    const codes = rows.flatMap((row) => (row ? [invoiceCode(row.number)] : []));
    await notify(deps.db, {
      userIds: [...owners, ...staff].map((account) => account.id),
      kind: "GENERAL",
      title: "Có hóa đơn điện tử lỗi phát hành",
      body: `${codes.slice(0, 5).join(", ")}${codes.length > 5 ? "…" : ""}. Mở trang Hóa đơn để xem lý do và phát hành lại.`,
      href: "/quan-tri/hoa-don?trang-thai=loi",
      dedupeKey: `invoice-failed:${failedIds.join(",").slice(0, 180)}`,
    });
  }
  return { checked: work.length, issued, failed: failedIds.length, skipped: false };
}

/** [VI] Một dòng danh sách hóa đơn. / [EN] One invoice list row. */
export interface InvoiceListRow {
  id: string;
  code: string;
  kind: InvoiceKindId;
  status: InvoiceStatusId;
  studentId: string;
  studentName: string;
  studentCode: string;
  amountVnd: number;
  description: string;
  buyerName: string;
  providerNumber: string | null;
  issuedAt: Date | null;
  lastError: InvoiceErrorId | null;
  failedSince: Date | null;
  createdAt: Date;
  /** [VI] Lỗi đã quá 24 giờ. / [EN] Failed for over 24 hours. */
  overdue: boolean;
}

/** [VI] Trang danh sách hóa đơn. / [EN] The invoice list page. */
export interface InvoiceListView {
  rows: InvoiceListRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<InvoiceStatusId, number>;
  canIssue: boolean;
  provider: InvoiceProviderId;
  providerReady: boolean;
  autoIssue: boolean;
  isOwner: boolean;
}

const nameMap = async (db: DbClient | TxClient, ids: readonly string[]) => studentBriefs(db, ids);

/**
 * [VI] Danh sách hóa đơn cho Chủ TT/Giáo vụ (30 mỗi trang), lọc trạng thái. Null với người khác.
 * [EN] The invoice list for owners/staff (30 per page), filtered by status. Null for anyone else.
 * @req U, 7
 */
export async function invoiceList(
  deps: InvoicingDeps,
  session: SessionView,
  filter: { status?: InvoiceStatusId; page: number },
): Promise<InvoiceListView | null> {
  const now = deps.now();
  if (!isAdmin(session, now)) return null;
  const pageSize = INVOICE_LIMITS.pageSize;
  const page = Math.max(1, filter.page);
  const statuses: readonly InvoiceStatusId[] = filter.status
    ? filter.status === "DRAFT"
      ? ["DRAFT", "ISSUING"]
      : [filter.status]
    : INVOICE_STATUSES;
  const [settings, list, grouped] = await Promise.all([
    repo.findSettings(deps.db),
    repo.listInvoices(deps.db, { statuses, skip: (page - 1) * pageSize, take: pageSize }),
    repo.countByStatus(deps.db),
  ]);
  const names = await nameMap(
    deps.db,
    list.rows.map((row) => row.studentId),
  );
  const counts = Object.fromEntries(INVOICE_STATUSES.map((id) => [id, 0])) as Record<
    InvoiceStatusId,
    number
  >;
  for (const item of grouped) counts[item.status] = item.count;
  const provider = providerOf(settings);
  return {
    rows: list.rows.map((row) => ({
      ...row,
      code: invoiceCode(row.number),
      studentName: names.get(row.studentId)?.fullName ?? "HV đã ẩn danh",
      studentCode: names.get(row.studentId)?.code ?? "",
      overdue: row.status === "FAILED" && failedTooLong(row.failedSince, now),
    })),
    total: list.total,
    page,
    pageSize,
    counts,
    canIssue: mayIssue(session, now, settings),
    provider,
    providerReady: READY_PROVIDERS.includes(provider) && Boolean(settings?.sellerTaxCode),
    autoIssue: settings?.autoIssue ?? false,
    isOwner: session.user.roles.includes("OWNER"),
  };
}

/** [VI] Chi tiết một hóa đơn. / [EN] One invoice in detail. */
export interface InvoiceDetailView {
  id: string;
  code: string;
  kind: InvoiceKindId;
  status: InvoiceStatusId;
  studentId: string;
  studentName: string;
  studentCode: string;
  amountVnd: number;
  description: string;
  vatRate: InvoiceVatRateId;
  buyer: {
    kind: BuyerProfile["kind"];
    name: string;
    taxCode: string | null;
    address: string | null;
    email: string | null;
  };
  provider: InvoiceProviderId | null;
  templateCode: string | null;
  series: string | null;
  providerNumber: string | null;
  issuedAt: Date | null;
  lastError: InvoiceErrorId | null;
  failedSince: Date | null;
  attempts: number;
  createdAt: Date;
  original: { id: string; code: string; providerNumber: string | null } | null;
  seller: { name: string; taxCode: string | null };
  /** [VI] Người xem là Chủ TT/Giáo vụ. / [EN] The viewer is owner/staff. */
  admin: boolean;
  canIssue: boolean;
  blocker: IssueBlocker | null;
  overdue: boolean;
}

/**
 * [VI] Chi tiết hóa đơn: Chủ TT/Giáo vụ xem mọi hóa đơn; HV chỉ hóa đơn đã phát hành của mình. Null nếu không được.
 * [EN] Invoice detail: owners/staff see every invoice; students only their own issued ones. Null otherwise.
 * @req U, 7
 */
export async function invoiceDetail(
  deps: InvoicingDeps,
  session: SessionView,
  invoiceId: string,
): Promise<InvoiceDetailView | null> {
  if (!UUID_RE.test(invoiceId)) return null;
  const now = deps.now();
  const row = await repo.findInvoice(deps.db, invoiceId);
  if (!row) return null;
  const brief = (await nameMap(deps.db, [row.studentId])).get(row.studentId);
  const admin = isAdmin(session, now);
  const allowed = can(toActor(session, now), "invoice.view", {
    ownerUserId: brief?.userId ?? undefined,
  }).allowed;
  if (!allowed || (!admin && row.status !== "ISSUED")) return null;
  const settings = await repo.findSettings(deps.db);
  const canIssue = admin && mayIssue(session, now, settings);
  return {
    id: row.id,
    code: invoiceCode(row.number),
    kind: row.kind,
    status: row.status,
    studentId: row.studentId,
    studentName: brief?.fullName ?? "HV đã ẩn danh",
    studentCode: brief?.code ?? "",
    amountVnd: row.amountVnd,
    description: row.description,
    vatRate: row.vatRate,
    buyer: {
      kind: row.buyerKind,
      name: row.buyerName,
      taxCode: row.buyerTaxCode,
      address: row.buyerAddress,
      email: row.buyerEmail,
    },
    provider: row.provider,
    templateCode: row.templateCode,
    series: row.series,
    providerNumber: row.providerNumber,
    issuedAt: row.issuedAt,
    lastError: admin ? row.lastError : null,
    failedSince: admin ? row.failedSince : null,
    attempts: row.attempts,
    createdAt: row.createdAt,
    original: row.original
      ? {
          id: row.original.id,
          code: invoiceCode(row.original.number),
          providerNumber: row.original.providerNumber,
        }
      : null,
    seller: { name: deps.sellerName, taxCode: settings?.sellerTaxCode ?? null },
    admin,
    canIssue,
    blocker: canIssue
      ? issueBlocker({
          status: row.status,
          provider: providerOf(settings),
          claimedAt: row.claimedAt,
          now,
        })
      : null,
    overdue: row.status === "FAILED" && failedTooLong(row.failedSince, now),
  };
}

/**
 * [VI] Tệp XML của hóa đơn đã phát hành cho người được xem; null nếu không được hoặc chưa phát hành.
 * [EN] The XML file of an issued invoice for an allowed viewer; null when not allowed or not issued.
 * @req U
 */
export async function invoiceXmlFile(
  deps: InvoicingDeps,
  session: SessionView,
  invoiceId: string,
): Promise<{ fileName: string; xml: string } | null> {
  const view = await invoiceDetail(deps, session, invoiceId);
  if (!view || view.status !== "ISSUED" || !view.issuedAt || !view.providerNumber) return null;
  const row = await repo.findInvoice(deps.db, invoiceId);
  const original = row?.original;
  const xml = invoiceXml({
    kind: view.kind,
    code: view.code,
    provider: view.provider ?? "NONE",
    templateCode: view.templateCode ?? "",
    series: view.series ?? "",
    providerNumber: view.providerNumber,
    issuedAt: view.issuedAt,
    seller: { name: view.seller.name, taxCode: view.seller.taxCode ?? "" },
    buyer: view.buyer,
    description: view.description,
    amountVnd: view.amountVnd,
    vatRate: view.vatRate,
    original:
      original?.providerNumber && original.issuedAt
        ? {
            series: original.series ?? "",
            providerNumber: original.providerNumber,
            issuedAt: original.issuedAt,
          }
        : null,
  });
  return { fileName: `hoa-don-${view.series ?? ""}-${view.providerNumber}.xml`, xml };
}

/** [VI] Kết quả sửa người mua. / [EN] Buyer save result. */
export type SaveBuyerResult =
  | { ok: true }
  | {
      ok: false;
      reason: "forbidden" | "not_found" | "invalid" | "locked";
      errors?: Partial<Record<BuyerField, InvoiceFieldIssue>>;
    };

const snapshotFor = async (db: DbClient | TxClient, studentId: string, profile: BuyerProfile) => {
  const [brief, guardianName] = await Promise.all([
    studentBriefs(db, [studentId]),
    firstGuardianName(db, studentId),
  ]);
  return buyerFor({
    profile,
    studentName: brief.get(studentId)?.fullName ?? "",
    guardianName,
  });
};

/**
 * [VI] Người được phát hành sửa người mua của hóa đơn chưa phát hành (ghi audit, chỉ loại người mua).
 * [EN] Someone allowed to issue edits the buyer of an unissued invoice (audited, buyer kind only).
 * @req U, 3M
 */
export async function saveInvoiceBuyer(
  deps: InvoicingDeps,
  session: SessionView,
  invoiceId: string,
  input: Record<string, unknown>,
): Promise<SaveBuyerResult> {
  const now = deps.now();
  const settings = await repo.findSettings(deps.db);
  if (!mayIssue(session, now, settings)) return { ok: false, reason: "forbidden" };
  const row = UUID_RE.test(invoiceId) ? await repo.findInvoice(deps.db, invoiceId) : null;
  if (!row) return { ok: false, reason: "not_found" };
  const parsed = parseBuyer(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const snapshot = await snapshotFor(deps.db, row.studentId, parsed.value);
  return deps.transact(async (tx) => {
    if (!(await repo.updateDraftBuyer(tx, row.id, snapshot))) {
      return { ok: false as const, reason: "locked" as const };
    }
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "invoice.buyerChanged",
      resource: { type: "Invoice", id: row.id },
      metadata: { buyerKind: snapshot.kind },
    });
    return { ok: true as const };
  });
}

/** [VI] Trang hóa đơn của HV. / [EN] The student's invoices page. */
export interface MyInvoicesView {
  issued: {
    id: string;
    code: string;
    kind: InvoiceKindId;
    amountVnd: number;
    description: string;
    providerNumber: string | null;
    issuedAt: Date | null;
  }[];
  /** [VI] Số hóa đơn đang chờ phát hành. / [EN] Invoices awaiting issue. */
  pending: number;
  buyer: BuyerProfile | null;
  hasGuardian: boolean;
}

/**
 * [VI] Hóa đơn đã phát hành của chính HV, số đang chờ và thông tin xuất hóa đơn đã chọn; null nếu không phải HV.
 * [EN] The student's own issued invoices, the pending count and the chosen buyer details; null for non-students.
 * @req U
 */
export async function myInvoices(
  deps: InvoicingDeps,
  session: SessionView,
): Promise<MyInvoicesView | null> {
  if (!session.user.roles.includes("STUDENT")) return null;
  const studentId = await studentIdOfUser(deps.db, session.user.id);
  if (!studentId) return null;
  const [issued, pending, buyer, guardian] = await Promise.all([
    repo.issuedOfStudent(deps.db, studentId),
    repo.countPendingOfStudent(deps.db, studentId),
    repo.findBuyer(deps.db, studentId),
    firstGuardianName(deps.db, studentId),
  ]);
  return {
    issued: issued.map((row) => ({
      id: row.id,
      code: invoiceCode(row.number),
      kind: row.kind,
      amountVnd: row.amountVnd,
      description: row.description,
      providerNumber: row.providerNumber,
      issuedAt: row.issuedAt,
    })),
    pending,
    buyer,
    hasGuardian: guardian !== null,
  };
}

/**
 * [VI] HV lưu thông tin xuất hóa đơn cho các khoản đóng sau; áp luôn cho hóa đơn của mình chưa phát hành.
 * [EN] A student saves buyer details for future payments; also applied to their unissued invoices.
 * @req U
 */
export async function saveMyInvoiceBuyer(
  deps: InvoicingDeps,
  session: SessionView,
  input: Record<string, unknown>,
): Promise<SaveBuyerResult> {
  if (!session.user.roles.includes("STUDENT")) return { ok: false, reason: "forbidden" };
  const studentId = await studentIdOfUser(deps.db, session.user.id);
  if (!studentId) return { ok: false, reason: "not_found" };
  const parsed = parseBuyer(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const snapshot = await snapshotFor(deps.db, studentId, parsed.value);
  await deps.transact(async (tx) => {
    await repo.saveBuyer(tx, studentId, parsed.value);
    await repo.updateUnissuedBuyers(tx, studentId, snapshot);
  });
  return { ok: true };
}

/**
 * [VI] Hóa đơn lỗi phát hành quá 24 giờ, cho ô "Tình trạng hệ thống". Không kiểm quyền: ops tự kiểm.
 * [EN] Invoices failed for over 24 hours, for the "System health" tile. No permission check: ops checks.
 * @req U, 9.1
 */
export async function invoiceHealth(deps: {
  db: DbClient;
  now: Date;
}): Promise<{ failedOverDay: number; oldestFailedSince: Date | null }> {
  const before = new Date(deps.now.getTime() - INVOICE_LIMITS.failedRedHours * 3_600_000);
  const stats = await repo.failedBefore(deps.db, before);
  return { failedOverDay: stats.count, oldestFailedSince: stats.oldest };
}
