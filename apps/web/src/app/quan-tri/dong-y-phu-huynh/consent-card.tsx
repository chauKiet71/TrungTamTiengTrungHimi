/**
 * [VI] Thẻ một HV đang chờ đồng ý (3A, G1-10). Chọn phụ huynh, rồi chọn cách:
 *      - Phiếu giấy: chọn ngày ký và file scan/ảnh chụp (kiểm tra 10 MB ngay trên máy trước khi gửi).
 *      - Mã SMS: bấm gửi mã, gọi phụ huynh, nhập 6 số phụ huynh đọc lại (đủ 6 số là tự gửi). Có đếm ngược gửi lại.
 *      Kiểm tra thật nằm ở máy chủ; ở đây chỉ giúp thao tác nhanh và báo lỗi sớm.
 * [EN] Card for one student awaiting consent (3A, G1-10). Pick a guardian, then a method:
 *      - Paper form: pick the signing date and the scan/photo (10 MB checked on the device before sending).
 *      - SMS code: send the code, call the guardian, type the 6 digits they read back (six digits submit on their own).
 *        A countdown gates resending.
 *      The real checks run on the server; this only speeds up the work and reports errors early.
 * @req 3A, 10
 */
"use client";
import type { AwaitingConsentView, GuardianView } from "@ttt/domain/students";
import { CONSENT_RESEND_SECONDS, MAX_SCAN_BYTES } from "@ttt/domain/students/client";
import {
  FileText,
  LoaderCircle,
  MessageSquareText,
  Phone,
  Send,
  ShieldCheck,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { APP_CODE_DIGITS, CodeField } from "@/components/code-field";
import { FIELD_CLASS } from "@/components/password-field";
import { Button, NoticeBox, cx } from "@/components/ui";
import {
  confirmConsentCodeAction,
  recordPaperConsentAction,
  sendConsentCodeAction,
  type ConfirmState,
  type PaperState,
  type SendState,
} from "@/lib/consent-actions";
import {
  noticeForConfirmFailure,
  noticeForPaperFailure,
  noticeForSendFailure,
} from "@/lib/consent-messages";

type Method = "paper" | "sms";

const ACCOUNT_STATUS: Record<string, string> = {
  PENDING_CONSENT: "Chờ đồng ý, chưa đăng nhập được",
  ACTIVE: "Đang hoạt động",
  LOCKED: "Đang khóa",
};

const megabytes = (bytes: number) => `${(bytes / 1_048_576).toFixed(1).replace(".", ",")} MB`;

/**
 * [VI] Thẻ ghi nhận đồng ý cho một HV. / [EN] Consent card for one student.
 * @req 3A, 10
 */
export function ConsentCard({
  student,
  today,
  earliest,
}: {
  student: AwaitingConsentView;
  today: string;
  earliest: string;
}) {
  const [guardianId, setGuardianId] = useState(student.guardians[0]?.id ?? "");
  const [method, setMethod] = useState<Method>("paper");
  const guardian = student.guardians.find((item) => item.id === guardianId);
  const titleId = useId();

  return (
    <article
      aria-labelledby={titleId}
      className="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={titleId} className="font-heading text-lg leading-snug">
            {student.fullName}
          </h3>
          <p className="mt-0.5 text-sm text-muted">
            <span className="font-mono">{student.code}</span> · {student.age} tuổi
            {student.account ? (
              <>
                {" "}
                · <span className="font-mono">{student.account.username}</span>
              </>
            ) : null}
          </p>
        </div>
        <span
          className={cx(
            "rounded-full px-2.5 py-0.5 text-xs font-semibold",
            student.account?.status === "PENDING_CONSENT"
              ? "bg-warning-soft text-warning"
              : "bg-surface-2 text-muted",
          )}
        >
          {student.account
            ? (ACCOUNT_STATUS[student.account.status] ?? student.account.status)
            : "Chưa có tài khoản"}
        </span>
      </header>

      {student.guardians.length === 0 ? (
        <div className="mt-4">
          <NoticeBox tone="warning" title="Hồ sơ HV chưa có phụ huynh.">
            Cần thêm họ tên và số điện thoại phụ huynh vào hồ sơ HV trước khi ghi nhận đồng ý.
          </NoticeBox>
        </div>
      ) : (
        <>
          <GuardianPicker
            name={`guardian-${student.studentId}`}
            guardians={student.guardians}
            value={guardianId}
            onChange={setGuardianId}
          />

          <div
            role="group"
            aria-label="Cách ghi nhận"
            className="mt-5 grid grid-cols-2 gap-1 rounded-ctl bg-surface-2 p-1"
          >
            {(
              [
                { key: "paper", label: "Phiếu giấy", Icon: FileText },
                { key: "sms", label: "Mã SMS", Icon: MessageSquareText },
              ] as const
            ).map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                aria-pressed={method === key}
                onClick={() => {
                  setMethod(key);
                }}
                className={cx(
                  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[calc(var(--radius-ctl)-2px)] text-sm font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-brand",
                  method === key ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>

          {guardian ? (
            <div className="mt-5">
              {method === "paper" ? (
                <PaperForm
                  key={guardian.id}
                  student={student}
                  guardian={guardian}
                  today={today}
                  earliest={earliest}
                />
              ) : (
                <SmsForm key={guardian.id} student={student} guardian={guardian} />
              )}
            </div>
          ) : null}
        </>
      )}
    </article>
  );
}

/**
 * [VI] Chọn phụ huynh (hiện luôn khi chỉ có một người, để Giáo vụ biết đang ghi nhận cho ai).
 * [EN] Guardian picker (shown even with one guardian, so staff see whose consent they record).
 * @req 3A, 10
 */
function GuardianPicker({
  name,
  guardians,
  value,
  onChange,
}: {
  name: string;
  guardians: GuardianView[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-semibold">Phụ huynh đồng ý</legend>
      <div className={cx("mt-2 grid gap-2", guardians.length > 1 && "sm:grid-cols-2")}>
        {guardians.map((item) => (
          <label
            key={item.id}
            className={cx(
              "flex min-h-14 cursor-pointer items-center gap-3 rounded-ctl border px-3.5 py-2.5 transition-colors duration-150",
              value === item.id
                ? "border-brand/50 bg-brand-soft/60"
                : "border-line hover:bg-surface-2",
            )}
          >
            <input
              type="radio"
              name={name}
              value={item.id}
              checked={value === item.id}
              onChange={() => {
                onChange(item.id);
              }}
              className="size-4 accent-[var(--brand)]"
            />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{item.fullName}</span>
              <span className="block text-sm text-muted">{item.relationship}</span>
            </span>
            <a
              href={`tel:${item.phone}`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-2 font-mono text-sm tabular-nums text-ink hover:text-brand"
              aria-label={`Gọi ${item.fullName}, số ${item.phone}`}
            >
              <Phone className="size-4" aria-hidden />
              {item.phone}
            </a>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** [VI] Ô ẩn chung của mọi form. / [EN] Hidden fields shared by every form. */
function TargetFields({
  student,
  guardian,
}: {
  student: AwaitingConsentView;
  guardian: GuardianView;
}) {
  return (
    <>
      <input type="hidden" name="studentId" value={student.studentId} />
      <input type="hidden" name="studentCode" value={student.code} />
      <input type="hidden" name="guardianId" value={guardian.id} />
    </>
  );
}

const PAPER_INITIAL: PaperState = { attempt: 0 };

/**
 * [VI] Cách 1: tải scan phiếu giấy. / [EN] Method 1: upload the paper form scan.
 * @req 3A, 10
 */
function PaperForm({
  student,
  guardian,
  today,
  earliest,
}: {
  student: AwaitingConsentView;
  guardian: GuardianView;
  today: string;
  earliest: string;
}) {
  const [state, formAction, pending] = useActionState(recordPaperConsentAction, PAPER_INITIAL);
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [signedOn, setSignedOn] = useState(today);
  const tooLarge = file !== null && file.size > MAX_SCAN_BYTES;

  // [VI] React xóa ô file sau mỗi lần gửi, nên xóa luôn tên file đang hiện (tránh hiện file không còn được chọn).
  // [EN] React clears the file input after each submit, so clear the shown name too (never show a file no longer chosen).
  const [seenAttempt, setSeenAttempt] = useState(state.attempt);
  if (seenAttempt !== state.attempt) {
    setSeenAttempt(state.attempt);
    setFile(null);
  }
  const notice = state.failure ? noticeForPaperFailure(state.failure) : undefined;
  const ids = useId();

  return (
    <form action={formAction} className="space-y-4">
      <TargetFields student={student} guardian={guardian} />
      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <div className="space-y-1.5">
          <label htmlFor={`${ids}-date`} className="block text-sm font-semibold">
            Ngày phụ huynh ký
          </label>
          <input
            id={`${ids}-date`}
            type="date"
            name="signedOn"
            value={signedOn}
            onChange={(event) => {
              setSignedOn(event.target.value);
            }}
            min={earliest}
            max={today}
            required
            className={FIELD_CLASS}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${ids}-file`} className="block text-sm font-semibold">
            Scan hoặc ảnh chụp phiếu đã ký
          </label>
          <label
            htmlFor={`${ids}-file`}
            className={cx(
              "flex min-h-12 cursor-pointer items-center gap-3 rounded-ctl border border-dashed px-3.5 py-2.5 text-sm transition-colors duration-150 hover:bg-surface-2",
              tooLarge ? "border-danger" : "border-line",
            )}
          >
            <Upload className="size-5 shrink-0 text-muted" aria-hidden />
            {file ? (
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{file.name}</span>
                <span className={cx("block", tooLarge ? "text-danger" : "text-muted")}>
                  {megabytes(file.size)}
                  {tooLarge ? ", lớn hơn 10 MB" : ""}
                </span>
              </span>
            ) : (
              <span className="text-muted">Chọn file PDF, JPG, PNG hoặc WebP (tối đa 10 MB)</span>
            )}
          </label>
          <input
            id={`${ids}-file`}
            type="file"
            name="scan"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            required
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              setFile(chosen ? { name: chosen.name, size: chosen.size } : null);
            }}
            className="sr-only"
          />
        </div>
      </div>

      <p className="text-sm text-muted">
        Kiểm tra trước khi lưu: phiếu có họ tên HV, họ tên và chữ ký của {guardian.fullName}.
      </p>

      <Button type="submit" disabled={pending || tooLarge} aria-busy={pending}>
        {pending ? (
          <>
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
            Đang tải lên…
          </>
        ) : (
          <>
            <ShieldCheck className="size-5" aria-hidden />
            Lưu phiếu và ghi nhận đồng ý
          </>
        )}
      </Button>
    </form>
  );
}

const SEND_INITIAL: SendState = { attempt: 0 };
const CONFIRM_INITIAL: ConfirmState = { attempt: 0 };

/**
 * [VI] Đồng hồ giây, chỉ chạy khi cần. / [EN] A seconds clock that only ticks while needed.
 */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [active]);
  return now;
}

/**
 * [VI] Cách 2: gửi mã SMS rồi nhập mã phụ huynh đọc lại. / [EN] Method 2: send the SMS code, then enter it.
 * @req 3A, 10
 */
function SmsForm({ student, guardian }: { student: AwaitingConsentView; guardian: GuardianView }) {
  const [sendState, sendAction, sending] = useActionState(sendConsentCodeAction, SEND_INITIAL);
  const [confirmState, confirmAction, confirming] = useActionState(
    confirmConsentCodeAction,
    CONFIRM_INITIAL,
  );
  const [code, setCode] = useState("");
  const confirmRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const sent = sendState.sent;
  const now = useNow(Boolean(sent));
  const resendIn = sent ? Math.max(0, Math.ceil((sent.resendAt - now) / 1000)) : 0;
  const expired = sent ? now >= sent.expiresAt : false;
  const sendNotice = sendState.failure ? noticeForSendFailure(sendState.failure) : undefined;
  const confirmNotice = confirmState.failure
    ? noticeForConfirmFailure(confirmState.failure)
    : undefined;

  // [VI] Sai mã thì xóa ô; gửi mã mới cũng xóa ô. / [EN] Clear the field after a wrong code or a new send.
  const [seen, setSeen] = useState({ confirm: confirmState.attempt, send: sendState.attempt });
  if (seen.confirm !== confirmState.attempt || seen.send !== sendState.attempt) {
    setSeen({ confirm: confirmState.attempt, send: sendState.attempt });
    if (confirmState.failure || (seen.send !== sendState.attempt && sendState.sent)) setCode("");
  }

  useEffect(() => {
    if (confirmState.failure || sendState.sent) inputRef.current?.focus();
  }, [confirmState.attempt, confirmState.failure, sendState.attempt, sendState.sent]);

  // [VI] Đủ 6 số thì gửi luôn. / [EN] Six digits submit right away.
  useEffect(() => {
    if (!confirming && code.length === APP_CODE_DIGITS) confirmRef.current?.requestSubmit();
  }, [code, confirming]);

  return (
    <div className="space-y-4">
      <form action={sendAction} className="space-y-3">
        <TargetFields student={student} guardian={guardian} />
        {sendNotice ? (
          <NoticeBox tone={sendNotice.tone} title={sendNotice.title} live>
            {sendNotice.body}
          </NoticeBox>
        ) : null}
        {sent ? (
          <p className="flex items-start gap-2 text-sm">
            <Send className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            <span>
              <span className="font-semibold">Đã gửi mã tới {sent.phoneMasked}.</span>{" "}
              <span className="text-muted">
                {expired ? "Mã đã hết hạn, gửi mã mới." : "Mã dùng được trong 10 phút."}
              </span>
            </span>
          </p>
        ) : (
          <p className="text-sm text-muted">
            Tin nhắn gồm mã 6 số và link điều khoản. Phụ huynh đồng ý thì đọc mã cho bạn.
          </p>
        )}
        <Button
          type="submit"
          variant={sent ? "secondary" : "primary"}
          disabled={sending || resendIn > 0}
          aria-busy={sending}
        >
          {sending ? (
            <>
              <LoaderCircle
                className="size-5 animate-spin motion-reduce:animate-none"
                aria-hidden
              />
              Đang gửi…
            </>
          ) : sent ? (
            resendIn > 0 ? (
              `Gửi lại sau ${String(resendIn)} giây`
            ) : (
              "Gửi lại mã"
            )
          ) : (
            <>
              <Send className="size-5" aria-hidden />
              Gửi mã tới {guardian.phoneMasked}
            </>
          )}
        </Button>
        {!sent ? (
          <p className="text-xs text-muted">
            Gửi lại được sau {CONSENT_RESEND_SECONDS} giây, tối đa 5 tin mỗi ngày cho một phụ huynh.
          </p>
        ) : null}
      </form>

      {sent ? (
        <form
          ref={confirmRef}
          action={confirmAction}
          className="space-y-4 border-t border-line pt-4"
        >
          <TargetFields student={student} guardian={guardian} />
          <div className="flex gap-3 rounded-ctl bg-surface-2 px-4 py-3 text-sm">
            <Phone className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
            <p>
              <span className="font-semibold">Gọi {guardian.fullName}</span> và nói:{" "}
              <span className="text-muted">
                “Trung tâm vừa nhắn mã 6 số và link điều khoản cho {student.fullName}. Anh/chị đồng
                ý thì đọc giúp em mã trong tin nhắn.”
              </span>
            </p>
          </div>
          {confirmNotice ? (
            <NoticeBox tone={confirmNotice.tone} title={confirmNotice.title} live id={errorId}>
              {confirmNotice.body}
            </NoticeBox>
          ) : null}
          <CodeField
            kind="app"
            label="Mã phụ huynh đọc"
            value={code}
            onValueChange={setCode}
            inputRef={inputRef}
            invalid={Boolean(confirmState.failure)}
            describedBy={confirmState.failure ? errorId : undefined}
          />
          <Button type="submit" disabled={confirming} aria-busy={confirming}>
            {confirming ? (
              <>
                <LoaderCircle
                  className="size-5 animate-spin motion-reduce:animate-none"
                  aria-hidden
                />
                Đang kiểm tra…
              </>
            ) : (
              <>
                <ShieldCheck className="size-5" aria-hidden />
                Xác nhận đồng ý
              </>
            )}
          </Button>
        </form>
      ) : null}

      {!sent && sendState.failure?.reason === "sms_unavailable" ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          Chuyển sang tab Phiếu giấy ở trên.
        </p>
      ) : null}
    </div>
  );
}
