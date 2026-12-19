/**
 * [VI] Trang "Tài liệu" (3H, G2-08) cho GV và HV: các lớp có tài liệu mà người xem được mở (GV: lớp đang phụ trách; HV:
 *      lớp đang học, kể cả lớp đã kết thúc trong 90 ngày). Mỗi lớp hiện số tài liệu, lần tải lên gần nhất và trạng thái
 *      (đang mở / chỉ còn xem đến ngày ...). Admin vào thì chuyển sang trang "Lớp học" (xem tài liệu trong từng lớp).
 * [EN] The "Materials" page (3H, G2-08) for teachers and students: the classes whose materials the viewer may open
 *      (teachers: classes they teach; students: classes they attend, ended ones within 90 days). Each class shows its
 *      material count, the latest upload and its state (open / viewable until ...). Admins are sent to "Classes".
 * @req 3H, 5, 7
 */
import { materialsRuntime, myMaterialClasses, type MaterialClassRow } from "@ttt/domain/materials";
import { Badge } from "@ttt/ui";
import { ArrowLeft, ChevronRight, FolderOpen, Library } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CLASSES_PAGE } from "@/lib/class-messages";
import { accessNote, classMaterialsHref } from "@/lib/material-messages";
import { shortWhen } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Tài liệu" };

/**
 * [VI] Trang tổng hợp tài liệu. / [EN] The materials overview page.
 * @req 3H
 */
export default function MaterialsPage() {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-48 rounded" />
          <div className="skeleton mt-6 h-24 rounded-card" />
          <div className="skeleton h-24 rounded-card" />
        </div>
      }
    >
      <MaterialsScreen />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên và các lớp có tài liệu. / [EN] Reads the session and the classes with materials.
 * @req 3H, 7
 */
async function MaterialsScreen() {
  const session = await requireSession();
  const rows = await myMaterialClasses(materialsRuntime(), session);
  if (rows === null) redirect(CLASSES_PAGE);
  const isTeacher = session.user.roles.includes("TEACHER");

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {isTeacher ? "Hôm nay" : "Trang chủ"}
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Tài liệu</h1>
      <p className="mt-2 text-muted">
        {isTeacher
          ? "Chọn lớp để tải tài liệu lên hoặc xem lại tài liệu đã gửi."
          : "Tài liệu giáo viên gửi cho các lớp bạn đang học."}
      </p>

      {rows.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
            <Library className="size-6" aria-hidden />
          </span>
          <p className="mt-3 font-semibold">Chưa có lớp nào.</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            {isTeacher
              ? "Khi Giáo vụ xếp bạn vào lớp, bạn tải tài liệu cho lớp ở đây."
              : "Khi bạn được xếp vào lớp, tài liệu của lớp sẽ hiện ở đây."}
          </p>
        </div>
      ) : (
        <ul className="mt-8 space-y-3">
          {rows.map((row) => (
            <ClassRowCard key={row.id} row={row} />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * [VI] Một lớp trong danh sách, bấm để mở tài liệu của lớp. / [EN] One class row, linking to its materials.
 * @req 3H, 5
 */
function ClassRowCard({ row }: { row: MaterialClassRow }) {
  const note = accessNote(row.access, row.readableUntil);
  return (
    <li>
      <Link
        href={classMaterialsHref(row.id)}
        className="group flex items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-card transition-colors duration-150 hover:bg-surface-2 sm:p-5"
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-ctl bg-surface-2 text-brand group-hover:bg-surface">
          <FolderOpen className="size-6" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-heading text-lg leading-tight">{row.name}</span>
          <span className="mt-0.5 block text-sm text-muted">
            {row.courseName ?? "Lớp học"}
            {" · "}
            <span className="tabular-nums">
              {row.count === 0 ? "chưa có tài liệu" : `${String(row.count)} tài liệu`}
            </span>
            {row.latestAt ? (
              <span className="tabular-nums"> · mới nhất {shortWhen(row.latestAt)}</span>
            ) : null}
          </span>
          {note ? <span className="mt-1.5 block text-sm text-warning">{note}</span> : null}
        </span>
        {/* [VI] Điện thoại hẹp: ẩn nhãn "Tải lên được" để tên lớp đủ chỗ. / [EN] Narrow phones hide the "can upload"
            label so the class name has room. */}
        {row.canUpload ? (
          <span className="hidden sm:block">
            <Badge tone="brand">Tải lên được</Badge>
          </span>
        ) : row.access === "readonly" ? (
          <Badge tone="neutral" className="shrink-0">
            Chỉ xem
          </Badge>
        ) : null}
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}
