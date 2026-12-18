/**
 * [VI] Form theo bước (mục 2A.3, ví dụ "tạo lớp từng bước có xem trước"): thanh tiến trình đánh số, một bước hiện một
 *      lúc, nút Quay lại / Tiếp tục, kiểm tra từng bước trước khi qua. Mọi bước vẫn được dựng (chỉ ẩn), nên chữ đã nhập
 *      không mất khi quay lại. Đổi bước thì đưa focus tới tiêu đề bước để trình đọc màn hình đọc ngay.
 * [EN] Step-by-step form (section 2A.3, e.g. "create a class step by step with a preview"): a numbered progress bar, one
 *      step at a time, Back / Continue buttons, per-step validation before moving on. Every step stays mounted (just
 *      hidden), so typed input survives going back. Changing step moves focus to its heading for screen readers.
 * @req 10
 * @see implementation-plan 2A.3
 */
"use client";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "./button";
import { NoticeBox } from "./feedback";
import { cx } from "./styles";

/** [VI] Một bước. / [EN] One step. */
export interface Step {
  id: string;
  title: string;
  description?: string;
  content: ReactNode;
  /** [VI] Trả câu nói cách sửa nếu bước chưa hợp lệ. / [EN] Returns how-to-fix text when the step is not valid yet. */
  validate?: () => string | undefined;
}

/**
 * [VI] Thanh tiến trình các bước (dùng riêng được). / [EN] The step progress bar (usable on its own).
 * @req 10
 */
export function Stepper({
  steps,
  current,
}: {
  steps: readonly Pick<Step, "id" | "title">[];
  current: number;
}) {
  return (
    <ol className="flex items-center gap-2" aria-label="Các bước">
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li
            key={step.id}
            aria-current={active ? "step" : undefined}
            className={cx("flex min-w-0 items-center gap-2", index < steps.length - 1 && "flex-1")}
          >
            <span
              className={cx(
                "grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums",
                done
                  ? "bg-success text-primary-fg"
                  : active
                    ? "bg-primary text-primary-fg"
                    : "bg-surface-2 text-muted",
              )}
            >
              {done ? <Check className="size-4" aria-hidden /> : index + 1}
              <span className="sr-only">{done ? " (xong)" : ""}</span>
            </span>
            <span
              className={cx(
                "truncate text-sm font-semibold",
                active ? "text-ink" : "hidden text-muted sm:inline",
              )}
            >
              {step.title}
            </span>
            {index < steps.length - 1 ? (
              <span
                aria-hidden
                className={cx("h-0.5 min-w-4 flex-1 rounded-full", done ? "bg-success" : "bg-line")}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * [VI] Form theo bước. Bước cuối hiện nút `finishLabel`: `finishType="submit"` khi đặt trong một `<form>` có action,
 *      hoặc truyền `onFinish`.
 * [EN] Step form. The last step shows the `finishLabel` button: `finishType="submit"` inside a `<form>` with an
 *      action, or pass `onFinish`.
 * @req 10
 */
export function StepForm({
  steps,
  finishLabel,
  finishType = "button",
  onFinish,
  pending = false,
}: {
  steps: readonly Step[];
  finishLabel: string;
  finishType?: "button" | "submit";
  onFinish?: () => void;
  pending?: boolean;
}) {
  const [current, setCurrent] = useState(0);
  const [problem, setProblem] = useState<string | undefined>();
  const headingRefs = useRef<(HTMLHeadingElement | null)[]>([]);
  const moved = useRef(false);

  useEffect(() => {
    // [VI] Chỉ dời focus sau khi người dùng đổi bước, không dời lúc mới mở trang. / [EN] Move focus only after a step change, not on first render.
    if (moved.current) headingRefs.current[current]?.focus();
  }, [current]);

  const last = current === steps.length - 1;
  const step = steps[current];

  const next = () => {
    const issue = step?.validate?.();
    setProblem(issue);
    if (issue) return;
    moved.current = true;
    setCurrent((index) => Math.min(steps.length - 1, index + 1));
  };
  const back = () => {
    setProblem(undefined);
    moved.current = true;
    setCurrent((index) => Math.max(0, index - 1));
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Stepper steps={steps} current={current} />
        <p className="text-sm text-muted sm:hidden">
          Bước {current + 1}/{steps.length}
        </p>
      </div>

      {steps.map((item, index) => (
        <section
          key={item.id}
          hidden={index !== current}
          aria-labelledby={`step-${item.id}`}
          className="space-y-4"
        >
          <div>
            <h2
              id={`step-${item.id}`}
              ref={(node) => {
                headingRefs.current[index] = node;
              }}
              tabIndex={-1}
              className="font-heading text-xl outline-none"
            >
              {item.title}
            </h2>
            {item.description ? (
              <p className="mt-1 text-sm text-muted">{item.description}</p>
            ) : null}
          </div>
          {item.content}
        </section>
      ))}

      {problem ? (
        <NoticeBox tone="danger" title="Chưa qua bước tiếp được" live>
          {problem}
        </NoticeBox>
      ) : null}

      <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-between">
        <Button
          type="button"
          variant="secondary"
          icon={ArrowLeft}
          onClick={back}
          disabled={current === 0 || pending}
        >
          Quay lại
        </Button>
        {last ? (
          <Button
            type={finishType}
            loading={pending}
            onClick={
              finishType === "button"
                ? () => {
                    const issue = step?.validate?.();
                    setProblem(issue);
                    if (!issue) onFinish?.();
                  }
                : undefined
            }
          >
            {finishLabel}
          </Button>
        ) : (
          <Button type="button" onClick={next}>
            Tiếp tục
            <ArrowRight className="size-[18px]" aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}
