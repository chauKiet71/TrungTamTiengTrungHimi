/**
 * [VI] Trang "Nhập dữ liệu từ Excel" của Chủ TT và Giáo vụ (mục I.2, G2-22): 3 bước rõ ràng (tải file mẫu → điền → tải
 *      lên xem trước), rồi lịch sử 30 lô gần nhất với trạng thái, số dòng tạo/cập nhật/bỏ qua và hạn hủy. Người khác 404.
 * [EN] The owners'/staff "Import from Excel" page (section I.2, G2-22): three clear steps (download template → fill →
 *      upload to preview), then the 30 latest batches with status, created/updated/skipped counts and undo deadline.
 *      Anyone else gets a 404.
 * @req I.2, 7, 10
 */
import { importHistory, importsRuntime, type ImportBatchView } from "@ttt/domain/imports";
import { Badge, NoticeBox, Section } from "@ttt/ui";
import { ChevronRight, FileSpreadsheet, History, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { UploadImportForm } from "@/components/imports/import-controls";
import { IMPORT_STATUS, importHref, importWhen, tallyText } from "@/lib/import-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Nhập dữ liệu từ Excel" };

/**
 * [VI] Trang nhập dữ liệu. / [EN] The import page.
 * @req I.2
 */
export default function ImportsPage() {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-72 rounded" />
          <div className="skeleton h-5 w-96 max-w-full rounded" />
          <div className="skeleton mt-6 h-96 rounded-card" />
          <div className="skeleton h-56 rounded-card" />
        </div>
      }
    >
      <ImportsScreen />
    </Suspense>
  );
}

/** [VI] Một lô trong lịch sử. / [EN] One batch in the history. */
function BatchRow({ batch }: { batch: ImportBatchView }) {
  const status = IMPORT_STATUS[batch.status];
  const counts =
    batch.status === "PREVIEW"
      ? `${String(batch.rowCount)} dòng chờ xem trước`
      : tallyText({
          create: batch.createdCount,
          update: batch.updatedCount,
          skip: batch.skippedCount,
          error: 0,
        });
  return (
    <li>
      <Link
        href={importHref(batch.id)}
        className="-mx-2 flex items-center gap-3 rounded-ctl px-2 py-3 transition-colors duration-150 hover:bg-surface-2"
      >
        <FileSpreadsheet className="size-5 shrink-0 text-success" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink tabular-nums">{batch.code}</span>
            <span className="text-sm text-muted">{batch.kindLabel}</span>
            <Badge tone={status.tone}>{status.label}</Badge>
          </span>
          <span className="mt-0.5 block truncate text-sm text-muted">
            {batch.fileName} · {counts}
          </span>
          <span className="block text-xs text-muted tabular-nums">
            {batch.createdByName} · {importWhen(batch.createdAt)}
            {batch.canUndo && batch.undoUntil
              ? ` · hủy được tới ${importWhen(batch.undoUntil)}`
              : ""}
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}

/**
 * [VI] Đọc lịch sử lô (404 với người không được nhập dữ liệu). / [EN] Reads the batch history (404 for non-importers).
 * @req I.2, 7
 */
async function ImportsScreen() {
  const session = await requireSession();
  const history = await importHistory(importsRuntime(), session);
  if (!history.ok) notFound();

  return (
    <div className="rise mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div>
        <h1 className="font-heading text-3xl leading-tight">Nhập dữ liệu từ Excel</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Chuyển dữ liệu từ sổ sách cũ sang hệ thống: tải file mẫu, điền dữ liệu, tải lên để xem
          trước từng dòng. Chỉ khi bạn bấm “Xác nhận nhập” dữ liệu mới được lưu.
        </p>
      </div>

      <NoticeBox tone="info" title="Tài khoản nhập từ file chưa đăng nhập được">
        Học viên và giáo viên mới ở trạng thái chưa kích hoạt. Mở hồ sơ, bấm “Đặt lại mật khẩu” để
        cấp mật khẩu đầu tiên khi họ bắt đầu dùng. Học viên dưới 18 tuổi cần phiếu đồng ý của phụ
        huynh như thường lệ.
      </NoticeBox>

      <Section title="Tải file lên" icon={FileSpreadsheet} empty={{ title: "", hint: "" }}>
        <UploadImportForm />
      </Section>

      <div data-testid="import-history">
        <Section
          title="Lịch sử nhập"
          icon={History}
          count={history.batches.length}
          state={history.batches.length === 0 ? "empty" : "ready"}
          empty={{
            title: "Chưa nhập lô nào",
            hint: "Các lần tải file lên sẽ hiện ở đây, kèm nút hủy lô trong 7 ngày.",
            illustration: "done",
          }}
        >
          <ul className="divide-y divide-line">
            {history.batches.map((batch) => (
              <BatchRow key={batch.id} batch={batch} />
            ))}
          </ul>
        </Section>
      </div>

      <p className="flex items-start gap-2 text-sm text-muted">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          File gốc được giữ 30 ngày rồi tự xóa. Lô đã nhập hủy được trong 7 ngày nếu dữ liệu chưa
          được dùng (chưa đăng nhập, chưa điểm danh, chưa đóng tiền).
        </span>
      </p>
    </div>
  );
}
