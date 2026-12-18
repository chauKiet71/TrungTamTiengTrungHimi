/**
 * [VI] Thẻ "Liên lạc" trên hồ sơ HV (3B, 3M, G2-01). Mặc định ẩn SĐT, email, địa chỉ và phụ huynh; bấm "Xem liên lạc"
 *      thì máy chủ ghi nhật ký rồi mới trả dữ liệu. Có nút gọi/nhắn nhanh. Rời trang là ẩn lại; mở lại thì ghi nhật ký
 *      lần nữa (đúng ý mục 3M: mỗi lần xem đều ghi).
 * [EN] The "Contacts" card on the student profile (3B, 3M, G2-01). Phone, email, address and guardians are hidden by
 *      default; "Show contacts" makes the server write the audit entry before returning them. Quick call/email links.
 *      Leaving the page hides them again; showing them again is audited again (3M: every view is logged).
 * @req 3B, 3M, 10
 */
"use client";
import { Button, NoticeBox } from "@ttt/ui";
import { Eye, Lock, Mail, MapPin, Phone, UsersRound } from "lucide-react";
import { useState, useTransition } from "react";
import { revealContactAction, type RevealResult } from "@/lib/student-actions";

/**
 * [VI] Thẻ liên lạc. / [EN] The contacts card.
 * @req 3B, 3M
 */
export function ContactCard({ studentId }: { studentId: string }) {
  const [result, setResult] = useState<RevealResult | null>(null);
  const [pending, startTransition] = useTransition();

  const reveal = () => {
    startTransition(async () => {
      setResult(await revealContactAction(studentId));
    });
  };

  return (
    <section
      aria-labelledby="contact-title"
      className="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="contact-title" className="font-heading text-xl">
          Liên lạc
        </h2>
        <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-muted">
          <Lock className="size-3.5" aria-hidden />
          Riêng tư
        </span>
      </div>

      {result?.ok ? (
        <div className="mt-4 space-y-4" aria-live="polite">
          <dl className="space-y-3 text-[15px]">
            <ContactLine icon={Phone} label="Số điện thoại">
              {result.contact.phone ? (
                <a
                  href={`tel:${result.contact.phone}`}
                  className="font-semibold text-brand underline-offset-4 hover:underline"
                >
                  {formatPhone(result.contact.phone)}
                </a>
              ) : (
                <Missing />
              )}
            </ContactLine>
            <ContactLine icon={Mail} label="Email">
              {result.contact.email ? (
                <a
                  href={`mailto:${result.contact.email}`}
                  className="font-semibold break-all text-brand underline-offset-4 hover:underline"
                >
                  {result.contact.email}
                </a>
              ) : (
                <Missing />
              )}
            </ContactLine>
            <ContactLine icon={MapPin} label="Địa chỉ">
              {result.contact.address ?? <Missing />}
            </ContactLine>
          </dl>
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-muted">
              <UsersRound className="size-4" aria-hidden />
              Phụ huynh
            </h3>
            {result.contact.guardians.length === 0 ? (
              <p className="mt-1.5 text-sm text-muted">Chưa có phụ huynh.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-ctl border border-line">
                {result.contact.guardians.map((guardian) => (
                  <li
                    key={guardian.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold">{guardian.fullName}</p>
                      <p className="text-sm text-muted">{guardian.relationship}</p>
                    </div>
                    <a
                      href={`tel:${guardian.phone}`}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-ctl px-2 text-sm font-semibold text-brand underline-offset-4 hover:underline"
                    >
                      <Phone className="size-4" aria-hidden />
                      {formatPhone(guardian.phone)}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-xs text-muted">Lần xem này đã được ghi vào nhật ký hệ thống.</p>
        </div>
      ) : (
        <div className="mt-3 space-y-4">
          <p className="text-[15px] text-muted">
            Số điện thoại, email, địa chỉ và phụ huynh chỉ Chủ TT và Giáo vụ xem được. Mỗi lần xem
            được ghi vào nhật ký hệ thống.
          </p>
          {result && !result.ok ? (
            <NoticeBox tone="danger" title={revealErrorText(result.reason)} live />
          ) : null}
          <Button variant="secondary" icon={Eye} loading={pending} onClick={reveal}>
            Xem liên lạc
          </Button>
        </div>
      )}
    </section>
  );
}

/** [VI] Một dòng liên lạc. / [EN] One contact line. */
function ContactLine({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Phone;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
      <div className="min-w-0">
        <dt className="text-sm text-muted">{label}</dt>
        <dd className="mt-0.5">{children}</dd>
      </div>
    </div>
  );
}

/** [VI] Ô chưa có dữ liệu. / [EN] An empty field. */
function Missing() {
  return <span className="text-muted">Chưa có</span>;
}

/**
 * [VI] "0901234567" → "0901 234 567" cho dễ đọc. / [EN] "0901234567" → "0901 234 567" for readability.
 */
function formatPhone(phone: string): string {
  return /^\d{10}$/.test(phone)
    ? `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}`
    : phone;
}

/** [VI] Lời báo khi không xem được. / [EN] Message when contacts cannot be shown. */
function revealErrorText(reason: "forbidden" | "not_found" | "unavailable"): string {
  if (reason === "forbidden") return "Bạn không có quyền xem liên lạc của HV.";
  if (reason === "not_found") return "Không tìm thấy HV này.";
  return "Chưa mở được liên lạc. Thử lại sau ít phút.";
}
