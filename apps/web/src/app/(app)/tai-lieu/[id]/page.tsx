/**
 * [VI] Trang tài liệu của một lớp (3H, G2-08): đầu trang tên lớp, khóa, ghi chú khi lớp đã kết thúc (còn xem đến ngày
 *      nào); nút "Tải tài liệu lên" cho GV đang phụ trách và admin khi lớp đang mở; danh sách tài liệu mới trước, mỗi tài
 *      liệu có loại file, dung lượng, người gửi, thời điểm, nút Mở (link tạm 5 phút) và Xóa (người gửi hoặc admin).
 *      Không phải thành viên lớp thì 404 như lớp không có.
 * [EN] One class's materials page (3H, G2-08): header with class name, course, and a note once the class has ended
 *      (viewable until when); an "Upload material" button for the current teacher and admins while the class is open;
 *      materials newest first, each with its file type, size, uploader, time, an Open button (5-minute link) and a
 *      Delete button (uploader or admin). Non-members get a 404 as if the class did not exist.
 * @req 3H, 5, 6.1, 7, 9
 */
import { classMaterials, materialsRuntime, type MaterialView } from "@ttt/domain/materials";
import { formatVnTimestamp } from "@ttt/shared";
import { Badge, NoticeBox } from "@ttt/ui";
import { ArrowLeft, FileText, Info, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  DeleteMaterialButton,
  OpenMaterialButton,
  UploadMaterialButton,
} from "@/components/material/material-controls";
import { CLASSES_PAGE } from "@/lib/class-messages";
import {
  accessNote,
  KIND_LOOK,
  MATERIAL_DONE,
  MATERIALS_PAGE,
  sizeText,
} from "@/lib/material-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Tài liệu lớp" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang tài liệu của lớp. / [EN] The class materials page.
 * @req 3H
 */
export default function ClassMaterialsPage(props: PageProps<"/tai-lieu/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton mt-6 h-24 rounded-card" />
          <div className="skeleton h-24 rounded-card" />
        </div>
      }
    >
      <ClassMaterialsScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc tài liệu của lớp (404 khi không phải thành viên). / [EN] Reads the class materials (404 for non-members).
 * @req 3H, 7
 */
async function ClassMaterialsScreen({ params, searchParams }: PageProps<"/tai-lieu/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const query = await searchParams;
  const result = await classMaterials(materialsRuntime(), session, id);
  if (!result.ok) notFound();
  const view = result.view;
  const done = MATERIAL_DONE[first(query.xong) ?? ""];
  const note = accessNote(view.class.access, view.class.readableUntil);
  const back = view.isAdmin
    ? { href: `${CLASSES_PAGE}/${view.class.id}`, label: view.class.name }
    : { href: MATERIALS_PAGE, label: "Tài liệu" };

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={back.href}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {back.label}
      </Link>
      <header className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-muted">Tài liệu lớp</p>
          <h1 className="font-heading text-3xl leading-tight break-words">{view.class.name}</h1>
          <p className="mt-1 text-muted">
            {view.class.courseName ?? "Lớp học"}
            {" · "}
            <span className="tabular-nums">
              {view.items.length === 0
                ? "chưa có tài liệu"
                : `${String(view.items.length)} tài liệu`}
            </span>
          </p>
        </div>
        {view.canUpload ? <UploadMaterialButton classId={view.class.id} /> : null}
      </header>

      <div className="mt-5 space-y-3">
        {done ? <NoticeBox tone="success" title={done} live /> : null}
        {note ? (
          <p className="flex items-start gap-2 rounded-card border border-line bg-surface-2 px-4 py-3 text-[15px]">
            <Info className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
            {note}
          </p>
        ) : null}
      </div>

      {view.items.length === 0 ? (
        <div className="mt-6 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
            <FileText className="size-6" aria-hidden />
          </span>
          <p className="mt-3 font-semibold">Lớp chưa có tài liệu.</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            {view.canUpload
              ? "Bấm “Tải tài liệu lên” để gửi bài giảng, bài tập hoặc file nghe cho cả lớp."
              : "Khi giáo viên gửi tài liệu, tài liệu sẽ hiện ở đây."}
          </p>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {view.items.map((item) => (
            <MaterialRow key={item.id} item={item} />
          ))}
        </ul>
      )}

      <p className="mt-8 flex items-start gap-2 text-sm text-muted">
        <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
        Chỉ học viên, giáo viên của lớp và trung tâm mở được tài liệu. Mỗi lần bấm Mở là một link
        riêng, dùng được 5 phút.
      </p>
    </div>
  );
}

/**
 * [VI] Một tài liệu: loại file, tên, mô tả, dung lượng, người gửi, nút Mở/Xóa. / [EN] One material row.
 * @req 3H, 6.1
 */
function MaterialRow({ item }: { item: MaterialView }) {
  const look = KIND_LOOK[item.kind];
  return (
    <li className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-start gap-3 sm:flex-nowrap">
        <Badge tone={look.tone} className="mt-0.5 shrink-0">
          {look.label}
        </Badge>
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="font-semibold leading-snug break-words">{item.title}</h2>
          {item.description ? (
            <p className="mt-1 text-[15px] break-words whitespace-pre-line">{item.description}</p>
          ) : null}
          <p className="mt-1.5 text-sm text-muted">
            <span className="break-all">{item.fileName}</span>
            {" · "}
            <span className="tabular-nums">{sizeText(item.sizeBytes)}</span>
          </p>
          <p className="text-sm text-muted">
            {item.uploadedByMe ? "Bạn gửi" : item.uploadedByName}
            {" · "}
            <span className="tabular-nums">{formatVnTimestamp(item.createdAt)}</span>
          </p>
        </div>
        <div className="flex w-full items-center justify-end gap-2 sm:w-auto sm:shrink-0">
          {item.canDelete ? <DeleteMaterialButton materialId={item.id} title={item.title} /> : null}
          <OpenMaterialButton materialId={item.id} title={item.title} />
        </div>
      </div>
    </li>
  );
}
