/**
 * [VI] Trang chi tiết một lô nhập (mục I.2, G2-22). Lô chờ xác nhận: 4 ô đếm (tạo mới, cập nhật, bỏ qua, lỗi), bảng từng
 *      dòng với lý do, lọc nhanh "Chỉ dòng lỗi", nút "Xác nhận nhập" (khóa khi còn lỗi). Lô đã nhập: bản ghi đã tạo/cập
 *      nhật và nút "Hủy lô" tới hạn 7 ngày. Lô đã hủy: ai hủy, lúc nào. Người khác 404.
 * [EN] One import batch (section I.2, G2-22). Preview: 4 tallies (create, update, skip, error), a per-row table with
 *      reasons, an "errors only" filter and "Confirm import" (locked while errors remain). Committed: the records created
 *      or updated and "Undo batch" until the 7-day deadline. Undone: who undid it and when. Anyone else gets a 404.
 * @req I.2, 7, 10
 */
import { importDetail, importsRuntime, type RowOutcome } from "@ttt/domain/imports";
import { Badge, cx, NoticeBox, Section, TONE_SOFT } from "@ttt/ui";
import { ArrowLeft, ListChecks } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CommitImportButton, UndoImportButton } from "@/components/imports/import-controls";
import { FilterChips } from "@/components/list-controls";
import {
  IMPORT_STATUS,
  importHref,
  IMPORTS_DONE,
  IMPORTS_PAGE,
  importWhen,
  ROW_OUTCOME,
  tallyText,
} from "@/lib/import-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Lô nhập dữ liệu" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const FILTERS: readonly { key: RowOutcome | "tat-ca"; label: string }[] = [
  { key: "tat-ca", label: "Tất cả" },
  { key: "error", label: "Lỗi" },
  { key: "create", label: "Tạo mới" },
  { key: "update", label: "Cập nhật" },
  { key: "skip", label: "Bỏ qua" },
];

/**
 * [VI] Trang chi tiết lô. / [EN] The batch detail page.
 * @req I.2
 */
export default function ImportBatchPage(props: PageProps<"/quan-tri/nhap-du-lieu/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-64 rounded" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="skeleton h-20 rounded-card" />
            ))}
          </div>
          <div className="skeleton h-96 rounded-card" />
        </div>
      }
    >
      <ImportBatchScreen {...props} />
    </Suspense>
  );
}

/** [VI] Một ô đếm. / [EN] One tally tile. */
function TallyTile({ outcome, count }: { outcome: RowOutcome; count: number }) {
  const look = ROW_OUTCOME[outcome];
  return (
    <div className={cx("rounded-card px-4 py-3", TONE_SOFT[look.tone])}>
      <p className="text-2xl font-bold tabular-nums">{String(count)}</p>
      <p className="text-sm font-semibold">{look.label}</p>
    </div>
  );
}

/**
 * [VI] Đọc lô, chạy xem trước nếu chưa nhập (404 với người không được nhập dữ liệu).
 * [EN] Reads the batch, dry-running it while in preview (404 for non-importers).
 * @req I.2, 7
 */
async function ImportBatchScreen({
  params,
  searchParams,
}: PageProps<"/quan-tri/nhap-du-lieu/[id]">) {
  const session = await requireSession();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const detail = await importDetail(importsRuntime(), session, id);
  if (!detail.ok) notFound();
  const { batch, rows, tally } = detail;
  const status = IMPORT_STATUS[batch.status];
  const doneKey = first(query.xong);
  const done = doneKey ? IMPORTS_DONE[doneKey] : undefined;
  const filterKey = FILTERS.find((f) => f.key === first(query.xem))?.key ?? "tat-ca";
  const shown = filterKey === "tat-ca" ? rows : rows.filter((row) => row.outcome === filterKey);
  const preview = batch.status === "PREVIEW";
  const filterHref = (key: string) =>
    `${importHref(batch.id)}${key === "tat-ca" ? "" : `?xem=${key}`}`;

  return (
    <div className="rise mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div className="space-y-3">
        <Link
          href={IMPORTS_PAGE}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Nhập dữ liệu
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-heading text-3xl leading-tight tabular-nums">Lô {batch.code}</h1>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
        <p className="text-muted">
          {batch.kindLabel} · {batch.fileName}
        </p>
        <p className="text-sm text-muted tabular-nums">
          Tải lên bởi {batch.createdByName} lúc {importWhen(batch.createdAt)}
          {batch.committedAt ? ` · nhập lúc ${importWhen(batch.committedAt)}` : ""}
          {batch.undoneAt
            ? ` · ${batch.undoneByName ?? "—"} hủy lúc ${importWhen(batch.undoneAt)}`
            : ""}
        </p>
      </div>

      {done ? <NoticeBox tone="success" title={done} live /> : null}

      {preview && detail.fileMissing ? (
        <NoticeBox tone="warning" title="File của lô không còn.">
          Lô chờ xác nhận quá 1 ngày sẽ bị dọn. Tải file lên lại để nhập.
        </NoticeBox>
      ) : null}

      {preview && !detail.fileMissing ? (
        <div data-testid="import-preview" className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <TallyTile outcome="create" count={tally.create} />
            <TallyTile outcome="update" count={tally.update} />
            <TallyTile outcome="skip" count={tally.skip} />
            <TallyTile outcome="error" count={tally.error} />
          </div>
          {tally.error > 0 ? (
            <NoticeBox
              tone="warning"
              title={`Còn ${String(tally.error)} dòng lỗi nên chưa nhập được.`}
            >
              Sửa các dòng báo lỗi trong file Excel (số dòng giống trong Excel) rồi tải lên lại.
              Không có gì được lưu cho tới khi mọi dòng hợp lệ.
            </NoticeBox>
          ) : (
            <NoticeBox tone="info" title="Mọi dòng đều hợp lệ.">
              Đây mới là bản xem trước. Bấm “Xác nhận nhập” để lưu vào hệ thống.
            </NoticeBox>
          )}
          <CommitImportButton
            batchId={batch.id}
            summary={tallyText(tally)}
            ready={tally.error === 0}
          />
        </div>
      ) : null}

      {batch.canUndo ? (
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-card border border-line p-4">
          <p className="text-sm text-muted">
            Nhập nhầm? Hủy cả lô được tới{" "}
            <span className="font-semibold text-ink tabular-nums">
              {batch.undoUntil ? importWhen(batch.undoUntil) : ""}
            </span>{" "}
            nếu dữ liệu chưa được dùng.
          </p>
          <UndoImportButton batchId={batch.id} code={batch.code} />
        </div>
      ) : null}

      {rows.length > 0 ? (
        <FilterChips
          label="Xem"
          options={FILTERS.map((f) => ({
            label: f.label,
            href: filterHref(f.key),
            active: f.key === filterKey,
            count: f.key === "tat-ca" ? rows.length : tally[f.key],
          }))}
        />
      ) : null}

      <div data-testid="import-rows">
        <Section
          title={preview ? "Từng dòng trong file" : "Bản ghi của lô"}
          icon={ListChecks}
          count={shown.length}
          state={shown.length === 0 ? "empty" : "ready"}
          empty={{
            title: rows.length === 0 ? "Không có dòng nào" : "Không có dòng nào ở mục này",
            hint:
              rows.length === 0
                ? "Lô này chưa tạo hay cập nhật bản ghi nào."
                : "Chọn mục khác ở trên.",
            illustration: "done",
          }}
        >
          <ul className="divide-y divide-line">
            {shown.map((row, index) => {
              const look = ROW_OUTCOME[row.outcome];
              return (
                <li
                  key={`${String(row.rowNo)}-${String(index)}`}
                  className="grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0"
                >
                  <span className="pt-0.5 text-sm text-muted tabular-nums">
                    Dòng {String(row.rowNo)}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold break-words text-ink">{row.label || "—"}</span>
                      <Badge tone={look.tone}>{look.label}</Badge>
                    </p>
                    {row.messages.length > 0 ? (
                      <ul
                        className={cx(
                          "space-y-0.5 text-sm",
                          row.outcome === "error" ? "text-danger" : "text-muted",
                        )}
                      >
                        {row.messages.map((message) => (
                          <li key={message}>{message}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      </div>
    </div>
  );
}
