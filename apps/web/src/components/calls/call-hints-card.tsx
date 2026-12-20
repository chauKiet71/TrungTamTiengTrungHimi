/**
 * [VI] Thẻ "Theo phòng học trực tuyến" trên trang điểm danh (3F, 4P, G4-04): mỗi HV có số phút trong phòng, lúc vào, gợi
 *      ý (có mặt, vào muộn, không vào phòng) và điểm danh của GV; dòng lệch được tô và đếm ở đầu thẻ để Giáo vụ hỏi lại
 *      GV trước khi xác nhận. Chỉ để đối chiếu, không ghi điểm danh.
 * [EN] The "From the online room" card on the attendance page (3F, 4P, G4-04): each student's minutes in the room,
 *      first join, the hint (present, late, never joined) and the teacher's mark; disagreeing rows are highlighted and
 *      counted at the top so staff can check with the teacher before confirming. For comparison only; writes nothing.
 * @req 3F, 4P
 */
import { Badge, Card, cx } from "@ttt/ui";
import { MARK_LOOK } from "@/lib/attendance-messages";
import { CALL_HINT_LABEL, type CallHintRow } from "@/lib/call-hints";
import { vnClock } from "@/lib/schedule-messages";

const HINT_TONE = { PRESENT: "success", LATE: "warning", ABSENT: "danger" } as const;

/**
 * [VI] Thẻ gợi ý điểm danh từ cuộc gọi. / [EN] The call attendance hint card.
 * @req 3F, 4P
 */
export function CallHintsCard({ rows, openedAt }: { rows: CallHintRow[]; openedAt: Date }) {
  const differs = rows.filter((row) => row.differs).length;
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-lg">Theo phòng học trực tuyến</h2>
        {differs > 0 ? (
          <Badge tone="warning">{differs} học viên khác điểm danh</Badge>
        ) : (
          <Badge tone="success">Khớp điểm danh</Badge>
        )}
      </div>
      <p className="text-sm text-muted">
        Phòng mở lúc {vnClock(openedAt)}. Chỉ là gợi ý từ giờ vào/ra phòng để đối chiếu, không tự
        ghi điểm danh.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-muted">
            <tr>
              <th scope="col" className="py-2 pr-3 font-semibold">
                Học viên
              </th>
              <th scope="col" className="py-2 pr-3 font-semibold">
                Trong phòng
              </th>
              <th scope="col" className="py-2 pr-3 font-semibold">
                Gợi ý
              </th>
              <th scope="col" className="py-2 font-semibold">
                GV ghi
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={row.studentId} className={cx(row.differs && "bg-warning/10")}>
                <th scope="row" className="py-2 pr-3 font-semibold">
                  {row.fullName}
                </th>
                <td className="py-2 pr-3 tabular-nums">
                  {row.firstJoinedAt
                    ? `${String(row.minutes)} phút · vào ${vnClock(row.firstJoinedAt)}`
                    : "—"}
                </td>
                <td className="py-2 pr-3">
                  <Badge tone={HINT_TONE[row.hint]}>{CALL_HINT_LABEL[row.hint]}</Badge>
                </td>
                <td className="py-2">
                  {row.mark ? MARK_LOOK[row.mark].short : "Chưa ghi"}
                  {row.differs ? <span className="sr-only"> (khác gợi ý)</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
