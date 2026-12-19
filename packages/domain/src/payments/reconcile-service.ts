/**
 * [VI] Đối soát SePay định kỳ (G2-17, I.5): worker chạy 15 phút/lần.
 *      1. Hỏi API SePay các giao dịch 3 ngày gần nhất của đúng tài khoản nhận học phí, đưa từng dòng qua
 *         `ingestTransfer` với nguồn "RECONCILE". Giao dịch webhook đã nhận thì trùng mã SePay → bỏ qua, nên không có
 *         khoản nào ghi hai lần; webhook bị lỡ thì được bù trong ≤ 15 phút.
 *      2. Cảnh báo Chủ TT (thông báo trong app, mỗi ngày tối đa 1 lần) khi đang bật chuyển khoản, còn khoản thu mở mà
 *         đã hơn 3 ngày không nhận webhook nào.
 *      Chưa có `SEPAY_API_TOKEN` thì bỏ bước 1 (báo "chưa cấu hình" ở ô Tình trạng hệ thống) nhưng vẫn kiểm bước 2.
 * [EN] Periodic SePay reconciliation (G2-17, I.5): the worker runs it every 15 minutes.
 *      1. Asks the SePay API for the last 3 days of transactions on the tuition account and feeds each row through
 *         `ingestTransfer` as "RECONCILE". Rows the webhook already delivered hit the SePay id and are skipped, so
 *         nothing is recorded twice; a missed webhook is made up within 15 minutes.
 *      2. Alerts owners (in-app, at most once a day) when transfers are on, charges are open and no webhook has arrived
 *         for more than 3 days.
 *      Without `SEPAY_API_TOKEN` step 1 is skipped ("not configured" on the health page) but step 2 still runs.
 * @req I.5, 9.1
 * @see ADR-0003
 */
import { accountsWithRole } from "../accounts";
import { vnToday } from "../kernel/vn";
import { notify } from "../notifications";
import { hasOpenCharges, paymentOptions } from "../tuition";
import { ingestTransfer, lastWebhookAt } from "./ingest-service";
import {
  formatVnStamp,
  parseSepayApiTransaction,
  RECONCILE_LOOKBACK_DAYS,
  webhookSilent,
  WEBHOOK_SILENCE_DAYS,
} from "./sepay";
import type { SepayApi } from "./sepay-api";
import type { PaymentsDeps } from "./service";

/** [VI] Kết quả một lần đối soát (lưu vào nhịp tác vụ). / [EN] One run's outcome (stored on the heartbeat). */
export interface ReconcileReport {
  /** [VI] Đã có token API chưa. / [EN] Whether an API token is set. */
  configured: boolean;
  fetched: number;
  recorded: number;
  duplicates: number;
  invalid: number;
  /** [VI] Webhook đang im lặng quá 3 ngày. / [EN] Webhook silent for more than 3 days. */
  silent: boolean;
}

const SETTINGS_PAGE = "/quan-tri/hoc-phi/cai-dat";
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * [VI] Chạy một lần đối soát. `api` null = chưa cấu hình token. Lỗi gọi API được ném ra để tác vụ ghi FAILED (sau khi
 *      đã kiểm cảnh báo im lặng).
 * [EN] Runs one reconciliation. `api` null = no token configured. API errors are rethrown so the job records FAILED
 *      (after the silence check has run).
 * @req I.5, 9.1
 */
export async function reconcileSepay(
  deps: PaymentsDeps,
  api: SepayApi | null,
): Promise<ReconcileReport> {
  const now = deps.now();
  const options = await paymentOptions(deps);
  const bank = options.bank;

  const silent = webhookSilent({
    lastWebhookAt: await lastWebhookAt(deps),
    bankSavedAt: bank?.updatedAt ?? null,
    openCharges: bank !== null && (await hasOpenCharges(deps.db)),
    now,
  });
  if (silent) await alertOwners(deps, now);

  const report: ReconcileReport = {
    configured: api !== null,
    fetched: 0,
    recorded: 0,
    duplicates: 0,
    invalid: 0,
    silent,
  };
  if (api === null || bank === null) return report;

  const rows = await api.listTransactions({
    fromVn: formatVnStamp(new Date(now.getTime() - RECONCILE_LOOKBACK_DAYS * DAY_MS)),
    accountNumber: bank.accountNumber,
  });
  report.fetched = rows.length;
  for (const row of rows) {
    const transfer = parseSepayApiTransaction(row);
    // [VI] Dòng sai dạng hay của tài khoản khác: bỏ qua. / [EN] Malformed or other-account rows: skipped.
    if (transfer === null || transfer.accountNumber !== bank.accountNumber) {
      report.invalid += 1;
      continue;
    }
    const result = await ingestTransfer(deps, transfer, "RECONCILE");
    if (result.status === "duplicate") report.duplicates += 1;
    else report.recorded += 1;
  }
  return report;
}

/** [VI] Báo mọi Chủ TT, tối đa 1 lần mỗi ngày (giờ VN). / [EN] Alerts every owner, at most once per VN day. */
async function alertOwners(deps: PaymentsDeps, now: Date): Promise<void> {
  const owners = await accountsWithRole(deps.db, "OWNER", []);
  if (owners.length === 0) return;
  const day = vnToday(now).toISOString().slice(0, 10);
  await notify(deps.db, {
    userIds: owners.map((owner) => owner.id),
    kind: "GENERAL",
    title: "SePay chưa gửi giao dịch nào",
    body: `Đã hơn ${String(WEBHOOK_SILENCE_DAYS)} ngày hệ thống không nhận được giao dịch chuyển khoản nào từ SePay trong khi vẫn còn khoản học phí chưa đóng. Hãy kiểm tra cấu hình webhook trên SePay và tài khoản nhận học phí.`,
    href: SETTINGS_PAGE,
    dedupeKey: `sepay-silent:${day}`,
  });
}
