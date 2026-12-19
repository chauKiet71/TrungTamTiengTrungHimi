/**
 * [VI] Trang "Hồ sơ giáo viên" của chính GV (3C, G2-02): thông tin, bằng cấp, hợp đồng (mở được file của mình) và mức
 *      lương của mình. Chỉ xem, không sửa: muốn sửa thì báo Giáo vụ. Không phải GV có hồ sơ thì 404.
 * [EN] The teacher's own "Teacher profile" page (3C, G2-02): details, qualifications, contracts (their own files open)
 *      and their own pay. Read-only: changes go through staff. Anyone who is not a teacher with a profile gets a 404.
 * @req 3C, 7
 */
import { myTeacherProfile } from "@ttt/domain/teachers";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TeacherCards } from "@/components/teacher/teacher-cards";
import { requireSession } from "@/lib/session";
import { teachersDeps } from "@/lib/runtime";

export const metadata: Metadata = { title: "Hồ sơ giáo viên" };

const VN_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });

/**
 * [VI] Trang hồ sơ GV của chính mình. / [EN] The teacher's own profile page.
 * @req 3C
 */
export default function MyTeacherProfilePage() {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton h-80 rounded-card" />
        </div>
      }
    >
      <MyTeacherScreen />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên và hồ sơ GV. / [EN] Reads the session and teacher profile.
 * @req 3C
 */
async function MyTeacherScreen() {
  const session = await requireSession();
  const profile = await myTeacherProfile(teachersDeps(), session);
  if (!profile) notFound();
  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/tai-khoan"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Tài khoản của tôi
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Hồ sơ giáo viên</h1>
      <p className="mt-2 max-w-prose text-muted">
        Thông tin chưa đúng? Báo Giáo vụ để sửa giúp bạn. Mức lương và hợp đồng chỉ bạn và Chủ TT
        xem được.
      </p>
      <div className="mt-8">
        <TeacherCards profile={profile} today={VN_DATE.format(new Date())} />
      </div>
    </div>
  );
}
