/**
 * [VI] Trang "Quy định học vụ" (mục R, G2-20): Chủ TT cài số buổi học bù tối đa, có cho bù buổi vắng không phép, bảo lưu
 *      tối đa, phí hủy, cách xử lý khi hết hạn bảo lưu (G2-21 dùng ba mục sau). Giáo vụ xem chỉ đọc. Người khác 404.
 * [EN] The "Academic policy" page (section R, G2-20): the owner sets the make-up allowance, whether unexcused absences
 *      may be made up, the longest reservation, the cancellation fee and the reservation-expiry outcome (G2-21 uses the
 *      last three). Staff read only. Anyone else gets a 404.
 * @req R, 7, 10
 */
import { academicPolicyView, academicRuntime } from "@ttt/domain/academic";
import { buttonClass, NoticeBox, Section } from "@ttt/ui";
import { ArrowLeft, Scale } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AcademicPolicyForm } from "@/components/makeups/makeup-controls";
import { MAKEUPS_DONE, MAKEUPS_PAGE } from "@/lib/makeup-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Quy định học vụ" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang quy định học vụ. / [EN] The academic policy page.
 * @req R
 */
export default function AcademicPolicyPage(props: PageProps<"/quan-tri/quy-dinh-hoc-vu">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-56 rounded" />
          <div className="skeleton mt-6 h-96 rounded-card" />
        </div>
      }
    >
      <PolicyScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc quy định (404 với người không phải Chủ TT/Giáo vụ). / [EN] Reads the policy (404 for non-admins).
 * @req R, 7
 */
async function PolicyScreen({ searchParams }: PageProps<"/quan-tri/quy-dinh-hoc-vu">) {
  const session = await requireSession();
  const query = await searchParams;
  const view = await academicPolicyView(academicRuntime(), session);
  if (!view) notFound();
  const doneKey = first(query.xong);
  const done = doneKey ? MAKEUPS_DONE[doneKey] : undefined;
  const updated = view.updatedAt
    ? new Intl.DateTimeFormat("vi-VN", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Asia/Ho_Chi_Minh",
      }).format(view.updatedAt)
    : null;

  return (
    <div className="rise mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <Link href={MAKEUPS_PAGE} className={buttonClass({ variant: "ghost", size: "sm" })}>
        <ArrowLeft className="size-4" aria-hidden />
        Học bù
      </Link>
      <div>
        <h1 className="font-heading text-3xl leading-tight">Quy định học vụ</h1>
        <p className="mt-1 text-muted">
          Áp dụng cho mọi lớp: học bù, bảo lưu và hoàn học phí.{" "}
          {view.isDefault
            ? "Đang dùng mặc định của hệ thống."
            : updated
              ? `Cập nhật lần cuối ${updated}.`
              : ""}
        </p>
      </div>

      {done ? <NoticeBox tone="success" title={done} live /> : null}

      <Section title="Quy định" icon={Scale} empty={{ title: "", hint: "" }}>
        <AcademicPolicyForm initial={view.policy} readOnly={!view.canEdit} />
      </Section>
    </div>
  );
}
