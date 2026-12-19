/**
 * [VI] Hồ sơ một GV (3C, G2-02) cho Chủ TT, Giáo vụ và chính GV đó. Thẻ "Thông tin" (liên lạc, chuyên môn, ngày vào làm,
 *      tài khoản), "Bằng cấp" (xem scan, thêm, xóa), "Hợp đồng" (tình trạng; chỉ Chủ TT và chính GV mở được file) và
 *      "Lương" (chỉ khi máy chủ trả dữ liệu lương: Chủ TT hoặc chính GV). Nút chỉ hiện khi người xem làm được việc đó.
 *      Người khác vào hoặc GV không có thì 404.
 * [EN] One teacher's profile (3C, G2-02) for owners, staff and the teacher themself. Cards: "Details" (contacts,
 *      specialisation, start date, account), "Qualifications" (view scan, add, remove), "Contracts" (state; only owners
 *      and the teacher open files) and "Pay" (only when the server returns pay: owners or the teacher). Buttons show
 *      only when the viewer may act. Anyone else, or an unknown teacher, gets a 404.
 * @req 3C, 7, 10
 */
import { teacherProfile } from "@ttt/domain/teachers";
import { Avatar, Badge, NoticeBox } from "@ttt/ui";
import { ArrowLeft, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireSession } from "@/lib/session";
import { TEACHER_DONE, TEACHER_STATUS, TEACHERS_PAGE } from "@/lib/teacher-messages";
import { TeacherCards } from "@/components/teacher/teacher-cards";
import { TeacherStatusChange } from "./status-change";
import { teachersDeps } from "@/lib/runtime";

export const metadata: Metadata = { title: "Hồ sơ giáo viên" };

const VN_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang hồ sơ GV. / [EN] The teacher profile page.
 * @req 3C
 */
export default function TeacherPage(props: PageProps<"/quan-tri/giao-vien/[id]">) {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <TeacherScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, hồ sơ, lời báo. / [EN] Reads the session, profile and notice.
 * @req 3C, 7
 */
async function TeacherScreen({ params, searchParams }: PageProps<"/quan-tri/giao-vien/[id]">) {
  const session = await requireSession();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const result = await teacherProfile(teachersDeps(), session, id);
  if (!result.ok) notFound();
  const profile = result.profile;
  const status = TEACHER_STATUS[profile.status];
  const done = TEACHER_DONE[first(query.xong) ?? ""];
  const backHref = profile.can.canManage ? TEACHERS_PAGE : "/tai-khoan";

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={backHref}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {profile.can.canManage ? "Giáo viên" : "Tài khoản của tôi"}
      </Link>

      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={profile.fullName} size="lg" />
          <div className="min-w-0">
            <h1 className="font-heading text-3xl leading-tight break-words">{profile.fullName}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">
              <span>{profile.specialization ?? "Chưa ghi chuyên môn"}</span>
              <Badge tone={status.tone}>{status.label}</Badge>
            </div>
          </div>
        </div>
        {profile.can.canManage ? (
          <div className="flex flex-wrap gap-2">
            {profile.can.isSelf ? null : (
              <TeacherStatusChange
                teacherId={profile.id}
                teacherName={profile.fullName}
                current={profile.status}
              />
            )}
            <Link
              href={`${TEACHERS_PAGE}/${profile.id}/sua`}
              className="inline-flex min-h-11 items-center gap-2 rounded-ctl bg-cta px-4 text-[15px] font-semibold whitespace-nowrap text-cta-fg transition-colors duration-150 hover:bg-cta-hover"
            >
              <Pencil className="size-5" aria-hidden />
              Sửa hồ sơ
            </Link>
          </div>
        ) : null}
      </header>

      {done ? (
        <div className="mt-6">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      <div className="mt-8">
        <TeacherCards profile={profile} today={VN_DATE.format(new Date())} />
      </div>
    </div>
  );
}

/** [VI] Khung chờ. / [EN] Placeholder. */
function ProfileSkeleton() {
  return (
    <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
      <div className="skeleton h-4 w-24 rounded" />
      <div className="flex items-center gap-4">
        <div className="skeleton size-12 rounded-full" />
        <div className="skeleton h-9 w-64 rounded" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[1fr_22rem]">
        <div className="skeleton h-72 rounded-card" />
        <div className="skeleton h-56 rounded-card" />
      </div>
    </div>
  );
}
