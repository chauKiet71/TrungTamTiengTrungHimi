/**
 * [VI] Nút cần hỏi lại trước khi làm (G3-14): hủy kết bạn, chặn, Chủ TT hủy quan hệ bạn bè; và form ngưỡng tuổi GV ↔ HV
 *      của Chủ TT. Nút gọi server action trong transition nên trang tự chuyển khi xong.
 * [EN] Buttons that confirm first (G3-14): unfriend, block, the owner revoking a friendship; plus the owner's teacher ↔
 *      minor age threshold form. Buttons run the server action in a transition so the page redirects when done.
 * @req 4N, 10
 */
"use client";
import { FRIEND_LIMITS } from "@ttt/domain/friendships/client";
import { Button, ConfirmDialog, describedBy, Field, FIELD_CLASS } from "@ttt/ui";
import { Ban, Eye, LockOpen, UserMinus, UserX } from "lucide-react";
import { useActionState, useState, useTransition, type ReactNode } from "react";
import { ageThresholdAction, type ThresholdFormState } from "@/lib/friend-actions";

/** [VI] Biểu tượng theo tên (trang máy chủ không truyền được component sang client). / [EN] Icons by name (server pages
 *      cannot pass components to client components). */
const ICONS = {
  unfriend: UserMinus,
  block: Ban,
  revoke: UserX,
  lift: LockOpen,
  show: Eye,
} as const;

/**
 * [VI] Nút bấm rồi hỏi lại, đồng ý thì gửi `fields` tới `action`. / [EN] A button that confirms, then posts `fields`
 *      to `action`.
 * @req 4N, 10
 */
export function ConfirmActionButton({
  action,
  fields,
  label,
  icon,
  title,
  consequence,
  confirmLabel,
  danger = true,
  variant = "ghost",
}: {
  action: (form: FormData) => Promise<void>;
  fields: Record<string, string>;
  label: string;
  icon?: keyof typeof ICONS;
  title: string;
  consequence: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  variant?: "ghost" | "secondary" | "danger";
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size="sm"
        icon={icon ? ICONS[icon] : undefined}
        onClick={() => {
          setOpen(true);
        }}
        disabled={pending}
      >
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        title={title}
        consequence={consequence}
        confirmLabel={confirmLabel}
        danger={danger}
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          for (const [key, value] of Object.entries(fields)) data.set(key, value);
          startTransition(async () => {
            await action(data);
            setOpen(false);
          });
        }}
      />
    </>
  );
}

/**
 * [VI] Form ngưỡng tuổi GV ↔ HV (Chủ TT). / [EN] The teacher ↔ minor age threshold form (owner).
 * @req 4N
 */
export function AgeThresholdForm({ current }: { current: number }) {
  const [state, formAction, pending] = useActionState<ThresholdFormState, FormData>(
    ageThresholdAction,
    { attempt: 0, error: null },
  );
  const [value, setValue] = useState(String(current));
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      <div className="max-w-md min-w-0 flex-1">
        <Field
          id="threshold"
          label="Ngưỡng tuổi HV nhỏ tuổi"
          hint={`HV dưới tuổi này không kết bạn, không nhắn riêng với GV (${String(FRIEND_LIMITS.minAgeThreshold)}–${String(FRIEND_LIMITS.maxAgeThreshold)}).`}
          error={state.error ?? undefined}
        >
          <input
            id="threshold"
            name="threshold"
            inputMode="numeric"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
            }}
            aria-describedby={describedBy("threshold", {
              hint: true,
              error: state.error !== null,
            })}
            className={FIELD_CLASS}
          />
        </Field>
      </div>
      <Button type="submit" disabled={pending || value === String(current)}>
        {pending ? "Đang lưu…" : "Lưu ngưỡng tuổi"}
      </Button>
    </form>
  );
}
