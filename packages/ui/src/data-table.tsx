/**
 * [VI] Bảng dữ liệu dùng chung (mục 2A.3): sắp xếp theo cột, phân trang, chọn nhiều dòng để làm hàng loạt, nút thao tác
 *      từng dòng, đủ 4 trạng thái (tải/trống/lỗi/có dữ liệu). Từ 768px trở lên là bảng; nhỏ hơn tự chuyển thành danh sách
 *      thẻ, mỗi cột tự chọn chỗ hiện trên thẻ (`mobile`). Hai chế độ: dữ liệu nằm sẵn trên trình duyệt (bảng tự sắp xếp,
 *      tự cắt trang) hoặc máy chủ lo (truyền `onSortChange`/`onPageChange`).
 * [EN] Shared data table (section 2A.3): column sorting, paging, multi-select for bulk actions, per-row actions and all
 *      4 states (loading/empty/error/ready). From 768px it is a table; below that it becomes a card list, each column
 *      choosing where it shows on the card (`mobile`). Two modes: data already in the browser (the table sorts and pages
 *      itself) or server-driven (pass `onSortChange`/`onPageChange`).
 * @req 10
 * @see implementation-plan 2A.1, 2A.3
 */
"use client";
import { ArrowDown, ArrowUp, ChevronsUpDown, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Skeleton } from "./feedback";
import { nextSort, paginate, sortRows, type SortState } from "./logic/table";
import { Pagination } from "./pagination";
import { StateView, type EmptyCopy, type ErrorCopy, type ViewState } from "./surface";
import { cx } from "./styles";

/** [VI] Định nghĩa một cột. / [EN] One column definition. */
export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** [VI] Có hàm này thì cột sắp xếp được. / [EN] When present the column is sortable. */
  sortValue?: (row: T) => unknown;
  align?: "start" | "end";
  /**
   * [VI] Chỗ hiện trên thẻ điện thoại: tiêu đề, dòng phụ, hàng huy hiệu, dòng "Nhãn: giá trị", hoặc ẩn.
   * [EN] Where it shows on the phone card: title, subtitle, badge row, a "Label: value" line, or hidden.
   */
  mobile?: "title" | "subtitle" | "badge" | "meta" | "hidden";
  className?: string;
}

/** [VI] Thuộc tính của bảng. / [EN] Table props. */
export interface DataTableProps<T> {
  /** [VI] Tên bảng cho trình đọc màn hình. / [EN] Table name for screen readers. */
  label: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  /** [VI] Tên dòng đọc cho trình đọc màn hình ("Chọn Nguyễn Minh Anh"). / [EN] Row name for screen readers. */
  rowLabel?: (row: T) => string;
  state?: ViewState;
  empty: EmptyCopy;
  error?: ErrorCopy;
  /** [VI] Số dòng mỗi trang khi bảng tự cắt trang. / [EN] Rows per page when the table pages itself. */
  pageSize?: number;
  initialSort?: SortState;
  sort?: SortState;
  onSortChange?: (sort: SortState | undefined) => void;
  page?: number;
  pageCount?: number;
  onPageChange?: (page: number) => void;
  selectable?: boolean;
  bulkActions?: (selected: T[], clear: () => void) => ReactNode;
  rowActions?: (row: T) => ReactNode;
}

const CHECKBOX = "size-5 cursor-pointer rounded accent-(--primary)";

/**
 * [VI] Bảng dữ liệu. / [EN] The data table.
 * @req 10
 */
export function DataTable<T>(props: DataTableProps<T>) {
  const {
    label,
    columns,
    rows,
    rowKey,
    rowLabel,
    state = "ready",
    empty,
    error,
    pageSize = 10,
    selectable = false,
    bulkActions,
    rowActions,
  } = props;
  const [localSort, setLocalSort] = useState<SortState | undefined>(props.initialSort);
  const [localPage, setLocalPage] = useState(1);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const serverSort = props.onSortChange !== undefined;
  const serverPage = props.onPageChange !== undefined;
  const sort = serverSort ? props.sort : localSort;

  const sorted = serverSort
    ? [...rows]
    : sortRows(rows, sort, (row, key) => columns.find((c) => c.key === key)?.sortValue?.(row));
  const slice = serverPage
    ? { rows: sorted, page: props.page ?? 1, pageCount: props.pageCount ?? 1 }
    : paginate(sorted, localPage, pageSize);

  const visibleKeys = slice.rows.map(rowKey);
  const selectedRows = rows.filter((row) => selected.has(rowKey(row)));
  const allVisible = visibleKeys.length > 0 && visibleKeys.every((key) => selected.has(key));
  const someVisible = visibleKeys.some((key) => selected.has(key));

  const changeSort = (key: string) => {
    const next = nextSort(sort, key);
    if (serverSort) props.onSortChange?.(next);
    else {
      setLocalSort(next);
      setLocalPage(1);
    }
  };
  const changePage = (page: number) => {
    if (serverPage) props.onPageChange?.(page);
    else setLocalPage(page);
  };
  const toggle = (key: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const toggleVisible = () => {
    setSelected((current) => {
      const next = new Set(current);
      for (const key of visibleKeys) {
        if (allVisible) next.delete(key);
        else next.add(key);
      }
      return next;
    });
  };
  const clear = () => {
    setSelected(new Set());
  };

  const titleColumn = columns.find((c) => c.mobile === "title") ?? columns[0];
  const nameOf = (row: T) => rowLabel?.(row) ?? textOf(titleColumn?.cell(row));
  const columnFor = (slot: Column<T>["mobile"]) =>
    columns.filter((c) => c !== titleColumn && (c.mobile ?? "meta") === slot);

  return (
    <div className="space-y-3">
      {selectable && selectedRows.length > 0 ? (
        <div
          role="region"
          aria-label="Thao tác hàng loạt"
          className="rise sticky top-[calc(4rem+0.5rem)] z-[var(--z-sticky)] flex flex-wrap items-center gap-2 rounded-ctl border border-line bg-primary-soft px-3 py-2"
        >
          <p className="mr-auto text-sm font-semibold tabular-nums">
            Đã chọn {selectedRows.length}
          </p>
          {bulkActions?.(selectedRows, clear)}
          <button
            type="button"
            onClick={clear}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-ctl px-3 text-sm font-semibold text-ink hover:bg-surface"
          >
            <X className="size-4" aria-hidden />
            Bỏ chọn
          </button>
        </div>
      ) : null}

      <StateView
        state={state}
        empty={empty}
        error={error}
        skeleton={<TableSkeleton columns={Math.min(columns.length, 5)} />}
      >
        {/* [VI] Máy tính và máy tính bảng: bảng. / [EN] Desktop and tablet: a table. */}
        <div className="hidden overflow-x-auto rounded-card border border-line bg-surface shadow-card md:block">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{label}</caption>
            <thead className="bg-surface-2 text-xs font-semibold tracking-wide text-muted uppercase">
              <tr>
                {selectable ? (
                  <th scope="col" className="w-12 px-4 py-3">
                    <input
                      type="checkbox"
                      className={CHECKBOX}
                      aria-label="Chọn mọi dòng trên trang này"
                      checked={allVisible}
                      ref={(node) => {
                        if (node) node.indeterminate = someVisible && !allVisible;
                      }}
                      onChange={toggleVisible}
                    />
                  </th>
                ) : null}
                {columns.map((column) => {
                  const active = sort?.key === column.key ? sort.dir : undefined;
                  return (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={
                        column.sortValue
                          ? active === "asc"
                            ? "ascending"
                            : active === "desc"
                              ? "descending"
                              : "none"
                          : undefined
                      }
                      className={cx(
                        "px-4 py-3",
                        column.align === "end" && "text-right",
                        column.className,
                      )}
                    >
                      {column.sortValue ? (
                        <button
                          type="button"
                          onClick={() => {
                            changeSort(column.key);
                          }}
                          className={cx(
                            "-mx-2 inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md px-2 uppercase hover:bg-surface hover:text-ink",
                            active && "text-ink",
                          )}
                        >
                          {column.header}
                          {active === "asc" ? (
                            <ArrowUp className="size-3.5" aria-hidden />
                          ) : active === "desc" ? (
                            <ArrowDown className="size-3.5" aria-hidden />
                          ) : (
                            <ChevronsUpDown className="size-3.5 opacity-60" aria-hidden />
                          )}
                        </button>
                      ) : (
                        column.header
                      )}
                    </th>
                  );
                })}
                {rowActions ? (
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Thao tác</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {slice.rows.map((row) => {
                const key = rowKey(row);
                const checked = selected.has(key);
                return (
                  <tr
                    key={key}
                    className={cx(
                      "transition-colors",
                      checked ? "bg-primary-soft/60" : "hover:bg-surface-2/50",
                    )}
                  >
                    {selectable ? (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          className={CHECKBOX}
                          aria-label={`Chọn ${nameOf(row)}`}
                          checked={checked}
                          onChange={() => {
                            toggle(key);
                          }}
                        />
                      </td>
                    ) : null}
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={cx(
                          "px-4 py-3 align-middle",
                          column.align === "end" && "text-right tabular-nums",
                          column.className,
                        )}
                      >
                        {column.cell(row)}
                      </td>
                    ))}
                    {rowActions ? (
                      <td className="px-2 py-2 text-right whitespace-nowrap">{rowActions(row)}</td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* [VI] Điện thoại: danh sách thẻ. / [EN] Phones: a card list. */}
        <ul aria-label={label} className="space-y-3 md:hidden">
          {slice.rows.map((row) => {
            const key = rowKey(row);
            const checked = selected.has(key);
            const subtitles = columnFor("subtitle");
            const badges = columnFor("badge");
            const metas = columnFor("meta");
            return (
              <li
                key={key}
                className={cx(
                  "flex gap-3 rounded-card border border-line p-4 shadow-card",
                  checked ? "bg-primary-soft/60" : "bg-surface",
                )}
              >
                {selectable ? (
                  <input
                    type="checkbox"
                    className={cx(CHECKBOX, "mt-0.5 shrink-0")}
                    aria-label={`Chọn ${nameOf(row)}`}
                    checked={checked}
                    onChange={() => {
                      toggle(key);
                    }}
                  />
                ) : null}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="font-semibold text-ink">{titleColumn?.cell(row)}</div>
                  {subtitles.map((column) => (
                    <div key={column.key} className="text-sm text-muted">
                      {column.cell(row)}
                    </div>
                  ))}
                  {badges.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {badges.map((column) => (
                        <span key={column.key}>{column.cell(row)}</span>
                      ))}
                    </div>
                  ) : null}
                  {metas.length > 0 ? (
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
                      {metas.map((column) => (
                        <div key={column.key} className="contents">
                          <dt className="text-muted">{column.header}</dt>
                          <dd className="min-w-0 text-ink">{column.cell(row)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                </div>
                {rowActions ? <div className="shrink-0 self-center">{rowActions(row)}</div> : null}
              </li>
            );
          })}
        </ul>

        <Pagination
          page={slice.page}
          pageCount={slice.pageCount}
          onPageChange={changePage}
          label={`Phân trang ${label}`}
        />
      </StateView>
    </div>
  );
}

/**
 * [VI] Lấy chữ thuần từ nội dung ô (cho nhãn ô chọn). / [EN] Plain text from cell content (for checkbox labels).
 */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  return "dòng này";
}

/**
 * [VI] Khung giữ chỗ dạng bảng (máy tính) và thẻ (điện thoại). / [EN] Placeholder as a table (desktop) and cards (phones).
 */
function TableSkeleton({ columns }: { columns: number }) {
  return (
    <div role="status" aria-label="Đang tải">
      <div className="hidden space-y-0 overflow-hidden rounded-card border border-line bg-surface md:block">
        <div className="h-11 bg-surface-2" />
        {Array.from({ length: 5 }, (_, row) => (
          <div key={row} className="flex gap-6 border-t border-line px-4 py-4">
            {Array.from({ length: columns }, (_, col) => (
              <Skeleton key={col} className={cx("h-3.5", col === 0 ? "w-1/4" : "w-1/6")} />
            ))}
          </div>
        ))}
      </div>
      <div className="space-y-3 md:hidden">
        {Array.from({ length: 3 }, (_, row) => (
          <div key={row} className="space-y-2 rounded-card border border-line bg-surface p-4">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}
