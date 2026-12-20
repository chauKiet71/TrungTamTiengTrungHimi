/**
 * [VI] Trang "Thêm lead" (mục Q, G2B-01) cho Chủ TT và Giáo vụ: người vừa hỏi khóa học được ghi lại kèm cách họ đồng
 *      ý cho trung tâm lưu thông tin. Người phụ trách mặc định là người đang thêm. Người khác vào thì 404.
 * [EN] The "Add lead" page (section Q, G2B-01) for owners and staff: someone who just asked about a course is recorded
 *      with how they agreed to let the centre keep their details. The assignee defaults to the person adding. Anyone
 *      else gets a 404.
 * @req Q, 8.1
 */
import { leadAssignees, leadsRuntime } from "@ttt/domain/leads";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EMPTY_LEAD, LeadForm } from "@/components/leads/lead-form";
import { LEADS_PAGE } from "@/lib/lead-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Thêm lead" };

/**
 * [VI] Trang thêm lead. / [EN] The add-lead page.
 * @req Q
 */
export default function NewLeadPage() {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton h-96 rounded-card" />
        </div>
      }
    >
      <NewLeadScreen />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên và danh sách người phụ trách. / [EN] Reads the session and the assignee list.
 * @req Q, 7
 */
async function NewLeadScreen() {
  const session = await requireSession();
  const assignees = await leadAssignees(leadsRuntime(), session);
  if (!assignees) notFound();
  const self = assignees.some((person) => person.id === session.user.id) ? session.user.id : "";

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={LEADS_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Tuyển sinh
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Thêm lead</h1>
      <p className="mt-2 text-muted">
        Ghi lại người vừa hỏi khóa học. Cần số điện thoại hoặc email, và cách họ đồng ý cho trung
        tâm lưu thông tin.
      </p>
      <LeadForm
        initial={{ ...EMPTY_LEAD, assigneeId: self }}
        assignees={assignees}
        cancelHref={LEADS_PAGE}
      />
    </div>
  );
}
