/**
 * [VI] Khối đổi trạng thái lead (mục Q, G2B-01): chọn bước tư vấn tiếp theo (không có "Đã đăng ký": bước đó đặt khi
 *      chuyển thành HV), chọn "Không đăng ký" thì hiện ô lý do bắt buộc. Nút "Vừa liên hệ" giữ trạng thái và ghi lại
 *      lần liên hệ cuối để hạn xóa 12 tháng được tính lại.
 * [EN] The lead status block (section Q, G2B-01): pick the next counselling step (no "enrolled": that is set when
 *      converting to a student); "lost" shows a required reason picker. "Just contacted" keeps the status and records the
 *      last contact so the 12-month purge restarts.
 * @req Q, 8.1, 10
 */
"use client";
import {
  LEAD_LOST_REASON_LABEL,
  LEAD_LOST_REASONS,
  LEAD_STATUS_LABEL,
  LEAD_STATUSES,
  type LeadLostReasonId,
  type LeadStatusId,
} from "@ttt/domain/leads/client";
import { Button, FIELD_CLASS, Field, NoticeBox } from "@ttt/ui";
import { PhoneCall, RefreshCw } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { changeLeadStatusAction, type LeadStatusState } from "@/lib/lead-actions";
import { noticeForLeadStatus } from "@/lib/lead-messages";

/**
 * [VI] Form đổi trạng thái. / [EN] The status form.
 * @req Q
 */
export function LeadStatusForm({
  leadId,
  status,
  lostReason,
}: {
  leadId: string;
  status: LeadStatusId;
  lostReason: LeadLostReasonId | null;
}) {
  const [state, formAction, pending] = useActionState<LeadStatusState, FormData>(
    changeLeadStatusAction,
    { attempt: 0 },
  );
  const [next, setNext] = useState<string>(status);
  const [reason, setReason] = useState<string>(lostReason ?? "");
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const notice = state.failure ? noticeForLeadStatus(state.failure) : undefined;
  const choices = LEAD_STATUSES.filter((value) => value !== "ENROLLED");

  return (
    <div className="space-y-4">
      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <input type="hidden" name="leadId" value={leadId} />
        <Field id={`${id}-status`} label="Bước tư vấn">
          <select
            id={`${id}-status`}
            name="status"
            value={next}
            onChange={(event) => setNext(event.target.value)}
            className={FIELD_CLASS}
          >
            {choices.map((value) => (
              <option key={value} value={value}>
                {LEAD_STATUS_LABEL[value]}
              </option>
            ))}
          </select>
        </Field>
        {next === "LOST" ? (
          <Field
            id={`${id}-reason`}
            label="Lý do không đăng ký"
            hint="Dùng cho báo cáo tuyển sinh."
            error={state.failure === "reason_required" ? "Chọn một lý do." : undefined}
          >
            <select
              id={`${id}-reason`}
              name="lostReason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              aria-invalid={state.failure === "reason_required" ? true : undefined}
              className={FIELD_CLASS}
            >
              <option value="">Chọn lý do</option>
              {LEAD_LOST_REASONS.map((value) => (
                <option key={value} value={value}>
                  {LEAD_LOST_REASON_LABEL[value]}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Button type="submit" icon={RefreshCw} loading={pending} block>
          {next === status ? "Lưu" : `Chuyển sang “${LEAD_STATUS_LABEL[next as LeadStatusId]}”`}
        </Button>
      </form>
      {status !== "LOST" ? (
        <form onSubmit={onSubmit}>
          <input type="hidden" name="leadId" value={leadId} />
          <input type="hidden" name="status" value={status} />
          <Button type="submit" variant="secondary" icon={PhoneCall} loading={pending} block>
            Vừa liên hệ xong
          </Button>
        </form>
      ) : null}
    </div>
  );
}
