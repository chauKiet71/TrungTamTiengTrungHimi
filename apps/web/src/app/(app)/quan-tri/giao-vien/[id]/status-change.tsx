/**
 * [VI] Nút và hộp đổi trạng thái GV (3C, 5, G2-02): "Đang dạy" ↔ "Đã nghỉ việc". Hộp nói rõ hệ quả: nghỉ việc thì tài
 *      khoản bị vô hiệu và GV bị đăng xuất ngay, hồ sơ giữ 12 tháng rồi ẩn danh (mục 8.1).
 * [EN] The teacher status button and dialog (3C, 5, G2-02): "Teaching" ↔ "Left". The dialog states the consequence:
 *      leaving deactivates the account and signs the teacher out at once; the profile is kept 12 months, then
 *      anonymised (section 8.1).
 * @req 3C, 5, 8.1
 */
"use client";
import { Button, Dialog, NoticeBox } from "@ttt/ui";
import { ArrowRightLeft, TriangleAlert } from "lucide-react";
import { useActionState, useState } from "react";
import { changeTeacherStatusAction, type TeacherFormState } from "@/lib/teacher-actions";
import {
  noticeForTeacherFailure,
  TEACHER_STATUS,
  type TeacherStatusKey,
} from "@/lib/teacher-messages";

/**
 * [VI] Nút đổi trạng thái GV. / [EN] The teacher status button.
 * @req 3C, 5
 */
export function TeacherStatusChange({
  teacherId,
  teacherName,
  current,
}: {
  teacherId: string;
  teacherName: string;
  current: TeacherStatusKey;
}) {
  const [open, setOpen] = useState(false);
  const to: TeacherStatusKey = current === "ACTIVE" ? "LEFT" : "ACTIVE";
  const leaving = to === "LEFT";
  return (
    <>
      <Button variant="secondary" icon={ArrowRightLeft} onClick={() => setOpen(true)}>
        {leaving ? "Cho nghỉ việc" : "Quay lại dạy"}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={leaving ? "Cho GV nghỉ việc" : "GV quay lại dạy"}
        description={`${teacherName} đang ở trạng thái “${TEACHER_STATUS[current].label}”.`}
      >
        <StatusForm teacherId={teacherId} to={to} onCancel={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

/** [VI] Form xác nhận. / [EN] The confirmation form. */
function StatusForm({
  teacherId,
  to,
  onCancel,
}: {
  teacherId: string;
  to: TeacherStatusKey;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<TeacherFormState, FormData>(
    changeTeacherStatusAction,
    { attempt: 0 },
  );
  const notice = state.failure ? noticeForTeacherFailure(state.failure) : undefined;
  const leaving = to === "LEFT";
  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="teacherId" value={teacherId} />
      <input type="hidden" name="to" value={to} />
      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      {leaving ? (
        <p className="flex items-start gap-2 rounded-ctl bg-warning-soft px-3.5 py-2.5 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {TEACHER_STATUS.LEFT.hint}
        </p>
      ) : (
        <p className="text-[15px]">Tài khoản của GV được mở lại, GV đăng nhập được ngay.</p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Quay lại
        </Button>
        <Button type="submit" variant={leaving ? "danger" : "primary"} loading={pending}>
          {leaving ? "Xác nhận nghỉ việc" : "Mở lại tài khoản"}
        </Button>
      </div>
    </form>
  );
}
