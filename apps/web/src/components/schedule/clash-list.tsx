/**
 * [VI] Danh sách chỗ trùng GV/phòng (3E, G2-05) hiện dưới lời báo khi lưu lớp, đổi GV, dời buổi hay xếp dạy bù bị
 *      trùng. Hiện tối đa 6 dòng, còn lại gom thành "và N chỗ khác". Đi kèm nút "Vẫn lưu" gửi `acceptClashes=1`.
 * [EN] The teacher/room clash list (3E, G2-05) shown under the notice when saving a class, changing the teacher, moving
 *      a session or scheduling a make-up clashes. Shows up to 6 lines and folds the rest into "and N more". Comes with
 *      a "Save anyway" button that sends `acceptClashes=1`.
 * @req 3E, 10
 */
import { Button } from "@ttt/ui";
import { AlertTriangle, DoorOpen, UserRound } from "lucide-react";
import { describeClash, type ClashLine } from "@/lib/schedule-messages";

const SHOWN = 6;

/**
 * [VI] Các dòng trùng. / [EN] The clash lines.
 * @req 3E
 */
export function ClashList({ clashes }: { clashes: readonly ClashLine[] }) {
  if (clashes.length === 0) return null;
  const rest = clashes.length - SHOWN;
  return (
    <ul
      aria-label="Các buổi bị trùng"
      className="space-y-1.5 rounded-ctl border border-danger/30 bg-danger-soft/50 p-3 text-sm"
    >
      {clashes.slice(0, SHOWN).map((line, index) => {
        const Icon = line.kind === "teacher" ? UserRound : DoorOpen;
        return (
          <li key={`${line.kind}-${line.startsAt}-${String(index)}`} className="flex gap-2">
            <Icon className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
            <span className="tabular-nums">{describeClash(line)}</span>
          </li>
        );
      })}
      {rest > 0 ? <li className="pl-6 text-muted">và {rest} chỗ trùng khác.</li> : null}
    </ul>
  );
}

/**
 * [VI] Nút "Vẫn lưu dù trùng": nút gửi form kèm `acceptClashes=1`. / [EN] The "Save anyway" submit button sending
 *      `acceptClashes=1`.
 * @req 3E
 */
export function AcceptClashesButton({
  pending,
  label = "Vẫn lưu dù trùng",
  form,
}: {
  pending: boolean;
  label?: string;
  /** [VI] id của form khi nút nằm ngoài form. / [EN] The form id when the button sits outside it. */
  form?: string;
}) {
  return (
    <Button
      type="submit"
      form={form}
      name="acceptClashes"
      value="1"
      variant="secondary"
      icon={AlertTriangle}
      disabled={pending}
    >
      {label}
    </Button>
  );
}
