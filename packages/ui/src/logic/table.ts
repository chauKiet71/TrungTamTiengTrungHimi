/**
 * [VI] Phần tính toán của bảng dữ liệu, tách khỏi giao diện để test được: so sánh giá trị theo kiểu tiếng Việt (chữ có
 *      dấu xếp đúng chỗ, số trong chuỗi so theo giá trị), sắp xếp, cắt trang và dãy số trang rút gọn.
 * [EN] The data table's computation, kept apart from the UI so it can be tested: Vietnamese-aware value comparison
 *      (accented letters sort in place, digits inside strings compare by value), sorting, paging and a compact page list.
 * @req 10
 * @see implementation-plan 2A.3
 */

/** [VI] Chiều sắp xếp. / [EN] Sort direction. */
export type SortDir = "asc" | "desc";

/** [VI] Cột đang sắp xếp và chiều. / [EN] The column being sorted and its direction. */
export interface SortState {
  key: string;
  dir: SortDir;
}

const collator = new Intl.Collator("vi", { sensitivity: "base", numeric: true });

const isEmpty = (value: unknown) => value === null || value === undefined || value === "";

const asText = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint")
    return String(value);
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value);
};

/**
 * [VI] So sánh hai giá trị ô: số với số, ngày với ngày, còn lại so chuỗi theo tiếng Việt. Ô trống luôn xếp cuối.
 * [EN] Compares two cell values: numbers as numbers, dates as dates, the rest as Vietnamese strings. Empty cells
 *      always sort last.
 * @req 10
 */
export function compareValues(a: unknown, b: unknown): number {
  if (isEmpty(a) || isEmpty(b)) return isEmpty(a) === isEmpty(b) ? 0 : isEmpty(a) ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return collator.compare(asText(a), asText(b));
}

/**
 * [VI] Sắp xếp bản sao của danh sách (không sửa mảng gốc), giữ thứ tự cũ khi bằng nhau. Ô trống vẫn ở cuối dù sắp
 *      giảm dần.
 * [EN] Sorts a copy of the rows (the input is untouched), stable on ties. Empty cells stay last even when sorting
 *      descending.
 * @req 10
 */
export function sortRows<T>(
  rows: readonly T[],
  sort: SortState | undefined,
  valueOf: (row: T, key: string) => unknown,
): T[] {
  if (!sort) return [...rows];
  const sign = sort.dir === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, value: valueOf(row, sort.key) }))
    .sort((x, y) => {
      if (isEmpty(x.value) !== isEmpty(y.value)) return isEmpty(x.value) ? 1 : -1;
      return sign * compareValues(x.value, y.value) || x.index - y.index;
    })
    .map((entry) => entry.row);
}

/**
 * [VI] Bấm tiêu đề cột: lần 1 tăng dần, lần 2 giảm dần, lần 3 bỏ sắp xếp. Bấm cột khác thì bắt đầu lại tăng dần.
 * [EN] Clicking a column header: first ascending, then descending, then unsorted. Another column starts ascending.
 * @req 10
 */
export function nextSort(current: SortState | undefined, key: string): SortState | undefined {
  if (current?.key !== key) return { key, dir: "asc" };
  return current.dir === "asc" ? { key, dir: "desc" } : undefined;
}

/** [VI] Kết quả cắt một trang. / [EN] The result of slicing one page. */
export interface PageSlice<T> {
  rows: T[];
  page: number;
  pageCount: number;
  total: number;
}

/**
 * [VI] Cắt một trang; số trang ngoài khoảng thì kéo về trang gần nhất. Danh sách rỗng vẫn có 1 trang.
 * [EN] Slices one page; an out-of-range page is clamped to the nearest one. An empty list still has 1 page.
 * @req 10
 */
export function paginate<T>(rows: readonly T[], page: number, pageSize: number): PageSlice<T> {
  const size = Math.max(1, Math.floor(pageSize));
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(pageCount, Math.max(1, Math.floor(page) || 1));
  return {
    rows: rows.slice((current - 1) * size, current * size),
    page: current,
    pageCount,
    total: rows.length,
  };
}

/**
 * [VI] Dãy số trang rút gọn: luôn có trang đầu, trang cuối, trang hiện tại và `span` trang hai bên; khoảng bị bỏ ghi
 *      là "gap" (hiện dấu …). Ví dụ trang 6/20 → 1 … 5 6 7 … 20.
 * [EN] A compact page list: always the first, last and current page plus `span` pages either side; skipped runs become
 *      "gap" (shown as …). For example page 6 of 20 → 1 … 5 6 7 … 20.
 * @req 10
 */
export function pageWindow(page: number, pageCount: number, span = 1): (number | "gap")[] {
  const out: (number | "gap")[] = [];
  let last = 0;
  for (let n = 1; n <= pageCount; n += 1) {
    if (n === 1 || n === pageCount || Math.abs(n - page) <= span) {
      // [VI] Khoảng chỉ thiếu đúng 1 số thì ghi luôn số đó, không ghi dấu …. / [EN] A run missing a single number shows it instead of ….
      if (n - last === 2) out.push(n - 1);
      else if (n - last > 2) out.push("gap");
      out.push(n);
      last = n;
    }
  }
  return out;
}
