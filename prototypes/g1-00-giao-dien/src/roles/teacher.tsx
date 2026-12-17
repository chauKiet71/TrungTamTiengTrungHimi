"use client";
/**
 * [VI] Trang chủ Giáo viên (thiết kế cho điện thoại trước): lịch tuần, buổi dạy hôm nay với nút "Điểm danh" và "Vào lớp",
 *      HV học bù/học thử của buổi, tin mới trong nhóm lớp, gửi tài liệu. Điểm danh: cả lớp mặc định có mặt,
 *      chỉ chạm người vắng → đạt mục tiêu ≤ 30 giây cho lớp 20 HV.
 * [EN] Teacher home (phone-first): week strip, today's sessions with "Take attendance" and "Join class",
 *      make-up/trial students of the session, new class-group messages, material upload. Attendance: everyone defaults
 *      to present, tap only the absent ones → meets the ≤ 30-second target for a 20-student class.
 * @req 2A.2, 2A.4, 3F, 3H, 4P, R, Q
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ClipboardList, Clock, MapPin, MessageCircle, UploadCloud, Video } from "lucide-react";
import { Avatar, Badge, Button, Card, Section, Sheet, cx } from "@/components/ui";
import { usePrototype } from "@/components/prototype-provider";
import { teacher, type AttendanceMark } from "@/lib/mock";
import { Greeting } from "./owner";

const MARK_LABEL: Record<AttendanceMark, string> = {
  present: "Có mặt",
  absent: "Vắng không phép",
  excused: "Vắng có phép",
  late: "Đi muộn",
};

/**
 * [VI] Bảng điểm danh: chạm vào tên để đánh dấu vắng, rồi chọn loại vắng nếu cần. Đo thời gian thật để kiểm chỉ tiêu.
 * [EN] Attendance sheet: tap a name to mark absent, then pick the absence type if needed. Measures real time against the target.
 */
function AttendanceSheet({ open, onClose, cls }: { open: boolean; onClose: () => void; cls: string }) {
  const { toast } = usePrototype();
  const [marks, setMarks] = useState<Record<string, AttendanceMark>>({});
  const started = useRef<number>(0);
  // [VI] Bắt đầu bấm giờ khi mở bảng. [EN] Start the timer when the sheet opens.
  useEffect(() => {
    if (open) started.current = Date.now();
  }, [open]);

  const counts = useMemo(() => {
    const c = { present: 0, absent: 0, excused: 0, late: 0 };
    teacher.roster.forEach((n) => c[marks[n] ?? "present"]++);
    return c;
  }, [marks]);

  const toggle = (n: string) =>
    setMarks((m) => {
      const cur = m[n] ?? "present";
      return { ...m, [n]: cur === "present" ? "absent" : "present" };
    });

  const save = () => {
    const secs = Math.max(1, Math.round((Date.now() - started.current) / 1000));
    onClose();
    toast(`Đã lưu điểm danh ${cls}: có mặt ${counts.present + counts.late}/${teacher.roster.length} · mất ${secs} giây`);
    setMarks({});
  };

  return (
    <Sheet open={open} onClose={onClose} title={`Điểm danh · ${cls}`}>
      <p className="mb-3 text-sm text-muted">Cả lớp mặc định có mặt. Chạm vào tên người vắng.</p>
      <ul className="space-y-1.5">
        {teacher.roster.map((n) => {
          const m = marks[n] ?? "present";
          const away = m !== "present";
          const tag = n.includes("(học bù)") ? "Học bù" : n.includes("(học thử)") ? "Học thử" : null;
          const name = n.replace(/ \((học bù|học thử)\)/, "");
          return (
            <li key={n} className={cx("rounded-ctl border transition-colors", away ? "border-danger/40 bg-danger-soft" : "border-line")}>
              <button type="button" onClick={() => toggle(n)} aria-pressed={away} className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-3 text-left">
                <Avatar name={name} size="sm" />
                <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
                {tag && <Badge tone="info">{tag}</Badge>}
                <span className={cx("text-sm font-semibold", away ? "text-danger" : "text-success")}>{away ? MARK_LABEL[m] : "Có mặt"}</span>
              </button>
              {away && (
                <div className="flex flex-wrap gap-1.5 px-3 pb-3" role="radiogroup" aria-label={`Loại vắng của ${name}`}>
                  {(["absent", "excused", "late"] as AttendanceMark[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={m === k}
                      onClick={() => setMarks((s) => ({ ...s, [n]: k }))}
                      className={cx(
                        "min-h-9 cursor-pointer rounded-full border px-3 text-xs font-semibold",
                        m === k ? "border-danger bg-danger text-white dark:text-black" : "border-line bg-surface text-ink",
                      )}
                    >
                      {MARK_LABEL[k]}
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="sticky -bottom-(--pad) -mx-(--pad) -mb-(--pad) mt-4 flex items-center gap-3 border-t border-line bg-surface px-(--pad) pt-3 pb-(--pad)">
        <p className="num flex-1 text-sm">
          <span className="font-semibold text-success">Có mặt {counts.present}</span>
          {counts.late > 0 && <span className="text-muted"> · Muộn {counts.late}</span>}
          <span className="text-muted"> · Vắng {counts.absent + counts.excused}</span>
        </p>
        <Button icon={Check} size="lg" onClick={save}>
          Lưu điểm danh
        </Button>
      </div>
    </Sheet>
  );
}

function WeekStrip() {
  return (
    <ol className="mb-(--gap) grid grid-cols-7 gap-1.5" aria-label="Lịch dạy tuần này">
      {teacher.week.map((d) => (
        <li
          key={d.d}
          aria-current={d.today ? "date" : undefined}
          className={cx(
            "flex flex-col items-center gap-0.5 rounded-ctl border py-2 text-center",
            d.today ? "border-brand bg-brand text-white dark:text-black" : "border-line bg-surface",
          )}
        >
          <span className={cx("text-[11px]", d.today ? "opacity-90" : "text-muted")}>{d.d}</span>
          <span className="num font-heading text-lg leading-none">{d.n}</span>
          <span className="flex h-1.5 gap-0.5" aria-label={`${d.has} buổi`}>
            {Array.from({ length: d.has }).map((_, i) => (
              <span key={i} className={cx("size-1.5 rounded-full", d.today ? "bg-white dark:bg-black" : "bg-brand")} />
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function TeacherHome() {
  const { view, toast } = usePrototype();
  const [sheet, setSheet] = useState<string | null>(null);
  return (
    <>
      <Greeting
        name={`thầy ${teacher.firstName}`}
        summary={
          <>
            Hôm nay thầy có <strong className="text-ink">2 buổi dạy</strong>. Buổi đầu bắt đầu lúc 18:00.
          </>
        }
      />
      <WeekStrip />

      <div className="grid grid-cols-1 gap-(--gap) lg:grid-cols-5">
        <div className="space-y-(--gap) lg:col-span-3">
          <Section title="Buổi dạy hôm nay" icon={ClipboardList} empty={{ title: "Hôm nay thầy không có buổi dạy", hint: "Lịch dạy tuần này nằm ở mục Lịch dạy." }} skeletonRows={2}>
            <ul className="space-y-3">
              {teacher.today.map((s, i) => (
                <li key={s.id} className={cx("rounded-ctl border p-4", i === 0 ? "border-brand/50 bg-brand-soft/40" : "border-line")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="num flex items-center gap-1.5 text-sm font-bold text-brand">
                      <Clock className="size-4" aria-hidden /> {s.time}
                    </p>
                    <Badge tone={s.online ? "info" : "neutral"} icon={s.online ? Video : MapPin}>
                      {s.place}
                    </Badge>
                    {i === 0 && <Badge tone="brand">Tiếp theo</Badge>}
                  </div>
                  <p className="font-heading mt-2 text-xl">{s.cls}</p>
                  <p className="text-muted">{s.lesson}</p>
                  <p className="mt-1 text-sm text-muted">{s.students} học viên</p>
                  {s.extra.length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {s.extra.map((e) => (
                        <li key={e.who} className="flex items-center gap-2 text-sm">
                          <Badge tone="info">{e.kind}</Badge>
                          <span className="font-medium">{e.who}</span>
                          <span className="text-muted">· {e.note}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Button icon={ClipboardList} size="lg" onClick={() => setSheet(s.cls)}>
                      Điểm danh
                    </Button>
                    {s.online ? (
                      <Button variant="secondary" icon={Video} size="lg" onClick={() => toast(`Phòng học ${s.cls} mở từ ${s.opensAt}. Thầy sẽ được nhắc khi mở.`)}>
                        Vào lớp
                      </Button>
                    ) : (
                      <Button variant="secondary" icon={UploadCloud} size="lg">
                        Gửi tài liệu
                      </Button>
                    )}
                  </div>
                  {s.online && <p className="mt-2 text-center text-xs text-muted">Phòng học online mở từ {s.opensAt}</p>}
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <div className="space-y-(--gap) lg:col-span-2">
          <Section title="Tin mới · HSK3 · K12" icon={MessageCircle} count={teacher.messages.length} empty={{ title: "Chưa có tin mới", hint: "Tin nhắn của nhóm lớp hiện ở đây." }}>
            <ul className="space-y-3">
              {teacher.messages.map((m) => (
                <li key={m.when} className="flex gap-3">
                  <Avatar name={m.who} size="sm" />
                  <div className="min-w-0 flex-1 rounded-ctl rounded-tl-sm bg-surface-2 px-3 py-2">
                    <p className="flex justify-between gap-2 text-xs">
                      <span className="font-semibold">{m.who}</span>
                      <span className="text-muted">{m.when}</span>
                    </p>
                    <p className="mt-0.5 text-sm">{m.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <Button variant="secondary" className="mt-4 w-full" icon={MessageCircle}>
              Mở nhóm lớp
            </Button>
          </Section>

          {view === "data" && (
            <Card as="div" className="border-dashed text-center">
              <UploadCloud className="mx-auto size-8 text-brand" aria-hidden />
              <p className="mt-2 font-semibold">Kéo thả tài liệu vào đây</p>
              <p className="text-sm text-muted">Gửi cho lớp HSK3 · K12. PDF, Word, ảnh, tối đa 20 MB.</p>
            </Card>
          )}
        </div>
      </div>
      <AttendanceSheet open={sheet !== null} onClose={() => setSheet(null)} cls={sheet ?? ""} />
    </>
  );
}
