/**
 * [VI] Bước 2 của lần đăng nhập đầu: đọc và đồng ý điều khoản (3A). Ba ý chính nằm ngay trên cùng để ai cũng thấy,
 *      phần chi tiết trong khung cuộn được (dùng được bằng bàn phím). Phải tự đánh dấu ô đồng ý, không đánh sẵn.
 * [EN] First sign-in step 2: read and accept the terms (3A). The three key points sit on top so everyone sees them; the
 *      details are in a scrollable, keyboard-reachable box. The consent box must be ticked by the user, never preset.
 * @req 3A, 10
 */
"use client";
import { ArrowRight, ExternalLink, LoaderCircle } from "lucide-react";
import { useActionState, useId, type ReactNode } from "react";
import { Button, NoticeBox } from "@/components/ui";
import { acceptTermsAction, type TermsStepState } from "@/lib/onboarding-actions";
import { noticeForTermsFailure } from "@/lib/onboarding-messages";

const INITIAL: TermsStepState = {};

/**
 * [VI] Form đồng ý điều khoản; `children` là nội dung điều khoản đã dựng sẵn ở máy chủ.
 * [EN] The terms acceptance form; `children` is the terms content already rendered on the server.
 * @req 3A, 10
 */
export function TermsStep({
  next,
  version,
  versionLabel,
  keyPoints,
  children,
  moreSteps = false,
}: {
  next: string;
  version: string;
  versionLabel: string;
  keyPoints: ReactNode;
  children: ReactNode;
  /** [VI] Còn bước sau (admin bật 2FA). / [EN] Another step follows (admins set up 2FA). */
  moreSteps?: boolean;
}) {
  const [state, formAction, pending] = useActionState(acceptTermsAction, INITIAL);
  const ids = { box: useId(), agree: useId(), error: useId() };
  const notice = state.failure ? noticeForTermsFailure(state.failure) : undefined;

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="tiep" value={next} />
      <input type="hidden" name="termsVersion" value={version} />

      {keyPoints}

      <div
        id={ids.box}
        role="region"
        aria-label="Nội dung điều khoản sử dụng"
        tabIndex={0}
        className="max-h-[min(52vh,480px)] overflow-y-auto rounded-card border border-line bg-surface p-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        {children}
      </div>
      <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>Bản ngày {versionLabel}</span>
        <a
          href="/dieu-khoan"
          target="_blank"
          rel="noopener"
          className="inline-flex items-center gap-1 font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink"
        >
          Mở ở trang riêng
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </p>

      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live id={ids.error}>
          {notice.body}
        </NoticeBox>
      ) : null}

      <label
        htmlFor={ids.agree}
        className="flex cursor-pointer items-start gap-3 rounded-ctl border border-line bg-surface-2 p-4 has-[:checked]:border-brand/40"
      >
        <input
          id={ids.agree}
          name="agree"
          type="checkbox"
          required
          aria-describedby={notice ? ids.error : undefined}
          className="mt-0.5 size-5 shrink-0 cursor-pointer accent-brand"
        />
        <span className="text-[15px] leading-snug">
          Tôi đã đọc và đồng ý <span className="font-semibold">Điều khoản sử dụng</span>, kể cả việc
          Chủ trung tâm có thể đọc tin nhắn và thông tin liên lạc riêng sẽ bị che.
        </span>
      </label>

      <Button type="submit" disabled={pending} aria-busy={pending} className="w-full">
        {pending ? (
          <>
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
            Đang lưu…
          </>
        ) : (
          <>
            {moreSteps ? "Đồng ý và tiếp tục" : "Đồng ý và bắt đầu"}
            <ArrowRight className="size-5" aria-hidden />
          </>
        )}
      </Button>
    </form>
  );
}
