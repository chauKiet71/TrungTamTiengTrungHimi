/**
 * [VI] Các thẻ của hồ sơ GV (3C, G2-02), dùng chung cho trang quản trị `/quan-tri/giao-vien/[id]` và trang "Hồ sơ giáo
 *      viên" của chính GV. Thẻ "Lương" chỉ hiện khi máy chủ trả dữ liệu lương (Chủ TT hoặc chính GV); nút thêm, xóa,
 *      mở file chỉ hiện khi người xem làm được. Bố cục: màn hẹp xếp dọc, từ 1280px chia hai cột.
 * [EN] Teacher profile cards (3C, G2-02), shared by the admin page `/quan-tri/giao-vien/[id]` and the teacher's own
 *      "Teacher profile" page. The "Pay" card shows only when the server returned pay (owner or the teacher); add,
 *      remove and open-file buttons show only when the viewer may act. Layout: stacked on narrow screens, two columns
 *      from 1280px.
 * @req 3C, 7, 10
 */
import type { ContractView, TeacherProfileView } from "@ttt/domain/teachers";
import { formatCalendarDate } from "@ttt/shared";
import { Badge } from "@ttt/ui";
import {
  Award,
  BadgeCheck,
  CircleUserRound,
  FileText,
  KeyRound,
  Lock,
  Mail,
  Phone,
  School,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { STATUS_BADGE } from "@/lib/account-messages";
import { CLASS_STATUS, CLASSES_PAGE } from "@/lib/class-messages";
import {
  CONTRACT_KIND,
  CONTRACT_STATE,
  formatPayRate,
  PAY_UNIT,
  QUALIFICATION_KIND,
} from "@/lib/teacher-messages";
import { MY_PAY_PAGE, PAYROLL_PAGE } from "@/lib/payroll-messages";
import {
  AddContractDialog,
  AddQualificationDialog,
  OpenFileButton,
  RemoveQualificationButton,
  SetPayDialog,
} from "./teacher-dialogs";

/**
 * [VI] Toàn bộ thẻ hồ sơ GV. `today` là ngày VN dạng YYYY-MM-DD cho các ô ngày.
 * [EN] Every teacher profile card. `today` is the VN date as YYYY-MM-DD for date inputs.
 * @req 3C
 */
export function TeacherCards({ profile, today }: { profile: TeacherProfileView; today: string }) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-5">
        <InfoCard profile={profile} />
        <ClassesCard profile={profile} />
        <QualificationsCard profile={profile} today={today} />
      </div>
      <div className="space-y-5">
        <ContractCard profile={profile} today={today} />
        {profile.pay ? <PayCard profile={profile} today={today} /> : null}
      </div>
    </div>
  );
}

/**
 * [VI] Lớp GV đang và đã phụ trách (G2-03). Admin bấm tên lớp để mở trang lớp; GV xem hồ sơ mình thì chỉ đọc.
 * [EN] Classes the teacher teaches and taught (G2-03). Admins click a class name to open it; teachers viewing their
 *      own profile only read.
 * @req 3C, 3D
 */
function ClassesCard({ profile }: { profile: TeacherProfileView }) {
  const current = profile.classes.filter((entry) => entry.unassignedAt === null);
  const past = profile.classes.filter((entry) => entry.unassignedAt !== null);
  const name = (entry: TeacherProfileView["classes"][number]) =>
    profile.can.canManage ? (
      <Link
        href={`${CLASSES_PAGE}/${entry.classId}`}
        className="font-semibold underline-offset-4 hover:underline"
      >
        {entry.className}
      </Link>
    ) : (
      <span className="font-semibold">{entry.className}</span>
    );
  return (
    <Card
      id="classes-title"
      title="Lớp phụ trách"
      icon={<School className="size-5 text-brand" aria-hidden />}
    >
      {current.length === 0 ? (
        <p className="rounded-ctl border border-dashed border-line px-4 py-4 text-center text-[15px] text-muted">
          Chưa phụ trách lớp nào.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {current.map((entry) => (
            <li key={entry.classId} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                {name(entry)}
                <p className="text-sm text-muted">
                  {entry.courseName ?? "Lớp học"} · {entry.studentCount} HV · từ{" "}
                  {formatCalendarDate(entry.assignedAt)}
                </p>
              </div>
              <Badge tone={CLASS_STATUS[entry.classStatus].tone}>
                {CLASS_STATUS[entry.classStatus].label}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {past.length > 0 ? (
        <details className="mt-3 border-t border-line pt-2">
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-brand">
            Đã phụ trách trước đây ({past.length})
          </summary>
          <ul className="space-y-1.5 text-sm">
            {past.map((entry) => (
              <li
                key={`${entry.classId}-${entry.assignedAt.toISOString()}`}
                className="flex justify-between gap-3"
              >
                <span className="truncate">{entry.className}</span>
                <span className="shrink-0 text-muted tabular-nums">
                  {formatCalendarDate(entry.assignedAt)} –{" "}
                  {entry.unassignedAt ? formatCalendarDate(entry.unassignedAt) : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Card>
  );
}

/** [VI] Khung thẻ có tiêu đề và nút. / [EN] A titled card with an action. */
function Card({
  id,
  title,
  icon,
  action,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="flex items-center gap-2 font-heading text-xl">
          {icon}
          {title}
        </h2>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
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

const Missing = ({ text = "Chưa có" }: { text?: string }) => (
  <span className="text-muted">{text}</span>
);

const formatPhone = (phone: string) =>
  /^\d{10}$/.test(phone) ? `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}` : phone;

/**
 * [VI] Thông tin chung, liên lạc và tài khoản. / [EN] General details, contacts and account.
 */
function InfoCard({ profile }: { profile: TeacherProfileView }) {
  const account = profile.account;
  const accountBadge = account
    ? STATUS_BADGE[account.status as keyof typeof STATUS_BADGE]
    : undefined;
  return (
    <Card
      id="teacher-info"
      title="Thông tin"
      icon={<CircleUserRound className="size-5 text-brand" aria-hidden />}
    >
      <dl className="grid gap-x-6 gap-y-4 text-[15px] sm:grid-cols-2">
        <Item label="Số điện thoại">
          {profile.phone ? (
            <a
              href={`tel:${profile.phone}`}
              className="inline-flex items-center gap-1.5 font-semibold text-brand underline-offset-4 hover:underline"
            >
              <Phone className="size-4" aria-hidden />
              {formatPhone(profile.phone)}
            </a>
          ) : (
            <Missing />
          )}
        </Item>
        <Item label="Email">
          {profile.email ? (
            <a
              href={`mailto:${profile.email}`}
              className="inline-flex items-center gap-1.5 font-semibold break-all text-brand underline-offset-4 hover:underline"
            >
              <Mail className="size-4 shrink-0" aria-hidden />
              {profile.email}
            </a>
          ) : (
            <Missing />
          )}
        </Item>
        <Item label="Chuyên môn">{profile.specialization ?? <Missing text="Chưa ghi" />}</Item>
        <Item label="Ngày vào làm">
          {profile.startedOn ? formatCalendarDate(profile.startedOn) : <Missing text="Chưa ghi" />}
        </Item>
        <Item label="Tài khoản">
          {account ? (
            <span className="flex flex-wrap items-center gap-2">
              {profile.can.canManage ? (
                <Link
                  href={`/quan-tri/tai-khoan?q=${encodeURIComponent(account.username)}`}
                  className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold break-all text-brand underline-offset-4 hover:underline"
                >
                  <KeyRound className="size-4" aria-hidden />
                  {account.username}
                </Link>
              ) : (
                <span className="font-mono text-sm">{account.username}</span>
              )}
              {accountBadge && account.status !== "ACTIVE" ? (
                <Badge tone={accountBadge.tone === "muted" ? "neutral" : accountBadge.tone}>
                  {accountBadge.label}
                </Badge>
              ) : null}
            </span>
          ) : (
            <Missing />
          )}
        </Item>
        {profile.leftAt ? (
          <Item label="Nghỉ việc từ">{formatCalendarDate(profile.leftAt)}</Item>
        ) : null}
      </dl>
    </Card>
  );
}

/**
 * [VI] Bằng cấp, chứng chỉ. / [EN] Qualifications and certificates.
 * @req 3C
 */
function QualificationsCard({ profile, today }: { profile: TeacherProfileView; today: string }) {
  return (
    <Card
      id="teacher-qualifications"
      title="Bằng cấp, chứng chỉ"
      icon={<Award className="size-5 text-brand" aria-hidden />}
      action={
        profile.can.canManage ? (
          <AddQualificationDialog teacherId={profile.id} today={today} />
        ) : null
      }
    >
      {profile.qualifications.length === 0 ? (
        <div className="rounded-ctl border border-dashed border-line px-4 py-6 text-center">
          <p className="font-semibold">Chưa có bằng cấp nào.</p>
          <p className="mt-1 text-sm text-muted">
            {profile.can.canManage
              ? "Thêm HSK, HSKK, bằng đại học hoặc chứng chỉ sư phạm của GV."
              : "Trung tâm sẽ cập nhật bằng cấp của bạn."}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {profile.qualifications.map((item) => (
            <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  <BadgeCheck className="size-4 shrink-0 text-brand" aria-hidden />
                  {item.title}
                  {item.level ? (
                    <span className="font-normal text-muted">· {item.level}</span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-sm text-muted">
                  {QUALIFICATION_KIND[item.kind]}
                  {item.issuer ? ` · ${item.issuer}` : ""}
                  {item.issuedOn ? ` · cấp ${formatCalendarDate(item.issuedOn)}` : ""}
                  {item.expiresOn ? ` · hạn ${formatCalendarDate(item.expiresOn)}` : ""}
                </p>
                {item.expired ? (
                  <span className="mt-1 inline-block">
                    <Badge tone="danger">Đã hết hạn</Badge>
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-1">
                {item.hasFile ? (
                  <OpenFileButton
                    teacherId={profile.id}
                    documentId={item.id}
                    kind="qualification"
                    label="Xem scan"
                  />
                ) : null}
                {profile.can.canManage ? (
                  <RemoveQualificationButton
                    teacherId={profile.id}
                    qualificationId={item.id}
                    title={item.title}
                  />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** [VI] Ngày hiệu lực của hợp đồng. / [EN] A contract's validity dates. */
const contractDates = (contract: ContractView) =>
  `${formatCalendarDate(contract.startsOn)} – ${contract.endsOn ? formatCalendarDate(contract.endsOn) : "không thời hạn"}`;

/**
 * [VI] Hợp đồng: hợp đồng hiện hành nổi bật, các hợp đồng trước xếp bên dưới. Giáo vụ thấy tình trạng nhưng không có
 *      nút mở file.
 * [EN] Contracts: the current one highlighted, earlier ones below. Staff see the state but get no open-file button.
 * @req 3C, 1
 */
function ContractCard({ profile, today }: { profile: TeacherProfileView; today: string }) {
  const current = profile.currentContract;
  const others = profile.contracts.filter((contract) => contract.id !== current?.id);
  return (
    <Card
      id="teacher-contract"
      title="Hợp đồng"
      icon={<FileText className="size-5 text-brand" aria-hidden />}
      action={
        profile.can.canManageContract ? (
          <AddContractDialog teacherId={profile.id} today={today} />
        ) : null
      }
    >
      {current ? (
        <div className="rounded-ctl border border-line bg-surface-2 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={CONTRACT_STATE[current.state].tone}>
              {CONTRACT_STATE[current.state].label}
            </Badge>
            <span className="font-semibold">{CONTRACT_KIND[current.kind]}</span>
          </div>
          <p className="mt-2 text-sm tabular-nums">{contractDates(current)}</p>
          <p className="mt-2 flex items-start gap-1.5 text-sm text-success">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            Có cam kết không lôi kéo HV, không trao đổi liên lạc riêng
          </p>
          {current.note ? <p className="mt-2 text-sm text-muted">{current.note}</p> : null}
          {profile.can.canOpenContract ? (
            <div className="mt-3">
              <OpenFileButton
                teacherId={profile.id}
                documentId={current.id}
                kind="contract"
                label="Xem hợp đồng"
              />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-ctl border border-dashed border-warning/50 bg-warning-soft px-4 py-5 text-center">
          <p className="font-semibold">Chưa lưu hợp đồng.</p>
          <p className="mt-1 text-sm text-muted">
            {profile.can.canManageContract
              ? "Lưu bản scan hợp đồng có điều khoản không lôi kéo HV."
              : "Chủ TT sẽ lưu bản hợp đồng."}
          </p>
        </div>
      )}
      {!profile.can.canOpenContract ? (
        <p className="mt-3 flex items-start gap-1.5 text-sm text-muted">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          File hợp đồng chỉ Chủ TT và GV này xem được vì có ghi mức lương.
        </p>
      ) : null}
      {others.length > 0 ? (
        <details className="group mt-4">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand">
            Hợp đồng trước ({others.length})
          </summary>
          <ul className="mt-1 divide-y divide-line">
            {others.map((contract) => (
              <li
                key={contract.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">{CONTRACT_KIND[contract.kind]}</p>
                  <p className="text-muted tabular-nums">{contractDates(contract)}</p>
                </div>
                {profile.can.canOpenContract ? (
                  <OpenFileButton
                    teacherId={profile.id}
                    documentId={contract.id}
                    kind="contract"
                    label="Xem"
                  />
                ) : (
                  <Badge tone={CONTRACT_STATE[contract.state].tone}>
                    {CONTRACT_STATE[contract.state].label}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Card>
  );
}

/**
 * [VI] Mức lương (Chủ TT hoặc chính GV). Mức hiện hành chữ lớn, mức đã hẹn và lịch sử bên dưới.
 * [EN] Pay (owner or the teacher themself). The current rate in large type, the scheduled rate and history below.
 * @req 3C, 3J
 */
function PayCard({ profile, today }: { profile: TeacherProfileView; today: string }) {
  const pay = profile.pay;
  if (!pay) return null;
  return (
    <Card
      id="teacher-pay"
      title="Mức lương"
      icon={<Wallet className="size-5 text-brand" aria-hidden />}
      action={
        profile.can.canSetPay ? (
          <SetPayDialog teacherId={profile.id} today={today} current={pay.current} />
        ) : null
      }
    >
      {pay.current ? (
        <div>
          <p className="font-heading text-3xl tabular-nums">{formatPayRate(pay.current)}</p>
          <p className="mt-1 text-sm text-muted">
            {PAY_UNIT[pay.current.unit].label}, áp dụng từ{" "}
            {formatCalendarDate(pay.current.effectiveFrom)}
          </p>
        </div>
      ) : (
        <p className="text-muted">Chưa đặt mức lương.</p>
      )}
      {pay.next ? (
        <p className="mt-3 rounded-ctl bg-info-soft px-3 py-2 text-sm">
          Từ {formatCalendarDate(pay.next.effectiveFrom)}:{" "}
          <strong>{formatPayRate(pay.next)}</strong>
        </p>
      ) : null}
      {/* [VI] G6-02: lối vào bảng lương tháng. / [EN] G6-02: a link to the monthly payroll. */}
      <Link
        href={profile.can.canSetPay ? PAYROLL_PAGE : MY_PAY_PAGE}
        className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:underline"
      >
        {profile.can.canSetPay ? "Xem bảng lương theo tháng" : "Xem lương theo tháng"}
      </Link>
      {pay.history.length > 1 ? (
        <details className="mt-4">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand">
            Lịch sử mức lương ({pay.history.length})
          </summary>
          <ul className="mt-1 divide-y divide-line text-sm">
            {pay.history.map((rate) => (
              <li key={rate.id} className="flex justify-between gap-3 py-2 tabular-nums">
                <span className="text-muted">từ {formatCalendarDate(rate.effectiveFrom)}</span>
                <span className="font-semibold">{formatPayRate(rate)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <p className="mt-4 text-xs text-muted">
        {profile.can.isSelf
          ? "Lương tháng tính theo số buổi dạy đã được Giáo vụ xác nhận. Chỉ bạn và Chủ TT thấy mức này."
          : "Chỉ Chủ TT và GV này thấy mức lương. Giáo vụ không thấy."}
      </p>
    </Card>
  );
}
