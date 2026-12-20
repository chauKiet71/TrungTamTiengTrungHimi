/**
 * [VI] Trang chi tiết lead (mục Q, G2B-01) cho Chủ TT và Giáo vụ: thông tin liên hệ, nhu cầu, người phụ trách, bằng
 *      chứng đồng ý lưu dữ liệu (cách đồng ý và giờ ghi nhận), hạn tự xóa 12 tháng; khối đổi trạng thái (có nút "Vừa
 *      liên hệ xong") và khối sửa thông tin. Lead đã đăng ký thì chỉ xem, kèm lối sang hồ sơ HV. Người khác vào thì 404.
 * [EN] The lead page (section Q, G2B-01) for owners and staff: contacts, needs, assignee, consent evidence (method and
 *      time recorded), the 12-month purge date; a status block (with "Just contacted") and an edit block. An enrolled
 *      lead is read-only with a link to the student profile. Anyone else gets a 404.
 * @req Q, 8.1, 10
 */
import {
  LEAD_CONSENT_LABEL,
  LEAD_LOST_REASON_LABEL,
  LEAD_NEED_LABEL,
  LEAD_SOURCE_LABEL,
  LEAD_STATUS_LABEL,
  leadAppointments,
  leadAssignees,
  leadDetail,
  enrolOverview,
  leadsRuntime,
  placementOverview,
  trialOverview,
  type LeadDetailView,
} from "@ttt/domain/leads";
import { Badge, NoticeBox } from "@ttt/ui";
import { ArrowLeft, Clock, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { LeadAppointments } from "@/components/leads/lead-appointments";
import { LeadEnrol } from "@/components/leads/lead-enrol";
import { LeadForm } from "@/components/leads/lead-form";
import { LeadPlacement } from "@/components/leads/lead-placement";
import { LeadStatusForm } from "@/components/leads/lead-status-form";
import { LeadTrials } from "@/components/leads/lead-trials";
import {
  LEADS_DONE,
  LEADS_PAGE,
  leadDay,
  nextHourSlot,
  leadHref,
  leadWhen,
  purgeText,
  STATUS_TONE,
} from "@/lib/lead-messages";
import { vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Lead" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang chi tiết lead. / [EN] The lead detail page.
 * @req Q
 */
export default function LeadPage(props: PageProps<"/quan-tri/tuyen-sinh/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton h-48 rounded-card" />
          <div className="skeleton h-64 rounded-card" />
        </div>
      }
    >
      <LeadScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, lead và người phụ trách. / [EN] Reads the session, the lead and the assignees.
 * @req Q, 7
 */
async function LeadScreen({ params, searchParams }: PageProps<"/quan-tri/tuyen-sinh/[id]">) {
  const session = await requireSession();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const deps = leadsRuntime();
  const [result, assignees, appointments, placement, trials, enrol] = await Promise.all([
    leadDetail(deps, session, id),
    leadAssignees(deps, session),
    leadAppointments(deps, session, id),
    placementOverview(deps, session, id),
    trialOverview(deps, session, id),
    enrolOverview(deps, session, id),
  ]);
  if (!result.ok || !assignees || !appointments || !placement || !trials || !enrol) notFound();
  const { lead } = result;
  const done = LEADS_DONE[first(query.xong) ?? ""];

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={LEADS_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Tuyển sinh
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="font-heading text-3xl leading-tight">{lead.fullName}</h1>
        <Badge tone={STATUS_TONE[lead.status]}>{LEAD_STATUS_LABEL[lead.status]}</Badge>
      </div>
      <p className="mt-1 font-mono text-sm text-muted">{lead.code}</p>
      {done ? (
        <div className="mt-4">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      <section
        aria-labelledby="lead-info"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card"
      >
        <h2 id="lead-info" className="font-heading text-xl">
          Thông tin
        </h2>
        <dl className="mt-3 grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
          <Item label="Số điện thoại">
            {lead.phone ? (
              <a
                href={`tel:${lead.phone}`}
                className="font-semibold text-brand underline-offset-4 hover:underline"
              >
                {lead.phone}
              </a>
            ) : (
              <span className="text-muted">Chưa có</span>
            )}
          </Item>
          <Item label="Email">{lead.email ?? <span className="text-muted">Chưa có</span>}</Item>
          <Item label="Năm sinh">
            {lead.birthYear ?? <span className="text-muted">Chưa rõ</span>}
          </Item>
          <Item label="Nhu cầu">{LEAD_NEED_LABEL[lead.need]}</Item>
          <Item label="Nguồn">{LEAD_SOURCE_LABEL[lead.source]}</Item>
          <Item label="Khung giờ mong muốn">
            {lead.preferredTime ?? <span className="text-muted">Chưa hỏi</span>}
          </Item>
          <Item label="Người phụ trách">
            {lead.assigneeName ?? <span className="text-muted">Chưa giao</span>}
          </Item>
          <Item label="Liên hệ gần nhất">{leadWhen(lead.lastContactAt)}</Item>
          {lead.lostReason ? (
            <Item label="Lý do không đăng ký">{LEAD_LOST_REASON_LABEL[lead.lostReason]}</Item>
          ) : null}
        </dl>
        {lead.note ? (
          <div className="mt-4 border-t border-line pt-3">
            <p className="text-sm font-semibold text-muted">Ghi chú</p>
            <p className="mt-1 text-[15px] whitespace-pre-line">{lead.note}</p>
          </div>
        ) : null}
      </section>

      <ConsentCard lead={lead} />

      {/* [VI] G2B-02: lịch gọi lại, test, học thử và nhắc đúng giờ. / [EN] G2B-02: callbacks, tests, trials, reminders. */}
      <section
        aria-labelledby="lead-appointments"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card"
      >
        <h2 id="lead-appointments" className="font-heading text-xl">
          Lịch hẹn
        </h2>
        <p className="mt-1 mb-4 text-sm text-muted">
          Người được nhắc nhận thông báo trong tài khoản đúng giờ hẹn.
        </p>
        <LeadAppointments
          leadId={lead.id}
          items={appointments}
          assignees={assignees}
          selfId={session.user.id}
          slot={nextHourSlot(new Date())}
          canBook={lead.editable}
        />
      </section>

      {/* [VI] G2B-03: test xếp lớp và lớp gợi ý. / [EN] G2B-03: placement test and class suggestions. */}
      <section
        aria-labelledby="lead-placement"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card"
      >
        <h2 id="lead-placement" className="font-heading text-xl">
          Test xếp lớp
        </h2>
        <p className="mt-1 mb-4 text-sm text-muted">
          Ghi điểm từng kỹ năng để có trình độ đề xuất và các lớp phù hợp còn chỗ.
        </p>
        <LeadPlacement
          leadId={lead.id}
          need={lead.need}
          tests={placement.tests}
          classes={placement.classes}
          canRecord={lead.editable}
        />
      </section>

      {/* [VI] G2B-04: học thử ở một buổi có sẵn. / [EN] G2B-04: trial lessons in existing sessions. */}
      <section
        id="hoc-thu"
        aria-labelledby="lead-trials"
        className="mt-6 scroll-mt-20 rounded-card border border-line bg-surface p-5 shadow-card"
      >
        <h2 id="lead-trials" className="font-heading text-xl">
          Học thử
        </h2>
        <p className="mt-1 mb-4 text-sm text-muted">
          Gắn người học vào một buổi sắp tới. GV của buổi thấy tên (không thấy số điện thoại) và ghi
          nhận xét sau buổi.
        </p>
        <LeadTrials
          leadId={lead.id}
          items={trials.trials}
          choices={trials.options}
          canBook={trials.canBook}
          settled={lead.status === "ENROLLED" || lead.status === "LOST"}
        />
      </section>

      {/* [VI] G2B-05: chuyển lead thành HV trong một thao tác, danh sách chờ. / [EN] G2B-05: one-step enrolment, waitlist. */}
      {/* [VI] Giữ khối này sau khi đăng ký để mật khẩu tạm (chỉ hiện một lần) không mất khi trang làm mới.
           [EN] Keep this block after enrolling so the one-time temporary password survives the page refresh. */}
      {enrol.convertible || lead.studentId ? (
        <section
          id="dang-ky"
          aria-labelledby="lead-enrol"
          className="mt-6 scroll-mt-20 rounded-card border border-line bg-surface p-5 shadow-card"
        >
          <h2 id="lead-enrol" className="font-heading text-xl">
            Đăng ký học
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            {lead.studentId
              ? "Lead đã thành học viên. Lớp, học phí và tài khoản quản lý ở hồ sơ học viên."
              : "Một lần bấm tạo hồ sơ học viên, tài khoản, xếp lớp và khoản học phí."}
          </p>
          <LeadEnrol
            leadId={lead.id}
            studentId={lead.studentId}
            fullName={lead.fullName}
            birthYear={lead.birthYear}
            level={enrol.level}
            suggestedUsername={enrol.suggestedUsername}
            classes={enrol.classes}
            waiting={enrol.waiting}
            today={vnDay(new Date())}
          />
        </section>
      ) : null}

      {lead.editable ? (
        <>
          <section
            aria-labelledby="lead-status"
            className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card"
          >
            <h2 id="lead-status" className="font-heading text-xl">
              Trạng thái tư vấn
            </h2>
            <p className="mt-1 text-sm text-muted">
              Mỗi lần đổi trạng thái hoặc bấm “Vừa liên hệ xong”, hạn lưu 12 tháng được tính lại.
            </p>
            <LeadStatusForm leadId={lead.id} status={lead.status} lostReason={lead.lostReason} />
          </section>

          <section aria-labelledby="lead-edit" className="mt-6">
            <h2 id="lead-edit" className="font-heading text-xl">
              Sửa thông tin
            </h2>
            <LeadForm
              leadId={lead.id}
              assignees={assignees}
              cancelHref={leadHref(lead.id)}
              initial={{
                fullName: lead.fullName,
                phone: lead.phone ?? "",
                email: lead.email ?? "",
                birthYear: lead.birthYear === null ? "" : String(lead.birthYear),
                source: lead.source,
                need: lead.need,
                preferredTime: lead.preferredTime ?? "",
                note: lead.note ?? "",
                assigneeId: lead.assigneeId ?? "",
                consentMethod: lead.consentMethod,
              }}
            />
          </section>
        </>
      ) : null}
    </div>
  );
}

/**
 * [VI] Một cặp nhãn – giá trị. / [EN] One label–value pair.
 */
function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium">{children}</dd>
    </div>
  );
}

/**
 * [VI] Bằng chứng đồng ý lưu dữ liệu và hạn tự xóa. / [EN] Consent evidence and the purge date.
 * @req 8.1
 */
function ConsentCard({ lead }: { lead: LeadDetailView }) {
  return (
    <section
      aria-labelledby="lead-consent"
      className="mt-6 rounded-card border border-line bg-surface-2 p-5"
    >
      <h2 id="lead-consent" className="flex items-center gap-2 font-heading text-lg">
        <ShieldCheck className="size-5 text-success" aria-hidden />
        Bằng chứng đồng ý
      </h2>
      <p className="mt-2 text-[15px]">
        {LEAD_CONSENT_LABEL[lead.consentMethod]}, ghi nhận lúc {leadWhen(lead.consentAt)}
        {lead.createdByName ? ` bởi ${lead.createdByName}` : ""}.
      </p>
      <p className="mt-2 flex items-start gap-2 text-sm text-muted">
        <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          {purgeText(lead.purgeOn)} Thêm ngày {leadDay(lead.createdAt)}.
        </span>
      </p>
    </section>
  );
}
