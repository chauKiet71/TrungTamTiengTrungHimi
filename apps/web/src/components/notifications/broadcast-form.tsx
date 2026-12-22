/**
 * [VI] Form "Gửi thông báo" của admin (3K, G6-05): chọn nơi nhận (toàn trung tâm, một lớp, một người), viết tiêu đề và
 *      nội dung có đếm ký tự, bấm gửi thì hỏi lại kèm bản xem trước và số người sẽ nhận vì thông báo không thu hồi được.
 *      Ô sai báo lỗi ngay, trước khi hỏi lại. Gửi lỗi thì chữ đã gõ còn nguyên; gửi xong thì form trống cho lần sau.
 * [EN] The admin "Send a notice" form (3K, G6-05): pick who gets it (whole centre, one class, one person), write a title
 *      and body with character counts, then confirm with a preview and the recipient count, since a notice cannot be
 *      recalled. Bad fields are flagged before the confirmation. A failed send keeps the typed text; a successful one
 *      clears the form for the next notice.
 * @req 3K, 10
 */
"use client";
import {
  BROADCAST_LIMITS,
  BROADCAST_SCOPES,
  parseBroadcast,
  type BroadcastErrors,
  type BroadcastScopeId,
} from "@ttt/domain/notifications/client";
import {
  Avatar,
  Button,
  ConfirmDialog,
  cx,
  describedBy,
  Field,
  FIELD_CLASS,
  NoticeBox,
} from "@ttt/ui";
import { Building2, Search, Send, UserRound, Users, type LucideIcon } from "lucide-react";
import { startTransition, useActionState, useEffect, useId, useState, type FormEvent } from "react";
import {
  searchPeopleAction,
  sendBroadcastAction,
  type BroadcastFormState,
  type BroadcastPerson,
} from "@/lib/broadcast-actions";
import {
  broadcastErrorTexts,
  classPhrase,
  noticeForBroadcastFailure,
  SCOPE_COPY,
} from "@/lib/broadcast-messages";

/** [VI] Một lớp để chọn. / [EN] One class to pick. */
export interface BroadcastClassOption {
  id: string;
  name: string;
  count: number;
}

const SCOPE_ICON: Record<BroadcastScopeId, LucideIcon> = {
  CENTER: Building2,
  CLASS: Users,
  PERSON: UserRound,
};

const SEARCH_DELAY_MS = 250;
const SEARCH_MIN = 2;

/**
 * [VI] Form gửi kèm lời báo kết quả. `draftId` là mã lần gửi do máy chủ tạo (chống gửi trùng).
 * [EN] The send form with its result notice. `draftId` is the server-made broadcast id (stops double sends).
 * @req 3K, 10
 */
export function BroadcastForm({
  draftId,
  centerCount,
  classes,
  initialClassId,
}: {
  draftId: string;
  centerCount: number;
  classes: readonly BroadcastClassOption[];
  initialClassId: string | null;
}) {
  const [state, formAction, pending] = useActionState<BroadcastFormState, FormData>(
    sendBroadcastAction,
    { attempt: 0 },
  );
  // [VI] Trang tự tải lại dữ liệu thì mã vẫn giữ, chữ đang gõ không mất. / [EN] Page refreshes keep the id and the text.
  const [firstId] = useState(draftId);
  const id = state.sent?.nextId ?? firstId;
  const failure = state.failure ? noticeForBroadcastFailure(state.failure) : null;

  return (
    <div className="space-y-4">
      {failure ? (
        <NoticeBox key={state.attempt} tone={failure.tone} title={failure.title} live>
          {failure.body}
        </NoticeBox>
      ) : state.sent ? (
        <NoticeBox
          key={state.attempt}
          tone="success"
          title={`Đã gửi cho ${String(state.sent.recipients)} người.`}
          live
        />
      ) : null}
      <BroadcastFields
        key={id}
        id={id}
        centerCount={centerCount}
        classes={classes}
        initialClassId={state.sent ? null : initialClassId}
        serverErrors={state.errors}
        pending={pending}
        send={(data) => startTransition(() => formAction(data))}
      />
    </div>
  );
}

/** [VI] Các ô của một thông báo; đổi mã thì dựng lại từ đầu. / [EN] One notice's fields; a new id starts fresh. */
function BroadcastFields({
  id,
  centerCount,
  classes,
  initialClassId,
  serverErrors,
  pending,
  send,
}: {
  id: string;
  centerCount: number;
  classes: readonly BroadcastClassOption[];
  initialClassId: string | null;
  serverErrors: BroadcastErrors | undefined;
  pending: boolean;
  send: (data: FormData) => void;
}) {
  const [scope, setScope] = useState<BroadcastScopeId>(initialClassId ? "CLASS" : "CENTER");
  const [classId, setClassId] = useState(initialClassId ?? "");
  const [person, setPerson] = useState<BroadcastPerson | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [localErrors, setLocalErrors] = useState<BroadcastErrors | null>(null);
  const [confirming, setConfirming] = useState(false);
  const domId = useId();
  const errors = broadcastErrorTexts(localErrors ?? serverErrors ?? {});

  const chosenClass = classes.find((row) => row.id === classId);
  const recipients =
    scope === "CENTER" ? centerCount : scope === "CLASS" ? (chosenClass?.count ?? 0) : 1;
  const target =
    scope === "CENTER"
      ? "toàn trung tâm"
      : scope === "CLASS"
        ? classPhrase(chosenClass?.name ?? "")
        : (person?.name ?? "");

  /** [VI] Sửa một ô thì bỏ lỗi của ô đó. / [EN] Editing a field clears its error. */
  const clear = (key: keyof BroadcastErrors) =>
    setLocalErrors((current) => {
      const rest = { ...(current ?? serverErrors ?? {}) };
      delete rest[key];
      return rest;
    });

  const input = { id, scope, classId, userId: person?.id, title, body };

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseBroadcast(input);
    setLocalErrors(parsed.ok ? null : parsed.errors);
    if (parsed.ok) {
      setConfirming(true);
      return;
    }
    // [VI] Đưa con trỏ tới ô sai đầu tiên. / [EN] Move focus to the first bad field.
    const firstBad = (["classId", "userId", "title", "body"] as const).find(
      (key) => parsed.errors[key],
    );
    if (firstBad) document.getElementById(`${domId}-${firstBad}`)?.focus();
  }

  function onConfirm() {
    setConfirming(false);
    const data = new FormData();
    for (const [key, value] of Object.entries(input)) data.set(key, value ?? "");
    send(data);
  }

  return (
    <>
      <form
        onSubmit={onSubmit}
        noValidate
        aria-label="Gửi thông báo"
        className="space-y-5 rounded-card border border-line bg-surface p-4 shadow-card sm:p-6"
      >
        <fieldset>
          <legend className="mb-2 text-[15px] font-semibold">Gửi cho ai?</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {BROADCAST_SCOPES.map((value) => {
              const Icon = SCOPE_ICON[value];
              const active = scope === value;
              return (
                <label
                  key={value}
                  className={cx(
                    "flex min-h-16 cursor-pointer items-start gap-3 rounded-ctl border p-3 transition-colors duration-150",
                    "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
                    active ? "border-brand bg-brand-soft" : "border-line hover:bg-surface-2",
                  )}
                >
                  <input
                    type="radio"
                    name="scope"
                    value={value}
                    checked={active}
                    onChange={() => {
                      setScope(value);
                      setLocalErrors({});
                    }}
                    className="sr-only"
                  />
                  <Icon
                    className={cx("mt-0.5 size-5 shrink-0", active ? "text-brand" : "text-muted")}
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold">
                      {SCOPE_COPY[value].label}
                    </span>
                    <span className="block text-sm text-muted">{SCOPE_COPY[value].hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {errors.scope ? <p className="mt-1.5 text-sm text-danger">{errors.scope}</p> : null}
        </fieldset>

        {scope === "CLASS" ? (
          <Field
            id={`${domId}-classId`}
            label="Lớp"
            hint={classes.length === 0 ? "Chưa có lớp nào đang tuyển hoặc đang học." : undefined}
            error={errors.classId}
          >
            <select
              id={`${domId}-classId`}
              value={classId}
              onChange={(event) => {
                setClassId(event.target.value);
                clear("classId");
              }}
              aria-invalid={errors.classId ? true : undefined}
              aria-describedby={describedBy(`${domId}-classId`, {
                hint: classes.length === 0,
                error: errors.classId,
              })}
              className={FIELD_CLASS}
            >
              <option value="">Chọn lớp</option>
              {classes.map((row) => (
                <option key={row.id} value={row.id} disabled={row.count === 0}>
                  {row.name} ({row.count === 0 ? "chưa có ai" : `${String(row.count)} người`})
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        {scope === "PERSON" ? (
          <PersonPicker
            id={`${domId}-userId`}
            person={person}
            error={errors.userId}
            onPick={(next) => {
              setPerson(next);
              clear("userId");
            }}
          />
        ) : null}

        <Field
          id={`${domId}-title`}
          label="Tiêu đề"
          hint={`Ngắn gọn, ví dụ "Nghỉ học thứ Bảy 26/12". ${String(title.length)}/${String(BROADCAST_LIMITS.title)} ký tự.`}
          error={errors.title}
        >
          <input
            id={`${domId}-title`}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              clear("title");
            }}
            maxLength={BROADCAST_LIMITS.title}
            autoComplete="off"
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={describedBy(`${domId}-title`, { hint: true, error: errors.title })}
            className={FIELD_CLASS}
          />
        </Field>

        <Field
          id={`${domId}-body`}
          label="Nội dung"
          hint={`Gửi thành một đoạn liền, không xuống dòng. ${String(body.length)}/${String(BROADCAST_LIMITS.body)} ký tự.`}
          error={errors.body}
        >
          <textarea
            id={`${domId}-body`}
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
              clear("body");
            }}
            maxLength={BROADCAST_LIMITS.body}
            rows={4}
            aria-invalid={errors.body ? true : undefined}
            aria-describedby={describedBy(`${domId}-body`, { hint: true, error: errors.body })}
            className={cx(FIELD_CLASS, "py-3")}
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted" aria-live="polite">
            {scope === "CENTER" || (scope === "CLASS" && chosenClass)
              ? `Sẽ gửi cho ${String(recipients)} người.`
              : null}
          </p>
          <Button type="submit" icon={Send} loading={pending} className="w-full sm:w-auto">
            Gửi thông báo
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={onConfirm}
        title={
          scope === "PERSON"
            ? `Gửi cho ${target}?`
            : `Gửi cho ${String(recipients)} người ở ${target}?`
        }
        confirmLabel="Gửi ngay"
        consequence={
          <>
            <p>Gửi rồi thì không thu hồi hay sửa được. Xem lại lần cuối:</p>
            <div className="mt-3 rounded-ctl border border-line bg-surface-2 p-3">
              <p className="font-semibold break-words">{title}</p>
              <p className="mt-1 text-sm break-words text-muted">{body}</p>
            </div>
          </>
        }
      />
    </>
  );
}

/** [VI] Tìm rồi chọn một người nhận. / [EN] Search for and pick one recipient. */
function PersonPicker({
  id,
  person,
  error,
  onPick,
}: {
  id: string;
  person: BroadcastPerson | null;
  error: string | undefined;
  onPick: (person: BroadcastPerson | null) => void;
}) {
  const [query, setQuery] = useState("");
  // [VI] Kết quả kèm chữ đã tìm, để không hiện kết quả cũ. / [EN] Results carry their query so stale ones never show.
  const [result, setResult] = useState<{ text: string; rows: BroadcastPerson[] | null } | null>(
    null,
  );
  const text = query.trim();

  useEffect(() => {
    if (text.length < SEARCH_MIN) return;
    let current = true;
    const timer = setTimeout(() => {
      searchPeopleAction(text).then(
        (rows) => {
          if (current) setResult({ text, rows });
        },
        () => {
          if (current) setResult({ text, rows: null });
        },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text]);

  if (person) {
    return (
      <div>
        <p className="mb-1.5 text-[15px] font-semibold">Người nhận</p>
        <div className="flex items-center gap-3 rounded-ctl border border-line bg-surface-2 p-3">
          <Avatar name={person.name} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{person.name}</p>
            <p className="truncate text-sm text-muted">{person.hint}</p>
          </div>
          <Button type="button" variant="ghost" onClick={() => onPick(null)}>
            Đổi người
          </Button>
        </div>
      </div>
    );
  }

  const ready = text.length >= SEARCH_MIN && result?.text === text;
  return (
    <div className="space-y-2">
      <Field
        id={id}
        label="Người nhận"
        hint="Gõ ít nhất 2 ký tự của tên hoặc tên đăng nhập."
        error={error}
      >
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            id={id}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              // [VI] Enter ở ô tìm không được gửi form. / [EN] Enter in the search box must not submit the form.
              if (event.key === "Enter") event.preventDefault();
            }}
            autoComplete="off"
            maxLength={64}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy(id, { hint: true, error })}
            className={cx(FIELD_CLASS, "pl-11")}
          />
        </div>
      </Field>
      <p role="status" className="text-sm text-muted">
        {text.length < SEARCH_MIN
          ? null
          : !ready
            ? "Đang tìm..."
            : result.rows === null
              ? "Chưa tìm được, thử gõ lại sau ít phút."
              : result.rows.length === 0
                ? "Không thấy ai có tài khoản đang hoạt động khớp tên này."
                : `Có ${String(result.rows.length)} người, bấm để chọn.`}
      </p>
      {ready && result.rows && result.rows.length > 0 ? (
        <ul
          aria-label="Người tìm thấy"
          className="divide-y divide-line overflow-hidden rounded-ctl border border-line"
        >
          {result.rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => onPick(row)}
                className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition-colors duration-150 hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
              >
                <Avatar name={row.name} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{row.name}</span>
                  <span className="block truncate text-sm text-muted">{row.hint}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
