/**
 * [VI] Hồ sơ một HV cho Chủ TT và Giáo vụ (3B, 3M, G2-01): họ tên, mã, tuổi, trình độ, trạng thái, tài khoản, đồng ý
 *      phụ huynh (HV dưới 18), lịch sử trạng thái (ai đổi, lý do) và lịch sử lớp. Liên lạc ẩn sau nút "Xem liên lạc"
 *      (ghi nhật ký). Nút "Sửa hồ sơ" và "Đổi trạng thái". Lưu/đổi xong thì hiện lời báo ở đầu trang. Người khác vào
 *      hoặc HV không có thì 404.
 * [EN] One student's profile for owners and staff (3B, 3M, G2-01): name, code, age, level, status, account, parental
 *      consent (under 18), status history (who and why) and class history. Contacts sit behind "Show contacts"
 *      (audited). "Edit profile" and "Change status" buttons. A notice shows after saving or changing. Anyone else, or
 *      an unknown student, gets a 404.
 * [VI] G2-07: thẻ "Học phí" liệt kê các khoản thu của HV (còn lại, trạng thái), bấm vào mở khoản thu.
 * [EN] G2-07: a "Tuition" card lists the student's charges (remaining, state); each opens the charge.
 * @req 3B, 3M, 10, I.2
 */
import { studentProfile, type StudentProfileView } from "@ttt/domain/students";
import {
  balanceLedger,
  studentCharges,
  studentRefunds,
  tuitionRuntime,
  type ChargeView,
} from "@ttt/domain/tuition";
import { formatCalendarDate, formatVnTimestamp } from "@ttt/shared";
import { Avatar, Badge, NoticeBox } from "@ttt/ui";
import {
  ArrowLeft,
  BookOpen,
  CircleCheck,
  Clock3,
  FileSignature,
  History,
  KeyRound,
  Pencil,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { BalanceLedger } from "@/components/academic/balance-ledger";
import { STATUS_BADGE } from "@/lib/account-messages";
import { CLASSES_PAGE, ENROLLMENT_STATE } from "@/lib/class-messages";
import { requireSession } from "@/lib/session";
import {
  LEVEL_LABEL,
  statusDoneText,
  STUDENT_STATUS,
  STUDENT_STATUS_PARAM,
  STUDENTS_PAGE,
  type StudentStatusKey,
} from "@/lib/student-messages";
import { CHARGE_STATE, chargeHref, formatVnd } from "@/lib/tuition-messages";
import { ContactCard } from "./contact-card";
import { StatusChange } from "./status-change";
import { studentsDeps } from "@/lib/runtime";

export const metadata: Metadata = { title: "Hồ sơ học viên" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const ACCOUNT_CHANGES = ["deactivated", "reactivated", "none"] as const;

/**
 * [VI] Trang hồ sơ HV. / [EN] The student profile page.
 * @req 3B
 */
export default function StudentPage(props: PageProps<"/quan-tri/hoc-vien/[id]">) {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <StudentScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, hồ sơ, lời báo. / [EN] Reads the session, profile and notice.
 * @req 3B, 7
 */
async function StudentScreen({ params, searchParams }: PageProps<"/quan-tri/hoc-vien/[id]">) {
  const session = await requireSession();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const result = await studentProfile(await studentsDeps(), session, id);
  if (!result.ok) notFound();
  const profile = result.profile;
  const tuitionDeps = tuitionRuntime();
  const [tuition, ledger, refunds] = await Promise.all([
    studentCharges(tuitionDeps, session, profile.id),
    balanceLedger(tuitionDeps, session, { studentId: profile.id }),
    studentRefunds(tuitionDeps.db, profile.id),
  ]);
  const status = STUDENT_STATUS[profile.status];

  const saved = first(query["da-luu"]);
  const changedTo = (Object.keys(STUDENT_STATUS_PARAM) as StudentStatusKey[]).find(
    (key) => STUDENT_STATUS_PARAM[key] === first(query.doi),
  );
  const accountChange = ACCOUNT_CHANGES.find((value) => value === first(query.tk)) ?? "none";

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={STUDENTS_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Học viên
      </Link>

      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={profile.fullName} size="lg" />
          <div className="min-w-0">
            <h1 className="font-heading text-3xl leading-tight break-words">{profile.fullName}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">
              <span className="font-mono">{profile.code}</span>
              <span aria-hidden>·</span>
              <span>{profile.age} tuổi</span>
              <span aria-hidden>·</span>
              <span>{profile.level ? LEVEL_LABEL[profile.level] : "Chưa xếp trình độ"}</span>
              <Badge tone={status.tone}>{status.label}</Badge>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusChange
            studentId={profile.id}
            studentName={profile.fullName}
            current={profile.status}
            next={profile.nextStatuses}
            hasAccount={profile.account !== null}
          />
          <Link
            href={`${STUDENTS_PAGE}/${profile.id}/sua`}
            className="inline-flex min-h-11 items-center gap-2 rounded-ctl bg-cta px-4 text-[15px] font-semibold whitespace-nowrap text-cta-fg transition-colors duration-150 hover:bg-cta-hover"
          >
            <Pencil className="size-5" aria-hidden />
            Sửa hồ sơ
          </Link>
        </div>
      </header>

      {saved === "1" ? (
        <div className="mt-6">
          <NoticeBox tone="success" title="Đã lưu hồ sơ." />
        </div>
      ) : saved === "0" ? (
        <div className="mt-6">
          <NoticeBox tone="info" title="Không có gì thay đổi." />
        </div>
      ) : null}
      {changedTo ? (
        <div className="mt-6">
          <NoticeBox tone="success" title={statusDoneText(changedTo, accountChange)} />
        </div>
      ) : null}

      {/* [VI] Màn hẹp: Thông tin → Liên lạc → Lịch sử. Từ 1280px: hai cột, Liên lạc ở cột phải.
          [EN] Narrow: Details → Contacts → History. From 1280px: two columns, Contacts on the right. */}
      <div className="mt-8 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="xl:col-start-1">
          <InfoCard profile={profile} />
        </div>
        <div className="space-y-5 xl:col-start-2 xl:row-span-2 xl:row-start-1">
          <ContactCard studentId={profile.id} />
          {tuition.ok ? <TuitionCard charges={tuition.charges} /> : null}
          {ledger.ok ? <BalanceLedger ledger={ledger.view} refunds={refunds} staffView /> : null}
          {profile.minor ? <ConsentCard profile={profile} /> : null}
        </div>
        <div className="space-y-5 xl:col-start-1">
          <StatusHistory profile={profile} />
          <ClassHistory profile={profile} />
        </div>
      </div>
    </div>
  );
}

/** [VI] Khung thẻ có tiêu đề. / [EN] A titled card. */
function Card({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  const titleId = `card-${title.replaceAll(" ", "-")}`;
  return (
    <section
      aria-labelledby={titleId}
      className="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <h2 id={titleId} className="flex items-center gap-2 font-heading text-xl">
        {icon}
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/**
 * [VI] Thông tin chung và tài khoản. / [EN] General details and the account.
 */
function InfoCard({ profile }: { profile: StudentProfileView }) {
  const account = profile.account;
  const accountBadge = account
    ? STATUS_BADGE[account.status as keyof typeof STATUS_BADGE]
    : undefined;
  return (
    <Card title="Thông tin" icon={<BookOpen className="size-5 text-brand" aria-hidden />}>
      <dl className="grid gap-x-6 gap-y-4 text-[15px] sm:grid-cols-2">
        <Item label="Ngày sinh">
          {formatCalendarDate(profile.dateOfBirth)}{" "}
          <span className="text-muted">({profile.age} tuổi)</span>
        </Item>
        <Item label="Trình độ">
          {profile.level ? (
            LEVEL_LABEL[profile.level]
          ) : (
            <span className="text-muted">Chưa xếp</span>
          )}
        </Item>
        <Item label="Tài khoản">
          {account ? (
            <span className="flex flex-wrap items-center gap-2">
              <Link
                href={`/quan-tri/tai-khoan?q=${encodeURIComponent(account.username)}`}
                className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold break-all text-brand underline-offset-4 hover:underline"
              >
                <KeyRound className="size-4" aria-hidden />
                {account.username}
              </Link>
              {accountBadge ? (
                <Badge tone={accountBadge.tone === "muted" ? "neutral" : accountBadge.tone}>
                  {accountBadge.label}
                </Badge>
              ) : null}
            </span>
          ) : (
            <span className="text-muted">Chưa có tài khoản</span>
          )}
        </Item>
        <Item label="Hồ sơ tạo lúc">{formatVnTimestamp(profile.createdAt)}</Item>
        <div className="sm:col-span-2">
          <Item label="Ghi chú">
            {profile.note ? (
              <span className="whitespace-pre-line">{profile.note}</span>
            ) : (
              <span className="text-muted">Chưa có ghi chú</span>
            )}
          </Item>
        </div>
      </dl>
    </Card>
  );
}

/** [VI] Một cặp nhãn - giá trị. / [EN] One label/value pair. */
function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

/**
 * [VI] Lịch sử trạng thái dạng dòng thời gian, mới nhất trước. / [EN] Status history as a timeline, newest first.
 * @req 3B
 */
function StatusHistory({ profile }: { profile: StudentProfileView }) {
  return (
    <Card title="Lịch sử trạng thái" icon={<History className="size-5 text-brand" aria-hidden />}>
      <ol className="relative space-y-4 border-l border-line pl-5">
        {profile.statusHistory.map((change, index) => (
          <li key={change.id} className="relative">
            <span
              aria-hidden
              className={`absolute top-1.5 -left-[1.6rem] size-3 rounded-full border-2 border-surface ${index === 0 ? "bg-brand" : "bg-line"}`}
            />
            <p className="font-semibold">
              {change.from ? (
                <>
                  {STUDENT_STATUS[change.from].label} → {STUDENT_STATUS[change.to].label}
                </>
              ) : (
                <>Bắt đầu: {STUDENT_STATUS[change.to].label}</>
              )}
            </p>
            <p className="text-sm text-muted">
              {formatVnTimestamp(change.changedAt)}
              {change.changedBy ? ` · ${change.changedBy}` : ""}
            </p>
            {change.reason ? (
              <p className="mt-1 rounded-ctl bg-surface-2 px-3 py-2 text-sm">
                Lý do: {change.reason}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </Card>
  );
}

/**
 * [VI] Lịch sử lớp (dữ liệu từ module lớp, có từ G2-03). / [EN] Class history (from the classes module, from G2-03).
 * @req 3B
 */
function ClassHistory({ profile }: { profile: StudentProfileView }) {
  return (
    <Card title="Lịch sử lớp" icon={<BookOpen className="size-5 text-brand" aria-hidden />}>
      {profile.classHistory.length === 0 ? (
        <div className="rounded-ctl border border-dashed border-line px-4 py-6 text-center">
          <p className="font-semibold">Chưa học lớp nào.</p>
          <p className="mt-1 text-sm text-muted">Khi HV được xếp vào lớp, các lớp sẽ hiện ở đây.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {profile.classHistory.map((entry) => (
            <li key={entry.classId} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <Link
                  href={`${CLASSES_PAGE}/${entry.classId}`}
                  className="font-semibold underline-offset-4 hover:underline"
                >
                  {entry.className}
                </Link>
                <p className="text-sm text-muted">
                  {entry.courseName ? `${entry.courseName} · ` : ""}
                  {formatCalendarDate(entry.joinedAt)}
                  {entry.leftAt ? ` – ${formatCalendarDate(entry.leftAt)}` : " – nay"}
                </p>
              </div>
              <Badge tone={ENROLLMENT_STATE[entry.state].tone}>
                {ENROLLMENT_STATE[entry.state].label}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * [VI] Các khoản học phí của HV (G2-07). / [EN] The student's tuition charges (G2-07).
 * @req I.2
 */
function TuitionCard({ charges }: { charges: readonly ChargeView[] }) {
  return (
    <Card title="Học phí" icon={<Wallet className="size-5 text-brand" aria-hidden />}>
      {charges.length === 0 ? (
        <p className="text-sm text-muted">Chưa có khoản học phí nào.</p>
      ) : (
        <ul className="divide-y divide-line">
          {charges.map((charge) => (
            <li key={charge.id}>
              <Link
                href={chargeHref(charge.id)}
                className="flex min-h-11 items-center justify-between gap-3 py-2.5 hover:text-brand"
              >
                <span className="min-w-0">
                  <span className="block font-semibold">{charge.className}</span>
                  <span className="block text-sm text-muted tabular-nums">
                    {charge.state === "open" || charge.state === "overdue"
                      ? `Còn ${formatVnd(charge.remainingVnd)}`
                      : formatVnd(charge.amountVnd)}
                  </span>
                </span>
                <Badge tone={CHARGE_STATE[charge.state].tone}>
                  {CHARGE_STATE[charge.state].label}
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * [VI] Tình trạng đồng ý phụ huynh cho HV dưới 18. / [EN] Parental consent state for a minor.
 * @req 3A, 3B
 */
function ConsentCard({ profile }: { profile: StudentProfileView }) {
  return (
    <Card
      title="Đồng ý phụ huynh"
      icon={<FileSignature className="size-5 text-brand" aria-hidden />}
    >
      {profile.consentInForce ? (
        <p className="flex items-start gap-2 text-[15px]">
          <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
          Đã có đồng ý của phụ huynh.
        </p>
      ) : profile.endedAt ? (
        // [VI] HV đã nghỉ/hoàn thành không nằm trong hàng chờ; học lại thì mới cần ghi nhận.
        // [EN] Ended students are not in the queue; consent is only needed if they come back.
        <p className="flex items-start gap-2 text-[15px] text-muted">
          <Clock3 className="mt-0.5 size-5 shrink-0" aria-hidden />
          Chưa có đồng ý. Khi HV học lại, ghi nhận đồng ý ở hàng chờ để mở tài khoản.
        </p>
      ) : (
        <div className="space-y-3">
          <p className="flex items-start gap-2 text-[15px]">
            <Clock3 className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
            Chưa có đồng ý. HV dưới 18 tuổi chưa đăng nhập được.
          </p>
          <Link
            href="/quan-tri/dong-y-phu-huynh"
            className="inline-flex min-h-11 items-center gap-2 rounded-ctl border border-line px-3.5 text-sm font-semibold hover:bg-surface-2"
          >
            Ghi nhận đồng ý
          </Link>
        </div>
      )}
    </Card>
  );
}

/**
 * [VI] Khung chờ. / [EN] Placeholder.
 */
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
