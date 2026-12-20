/**
 * [VI] Các nút và hộp thoại trên trang lớp (3D, Q, G2-03): mở/kết thúc/hủy lớp (nói rõ hệ quả, chặn khi chưa đủ điều
 *      kiện), chọn/đổi/bỏ GV phụ trách, tìm và thêm HV liền nhiều người mà không rời hộp, rút HV kèm lý do. Máy chủ kiểm
 *      lại mọi điều kiện; ở đây chỉ để người dùng hiểu trước khi bấm.
 * [EN] Buttons and dialogs on the class page (3D, Q, G2-03): open/end/cancel the class (stating the consequence,
 *      blocked until conditions hold), pick/change/remove the teacher, find and add several students without leaving
 *      the dialog, remove a student with a reason. The server re-checks every condition; this only helps people
 *      understand before they click.
 * @req 3D, Q, 10
 */
"use client";
import { Avatar, Badge, Button, cx, Dialog, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import {
  CircleCheck,
  CircleSlash,
  Flag,
  PlayCircle,
  Search,
  UserMinus,
  UserPlus,
  UserRoundCog,
  type LucideIcon,
} from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import {
  addStudentAction,
  assignTeacherAction,
  changeClassStatusAction,
  removeStudentAction,
  searchCandidatesAction,
  unassignTeacherAction,
  type CandidateResult,
  type ClassFormState,
} from "@/lib/class-actions";
import {
  COURSE_LEVEL,
  LEAVE_REASON,
  noticeForClassFailure,
  OPEN_BLOCKER,
  type ClassFailure,
  type LeaveReasonKey,
  type OpenBlockerKey,
} from "@/lib/class-messages";
import { waitlistStudentAction } from "@/lib/lead-actions";
import { noticeForWaitlist, type WaitlistFailureKey } from "@/lib/lead-messages";
import { STUDENT_STATUS } from "@/lib/student-messages";
import { useKeptSubmit } from "@/components/kept-form";
import { AcceptClashesButton, ClashList } from "@/components/schedule/clash-list";

/** [VI] Lời báo lỗi trong hộp thoại. / [EN] Failure notice inside a dialog. */
function FailureNotice({ failure }: { failure?: ClassFailure }) {
  if (!failure) return null;
  const notice = noticeForClassFailure(failure);
  return (
    <NoticeBox tone={notice.tone} title={notice.title} live>
      {notice.body}
    </NoticeBox>
  );
}

type StatusTarget = "open" | "end" | "cancel";

const STATUS_COPY: Record<
  StatusTarget,
  { button: string; title: string; confirm: string; icon: LucideIcon; danger: boolean }
> = {
  open: {
    button: "Mở lớp",
    title: "Mở lớp, bắt đầu học",
    confirm: "Mở lớp",
    icon: PlayCircle,
    danger: false,
  },
  end: {
    button: "Kết thúc lớp",
    title: "Kết thúc lớp",
    confirm: "Kết thúc lớp",
    icon: Flag,
    danger: true,
  },
  cancel: {
    button: "Hủy lớp",
    title: "Hủy lớp",
    confirm: "Hủy lớp",
    icon: CircleSlash,
    danger: true,
  },
};

/**
 * [VI] Nút đổi trạng thái lớp kèm hộp xác nhận nói hệ quả. `blockers` (mở lớp) hoặc `enrolled > 0` (hủy lớp) thì hộp
 *      chỉ giải thích, không cho xác nhận.
 * [EN] Class status button with a confirmation stating the consequence. With `blockers` (open) or `enrolled > 0`
 *      (cancel) the dialog only explains and cannot be confirmed.
 * @req 3D, Q
 */
export function ClassStatusButton({
  classId,
  className,
  to,
  blockers = [],
  enrolled = 0,
  variant,
}: {
  classId: string;
  className: string;
  to: StatusTarget;
  blockers?: OpenBlockerKey[];
  enrolled?: number;
  variant?: "primary" | "secondary" | "ghost";
}) {
  const [open, setOpen] = useState(false);
  const copy = STATUS_COPY[to];
  return (
    <>
      <Button
        type="button"
        variant={variant ?? (to === "open" ? "primary" : "secondary")}
        icon={copy.icon}
        onClick={() => setOpen(true)}
      >
        {copy.button}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={copy.title}
        description={`Lớp “${className}”.`}
      >
        <StatusForm
          classId={classId}
          to={to}
          blockers={blockers}
          enrolled={enrolled}
          onCancel={() => setOpen(false)}
        />
      </Dialog>
    </>
  );
}

/** [VI] Form xác nhận đổi trạng thái. / [EN] The status confirmation form. */
function StatusForm({
  classId,
  to,
  blockers,
  enrolled,
  onCancel,
}: {
  classId: string;
  to: StatusTarget;
  blockers: OpenBlockerKey[];
  enrolled: number;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<ClassFormState, FormData>(
    changeClassStatusAction,
    { attempt: 0 },
  );
  const copy = STATUS_COPY[to];
  const stuck = (to === "open" && blockers.length > 0) || (to === "cancel" && enrolled > 0);
  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="classId" value={classId} />
      <input type="hidden" name="to" value={to} />
      <FailureNotice failure={state.failure} />
      {to === "open" ? (
        blockers.length > 0 ? (
          <div className="space-y-2">
            <p className="font-semibold">Chưa mở được vì:</p>
            <ul className="space-y-1.5">
              {blockers.map((blocker) => (
                <li key={blocker} className="flex items-start gap-2 text-[15px]">
                  <CircleSlash className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  {OPEN_BLOCKER[blocker]}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-[15px]">
            Lớp chuyển sang “Đang học”. Từ đây không đổi được khóa học, ngày bắt đầu, sĩ số tối
            thiểu và học phí. HV và GV vẫn thêm, đổi được.
          </p>
        )
      ) : to === "end" ? (
        <p className="text-[15px]">
          Lớp chuyển sang “Đã kết thúc”: không thêm hoặc rút HV, không đổi GV, không sửa thông tin
          nữa. HV đang học được ghi là đã học xong lớp này.
        </p>
      ) : enrolled > 0 ? (
        <p className="text-[15px]">
          Lớp còn {enrolled} HV. Rút hết HV khỏi lớp trước, rồi mới hủy được.
        </p>
      ) : (
        <p className="text-[15px]">
          Lớp chuyển sang “Đã hủy” và GV được bỏ khỏi lớp. Lớp vẫn còn trong danh sách để xem lại.
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          {stuck ? "Đóng" : "Quay lại"}
        </Button>
        {stuck ? null : (
          <Button type="submit" variant={copy.danger ? "danger" : "primary"} loading={pending}>
            {copy.confirm}
          </Button>
        )}
      </div>
    </form>
  );
}

/**
 * [VI] Nút chọn/đổi GV phụ trách: hộp liệt kê GV đang dạy. Lớp đang tuyển có thêm nút "Bỏ GV".
 * [EN] Pick/change teacher button: the dialog lists active teachers. Recruiting classes also get "Remove teacher".
 * @req 3D, 5
 */
export function TeacherAssignButton({
  classId,
  current,
  teachers,
  canUnassign,
}: {
  classId: string;
  current: { id: string; fullName: string } | null;
  teachers: { id: string; fullName: string; specialization: string | null }[];
  canUnassign: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant={current ? "secondary" : "primary"}
        size="sm"
        icon={current ? UserRoundCog : UserPlus}
        onClick={() => setOpen(true)}
      >
        {current ? "Đổi GV" : "Chọn GV"}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={current ? "Đổi GV phụ trách" : "Chọn GV phụ trách"}
        description={
          current
            ? `Hiện là ${current.fullName}. Lịch sử phụ trách được giữ lại để tính lương đúng người.`
            : "Chỉ hiện GV đang dạy."
        }
      >
        <TeacherForm
          classId={classId}
          current={current}
          teachers={teachers}
          canUnassign={canUnassign}
          onCancel={() => setOpen(false)}
        />
      </Dialog>
    </>
  );
}

/** [VI] Form chọn GV. / [EN] The teacher picker form. */
function TeacherForm({
  classId,
  current,
  teachers,
  canUnassign,
  onCancel,
}: {
  classId: string;
  current: { id: string; fullName: string } | null;
  teachers: { id: string; fullName: string; specialization: string | null }[];
  canUnassign: boolean;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<ClassFormState, FormData>(
    assignTeacherAction,
    { attempt: 0 },
  );
  const [unassignState, unassignAction, unassigning] = useActionState<ClassFormState, FormData>(
    unassignTeacherAction,
    { attempt: 0 },
  );
  const [chosen, setChosen] = useState(current?.id ?? "");
  const id = useId();
  // [VI] Giữ lựa chọn sau khi bị báo trùng để bấm "Vẫn lưu". / [EN] Keep the choice after a clash for "Save anyway".
  const onAssign = useKeptSubmit(formAction);
  const clashes = state.failure?.reason === "clashes" ? state.failure.clashes : [];
  return (
    <div className="space-y-5">
      <FailureNotice failure={state.failure ?? unassignState.failure} />
      <ClashList clashes={clashes} />
      {teachers.length === 0 ? (
        <p className="text-[15px] text-muted">
          Chưa có GV nào đang dạy. Thêm GV ở trang Giáo viên trước.
        </p>
      ) : (
        <form id={`${id}-assign`} onSubmit={onAssign} className="space-y-2">
          <input type="hidden" name="classId" value={classId} />
          <fieldset>
            <legend className="sr-only">GV phụ trách</legend>
            <ul className="max-h-72 space-y-1.5 overflow-y-auto">
              {teachers.map((teacher) => (
                <li key={teacher.id}>
                  <label
                    className={cx(
                      "flex min-h-12 cursor-pointer items-center gap-3 rounded-ctl border px-3 py-2 transition-colors duration-150",
                      chosen === teacher.id
                        ? "border-brand bg-brand-soft"
                        : "border-line hover:bg-surface-2",
                    )}
                  >
                    <input
                      type="radio"
                      name="teacherId"
                      value={teacher.id}
                      checked={chosen === teacher.id}
                      onChange={() => setChosen(teacher.id)}
                      className="size-4 accent-[var(--color-brand)]"
                    />
                    <Avatar name={teacher.fullName} size="sm" />
                    <span className="min-w-0">
                      <span className="block font-semibold">{teacher.fullName}</span>
                      <span className="block truncate text-sm text-muted">
                        {teacher.specialization ?? "Chưa ghi chuyên môn"}
                      </span>
                    </span>
                    {current?.id === teacher.id ? <Badge tone="info">Đang phụ trách</Badge> : null}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        </form>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        {current && canUnassign ? (
          <form action={unassignAction}>
            <input type="hidden" name="classId" value={classId} />
            <Button type="submit" variant="ghost" icon={UserMinus} loading={unassigning}>
              Bỏ GV khỏi lớp
            </Button>
          </form>
        ) : (
          <span />
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
            Quay lại
          </Button>
          {clashes.length > 0 ? (
            <AcceptClashesButton pending={pending} form={`${id}-assign`} />
          ) : null}
          {teachers.length > 0 ? (
            <Button
              type="submit"
              form={`${id}-assign`}
              loading={pending}
              disabled={chosen === "" || chosen === current?.id}
            >
              Lưu GV phụ trách
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/**
 * [VI] Nút "Thêm HV": hộp tìm theo tên không dấu hoặc mã, bấm "Thêm" từng người, hộp vẫn mở để thêm tiếp.
 * [EN] "Add students" button: a search dialog by accent-free name or code, "Add" per person, the dialog stays open.
 * @req 3D, Q
 */
export function AddStudentsButton({ classId, seatsLeft }: { classId: string; seatsLeft: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" icon={UserPlus} onClick={() => setOpen(true)}>
        Thêm HV
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Thêm HV vào lớp"
        description={
          seatsLeft > 0
            ? `Còn ${String(seatsLeft)} chỗ. Chỉ thêm được HV đang học và đã có tài khoản.`
            : "Lớp đã đủ sĩ số tối đa. Đưa HV vào danh sách chờ (bạn được báo khi có chỗ) hoặc tăng sĩ số tối đa trong “Sửa lớp”."
        }
        wide
      >
        {open ? (
          <AddStudentsPanel
            classId={classId}
            full={seatsLeft === 0}
            onDone={() => setOpen(false)}
          />
        ) : null}
      </Dialog>
    </>
  );
}

/** [VI] Nội dung hộp thêm HV. / [EN] The add-students dialog body. */
function AddStudentsPanel({
  classId,
  full,
  onDone,
}: {
  classId: string;
  /** [VI] Lớp đã đầy: nút "Thêm" thành "Vào danh sách chờ" (G2B-05). / [EN] Full class: waitlist instead. */
  full: boolean;
  onDone: () => void;
}) {
  const [text, setText] = useState("");
  const [results, setResults] = useState<CandidateResult[] | null>(null);
  const [searching, startSearch] = useTransition();
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [failure, setFailure] = useState<ClassFailure | undefined>();
  const [waited, setWaited] = useState<string[]>([]);
  const [waitFailure, setWaitFailure] = useState<WaitlistFailureKey | undefined>();
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const query = text.trim();
  // [VI] Dưới 2 ký tự thì không hiện kết quả cũ. / [EN] Under 2 characters, stale results are hidden.
  const shown = query.length < 2 ? null : results;

  useEffect(() => {
    if (query.length < 2) return;
    const timer = setTimeout(() => {
      startSearch(async () => {
        setResults(await searchCandidatesAction({ classId, text: query }));
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [query, classId]);

  const add = async (studentId: string) => {
    setAdding(studentId);
    setFailure(undefined);
    setWaitFailure(undefined);
    if (full) {
      // [VI] G2B-05: lớp đầy thì đưa vào danh sách chờ. / [EN] G2B-05: a full class waitlists instead.
      const waiting = await waitlistStudentAction({ classId, studentId });
      setAdding(null);
      if (waiting.ok) setWaited((current) => [...current, studentId]);
      else setWaitFailure(waiting.failure);
      return;
    }
    const result = await addStudentAction({ classId, studentId });
    setAdding(null);
    if (result.ok) setAdded((current) => [...current, studentId]);
    else setFailure(result.failure);
  };
  const waitNotice = waitFailure ? noticeForWaitlist(waitFailure) : undefined;

  return (
    <div className="space-y-4">
      <div className="relative">
        <label htmlFor={`${id}-q`} className="sr-only">
          Tìm HV theo tên hoặc mã
        </label>
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <input
          ref={inputRef}
          id={`${id}-q`}
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={64}
          autoComplete="off"
          placeholder="Tên (không dấu cũng được) hoặc mã HV"
          className={cx(FIELD_CLASS, "pl-11")}
        />
      </div>
      <FailureNotice failure={failure} />
      {waitNotice ? <NoticeBox tone={waitNotice.tone} title={waitNotice.title} live /> : null}
      <div aria-live="polite" className="min-h-24">
        {query.length < 2 ? (
          <p className="px-1 text-sm text-muted">Gõ ít nhất 2 ký tự để tìm.</p>
        ) : shown === null || (searching && shown.length === 0) ? (
          <p className="px-1 text-sm text-muted">Đang tìm…</p>
        ) : shown.length === 0 ? (
          <p className="px-1 text-sm text-muted">Không có HV nào khớp.</p>
        ) : (
          <ul className="divide-y divide-line rounded-ctl border border-line">
            {shown.map((student) => {
              const inClass = student.inClass || added.includes(student.id);
              const studying = student.status === "STUDYING";
              const blocked = !studying || !student.hasAccount;
              const status = STUDENT_STATUS[student.status as keyof typeof STUDENT_STATUS];
              return (
                <li key={student.id} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5">
                  <Avatar name={student.fullName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{student.fullName}</p>
                    <p className="text-xs text-muted">
                      <span className="font-mono">{student.code}</span>
                      {student.level ? ` · ${COURSE_LEVEL[student.level] ?? student.level}` : ""}
                      {!studying && status ? ` · ${status.label}` : ""}
                      {studying && !student.hasAccount ? " · Chưa có tài khoản" : ""}
                    </p>
                  </div>
                  {inClass ? (
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-success">
                      <CircleCheck className="size-4" aria-hidden />
                      Trong lớp
                    </span>
                  ) : waited.includes(student.id) ? (
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-muted">
                      <CircleCheck className="size-4" aria-hidden />
                      Đang chờ
                    </span>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={UserPlus}
                      disabled={blocked || (adding !== null && adding !== student.id)}
                      loading={adding === student.id}
                      onClick={() => void add(student.id)}
                      aria-label={
                        full
                          ? `Đưa ${student.fullName} vào danh sách chờ`
                          : `Thêm ${student.fullName} vào lớp`
                      }
                    >
                      {full ? "Chờ" : "Thêm"}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted" aria-live="polite">
          {added.length > 0 ? `Đã thêm ${String(added.length)} HV.` : ""}
        </span>
        <Button type="button" variant={added.length > 0 ? "primary" : "ghost"} onClick={onDone}>
          Xong
        </Button>
      </div>
    </div>
  );
}

/**
 * [VI] Nút rút HV khỏi lớp, hộp chọn lý do. HV vẫn còn trong mục "Đã rời lớp".
 * [EN] Remove-student button with a reason picker. The student stays under "Left the class".
 * @req 3D
 */
export function RemoveStudentButton({
  classId,
  enrollmentId,
  studentName,
}: {
  classId: string;
  enrollmentId: string;
  studentName: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        icon={UserMinus}
        onClick={() => setOpen(true)}
        aria-label={`Rút ${studentName} khỏi lớp`}
      >
        <span className="hidden sm:inline">Rút</span>
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Rút HV khỏi lớp"
        description={`${studentName} sẽ không còn trong danh sách lớp. Dòng cũ được giữ ở mục “Đã rời lớp”.`}
      >
        <RemoveForm classId={classId} enrollmentId={enrollmentId} onCancel={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

/** [VI] Form chọn lý do rút. / [EN] The removal reason form. */
function RemoveForm({
  classId,
  enrollmentId,
  onCancel,
}: {
  classId: string;
  enrollmentId: string;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<ClassFormState, FormData>(
    removeStudentAction,
    { attempt: 0 },
  );
  const [reason, setReason] = useState<LeaveReasonKey>("WITHDRAWN");
  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="classId" value={classId} />
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <FailureNotice failure={state.failure} />
      <fieldset className="space-y-2">
        <legend className="mb-1 text-[15px] font-semibold">Lý do</legend>
        {(Object.keys(LEAVE_REASON) as LeaveReasonKey[]).map((key) => (
          <label
            key={key}
            className={cx(
              "flex cursor-pointer items-start gap-3 rounded-ctl border px-3.5 py-2.5 transition-colors duration-150",
              reason === key ? "border-brand bg-brand-soft" : "border-line hover:bg-surface-2",
            )}
          >
            <input
              type="radio"
              name="reason"
              value={key}
              checked={reason === key}
              onChange={() => setReason(key)}
              className="mt-1 size-4 accent-[var(--color-brand)]"
            />
            <span>
              <span className="block font-semibold">{LEAVE_REASON[key].label}</span>
              <span className="block text-sm text-muted">{LEAVE_REASON[key].hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-muted">
        Chuyển lớp, bảo lưu và hoàn học phí làm ở phần Học phí (sau), không làm ở đây.
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Quay lại
        </Button>
        <Button type="submit" variant="danger" loading={pending}>
          Rút khỏi lớp
        </Button>
      </div>
    </form>
  );
}
