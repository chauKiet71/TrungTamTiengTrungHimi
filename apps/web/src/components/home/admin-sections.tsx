/**
 * [VI] Các khối trang chủ của Chủ TT và Giáo vụ (mục 2A.2, G2-10), kiểu "Bảng điều hành":
 *      - Hàng số liệu: đã thu tháng này (so tháng trước), còn phải thu, quá hạn, lớp đang học.
 *      - "Việc chờ duyệt" (Chủ TT): giảm giá vượt mức, hủy khoản thu, đề xuất hoàn tiền; duyệt ngay trên thẻ trong
 *        2 chạm (nút + xác nhận), không phải mở trang khác.
 *      - "Việc hôm nay" (Chủ TT, Giáo vụ): thẻ việc có số đếm và nút đi thẳng tới chỗ làm; hết việc thì báo xanh.
 *      - "Các lớp đang học": sĩ số và chuyên cần, lớp chuyên cần thấp lên trước.
 *      - Lối tắt tới các trang quản trị.
 *      Chỉ hiển thị, dữ liệu do trang chủ đọc sẵn.
 * [EN] Owner and staff home blocks (section 2A.2, G2-10), "operations board" style:
 *      - Figures row: collected this month (vs last month), still owed, overdue, running classes.
 *      - "Awaiting approval" (owners): over-limit discounts, charge voids, refund proposals; decided right on the card
 *        in 2 taps (button + confirm) without opening another page.
 *      - "Today" (owners, staff): task cards with counts and a button straight to the work; all clear shows green.
 *      - "Running classes": enrolment and attendance, lowest attendance first.
 *      - Shortcuts to the admin pages.
 *      Render only; the home page loads the data.
 * @req 10, I.1, I.2, I.5, 3F
 * @see implementation-plan 2A.2, 2A.4
 */
import type { ClassOverviewRow } from "@ttt/domain/attendance";
import type { BankListRow } from "@ttt/domain/payments";
import type { ApprovalView, TuitionCounts } from "@ttt/domain/tuition";
import { Badge, buttonClass, cx, Progress, Section, Stat, TaskCard } from "@ttt/ui";
import {
  AlertTriangle,
  BadgeCheck,
  Banknote,
  BookOpen,
  CalendarDays,
  CalendarHeart,
  CalendarOff,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  Megaphone,
  AlarmClock,
  GraduationCap,
  Hourglass,
  ImageIcon,
  PauseCircle,
  Presentation,
  Receipt,
  Repeat,
  Scale,
  School,
  ShieldCheck,
  UserRoundCheck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { RefundDecision } from "@/components/tuition/bank-actions";
import { DecideButtons } from "@/components/tuition/charge-actions";
import { ACADEMIC_DESK_PAGE } from "@/lib/academic-messages";
import { CONFIRM_PAGE } from "@/lib/attendance-messages";
import { BANK_PAGE, bankHref, bankTransactionHref } from "@/lib/bank-transaction-messages";
import { CLASSES_PAGE, COURSES_PAGE } from "@/lib/class-messages";
import { HOLIDAYS_PAGE } from "@/lib/holiday-messages";
import { IMPORTS_PAGE } from "@/lib/import-messages";
import { LEADS_PAGE, leadsHref } from "@/lib/lead-messages";
import { ACADEMIC_POLICY_PAGE, MAKEUPS_PAGE } from "@/lib/makeup-messages";
import { monthTrend, rateText, rateTone, vnMonthLabel } from "@/lib/home-messages";
import { PHOTO_REVIEW_PAGE } from "@/lib/photo-messages";
import { TIMETABLE_PAGE } from "@/lib/schedule-messages";
import {
  approvalSummary,
  chargeHref,
  formatVnd,
  TUITION_PAGE,
  tuitionHref,
} from "@/lib/tuition-messages";

/**
 * [VI] Hàng số liệu học phí và lớp. / [EN] The tuition and class figures row.
 * @req I.2, 10
 */
export function FiguresRow({
  tuition,
  activeClasses,
  now,
}: {
  tuition: TuitionCounts;
  activeClasses: number | null;
  now: Date;
}) {
  const trend = monthTrend(tuition.collectedVnd, tuition.collectedLastMonthVnd);
  return (
    <section aria-label="Số liệu chính" className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat
        label={`Đã thu ${vnMonthLabel(now)}`}
        value={formatVnd(tuition.collectedVnd)}
        note={trend.text}
        tone={trend.tone}
        icon={Wallet}
      />
      <Stat
        label="Còn phải thu"
        value={formatVnd(tuition.outstandingVnd)}
        note={`${String(tuition.open)} khoản đang mở`}
        icon={Receipt}
      />
      <Stat
        label="Quá hạn"
        value={formatVnd(tuition.overdueVnd)}
        note={
          tuition.overdue > 0 ? `${String(tuition.overdue)} khoản quá hạn` : "Không có khoản nào"
        }
        tone={tuition.overdue > 0 ? "danger" : "success"}
        icon={AlertTriangle}
      />
      <Stat
        label="Lớp đang học"
        value={activeClasses === null ? "—" : String(activeClasses)}
        note="Đang có buổi học"
        icon={School}
      />
    </section>
  );
}

/** [VI] Số yêu cầu hiện trên trang chủ. / [EN] Requests shown on the home page. */
const APPROVALS_ON_HOME = 5;

/**
 * [VI] "Việc chờ duyệt" của Chủ TT: yêu cầu học phí và đề xuất hoàn tiền, duyệt ngay trên thẻ.
 * [EN] The owner's "Awaiting approval": tuition requests and refund proposals, decided on the card.
 * @req I.1, I.2, I.5
 */
export function ApprovalsSection({
  approvals,
  refunds,
}: {
  approvals: readonly ApprovalView[];
  refunds: readonly BankListRow[];
}) {
  const total = approvals.length + refunds.length;
  const shownApprovals = approvals.slice(0, APPROVALS_ON_HOME);
  const shownRefunds = refunds.slice(0, Math.max(0, APPROVALS_ON_HOME - shownApprovals.length));
  const hidden = total - shownApprovals.length - shownRefunds.length;
  return (
    <Section
      title="Việc chờ duyệt"
      icon={Hourglass}
      count={total}
      className="mt-6"
      state={total === 0 ? "empty" : "ready"}
      empty={{
        illustration: "done",
        title: "Không có việc nào chờ bạn duyệt",
        hint: "Giáo vụ gửi yêu cầu khi giảm giá vượt mức, muốn hủy khoản thu hoặc hoàn tiền thừa.",
      }}
      action={
        <Link
          href={tuitionHref("approvals")}
          className="inline-flex min-h-11 items-center gap-1 rounded-ctl px-2 text-sm font-semibold text-brand hover:underline"
        >
          Xem tất cả
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      }
    >
      <ul className="space-y-3" data-testid="home-approvals">
        {shownApprovals.map((row) => (
          <li key={row.id}>
            <TaskCard
              icon={row.kind === "VOID" ? Receipt : Wallet}
              tone={row.kind === "VOID" ? "danger" : "warning"}
              title={row.kind === "VOID" ? "Hủy khoản thu" : "Giảm giá vượt mức"}
              meta={
                <>
                  <span className="text-ink">{approvalSummary(row)}</span>
                  <span className="mt-0.5 block">
                    “{row.reason}” · {row.requestedByName} ·{" "}
                    <Link
                      href={chargeHref(row.chargeId)}
                      className="font-semibold text-brand underline-offset-4 hover:underline"
                    >
                      Xem khoản thu
                    </Link>
                  </span>
                </>
              }
              actions={
                <DecideButtons
                  approvalId={row.id}
                  chargeId={row.chargeId}
                  from="home"
                  summary={approvalSummary(row)}
                />
              }
            />
          </li>
        ))}
        {shownRefunds.map(({ tx, studentName }) => {
          const summary = `Hoàn ${formatVnd(tx.excessVnd)} tiền thừa cho ${studentName ?? "HV"}`;
          return (
            <li key={tx.id}>
              <TaskCard
                icon={Banknote}
                tone="info"
                title="Hoàn tiền thừa"
                meta={
                  <>
                    <span className="text-ink">{summary}</span>
                    <span className="mt-0.5 block">
                      {tx.resolutionNote ? `“${tx.resolutionNote}” · ` : ""}
                      <Link
                        href={bankTransactionHref(tx.id)}
                        className="font-semibold text-brand underline-offset-4 hover:underline"
                      >
                        Xem giao dịch
                      </Link>
                    </span>
                  </>
                }
                actions={<RefundDecision bankTransactionId={tx.id} summary={summary} from="home" />}
              />
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? (
        <p className="mt-3 text-sm text-muted">Còn {hidden} việc khác trong trang Học phí.</p>
      ) : null}
    </Section>
  );
}

/** [VI] Một việc trong "Việc hôm nay". / [EN] One "Today" task. */
export interface TodayTask {
  key: string;
  icon: LucideIcon;
  title: string;
  body: string;
  count: number;
  href: string;
  action: string;
  urgent?: boolean;
}

/**
 * [VI] Dựng danh sách "Việc hôm nay" từ các số đếm; việc có số 0 bị bỏ. Hàm thuần để trang chủ gọi.
 * [EN] Builds the "Today" list from counts; zero-count tasks are dropped. A pure helper for the home page.
 * @req 10, 3F, I.2, I.5, 3K
 */
export function todayTasks(input: {
  confirm: { ready: number; blocked: number } | null;
  bank: { unmatched: number; review: number } | null;
  overdue: number | null;
  photos: number | null;
  consent: number | null;
  /** [VI] Buổi rơi vào ngày nghỉ chưa dời (G2-19). / [EN] Sessions on days off not yet moved (G2-19). */
  holidays?: number | null;
  /** [VI] Học bù chờ xếp và cần xem lại (G2-20). / [EN] Make-ups awaiting booking and review (G2-20). */
  makeups?: { waiting: number; review: number } | null;
  /**
   * [VI] Hoàn phí chờ Chủ TT duyệt (chỉ truyền cho Chủ TT), chờ chi, bảo lưu sắp hết hạn (G2-21).
   * [EN] Refunds awaiting the owner (passed for owners only), awaiting payout, reservations expiring soon (G2-21).
   */
  academic?: { refundsToDecide: number; refundsToPay: number; expiring: number } | null;
  /**
   * [VI] Lịch hẹn tuyển sinh của tôi tới hết hôm nay, số đã quá giờ, lead mới tôi phụ trách (G2B-02).
   * [EN] My enrolment appointments up to the end of today, how many are overdue, new leads I own (G2B-02).
   */
  leads?: { appointments: number; overdue: number; fresh: number } | null;
}): TodayTask[] {
  const tasks: TodayTask[] = [];
  if (input.leads && input.leads.appointments > 0) {
    const { appointments, overdue } = input.leads;
    tasks.push({
      key: "lead-appointments",
      icon: AlarmClock,
      title: "Lịch hẹn tuyển sinh",
      body:
        overdue > 0
          ? `${String(overdue)} lịch hẹn đã quá giờ chưa ghi kết quả · ${String(appointments)} lịch hôm nay`
          : `${String(appointments)} lịch gọi lại hoặc học thử hôm nay`,
      count: appointments,
      href: LEADS_PAGE,
      action: "Xem lịch hẹn",
      urgent: overdue > 0,
    });
  }
  if (input.leads && input.leads.fresh > 0) {
    tasks.push({
      key: "lead-new",
      icon: Megaphone,
      title: "Lead mới cần liên hệ",
      body: `${String(input.leads.fresh)} lead mới bạn phụ trách chưa được liên hệ`,
      count: input.leads.fresh,
      href: leadsHref({ status: "NEW", mine: true }),
      action: "Gọi tư vấn",
    });
  }
  if (input.academic && input.academic.refundsToDecide > 0) {
    tasks.push({
      key: "refunds-decide",
      icon: BadgeCheck,
      title: "Duyệt hoàn học phí",
      body: `${String(input.academic.refundsToDecide)} đề xuất hoàn phí khi học viên nghỉ học chờ bạn duyệt`,
      count: input.academic.refundsToDecide,
      href: ACADEMIC_DESK_PAGE,
      action: "Duyệt",
      urgent: true,
    });
  }
  if (input.academic && input.academic.refundsToPay > 0) {
    tasks.push({
      key: "refunds-pay",
      icon: Banknote,
      title: "Chi tiền hoàn",
      body: `${String(input.academic.refundsToPay)} khoản hoàn đã duyệt, chờ chi cho học viên`,
      count: input.academic.refundsToPay,
      href: ACADEMIC_DESK_PAGE,
      action: "Chi tiền",
    });
  }
  if (input.academic && input.academic.expiring > 0) {
    tasks.push({
      key: "reservations",
      icon: PauseCircle,
      title: "Bảo lưu sắp hết hạn",
      body: `${String(input.academic.expiring)} học viên hết hạn bảo lưu trong 14 ngày tới`,
      count: input.academic.expiring,
      href: ACADEMIC_DESK_PAGE,
      action: "Liên hệ HV",
    });
  }
  if (input.holidays) {
    tasks.push({
      key: "holidays",
      icon: CalendarOff,
      title: "Buổi rơi vào ngày nghỉ",
      body: `${String(input.holidays)} buổi học trùng ngày nghỉ, cần dời trước khi lớp học`,
      count: input.holidays,
      href: HOLIDAYS_PAGE,
      action: "Dời buổi",
      urgent: true,
    });
  }
  if (input.makeups && input.makeups.waiting + input.makeups.review > 0) {
    const { waiting, review } = input.makeups;
    tasks.push({
      key: "makeups",
      icon: CalendarHeart,
      title: "Học bù",
      body:
        review > 0
          ? `${String(review)} buổi bù vừa đổi giờ cần xem lại${waiting > 0 ? ` · ${String(waiting)} HV chờ xếp bù` : ""}`
          : `${String(waiting)} học viên vắng có phép chờ xếp buổi bù`,
      count: waiting + review,
      href: MAKEUPS_PAGE,
      action: "Xếp học bù",
      urgent: review > 0,
    });
  }
  if (input.confirm && input.confirm.ready + input.confirm.blocked > 0) {
    tasks.push({
      key: "confirm",
      icon: ClipboardCheck,
      title: "Xác nhận buổi dạy",
      body:
        input.confirm.blocked > 0
          ? `${String(input.confirm.ready)} buổi chờ xác nhận · ${String(input.confirm.blocked)} buổi GV chưa điểm danh`
          : `${String(input.confirm.ready)} buổi đã điểm danh, chờ bạn xác nhận`,
      count: input.confirm.ready + input.confirm.blocked,
      href: CONFIRM_PAGE,
      action: "Xác nhận",
    });
  }
  if (input.bank && input.bank.unmatched > 0) {
    tasks.push({
      key: "unmatched",
      icon: Banknote,
      title: "Giao dịch chưa khớp",
      body: `${String(input.bank.unmatched)} khoản chuyển khoản sai hoặc thiếu mã, cần gán vào đúng HV`,
      count: input.bank.unmatched,
      href: BANK_PAGE,
      action: "Gán giao dịch",
      urgent: true,
    });
  }
  if (input.bank && input.bank.review > 0) {
    tasks.push({
      key: "review",
      icon: Banknote,
      title: "Giao dịch cần xử lý",
      body: `${String(input.bank.review)} khoản thừa tiền hoặc vào đợt đã đóng`,
      count: input.bank.review,
      href: bankHref("review"),
      action: "Xử lý",
    });
  }
  if (input.overdue !== null && input.overdue > 0) {
    tasks.push({
      key: "overdue",
      icon: AlertTriangle,
      title: "Công nợ quá hạn",
      body: `${String(input.overdue)} khoản học phí đã quá hạn`,
      count: input.overdue,
      href: tuitionHref("overdue"),
      action: "Xem công nợ",
    });
  }
  if (input.photos !== null && input.photos > 0) {
    tasks.push({
      key: "photos",
      icon: ImageIcon,
      title: "Duyệt ảnh đại diện",
      body: `${String(input.photos)} ảnh mới đang chờ duyệt`,
      count: input.photos,
      href: PHOTO_REVIEW_PAGE,
      action: "Duyệt ảnh",
    });
  }
  if (input.consent !== null && input.consent > 0) {
    tasks.push({
      key: "consent",
      icon: UserRoundCheck,
      title: "Đồng ý của phụ huynh",
      body: `${String(input.consent)} HV dưới 18 tuổi chưa đăng nhập được`,
      count: input.consent,
      href: "/quan-tri/dong-y-phu-huynh",
      action: "Xem danh sách",
    });
  }
  return tasks;
}

/**
 * [VI] Khối "Việc hôm nay". / [EN] The "Today" block.
 * @req 10
 */
export function TodaySection({ tasks }: { tasks: readonly TodayTask[] }) {
  return (
    <Section
      title="Việc hôm nay"
      icon={CalendarDays}
      count={tasks.length}
      className="mt-6"
      state={tasks.length === 0 ? "empty" : "ready"}
      empty={{
        illustration: "done",
        title: "Hôm nay không còn việc nào tồn",
        hint: "Buổi dạy đã xác nhận, giao dịch đã khớp, không có công nợ quá hạn.",
      }}
    >
      <ul className="space-y-3" data-testid="home-today">
        {tasks.map((task) => (
          <li key={task.key}>
            <TaskCard
              icon={task.icon}
              tone={task.urgent ? "danger" : "brand"}
              title={task.title}
              urgent={task.urgent ?? false}
              meta={task.body}
              actions={
                <Link
                  href={task.href}
                  className={buttonClass({
                    size: "sm",
                    variant: task.urgent ? "primary" : "secondary",
                  })}
                >
                  {task.action}
                  <span className="ml-1 rounded-full bg-surface/20 px-1.5 text-xs tabular-nums">
                    {task.count}
                  </span>
                </Link>
              }
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * [VI] "Các lớp đang học": sĩ số (thanh tiến độ) và chuyên cần (huy hiệu có màu và chữ). Trên điện thoại thành danh sách.
 * [EN] "Running classes": enrolment (progress bar) and attendance (coloured badge with text). A list on phones.
 * @req 3D, 3F
 */
export function ClassesSection({
  rows,
  total,
}: {
  rows: readonly ClassOverviewRow[];
  total: number;
}) {
  return (
    <Section
      title="Các lớp đang học"
      icon={School}
      count={total}
      className="mt-6"
      state={rows.length === 0 ? "empty" : "ready"}
      empty={{
        illustration: "calendar",
        title: "Chưa có lớp nào đang học",
        hint: "Mở lớp khi đủ học viên để lớp hiện ở đây.",
        action: (
          <Link href={CLASSES_PAGE} className={buttonClass({ size: "sm" })}>
            Tới danh sách lớp
          </Link>
        ),
      }}
      action={
        <Link
          href={CLASSES_PAGE}
          className="inline-flex min-h-11 items-center gap-1 rounded-ctl px-2 text-sm font-semibold text-brand hover:underline"
        >
          Tất cả lớp
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      }
    >
      <ul className="divide-y divide-line" data-testid="home-classes">
        {rows.map((row) => {
          const seats = row.maxStudents > 0 ? (row.enrolled / row.maxStudents) * 100 : 0;
          return (
            <li key={row.classId}>
              <Link
                href={`${CLASSES_PAGE}/${row.classId}`}
                className="grid min-h-11 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-3 hover:bg-surface-2/60 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]"
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{row.className}</span>
                  <span className="block truncate text-sm text-muted">
                    {row.teacherName ?? "Chưa có GV"}
                  </span>
                </span>
                <span className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
                  <Progress
                    value={seats}
                    label={`Sĩ số ${String(row.enrolled)}/${String(row.maxStudents)}`}
                    tone={seats >= 100 ? "success" : "brand"}
                  />
                </span>
                <Badge tone={rateTone(row.rate)}>{rateText(row.rate)}</Badge>
              </Link>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** [VI] Một lối tắt. / [EN] One shortcut. */
interface Shortcut {
  href: string;
  icon: LucideIcon;
  label: string;
}

/** [VI] Lối tắt tới danh mục quản trị. / [EN] Shortcuts to the admin lists. */
const SHORTCUTS: readonly Shortcut[] = [
  { href: "/quan-tri/hoc-vien", icon: GraduationCap, label: "Học viên" },
  { href: "/quan-tri/giao-vien", icon: Presentation, label: "Giáo viên" },
  { href: CLASSES_PAGE, icon: School, label: "Lớp học" },
  { href: COURSES_PAGE, icon: BookOpen, label: "Khóa học" },
  { href: TIMETABLE_PAGE, icon: CalendarDays, label: "Lịch học" },
  { href: TUITION_PAGE, icon: Wallet, label: "Học phí" },
  { href: "/quan-tri/tai-khoan", icon: Users, label: "Tài khoản" },
];

/**
 * [VI] G2-23: lối tắt nghiệp vụ. Trước đây các trang này chỉ mở được bằng Tìm nhanh hoặc thẻ việc (chỉ hiện khi có
 *      việc), người mới không biết chỗ. / [EN] G2-23: task shortcuts. These pages used to open only from quick search
 *      or a task card (shown only when there is work), so newcomers could not find them.
 */
const TASK_SHORTCUTS: readonly Shortcut[] = [
  { href: ACADEMIC_DESK_PAGE, icon: PauseCircle, label: "Học vụ" },
  { href: MAKEUPS_PAGE, icon: Repeat, label: "Học bù" },
  { href: HOLIDAYS_PAGE, icon: CalendarOff, label: "Ngày nghỉ lễ" },
  { href: CONFIRM_PAGE, icon: ClipboardCheck, label: "Xác nhận buổi dạy" },
  { href: IMPORTS_PAGE, icon: FileSpreadsheet, label: "Nhập từ Excel" },
  // [VI] G2B-01: lead đang tư vấn. / [EN] G2B-01: leads being counselled.
  { href: LEADS_PAGE, icon: Megaphone, label: "Tuyển sinh" },
];

/** [VI] Một nhóm lối tắt có tiêu đề nhỏ. / [EN] One titled group of shortcuts. */
function ShortcutGroup({ title, items }: { title: string; items: readonly Shortcut[] }) {
  return (
    <div>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(({ href, icon: Icon, label }) => (
          <li key={href}>
            <Link
              href={href}
              className={cx(
                "flex min-h-12 items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 text-sm font-semibold shadow-card",
                "transition-colors duration-150 hover:border-brand/40 hover:text-brand",
              )}
            >
              <Icon className="size-5 shrink-0 text-brand" aria-hidden />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * [VI] Lối tắt tới các trang quản trị, chia hai nhóm "Danh mục" và "Nghiệp vụ"; Chủ TT có thêm "Hệ thống" và
 *      "Quy định học vụ".
 * [EN] Shortcuts to the admin pages in two groups, "Lists" and "Tasks"; owners also get "System" and "Academic rules".
 * @req 10
 */
export function ShortcutsRow({ owner }: { owner: boolean }) {
  const lists = owner
    ? [...SHORTCUTS, { href: "/quan-tri/he-thong", icon: ShieldCheck, label: "Hệ thống" }]
    : SHORTCUTS;
  const tasks = owner
    ? [...TASK_SHORTCUTS, { href: ACADEMIC_POLICY_PAGE, icon: Scale, label: "Quy định học vụ" }]
    : TASK_SHORTCUTS;
  return (
    <nav aria-label="Lối tắt" className="mt-6 space-y-4">
      <ShortcutGroup title="Danh mục" items={lists} />
      <ShortcutGroup title="Nghiệp vụ" items={tasks} />
    </nav>
  );
}
