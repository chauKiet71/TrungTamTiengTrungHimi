/**
 * [VI] Hiển thị điều khoản sử dụng: ba ý chính nổi bật (Chủ TT đọc tin nhắn, che liên lạc, lưu 12 tháng) rồi các mục
 *      chi tiết. Dùng ở bước đồng ý (/bat-dau) và trang công khai /dieu-khoan, nên hai nơi luôn cùng một nội dung.
 * [EN] Renders the terms of use: three highlighted key points (owner reads messages, contacts masked, 12-month
 *      retention) then the detailed sections. Used at the acceptance step (/bat-dau) and the public /dieu-khoan page,
 *      so both always show the same text.
 * @req 3A, 6.1, 8.1, 8.2
 */
import { TERMS } from "@ttt/domain/accounts/client";
import { Clock3, EyeOff, MessageSquareText } from "lucide-react";
import { cx } from "@ttt/ui";

const KEY_POINT_ICONS = [MessageSquareText, EyeOff, Clock3] as const;

/**
 * [VI] Ngày phiên bản dạng 17/12/2026. / [EN] Version date as 17/12/2026.
 * @req 3A
 */
export function termsVersionLabel(version: string = TERMS.version): string {
  const [year, month, day] = version.split("-");
  return `${day ?? ""}/${month ?? ""}/${year ?? ""}`;
}

/**
 * [VI] Ba ý chính. `stack`: mỗi ý một hàng, biểu tượng bên trái (khung hẹp như bước đồng ý). `grid`: ba thẻ cạnh nhau
 *      trên màn hình rộng (trang /dieu-khoan).
 * [EN] The three key points. `stack`: one row each, icon on the left (narrow frames such as the acceptance step).
 *      `grid`: three cards side by side on wide screens (the /dieu-khoan page).
 * @req 3A
 */
export function TermsKeyPoints({ layout = "grid" }: { layout?: "grid" | "stack" }) {
  const stacked = layout === "stack";
  return (
    <ul className={cx("grid gap-3", !stacked && "md:grid-cols-3")}>
      {TERMS.keyPoints.map((point, index) => {
        const Icon = KEY_POINT_ICONS[index] ?? MessageSquareText;
        return (
          <li
            key={point.title}
            className={cx(
              "rounded-card border border-line bg-surface-2 p-4",
              stacked && "flex items-start gap-3",
            )}
          >
            <Icon className={cx("size-5 shrink-0 text-brand", stacked && "mt-0.5")} aria-hidden />
            <div>
              <p className={cx("font-semibold leading-snug", !stacked && "mt-2")}>{point.title}</p>
              <p className="mt-1 text-sm text-muted">{point.body}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * [VI] Các mục chi tiết. `headingLevel` để trang đứng riêng dùng h2, còn trong bước đồng ý dùng h3.
 * [EN] The detailed sections. `headingLevel` lets the standalone page use h2 and the acceptance step h3.
 * @req 3A, 6.1, 8.1, 8.2
 */
export function TermsSections({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className="space-y-6">
      {TERMS.sections.map((section) => (
        <section key={section.id} id={section.id} aria-labelledby={`${section.id}-tieu-de`}>
          <Heading id={`${section.id}-tieu-de`} className="font-heading text-lg leading-snug">
            {section.heading}
          </Heading>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph} className="mt-2 leading-relaxed text-ink/90">
              {paragraph}
            </p>
          ))}
          {section.bullets ? (
            <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed text-ink/90 marker:text-brand">
              {section.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </div>
  );
}
