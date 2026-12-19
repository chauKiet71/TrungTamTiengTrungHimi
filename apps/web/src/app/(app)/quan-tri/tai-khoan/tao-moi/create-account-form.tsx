/**
 * [VI] Form tạo tài khoản (3A, G1-11):
 *      - Chọn vai trò bằng thẻ (chỉ những vai trò người xem được tạo), mỗi thẻ có một dòng mô tả.
 *      - Họ tên; tên đăng nhập tự gợi ý từ họ tên (hv.an, gv.lan…), rời ô họ tên thì hỏi máy chủ tên còn trống. Sửa
 *        tay thì thôi gợi ý, có nút quay lại gợi ý.
 *      - HV: ngày sinh, form tính tuổi ngay; dưới 18 thì phần phụ huynh thành bắt buộc và báo trước tài khoản sẽ chờ
 *        đồng ý.
 *      - Có nhiều cơ sở mới hiện ô chọn cơ sở.
 *      Tạo xong thay form bằng khung kết quả: tên đăng nhập và mật khẩu tạm (chép từng cái hoặc cả hai), mã HV, và lối
 *      sang trang đồng ý phụ huynh nếu HV dưới 18. Mọi ô là controlled để React không xóa chữ đã gõ khi có lỗi.
 * [EN] Create-account form (3A, G1-11):
 *      - Role cards (only roles the viewer may create), each with a one-line description.
 *      - Full name; the username is suggested from it (hv.an, gv.lan…), and leaving the name field asks the server for a
 *        free one. Typing over it stops suggesting, with a button to go back to the suggestion.
 *      - Students: birth date with the age computed at once; under 18 the guardian part becomes required and the form
 *        says the account will await consent.
 *      - A branch picker only when there is more than one branch.
 *      On success the form becomes a result panel: username and temporary password (copy each or both), the student
 *      code, and a way to the parental consent page for minors. Every field is controlled so React keeps typed text
 *      after an error.
 * @req 3A, 3B, 10
 */
"use client";
import { MAX_USERNAME_LENGTH, suggestUsernameBase } from "@ttt/domain/accounts/client";
import {
  ADULT_AGE,
  GUARDIAN_RELATIONSHIPS,
  MAX_STUDENT_AGE,
  MIN_STUDENT_AGE,
  ageOn,
  parseIsoDate,
} from "@ttt/domain/students/client";
import { ROLE_LABEL_VI } from "@ttt/shared";
import {
  CircleCheck,
  ClipboardList,
  Crown,
  GraduationCap,
  LoaderCircle,
  Presentation,
  RotateCcw,
  UserPlus,
  UserRoundCheck,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { CopyButton } from "@/components/copy-button";
import { Button, FIELD_CLASS, NoticeBox, cx } from "@ttt/ui";
import {
  createAccountAction,
  suggestUsernameAction,
  type CreateAccountState,
  type CreatedAccount,
} from "@/lib/account-actions";
import {
  ROLE_HINT,
  fieldForCreateFailure,
  noticeForCreateFailure,
  type RoleKey,
} from "@/lib/account-messages";

const ROLE_ICON: Record<RoleKey, LucideIcon> = {
  OWNER: Crown,
  STAFF: ClipboardList,
  TEACHER: Presentation,
  STUDENT: GraduationCap,
};

/** [VI] Cơ sở để chọn. / [EN] A branch to pick. */
interface BranchOption {
  id: string;
  code: string;
  name: string;
}

/**
 * [VI] Form và khung kết quả; "Tạo tài khoản khác" dựng lại form trống. / [EN] Form and result; "Create another"
 *      rebuilds an empty form.
 * @req 3A, 10
 */
export function CreateAccountForm(props: {
  roles: RoleKey[];
  branches: BranchOption[];
  today: string;
  initialRole?: RoleKey;
}) {
  const [round, setRound] = useState(0);
  return (
    <CreateRound
      key={round}
      {...props}
      onAnother={() => {
        setRound((value) => value + 1);
      }}
    />
  );
}

/**
 * [VI] Một lượt tạo. / [EN] One creation round.
 */
function CreateRound({
  roles,
  branches,
  today,
  initialRole,
  onAnother,
}: {
  roles: RoleKey[];
  branches: BranchOption[];
  today: string;
  initialRole?: RoleKey;
  onAnother: () => void;
}) {
  const [state, formAction, pending] = useActionState<CreateAccountState, FormData>(
    createAccountAction,
    { attempt: 0 },
  );
  // [VI] Gửi không để React tự xóa form (ô chọn giữ giá trị khi lưu lỗi). / [EN] Submit without React resetting the form.
  const onSubmit = useKeptSubmit(formAction);
  // [VI] G2-02: trang GV mở form với `?vai-tro=giao-vien` để chọn sẵn GV. / [EN] G2-02: the teacher page opens the
  //      form with `?vai-tro=giao-vien` to preselect the teacher role.
  const [role, setRole] = useState<RoleKey>(
    initialRole && roles.includes(initialRole)
      ? initialRole
      : roles.includes("STUDENT")
        ? "STUDENT"
        : (roles[0] ?? "TEACHER"),
  );
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameEdited, setUsernameEdited] = useState(false);
  // [VI] Gợi ý từ máy chủ (tên còn trống), gắn với vai trò + họ tên lúc hỏi để bỏ câu trả lời cũ.
  // [EN] Server suggestion (a free name), tied to the role + name asked about so stale answers are ignored.
  const [serverSuggestion, setServerSuggestion] = useState<{ key: string; value: string } | null>(
    null,
  );
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianRelationship, setGuardianRelationship] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [branchId, setBranchId] = useState(branches.length === 1 ? (branches[0]?.id ?? "") : "");
  const id = useId();
  const errorId = `${id}-error`;
  const fieldRefs = useRef<Partial<Record<string, HTMLElement | null>>>({});

  const failure = state.failure;
  const badField = failure ? fieldForCreateFailure(failure) : undefined;
  const notice = failure ? noticeForCreateFailure(failure) : undefined;

  // [VI] Có lỗi thì đưa con trỏ tới ô bị lỗi. / [EN] On a failure, focus the field at fault.
  useEffect(() => {
    if (badField) fieldRefs.current[badField]?.focus();
  }, [state.attempt, badField]);

  const student = role === "STUDENT";
  const needsBranch = role !== "OWNER" && branches.length > 1;
  const birth = parseIsoDate(dateOfBirth);
  const todayDate = parseIsoDate(today);
  const age = birth && todayDate && birth <= todayDate ? ageOn(birth, todayDate) : null;
  const ageOk = age !== null && age >= MIN_STUDENT_AGE && age <= MAX_STUDENT_AGE;
  const minor = ageOk && age < ADULT_AGE;
  const suggestionKey = `${role}|${displayName.trim()}`;
  const suggestion =
    serverSuggestion?.key === suggestionKey
      ? serverSuggestion.value
      : suggestUsernameBase(displayName, role);
  const shownUsername = usernameEdited ? username : displayName.trim() ? suggestion : "";

  /** [VI] Hỏi máy chủ tên còn trống. / [EN] Asks the server for a free name. */
  const askServer = (name: string, forRole: RoleKey) => {
    if (!name.trim()) return;
    const key = `${forRole}|${name.trim()}`;
    void suggestUsernameAction(name, forRole).then((free) => {
      if (free) setServerSuggestion({ key, value: free });
    });
  };

  if (state.created) {
    return <CreatedPanel created={state.created} onAnother={onAnother} />;
  }

  const invalid = (field: string) => (badField === field ? true : undefined);
  const describe = (field: string) => (badField === field ? errorId : undefined);

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="mt-6 space-y-8 rounded-card border border-line bg-surface p-5 shadow-card sm:p-7"
    >
      <fieldset>
        <legend className="font-heading text-lg">Vai trò</legend>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {roles.map((option) => {
            const Icon = ROLE_ICON[option];
            const checked = role === option;
            return (
              <label
                key={option}
                className={cx(
                  "relative flex min-h-11 cursor-pointer items-start gap-3 rounded-ctl border p-4 transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
                  checked ? "border-brand bg-brand-soft" : "border-line hover:bg-surface-2",
                )}
              >
                <input
                  type="radio"
                  name="role"
                  value={option}
                  checked={checked}
                  onChange={() => {
                    setRole(option);
                    if (!usernameEdited) askServer(displayName, option);
                  }}
                  ref={(element) => {
                    if (checked) fieldRefs.current.role = element;
                  }}
                  className="sr-only"
                />
                <span
                  className={cx(
                    "grid size-10 shrink-0 place-items-center rounded-full",
                    checked ? "bg-brand text-primary-fg" : "bg-surface-2 text-ink",
                  )}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">{ROLE_LABEL_VI[option]}</span>
                  <span className="block text-sm text-muted">{ROLE_HINT[option]}</span>
                </span>
                {checked ? (
                  <CircleCheck className="absolute top-3 right-3 size-5 text-brand" aria-hidden />
                ) : null}
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="space-y-5">
        <legend className="font-heading text-lg">Thông tin đăng nhập</legend>
        <Field label="Họ tên" htmlFor={`${id}-name`}>
          <input
            id={`${id}-name`}
            name="displayName"
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value);
            }}
            onBlur={() => {
              if (!usernameEdited) askServer(displayName, role);
            }}
            maxLength={80}
            autoComplete="off"
            placeholder="Ví dụ: Lê Bảo An"
            aria-invalid={invalid("displayName")}
            aria-describedby={describe("displayName")}
            ref={(element) => {
              fieldRefs.current.displayName = element;
            }}
            className={FIELD_CLASS}
          />
        </Field>
        <Field
          label="Tên đăng nhập"
          htmlFor={`${id}-username`}
          hint={
            usernameEdited
              ? "Chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang."
              : "Tự gợi ý từ họ tên. Sửa nếu muốn."
          }
          action={
            usernameEdited && suggestion && displayName.trim() ? (
              <button
                type="button"
                onClick={() => {
                  setUsernameEdited(false);
                }}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-ctl px-2 text-sm font-semibold text-brand hover:bg-brand-soft"
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Dùng gợi ý
              </button>
            ) : null
          }
        >
          <input
            id={`${id}-username`}
            name="username"
            value={shownUsername}
            onChange={(event) => {
              setUsernameEdited(true);
              setUsername(event.target.value.toLowerCase().replace(/\s/g, ""));
            }}
            maxLength={MAX_USERNAME_LENGTH}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="hv.an"
            aria-invalid={invalid("username")}
            aria-describedby={describe("username")}
            ref={(element) => {
              fieldRefs.current.username = element;
            }}
            className={cx(FIELD_CLASS, "font-mono")}
          />
        </Field>
        {needsBranch ? (
          <Field label="Cơ sở" htmlFor={`${id}-branch`}>
            <select
              id={`${id}-branch`}
              name="branchId"
              value={branchId}
              onChange={(event) => {
                setBranchId(event.target.value);
              }}
              aria-invalid={invalid("branchId")}
              aria-describedby={describe("branchId")}
              ref={(element) => {
                fieldRefs.current.branchId = element;
              }}
              className={FIELD_CLASS}
            >
              <option value="">Chọn cơ sở</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Field>
        ) : branchId ? (
          <input type="hidden" name="branchId" value={branchId} />
        ) : null}
      </fieldset>

      {student ? (
        <fieldset className="space-y-5">
          <legend className="font-heading text-lg">Học viên</legend>
          <Field
            label="Ngày sinh"
            htmlFor={`${id}-dob`}
            hint={
              age === null
                ? "Dùng để biết HV có cần phụ huynh đồng ý không."
                : ageOk
                  ? `${String(age)} tuổi${minor ? ", dưới 18: cần phụ huynh đồng ý trước khi đăng nhập." : "."}`
                  : `HV phải từ ${String(MIN_STUDENT_AGE)} đến ${String(MAX_STUDENT_AGE)} tuổi.`
            }
          >
            <input
              id={`${id}-dob`}
              type="date"
              name="dateOfBirth"
              value={dateOfBirth}
              max={today}
              onChange={(event) => {
                setDateOfBirth(event.target.value);
              }}
              aria-invalid={invalid("dateOfBirth") ?? (age !== null && !ageOk ? true : undefined)}
              aria-describedby={describe("dateOfBirth")}
              ref={(element) => {
                fieldRefs.current.dateOfBirth = element;
              }}
              className={cx(FIELD_CLASS, "sm:max-w-60")}
            />
          </Field>

          <div
            className={cx(
              "space-y-4 rounded-ctl border p-4",
              minor ? "border-warning/40 bg-warning-soft/40" : "border-line",
            )}
          >
            <div className="flex items-start gap-3">
              <UserRoundCheck
                className={cx("mt-0.5 size-5 shrink-0", minor ? "text-warning" : "text-muted")}
                aria-hidden
              />
              <div>
                <p className="font-semibold">
                  Phụ huynh{" "}
                  <span className="font-normal text-muted">
                    {minor ? "(bắt buộc)" : "(không bắt buộc)"}
                  </span>
                </p>
                <p className="text-sm text-muted">
                  {minor
                    ? "Tài khoản sẽ ở trạng thái chờ cho tới khi phụ huynh đồng ý (phiếu giấy hoặc mã SMS)."
                    : "Để trung tâm liên lạc khi cần."}
                </p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Họ tên phụ huynh" htmlFor={`${id}-gname`}>
                <input
                  id={`${id}-gname`}
                  name="guardianName"
                  value={guardianName}
                  onChange={(event) => {
                    setGuardianName(event.target.value);
                  }}
                  maxLength={80}
                  autoComplete="off"
                  aria-invalid={invalid("guardian")}
                  aria-describedby={describe("guardian")}
                  ref={(element) => {
                    fieldRefs.current.guardian = element;
                  }}
                  className={FIELD_CLASS}
                />
              </Field>
              <Field label="Quan hệ" htmlFor={`${id}-grel`}>
                <select
                  id={`${id}-grel`}
                  name="guardianRelationship"
                  value={guardianRelationship}
                  onChange={(event) => {
                    setGuardianRelationship(event.target.value);
                  }}
                  aria-invalid={invalid("guardian")}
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
              <Field
                label="Số điện thoại"
                htmlFor={`${id}-gphone`}
                hint="Số di động nhận mã SMS khi xin đồng ý."
                className="sm:col-span-2"
              >
                <input
                  id={`${id}-gphone`}
                  type="tel"
                  name="guardianPhone"
                  inputMode="tel"
                  value={guardianPhone}
                  onChange={(event) => {
                    setGuardianPhone(event.target.value);
                  }}
                  maxLength={20}
                  autoComplete="off"
                  placeholder="0912 345 678"
                  aria-invalid={invalid("guardianPhone")}
                  aria-describedby={describe("guardianPhone")}
                  ref={(element) => {
                    fieldRefs.current.guardianPhone = element;
                  }}
                  className={cx(FIELD_CLASS, "sm:max-w-60")}
                />
              </Field>
            </div>
          </div>
        </fieldset>
      ) : null}

      {notice ? (
        <div className="space-y-3">
          <NoticeBox id={errorId} tone={notice.tone} title={notice.title} live>
            {notice.body}
          </NoticeBox>
          {failure?.reason === "username_taken" ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setUsernameEdited(true);
                setUsername(failure.suggestion);
              }}
            >
              Dùng “{failure.suggestion}”
            </Button>
          ) : null}
        </div>
      ) : null}

      <Button type="submit" disabled={pending} aria-busy={pending} className="w-full sm:w-auto">
        {pending ? (
          <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
        ) : (
          <UserPlus className="size-5" aria-hidden />
        )}
        Tạo tài khoản
      </Button>
    </form>
  );
}

/**
 * [VI] Một ô có nhãn, gợi ý và nút phụ. / [EN] A labelled field with an optional hint and side action.
 */
function Field({
  label,
  htmlFor,
  hint,
  action,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cx("space-y-1.5", className)}>
      <div className="flex min-h-9 items-end justify-between gap-2">
        <label htmlFor={htmlFor} className="block text-sm font-semibold">
          {label}
        </label>
        {action}
      </div>
      {children}
      {hint ? <p className="text-sm text-muted">{hint}</p> : null}
    </div>
  );
}

/**
 * [VI] Khung kết quả: thông tin đăng nhập để đưa cho người dùng, hiện đúng một lần.
 * [EN] Result panel: the sign-in details to hand over, shown exactly once.
 */
function CreatedPanel({ created, onAnother }: { created: CreatedAccount; onAnother: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  const both = `Tên đăng nhập: ${created.username}\nMật khẩu tạm: ${created.temporaryPassword}`;

  return (
    <section
      aria-labelledby="created-title"
      className="rise mt-6 space-y-5 rounded-card border border-line bg-surface p-5 shadow-card sm:p-7"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-success-soft text-success">
          <CircleCheck className="size-6" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2
            id="created-title"
            ref={headingRef}
            tabIndex={-1}
            className="font-heading text-xl leading-snug focus:outline-none"
          >
            Đã tạo tài khoản cho {created.displayName}
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {ROLE_LABEL_VI[created.role]}
            {created.studentCode ? ` · Mã HV ${created.studentCode}` : ""}
          </p>
        </div>
      </div>

      <dl className="divide-y divide-line rounded-ctl border border-line bg-surface-2">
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
        cho người dùng, không gửi vào nhóm chung. Lần đăng nhập đầu họ phải đặt mật khẩu mới.
      </p>
      <CopyButton text={both} label="Chép cả hai" className="w-full sm:w-auto" />

      {created.pendingConsent ? (
        <NoticeBox tone="warning" title="HV dưới 18 tuổi: tài khoản đang chờ phụ huynh đồng ý.">
          HV chưa đăng nhập được cho tới khi trung tâm ghi nhận đồng ý (phiếu giấy đã ký hoặc mã
          SMS).
        </NoticeBox>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:flex-wrap">
        {created.teacherId ? (
          <Link
            href={`/quan-tri/giao-vien/${created.teacherId}`}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-ctl bg-cta px-4 text-[15px] font-semibold whitespace-nowrap text-cta-fg transition-colors duration-150 hover:bg-cta-hover"
          >
            <Presentation className="size-5" aria-hidden />
            Hoàn thiện hồ sơ GV
          </Link>
        ) : null}
        {created.pendingConsent ? (
          <Link
            href="/quan-tri/dong-y-phu-huynh"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-ctl bg-cta px-4 text-[15px] font-semibold whitespace-nowrap text-cta-fg transition-colors duration-150 hover:bg-cta-hover"
          >
            <UserRoundCheck className="size-5" aria-hidden />
            Ghi nhận đồng ý ngay
          </Link>
        ) : null}
        <Button
          type="button"
          variant={created.pendingConsent || created.teacherId ? "secondary" : "primary"}
          onClick={onAnother}
        >
          <UserPlus className="size-5" aria-hidden />
          Tạo tài khoản khác
        </Button>
        <Link
          href="/quan-tri/tai-khoan"
          className="inline-flex min-h-11 items-center justify-center rounded-ctl border border-line bg-surface px-4 text-[15px] font-semibold text-ink transition-colors duration-150 hover:bg-surface-2"
        >
          Về danh sách
        </Link>
      </div>
    </section>
  );
}
