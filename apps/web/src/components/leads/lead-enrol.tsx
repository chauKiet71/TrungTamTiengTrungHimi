/**
 * [VI] Khối "Đăng ký học" ở trang lead (mục Q, G2B-05): một form chuyển lead thành HV. Họ tên, SĐT, email lấy từ lead,
 *      trình độ từ lần test; Giáo vụ chỉ nhập ngày sinh (tính tuổi ngay, dưới 18 thì hiện phần phụ huynh bắt buộc), tên
 *      đăng nhập (gợi ý sẵn) và chọn lớp (đúng trình độ đứng đầu, lớp đầy ghi rõ "vào danh sách chờ"). Xong thì hiện mã
 *      HV, tên đăng nhập, mật khẩu tạm (một lần, có nút chép) và kết quả xếp lớp. Kèm form đưa lead vào danh sách chờ
 *      của lớp đã đầy và danh sách các lớp lead đang chờ.
 * [EN] The "Enrol" block on the lead page (section Q, G2B-05): one form turns the lead into a student. Name, phone and
 *      email come from the lead, the level from the test; staff only enter the birth date (age shown at once; under 18
 *      the guardian part becomes required), the username (pre-suggested) and a class (matching level first, full ones
 *      marked "waiting list"). Then it shows the student code, username, the one-time temporary password (with copy
 *      buttons) and the placement outcome. Also a form to waitlist the lead for a full class and the classes it waits for.
 * @req Q, 3A, 10
 */
"use client";
import { formatSchedule } from "@/lib/class-messages";
import { CopyButton } from "@/components/copy-button";
import { useKeptSubmit } from "@/components/kept-form";
import {
  convertLeadAction,
  leaveWaitlistAction,
  waitlistLeadAction,
  type ConvertFormState,
  type EnrolledStudent,
  type WaitlistState,
} from "@/lib/lead-actions";
import { fieldForCreateFailure, noticeForCreateFailure } from "@/lib/account-messages";
import {
  enrolClassLabel,
  enrolPlacementLine,
  noticeForConvert,
  noticeForWaitlist,
} from "@/lib/lead-messages";
import { PLACEMENT_LEVEL_LABEL, type PlacementLevelId } from "@ttt/domain/leads/client";
import {
  ADULT_AGE,
  GUARDIAN_RELATIONSHIPS,
  ageOn,
  parseIsoDate,
} from "@ttt/domain/students/client";
import { Badge, Button, cx, describedBy, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { ChevronRight, Clock, GraduationCap, UserRoundCheck, X } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState } from "react";

/** [VI] Một lớp chọn được. / [EN] One selectable class. */
export interface EnrolClassItem {
  classId: string;
  name: string;
  status: "RECRUITING" | "ACTIVE" | "ENDED" | "CANCELLED";
  seatsLeft: number;
  levelMatch: boolean;
  slots: { weekday: number; startMinute: number; durationMinutes: number }[];
}

/** [VI] Một lớp lead đang chờ. / [EN] One class the lead waits for. */
export interface WaitingItem {
  entryId: string;
  className: string;
  seatsLeft: number;
}

/**
 * [VI] Khối đăng ký học. / [EN] The enrolment block.
 * @req Q
 */
export function LeadEnrol({
  leadId,
  studentId,
  fullName,
  birthYear,
  level,
  suggestedUsername,
  classes,
  waiting,
  today,
}: {
  leadId: string;
  /** [VI] HV đã tạo từ lead này (nếu có). / [EN] The student created from this lead, if any. */
  studentId: string | null;
  fullName: string;
  birthYear: number | null;
  level: PlacementLevelId | null;
  suggestedUsername: string;
  classes: EnrolClassItem[];
  waiting: WaitingItem[];
  /** [VI] Hôm nay "YYYY-MM-DD" theo giờ VN. / [EN] Today as "YYYY-MM-DD" in Vietnam time. */
  today: string;
}) {
  const [state, action, pending] = useActionState<ConvertFormState, FormData>(convertLeadAction, {
    attempt: 0,
  });
  if (state.created) return <Enrolled created={state.created} />;
  if (studentId) {
    return (
      <Link
        href={`/quan-tri/hoc-vien/${studentId}`}
        className="flex min-h-11 items-center gap-3 rounded-ctl border border-line px-4 py-3 font-semibold hover:bg-surface-2"
      >
        <GraduationCap className="size-5 text-brand" aria-hidden />
        Mở hồ sơ học viên
        <ChevronRight className="ml-auto size-4 text-muted" aria-hidden />
      </Link>
    );
  }
  return (
    <div className="space-y-5">
      <ConvertForm
        leadId={leadId}
        fullName={fullName}
        birthYear={birthYear}
        level={level}
        suggestedUsername={suggestedUsername}
        classes={classes}
        today={today}
        state={state}
        action={action}
        pending={pending}
      />
      <Waiting leadId={leadId} classes={classes} waiting={waiting} />
    </div>
  );
}

/**
 * [VI] Form đăng ký: ngày sinh, tên đăng nhập, lớp, phụ huynh (dưới 18 tuổi). Lỗi thì con trỏ nhảy tới ô lỗi.
 * [EN] The enrolment form: birth date, username, class, guardian (under 18). Failures move focus to the bad field.
 */
function ConvertForm({
  leadId,
  fullName,
  birthYear,
  level,
  suggestedUsername,
  classes,
  today,
  state,
  action,
  pending,
}: {
  leadId: string;
  fullName: string;
  birthYear: number | null;
  level: PlacementLevelId | null;
  suggestedUsername: string;
  classes: EnrolClassItem[];
  today: string;
  state: ConvertFormState;
  action: (form: FormData) => void;
  pending: boolean;
}) {
  const onSubmit = useKeptSubmit(action);
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [dateOfBirth, setDateOfBirth] = useState(birthYear ? `${String(birthYear)}-01-01` : "");
  const [username, setUsername] = useState(suggestedUsername);
  const [classId, setClassId] = useState("");
  const born = parseIsoDate(dateOfBirth);
  const now = parseIsoDate(today);
  const age = born && now ? ageOn(born, now) : null;
  const minor = age !== null && age < ADULT_AGE;
  const bad = state.account ? fieldForCreateFailure(state.account) : undefined;
  const notice = state.account
    ? noticeForCreateFailure(state.account)
    : state.failure
      ? noticeForConvert(state.failure)
      : undefined;
  const chosen = classes.find((item) => item.classId === classId);
  const matching = classes.filter((item) => item.levelMatch);
  const others = classes.filter((item) => !item.levelMatch);

  useEffect(() => {
    if (state.attempt === 0) return;
    const field = formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']");
    (field ?? document.getElementById(`${id}-notice`))?.focus();
  }, [state.attempt, id]);

  const option = (item: EnrolClassItem) => (
    <option key={item.classId} value={item.classId}>
      {enrolClassLabel({
        name: item.name,
        seatsLeft: item.seatsLeft,
        status: item.status,
        schedule: formatSchedule(item.slots),
      })}
    </option>
  );

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      aria-labelledby={`${id}-title`}
      className="space-y-4 rounded-ctl border border-line bg-surface-2 p-4"
    >
      <h3 id={`${id}-title`} className="flex items-center gap-2 font-semibold">
        <GraduationCap className="size-5 text-brand" aria-hidden />
        Chuyển thành học viên
      </h3>
      <p className="text-sm text-muted">
        Họ tên, số điện thoại, email lấy từ hồ sơ lead
        {level ? `, trình độ ${PLACEMENT_LEVEL_LABEL[level]} từ lần test` : ""}. Không phải gõ lại.
      </p>
      <input type="hidden" name="leadId" value={leadId} />
      <input type="hidden" name="fullName" value={fullName} />
      {notice ? (
        <div id={`${id}-notice`} tabIndex={-1} className="outline-none">
          <NoticeBox tone={notice.tone} title={notice.title} live>
            {notice.body}
          </NoticeBox>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id={`${id}-dob`}
          label="Ngày sinh"
          hint={
            age !== null
              ? `${String(age)} tuổi${minor ? ", cần phụ huynh đồng ý" : ""}`
              : "Ví dụ 15/03/2008"
          }
        >
          <input
            id={`${id}-dob`}
            name="dateOfBirth"
            type="date"
            value={dateOfBirth}
            max={today}
            onChange={(event) => setDateOfBirth(event.target.value)}
            aria-invalid={bad === "dateOfBirth" || undefined}
            aria-describedby={describedBy(`${id}-dob`, { hint: true })}
            className={FIELD_CLASS}
          />
        </Field>
        <Field id={`${id}-user`} label="Tên đăng nhập" hint="Gợi ý sẵn, sửa được.">
          <input
            id={`${id}-user`}
            name="username"
            value={username}
            onChange={(event) => setUsername(event.target.value.toLowerCase())}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={bad === "username" || undefined}
            aria-describedby={describedBy(`${id}-user`, { hint: true })}
            className={cx(FIELD_CLASS, "font-mono")}
          />
        </Field>
      </div>
      <Field
        id={`${id}-class`}
        label="Xếp vào lớp"
        optional
        hint={
          chosen && chosen.seatsLeft === 0
            ? "Lớp đã đầy: HV vào danh sách chờ, bạn được báo khi có chỗ."
            : chosen?.status === "RECRUITING"
              ? "Lớp đang tuyển: học phí sinh khi lớp mở đủ sĩ số tối thiểu."
              : "Để trống nếu chưa chọn được lớp."
        }
      >
        <select
          id={`${id}-class`}
          name="classId"
          value={classId}
          onChange={(event) => setClassId(event.target.value)}
          aria-describedby={describedBy(`${id}-class`, { hint: true })}
          className={FIELD_CLASS}
        >
          <option value="">Chưa xếp lớp</option>
          {matching.length > 0 ? (
            <optgroup
              label={level ? `Đúng trình độ ${PLACEMENT_LEVEL_LABEL[level]}` : "Đúng trình độ"}
            >
              {matching.map(option)}
            </optgroup>
          ) : null}
          {others.length > 0 ? (
            <optgroup label={matching.length > 0 ? "Lớp khác" : "Các lớp đang mở"}>
              {others.map(option)}
            </optgroup>
          ) : null}
        </select>
      </Field>
      {minor || bad === "guardian" || bad === "guardianPhone" ? (
        <fieldset className="space-y-3 rounded-ctl border border-line bg-surface p-4">
          <legend className="px-1 text-sm font-semibold">Phụ huynh (bắt buộc dưới 18 tuổi)</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id={`${id}-gname`} label="Họ tên phụ huynh">
              <input
                id={`${id}-gname`}
                name="guardianName"
                autoComplete="off"
                aria-invalid={bad === "guardian" || undefined}
                className={FIELD_CLASS}
              />
            </Field>
            <Field id={`${id}-grel`} label="Quan hệ">
              <select
                id={`${id}-grel`}
                name="guardianRelationship"
                defaultValue=""
                aria-invalid={bad === "guardian" || undefined}
                className={FIELD_CLASS}
              >
                <option value="">Chọn</option>
                {GUARDIAN_RELATIONSHIPS.map((relation) => (
                  <option key={relation} value={relation}>
                    {relation}
                  </option>
                ))}
              </select>
            </Field>
            <Field id={`${id}-gphone`} label="SĐT phụ huynh">
              <input
                id={`${id}-gphone`}
                name="guardianPhone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                aria-invalid={bad === "guardianPhone" || undefined}
                className={FIELD_CLASS}
              />
            </Field>
          </div>
        </fieldset>
      ) : null}
      <Button type="submit" icon={UserRoundCheck} loading={pending}>
        Đăng ký học
      </Button>
    </form>
  );
}

/**
 * [VI] Kết quả sau khi đăng ký: mã HV, tài khoản, mật khẩu tạm (một lần), kết quả xếp lớp.
 * [EN] The outcome: student code, account, one-time temporary password, placement.
 */
function Enrolled({ created }: { created: EnrolledStudent }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  const line = enrolPlacementLine(created);
  const both = `Tên đăng nhập: ${created.username}\nMật khẩu tạm: ${created.temporaryPassword}`;
  return (
    <div className="space-y-4 rounded-ctl border border-success/40 bg-success/5 p-4">
      <h3
        ref={headingRef}
        tabIndex={-1}
        className="flex items-center gap-2 font-heading text-lg focus:outline-none"
      >
        <UserRoundCheck className="size-5 text-success" aria-hidden />
        Đã đăng ký học · Mã HV {created.studentCode}
      </h3>
      <NoticeBox tone={line.tone} title={line.text} live />
      <dl className="divide-y divide-line rounded-ctl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
              Tên đăng nhập
            </dt>
            <dd className="mt-1 font-mono text-lg break-all">{created.username}</dd>
          </div>
          <CopyButton text={created.username} label="Chép" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
              Mật khẩu tạm
            </dt>
            <dd className="mt-1 font-mono text-2xl tracking-wider select-all">
              {created.temporaryPassword}
            </dd>
          </div>
          <CopyButton text={created.temporaryPassword} label="Chép" />
        </div>
      </dl>
      <p className="text-sm text-muted">
        <span className="font-semibold text-ink">Mật khẩu tạm chỉ hiện lần này.</span> Đưa trực tiếp
        cho HV, lần đăng nhập đầu HV phải đặt mật khẩu mới.
      </p>
      <CopyButton text={both} label="Chép cả hai" className="w-full sm:w-auto" />
      {created.pendingConsent ? (
        <NoticeBox tone="warning" title="HV dưới 18 tuổi: tài khoản đang chờ phụ huynh đồng ý.">
          HV chưa đăng nhập được cho tới khi trung tâm ghi nhận đồng ý.
        </NoticeBox>
      ) : null}
      <Link
        href={`/quan-tri/hoc-vien/${created.studentId}`}
        className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand hover:underline"
      >
        Mở hồ sơ học viên
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}

/**
 * [VI] Danh sách chờ của lead: các lớp đang chờ (bỏ được) và form đưa vào lớp đã đầy.
 * [EN] The lead's waiting list: classes it waits for (removable) and a form for full classes.
 */
function Waiting({
  leadId,
  classes,
  waiting,
}: {
  leadId: string;
  classes: EnrolClassItem[];
  waiting: WaitingItem[];
}) {
  const full = classes.filter((item) => item.seatsLeft === 0);
  const [joinState, join, joining] = useActionState<WaitlistState, FormData>(waitlistLeadAction, {
    attempt: 0,
  });
  const [leaveState, leave, leaving] = useActionState<WaitlistState, FormData>(
    leaveWaitlistAction,
    { attempt: 0 },
  );
  const onJoin = useKeptSubmit(join);
  const onLeave = useKeptSubmit(leave);
  const id = useId();
  const failure = joinState.failure ?? leaveState.failure;
  const notice = failure ? noticeForWaitlist(failure) : undefined;
  if (full.length === 0 && waiting.length === 0) return null;
  return (
    <div className="space-y-3 rounded-ctl border border-line p-4">
      <h3 className="flex items-center gap-2 font-semibold">
        <Clock className="size-5 text-muted" aria-hidden />
        Danh sách chờ
      </h3>
      {notice ? <NoticeBox tone={notice.tone} title={notice.title} live /> : null}
      {leaveState.done ? <NoticeBox tone="success" title={leaveState.done} live /> : null}
      {waiting.length > 0 ? (
        <ul className="divide-y divide-line rounded-ctl border border-line">
          {waiting.map((item) => (
            <li key={item.entryId} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1 font-semibold">{item.className}</span>
              {item.seatsLeft > 0 ? (
                <Badge tone="success">Đã có chỗ</Badge>
              ) : (
                <Badge tone="neutral">Đang chờ</Badge>
              )}
              <form onSubmit={onLeave}>
                <input type="hidden" name="entryId" value={item.entryId} />
                <Button
                  type="submit"
                  size="sm"
                  variant="ghost"
                  icon={X}
                  loading={leaving}
                  aria-label={`Bỏ chờ lớp ${item.className}`}
                >
                  Bỏ chờ
                </Button>
              </form>
            </li>
          ))}
        </ul>
      ) : null}
      {full.length > 0 ? (
        <form onSubmit={onJoin} className="flex flex-wrap items-end gap-3" noValidate>
          <input type="hidden" name="leadId" value={leadId} />
          <div className="min-w-0 flex-1">
            <Field id={`${id}-full`} label="Chờ lớp đã đầy">
              <select id={`${id}-full`} name="classId" defaultValue="" className={FIELD_CLASS}>
                <option value="">Chọn lớp</option>
                {full.map((item) => (
                  <option key={item.classId} value={item.classId}>
                    {item.name} · {formatSchedule(item.slots)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Button type="submit" variant="secondary" icon={Clock} loading={joining}>
            Vào danh sách chờ
          </Button>
        </form>
      ) : null}
    </div>
  );
}
