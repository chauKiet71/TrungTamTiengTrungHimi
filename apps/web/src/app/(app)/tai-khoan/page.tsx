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
 * [VI] G4-06: thẻ "Thông báo trên thiết bị này" bật/tắt thông báo đẩy (chỉ hiện khi máy chủ đã có khóa VAPID).
 * [EN] G4-06: a "Notifications on this device" card toggling push (shown only once the server has VAPID keys).
 * [VI] G2-09: thẻ "Ảnh đại diện" (đổi ảnh, gỡ ảnh, báo đang kiểm tra tự động (G5-04), chờ duyệt hoặc lý do bị từ chối).
 * [EN] G2-09: an "Avatar" card (change, remove, a being-scanned (G5-04) or pending notice, or the reject reason).
 * @req 3A, 3B, 3C, 6.1, 10
 */
import { myPhotoState, photoRuntime, type MyPhotoState } from "@ttt/domain/accounts";
import { pushPublicKey } from "@ttt/domain/notifications";
import { myStudentProfile, type MyStudentProfileView } from "@ttt/domain/students";
import { myTeacherProfile, type TeacherProfileView } from "@ttt/domain/teachers";
import { formatCalendarDate, ROLE_LABEL_VI } from "@ttt/shared";
import { Avatar, Badge, Button, NoticeBox } from "@ttt/ui";
import {
  ChevronRight,
  FileText,
  GraduationCap,
  BellRing,
  Hourglass,
  ImageIcon,
  LogOut,
  Presentation,
  ShieldCheck,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ChangePhotoForm, RemovePhotoButton } from "@/components/photo/photo-controls";
import { PushSwitch } from "@/components/push/push-switch";
import { ThemeChooser } from "@/components/shell/theme-toggle";
import { signOutAction } from "@/lib/auth-actions";
import { avatarSrc, PHOTO_DONE } from "@/lib/photo-messages";
import { requireSession } from "@/lib/session";
import { LEVEL_LABEL, STUDENT_STATUS } from "@/lib/student-messages";
import { CONTRACT_STATE, formatPayRate, TEACHER_STATUS } from "@/lib/teacher-messages";
import { studentsDeps, teachersDeps } from "@/lib/runtime";

export const metadata: Metadata = { title: "Tài khoản của tôi" };

/**
 * [VI] Trang "Tôi". / [EN] The "Me" page.
 * @req 3A, 10
 */
export default function MePage(props: PageProps<"/tai-khoan">) {
  return (
    <Suspense fallback={<MeSkeleton />}>
      <MeScreen {...props} />
    </Suspense>
  );
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Nội dung theo người dùng. / [EN] Per-user content.
 * @req 3A, 10
 */
async function MeScreen({ searchParams }: PageProps<"/tai-khoan">) {
  const session = await requireSession();
  const { user } = session;
  const [photo, query] = await Promise.all([myPhotoState(photoRuntime(), session), searchParams]);
  const photoDone = PHOTO_DONE[first(query.anh) ?? ""];
  const vapidKey = pushPublicKey();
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
        <Avatar name={user.displayName} size="lg" src={avatarSrc(photo.currentPhotoId)} />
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

      <PhotoCard name={user.displayName} photo={photo} done={photoDone} />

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

      {vapidKey ? (
        <section
          id="thong-bao-day"
          aria-labelledby="push-title"
          className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
        >
          <h2 id="push-title" className="flex items-center gap-2 font-semibold">
            <BellRing className="size-5 text-brand" aria-hidden />
            Thông báo trên thiết bị này
          </h2>
          <div className="mt-3">
            <PushSwitch publicKey={vapidKey} />
          </div>
        </section>
      ) : null}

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
 * [VI] Thẻ ảnh đại diện: ảnh đang dùng, ảnh chờ duyệt (chỉ mình và Giáo vụ thấy), lý do bị từ chối, đổi và gỡ ảnh.
 * [EN] The avatar card: the photo in use, a pending photo (only oneself and staff see it), the reject reason, change
 *      and remove.
 * @req 6.1
 */
function PhotoCard({
  name,
  photo,
  done,
}: {
  name: string;
  photo: MyPhotoState;
  done: string | undefined;
}) {
  return (
    <section
      id="anh-dai-dien"
      aria-labelledby="photo-title"
      className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="photo-title" className="flex items-center gap-2 font-semibold">
          <ImageIcon className="size-5 text-brand" aria-hidden />
          Ảnh đại diện
        </h2>
        {photo.currentPhotoId || photo.pending ? <RemovePhotoButton /> : null}
      </div>
      <div className="mt-4 space-y-3">
        {done ? <NoticeBox tone="success" title={done} live /> : null}
        {photo.pending ? (
          <div className="flex items-center gap-3 rounded-ctl bg-warning-soft px-3.5 py-3 text-[15px]">
            <Avatar name={name} size="lg" src={avatarSrc(photo.pending.id)} />
            <p className="flex items-start gap-1.5">
              <Hourglass className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              {photo.pending.checking
                ? "Ảnh mới đang được kiểm tra tự động, thường mất vài phút. Trong lúc chờ, mọi người vẫn thấy ảnh cũ."
                : "Ảnh mới cần Giáo vụ xem lại trước khi dùng. Trong lúc chờ, mọi người vẫn thấy ảnh cũ."}
            </p>
          </div>
        ) : null}
        {photo.rejected ? (
          <NoticeBox tone="warning" title="Ảnh gần nhất chưa được duyệt.">
            Lý do: {photo.rejected.reason}. Bạn chọn ảnh khác rồi gửi lại nhé.
          </NoticeBox>
        ) : null}
        <ChangePhotoForm
          name={name}
          currentSrc={avatarSrc(photo.currentPhotoId)}
          autoApproved={photo.autoApproved}
        />
      </div>
    </section>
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
