/**
 * [VI] Trang "Tôi" (mục cuối của menu, mọi vai trò): ảnh đại diện chữ cái, tên, tên đăng nhập, vai trò; chọn giao
 *      diện Sáng / Tối / Theo máy; lối vào Bảo mật tài khoản và Điều khoản sử dụng; nút đăng xuất to, dễ thấy trên điện
 *      thoại (thanh dưới đáy không có chỗ cho nút đăng xuất). G2-01: HV thấy thẻ "Hồ sơ học viên" của chính mình (mã,
 *      ngày sinh, trình độ, trạng thái, liên lạc, phụ huynh với số đã che). G2-02: GV thấy thẻ "Hồ sơ giáo viên" (chuyên
 *      môn, hợp đồng, mức lương của mình) và lối vào hồ sơ đầy đủ. Task sau thêm "Thông báo" vào đây.
 * [EN] The "Me" page (last menu item, every role): letter avatar, name, username, roles; Light / Dark / System theme
 *      choice; links to Account security and Terms of use; a large sign-out button that is easy to find on phones (the
 *      bottom bar has no room for one). G2-01: students see their own "Student profile" card (code, birth date, level,
 *      status, contacts, guardians with masked numbers). G2-02: teachers see a "Teacher profile" card (specialisation,
 *      contract, their own pay) linking to the full profile. A later task adds "Notifications" here.
 * @req 3A, 3B, 3C, 10
 */
import { myStudentProfile, type MyStudentProfileView } from "@ttt/domain/students";
import { myTeacherProfile, type TeacherProfileView } from "@ttt/domain/teachers";
import { formatCalendarDate, ROLE_LABEL_VI } from "@ttt/shared";
import { Avatar, Badge, Button } from "@ttt/ui";
import {
  ChevronRight,
  FileText,
  GraduationCap,
  LogOut,
  Presentation,
  ShieldCheck,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ThemeChooser } from "@/components/shell/theme-toggle";
import { signOutAction } from "@/lib/auth-actions";
import { requireSession } from "@/lib/session";
import { LEVEL_LABEL, STUDENT_STATUS } from "@/lib/student-messages";
import { CONTRACT_STATE, formatPayRate, TEACHER_STATUS } from "@/lib/teacher-messages";
import { studentsDeps, teachersDeps } from "@/lib/runtime";

export const metadata: Metadata = { title: "Tài khoản của tôi" };

/**
 * [VI] Trang "Tôi". / [EN] The "Me" page.
 * @req 3A, 10
 */
export default function MePage() {
  return (
    <Suspense fallback={<MeSkeleton />}>
      <MeScreen />
    </Suspense>
  );
}

/**
 * [VI] Nội dung theo người dùng. / [EN] Per-user content.
 * @req 3A, 10
 */
async function MeScreen() {
  const session = await requireSession();
  const { user } = session;
  const student = user.roles.includes("STUDENT")
    ? await myStudentProfile(await studentsDeps(), session)
    : null;
  const teacher = user.roles.includes("TEACHER")
    ? await myTeacherProfile(teachersDeps(), session)
    : null;
  return (
    <div className="rise mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="sr-only">Tài khoản của tôi</h1>
      <section className="flex items-center gap-4 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
        <Avatar name={user.displayName} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading text-2xl leading-tight">{user.displayName}</p>
          <p className="truncate font-mono text-sm text-muted">{user.username}</p>
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Vai trò">
            {user.roles.map((role) => (
              <li key={role}>
                <Badge tone="brand">{ROLE_LABEL_VI[role]}</Badge>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {student ? <StudentCard student={student} /> : null}
      {teacher ? <TeacherCard teacher={teacher} /> : null}

      <section
        aria-labelledby="appearance-title"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
      >
        <h2 id="appearance-title" className="font-semibold">
          Giao diện
        </h2>
        <p className="mt-1 text-sm text-muted">
          &quot;Theo máy&quot; tự chuyển tối khi điện thoại hoặc máy tính của bạn bật chế độ tối.
        </p>
        <div className="mt-4">
          <ThemeChooser />
        </div>
      </section>

      <nav aria-label="Cài đặt khác" className="mt-6">
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
          <MenuRow href="/tai-khoan/bao-mat" icon={<ShieldCheck className="size-5" aria-hidden />}>
            Bảo mật tài khoản
          </MenuRow>
          <MenuRow href="/dieu-khoan" icon={<FileText className="size-5" aria-hidden />}>
            Điều khoản sử dụng
          </MenuRow>
        </ul>
      </nav>

      <form action={signOutAction} className="mt-6">
        <Button type="submit" variant="danger-soft" size="lg" block icon={LogOut}>
          Đăng xuất
        </Button>
      </form>
    </div>
  );
}

/**
 * [VI] Hồ sơ học viên của chính mình. Muốn sửa thì nhờ Giáo vụ (HV không tự sửa hồ sơ).
 * [EN] The student's own profile. Changes go through staff (students do not edit their profile).
 * @req 3B
 */
function StudentCard({ student }: { student: MyStudentProfileView }) {
  const status = STUDENT_STATUS[student.status];
  const rows: [string, ReactNode][] = [
    [
      "Mã học viên",
      <span key="code" className="font-mono">
        {student.code}
      </span>,
    ],
    ["Ngày sinh", formatCalendarDate(student.dateOfBirth)],
    ["Trình độ", student.level ? LEVEL_LABEL[student.level] : "Chưa xếp"],
    ["Số điện thoại", student.phone ?? "Chưa có"],
    ["Email", student.email ?? "Chưa có"],
  ];
  return (
    <section
      aria-labelledby="student-title"
      className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="student-title" className="flex items-center gap-2 font-semibold">
          <GraduationCap className="size-5 text-brand" aria-hidden />
          Hồ sơ học viên
        </h2>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {student.guardians.length > 0 ? (
        <div className="mt-4">
          <p className="text-sm text-muted">Phụ huynh</p>
          <ul className="mt-1 space-y-1 text-[15px]">
            {student.guardians.map((guardian) => (
              <li key={guardian.id}>
                {guardian.fullName}{" "}
                <span className="text-muted">
                  ({guardian.relationship}, {guardian.phone})
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-4 text-sm text-muted">Thông tin chưa đúng? Báo Giáo vụ để sửa giúp bạn.</p>
    </section>
  );
}

/**
 * [VI] Tóm tắt hồ sơ giáo viên của chính mình: chuyên môn, hợp đồng, mức lương (chỉ GV và Chủ TT thấy). Bấm để xem đủ.
 * [EN] The teacher's own profile summary: specialisation, contract, pay (only the teacher and owners see it). Tap for
 *      the full profile.
 * @req 3C
 */
function TeacherCard({ teacher }: { teacher: TeacherProfileView }) {
  const status = TEACHER_STATUS[teacher.status];
  const contract = teacher.currentContract;
  const rows: [string, ReactNode][] = [
    ["Chuyên môn", teacher.specialization ?? "Chưa ghi"],
    ["Bằng cấp", `${String(teacher.qualifications.length)} bằng cấp, chứng chỉ`],
    [
      "Hợp đồng",
      contract ? (
        <Badge key="contract" tone={CONTRACT_STATE[contract.state].tone}>
          {CONTRACT_STATE[contract.state].label}
        </Badge>
      ) : (
        "Chưa có"
      ),
    ],
    [
      "Mức lương",
      teacher.pay?.current ? (
        <span key="pay" className="font-semibold tabular-nums">
          {formatPayRate(teacher.pay.current)}
        </span>
      ) : (
        "Chưa đặt"
      ),
    ],
  ];
  return (
    <section
      aria-labelledby="teacher-title"
      className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="teacher-title" className="flex items-center gap-2 font-semibold">
          <Presentation className="size-5 text-brand" aria-hidden />
          Hồ sơ giáo viên
        </h2>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <Link
        href="/tai-khoan/ho-so-giao-vien"
        className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-[15px] font-semibold text-brand underline-offset-4 hover:underline"
      >
        Xem hồ sơ đầy đủ
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}

/**
 * [VI] Một dòng trong danh sách cài đặt. / [EN] One row of the settings list.
 */
function MenuRow({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-14 items-center gap-3 px-5 font-medium transition-colors duration-150 hover:bg-surface-2"
      >
        <span className="text-muted">{icon}</span>
        <span className="flex-1">{children}</span>
        <ChevronRight className="size-5 text-muted" aria-hidden />
      </Link>
    </li>
  );
}

/**
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function MeSkeleton() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6 sm:py-10" aria-hidden>
      <div className="skeleton h-28 rounded-card" />
      <div className="skeleton h-36 rounded-card" />
      <div className="skeleton h-28 rounded-card" />
    </div>
  );
}
