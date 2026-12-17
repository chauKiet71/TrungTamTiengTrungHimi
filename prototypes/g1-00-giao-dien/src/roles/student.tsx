"use client";
/**
 * [VI] Trang chủ Học viên (thiết kế cho điện thoại trước): dòng nhắc học phí với nút "Đóng học phí" (2 chạm tới mã QR,
 *      tự chuyển "Đã thanh toán" khi tiền về), buổi học tới với nút "Vào lớp", chuyên cần, điểm, tài liệu mới, từ mới hôm nay.
 * [EN] Student home (phone-first): fee reminder with a "Pay tuition" button (2 taps to the QR code, flips to "Paid"
 *      when the money arrives), next class with "Join class", attendance, scores, new materials, word of the day.
 * @req 2A.2, 2A.4, 3F, 3G, 3H, 3I.3, 3I.4, 3I.5
 */
import { useState } from "react";
import { BookOpen, CalendarCheck, Check, CheckCircle2, Copy, Download, FileText, Loader2, Receipt, Sparkles, Trophy, Video, Wallet } from "lucide-react";
import { Badge, Button, Card, Section, Sheet, cx } from "@/components/ui";
import { usePrototype } from "@/components/prototype-provider";
import { student, vnd } from "@/lib/mock";
import { Greeting } from "./owner";

/**
 * [VI] Mã QR minh họa (không quét được) sinh từ nội dung chuyển khoản. Bản thật dùng chuẩn VietQR.
 * [EN] Illustrative QR (not scannable) derived from the transfer content. The real build uses the VietQR standard.
 */
function FakeQr({ seed }: { seed: string }) {
  const n = 25;
  let h = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((h = (h * 1103515245 + 12345) >>> 0), h / 2 ** 32);
  const finder = (x: number, y: number) => {
    const inBox = (ox: number, oy: number) => x >= ox && x < ox + 7 && y >= oy && y < oy + 7;
    for (const [ox, oy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      if (inBox(ox, oy)) {
        const dx = x - ox, dy = y - oy;
        return dx === 0 || dy === 0 || dx === 6 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4) ? 1 : 0;
      }
    }
    return -1;
  };
  const cells: [number, number][] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const f = finder(x, y);
    if (f === 1 || (f === -1 && rnd() > 0.52)) cells.push([x, y]);
  }
  return (
    <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} className="size-52 rounded-ctl bg-white p-1" role="img" aria-label="Mã QR chuyển khoản (minh họa)">
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill="#111" />
      ))}
    </svg>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="num truncate font-semibold">{value}</p>
      </div>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard?.writeText(value.replace(/\s/g, "")).catch(() => {});
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }}
        className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-ctl border border-line px-3 text-sm font-semibold hover:bg-surface-2"
        aria-label={`Sao chép ${label}`}
      >
        {done ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
        {done ? "Đã chép" : "Chép"}
      </button>
    </div>
  );
}

/**
 * [VI] Bảng đóng học phí: mã QR + thông tin chép tay. Trạng thái chỉ đổi khi server nhận webhook SePay,
 *      không có nút "Tôi đã chuyển". Nút giả lập chỉ có trong bản mẫu.
 * [EN] Payment sheet: QR + copyable details. Status only changes when the server receives the SePay webhook;
 *      there is no "I have paid" button. The simulate button exists only in the prototype.
 */
function PaySheet({ open, onClose, onPaid }: { open: boolean; onClose: () => void; onPaid: () => void }) {
  const f = student.fee;
  const [paid, setPaid] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title={paid ? "Đã thanh toán" : `Đóng học phí ${f.cls} – ${f.round}`}>
      {paid ? (
        <div className="rise flex flex-col items-center gap-3 py-6 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-success-soft text-success">
            <CheckCircle2 className="size-9" />
          </span>
          <p className="font-heading text-2xl">{vnd(f.remaining)}</p>
          <p className="text-muted">Trung tâm đã nhận học phí {f.cls} – {f.round}. Biên nhận đã gửi vào thông báo của bạn.</p>
          <div className="mt-2 grid w-full grid-cols-2 gap-2">
            <Button variant="secondary" icon={Receipt}>
              Xem biên nhận
            </Button>
            <Button onClick={onClose}>Xong</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col items-center gap-3">
            <p className="num font-heading text-3xl">{vnd(f.remaining)}</p>
            <FakeQr seed={f.code} />
            <p className="text-center text-sm text-muted">Mở app ngân hàng, chọn quét mã QR. Số tiền và nội dung đã điền sẵn.</p>
          </div>
          <div className="mt-4 divide-y divide-line rounded-ctl border border-line px-3.5">
            <CopyRow label={`Số tài khoản · ${f.bank}`} value={f.account} />
            <CopyRow label="Chủ tài khoản" value={f.holder} />
            <CopyRow label="Nội dung chuyển khoản (bắt buộc)" value={f.code} />
          </div>
          <p className="mt-4 flex items-center justify-center gap-2 rounded-ctl bg-info-soft p-3 text-sm font-medium text-info" aria-live="polite">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Đang chờ tiền về. Trang tự cập nhật, bạn không cần tải lại.
          </p>
          <button
            type="button"
            onClick={() => {
              setPaid(true);
              onPaid();
            }}
            className="mx-auto mt-3 block min-h-11 cursor-pointer text-xs text-muted underline underline-offset-2"
          >
            (Bản mẫu) Giả lập tiền về
          </button>
        </>
      )}
    </Sheet>
  );
}

/** [VI] Vòng chuyên cần. [EN] Attendance ring. */
function Ring({ pct }: { pct: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 100 100" className="size-28 -rotate-90" role="img" aria-label={`Chuyên cần ${pct}%`}>
      <circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" className="stroke-surface-2" />
      <circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" strokeLinecap="round" className="stroke-brand" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />
    </svg>
  );
}

export function StudentHome() {
  const { view, toast } = usePrototype();
  const [open, setOpen] = useState(false);
  const [paid, setPaid] = useState(false);
  const f = student.fee;
  const n = student.next;

  return (
    <>
      <Greeting
        name={student.firstName}
        summary={
          paid ? (
            <>Hôm nay bạn có buổi học lúc 18:00.</>
          ) : (
            <>
              Hôm nay bạn có buổi học lúc 18:00 và <strong className="text-ink">học phí đợt 2 hạn {f.due}</strong>.
            </>
          )
        }
      />

      {view === "data" &&
        (paid ? (
          <Card as="div" className="rise flex items-center gap-3 border-success/40 bg-success-soft">
            <CheckCircle2 className="size-6 shrink-0 text-success" aria-hidden />
            <p className="flex-1 text-sm font-medium">Đã đóng đủ học phí {f.cls} – {f.round}. Cảm ơn bạn!</p>
            <Button variant="secondary" icon={Download}>
              Biên nhận
            </Button>
          </Card>
        ) : (
          <Card as="div" className="flex flex-col gap-3 border-warning/40 bg-warning-soft sm:flex-row sm:items-center">
            <Wallet className="hidden size-6 shrink-0 text-warning sm:block" aria-hidden />
            <div className="flex-1">
              <p className="font-semibold">
                Học phí lớp {f.cls} – {f.round}: còn <span className="num">{vnd(f.remaining)}</span>
              </p>
              <p className="text-sm text-muted">Hạn đóng {f.due}</p>
            </div>
            <Button size="lg" icon={Wallet} onClick={() => setOpen(true)}>
              Đóng học phí
            </Button>
          </Card>
        ))}

      <div className="mt-(--gap) grid grid-cols-1 gap-(--gap) lg:grid-cols-5">
        <div className="space-y-(--gap) lg:col-span-3">
          <Section title="Buổi học tới" icon={CalendarCheck} empty={{ title: "Chưa có buổi học nào", hint: "Lịch học hiện ở đây khi bạn được xếp vào lớp." }} skeletonRows={2}>
            <div className="rounded-ctl bg-brand-soft/50 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand">{n.day}</Badge>
                <span className="num font-bold text-brand">{n.time}</span>
                <Badge tone="info" icon={Video}>
                  Online
                </Badge>
              </div>
              <p className="font-heading mt-2 text-2xl">{n.cls}</p>
              <p className="text-muted">
                {n.lesson} · {n.teacher}
              </p>
              <Button size="lg" icon={Video} className="mt-4 w-full sm:w-auto" onClick={() => toast(`Phòng học mở từ ${n.opensAt}. Bạn sẽ nhận thông báo khi mở.`)}>
                Vào lớp
              </Button>
              <p className="mt-2 text-xs text-muted">Phòng học mở từ {n.opensAt}, trước giờ học 15 phút.</p>
            </div>
          </Section>

          <div className="grid grid-cols-1 gap-(--gap) sm:grid-cols-2">
            <Section title="Chuyên cần" icon={CheckCircle2} empty={{ title: "Chưa có buổi học", hint: "Tỷ lệ chuyên cần hiện sau buổi học đầu tiên." }} skeletonRows={2}>
              <div className="flex items-center gap-4">
                <div className="relative">
                  <Ring pct={student.attendance.pct} />
                  <span className="num font-heading absolute inset-0 flex items-center justify-center text-2xl">{student.attendance.pct}%</span>
                </div>
                <div className="text-sm">
                  <p className="num font-semibold">
                    {student.attendance.attended}/{student.attendance.total} buổi
                  </p>
                  <p className="text-muted">Còn {student.attendance.excusedLeft} lượt học bù trong khóa</p>
                </div>
              </div>
            </Section>
            <Section title="Điểm" icon={Trophy} empty={{ title: "Chưa có điểm", hint: "Điểm kiểm tra và thi thử sẽ hiện ở đây." }} skeletonRows={2}>
              <ul className="space-y-3">
                {student.scores.map((s) => (
                  <li key={s.name}>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-medium">{s.name}</p>
                      <p className="num font-heading text-lg">{s.value}</p>
                    </div>
                    <p className="text-xs text-muted">{s.note}</p>
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        </div>

        <div className="space-y-(--gap) lg:col-span-2">
          {view !== "empty" && (
            <Card className="relative overflow-hidden">
              <p className="flex items-center gap-2 text-sm font-semibold text-brand">
                <Sparkles className="size-4" aria-hidden /> Từ mới hôm nay
              </p>
              {view === "loading" ? (
                <div className="skeleton mt-3 h-16 w-1/2 rounded" />
              ) : (
                <>
                  <p lang="zh-CN" className="mt-2 font-hanzi text-5xl font-bold tracking-wide">
                    {student.word.hanzi}
                  </p>
                  <p className="mt-1 text-lg text-brand">{student.word.pinyin}</p>
                  <p className="font-medium">{student.word.meaning}</p>
                  <p lang="zh-CN" className="mt-3 font-hanzi">
                    {student.word.example}
                  </p>
                  <p className="text-sm text-muted">{student.word.exampleVi}</p>
                </>
              )}
              <span aria-hidden lang="zh-CN" className="pointer-events-none absolute -right-3 -bottom-8 font-hanzi text-[120px] leading-none font-bold text-brand/8 select-none">
                学
              </span>
            </Card>
          )}
          <Section title="Tài liệu mới" icon={BookOpen} count={student.materials.length} empty={{ title: "Chưa có tài liệu", hint: "Giáo viên tải tài liệu lên thì bạn sẽ thấy ở đây." }} skeletonRows={2}>
            <ul className="space-y-2">
              {student.materials.map((m) => (
                <li key={m.name}>
                  <button type="button" className="flex w-full cursor-pointer items-center gap-3 rounded-ctl p-2 text-left hover:bg-surface-2">
                    <span className={cx("flex size-10 shrink-0 items-center justify-center rounded-ctl bg-info-soft text-info")}>
                      <FileText className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{m.name}</span>
                      <span className="text-xs text-muted">
                        {m.size} · {m.when}
                      </span>
                    </span>
                    <Download className="size-5 text-muted" aria-label="Tải về" />
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
      <PaySheet open={open} onClose={() => setOpen(false)} onPaid={() => setPaid(true)} />
    </>
  );
}
