"use client";
/**
 * [VI] Bản mẫu nhóm Lịch và điểm danh (chưa có code): thời khóa biểu tuần (G2-05) có cảnh báo trùng GV/phòng và hộp báo nghỉ/dạy bù,
 *      điểm danh của GV trên điện thoại (G2-06), Giáo vụ xác nhận buổi dạy (G2-06), ngày nghỉ lễ (G2-19), HV chọn buổi học bù (G2-20).
 * [EN] Prototype for schedule and attendance (not built yet): weekly timetable with clash warnings and a cancel/make-up dialog,
 *      teacher attendance on phone, staff session confirmation, public holidays, student make-up picker.
 */
import { useState } from "react";
import { AlertTriangle, CalendarPlus, CalendarX, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock, MapPin, Users, Video } from "lucide-react";
import { Btn } from "@/components/bits";
import { Avatar, Card, Chips, Dialog, Field, Input, Notice, PageHead, Pill, Select, Shell } from "@/components/shell";

const DAYS = ["T2 14/12", "T3 15/12", "T4 16/12", "T5 17/12", "T6 18/12", "T7 19/12", "CN 20/12"];

type Ses = { d: number; t: string; cls: string; gv: string; room: string; clash?: string; off?: boolean; makeup?: boolean };
const WEEK: Ses[] = [
  { d: 0, t: "18:00–19:30", cls: "HSK3 · Tối 2-4-6", gv: "Mai", room: "P1" },
  { d: 0, t: "19:45–21:15", cls: "Giao tiếp B1", gv: "Nam", room: "P2" },
  { d: 1, t: "17:30–19:00", cls: "Thiếu nhi A2", gv: "Thảo", room: "P2" },
  { d: 1, t: "19:15–20:45", cls: "HSK2 · Tối 3-5", gv: "Nam", room: "P1" },
  { d: 2, t: "18:00–19:30", cls: "HSK3 · Tối 2-4-6", gv: "Mai", room: "P1" },
  { d: 2, t: "18:30–20:00", cls: "HSK4 · Cuối tuần", gv: "Mai", room: "P3", clash: "Trùng GV Mai với HSK3 (18:00–19:30)", makeup: true },
  { d: 3, t: "17:30–19:00", cls: "Thiếu nhi A2", gv: "Thảo", room: "P2" },
  { d: 3, t: "19:15–20:45", cls: "HSK2 · Tối 3-5", gv: "Nam", room: "P1", off: true },
  { d: 4, t: "18:00–19:30", cls: "HSK3 · Tối 2-4-6", gv: "Mai", room: "P1" },
  { d: 5, t: "08:30–10:00", cls: "HSK4 · Cuối tuần", gv: "Mai", room: "P3" },
  { d: 5, t: "09:00–10:30", cls: "Thiếu nhi A1", gv: "Thảo", room: "P3", clash: "Trùng phòng P3 với HSK4 (08:30–10:00)" },
  { d: 5, t: "14:00–15:30", cls: "1 kèm 1 · Đinh Thế Vinh", gv: "Quân", room: "Trực tuyến" },
  { d: 6, t: "08:30–10:00", cls: "HSK4 · Cuối tuần", gv: "Mai", room: "P3" },
];

function SesBlock({ s, onClick }: { s: Ses; onClick: () => void }) {
  const tone = s.clash ? "border-red-ink bg-red-tint" : s.off ? "border-line bg-mist opacity-70" : s.makeup ? "border-orange bg-orange-soft" : "border-line bg-white hover:border-ink/30";
  return (
    <button type="button" onClick={onClick} className={`w-full cursor-pointer rounded-lg border p-2 text-left text-xs ${tone}`}>
      <span className="num block font-bold">{s.t}</span>
      <span className={`block font-semibold ${s.off ? "line-through" : ""}`}>{s.cls}</span>
      <span className="block text-muted">
        {s.gv} · {s.room}
      </span>
      {s.off ? <span className="mt-1 block font-semibold text-muted">Nghỉ · chờ dạy bù</span> : null}
      {s.makeup && !s.clash ? <span className="mt-1 block font-semibold text-orange-ink">Buổi bù</span> : null}
      {s.clash ? (
        <span className="mt-1 flex items-start gap-1 font-semibold text-red-deep">
          <AlertTriangle className="mt-px size-3 shrink-0" aria-hidden /> {s.clash}
        </span>
      ) : null}
    </button>
  );
}

function CancelDialog({ s, onClose }: { s: Ses; onClose: () => void }) {
  const [mode, setMode] = useState<"off" | "move">("off");
  return (
    <Dialog
      title={s.cls}
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" className="rounded-lg!" onClick={onClose}>
            Đóng
          </Btn>
          <Btn className="rounded-lg!" onClick={onClose}>
            {mode === "off" ? "Báo nghỉ và gửi thông báo" : "Dời buổi"}
          </Btn>
        </>
      }
    >
      <p className="text-sm text-muted">
        {DAYS[s.d]} · {s.t} · GV {s.gv} · {s.room}
      </p>
      <Chips
        label="Việc cần làm"
        value={mode}
        onChange={(k) => setMode(k as "off" | "move")}
        items={[
          { key: "off", label: "Báo nghỉ" },
          { key: "move", label: "Dời sang giờ khác" },
        ]}
      />
      <Field label="Lý do" required>
        <Input key={mode} defaultValue={mode === "off" ? "GV ốm" : "Phòng P1 sửa điều hòa"} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={mode === "off" ? "Buổi dạy bù" : "Ngày mới"} hint={mode === "off" ? "Có thể xếp sau." : undefined}>
          <Input type="date" defaultValue="2026-12-23" />
        </Field>
        <Field label="Giờ">
          <Select defaultValue="18:00–19:30">
            <option>18:00–19:30</option>
            <option>19:45–21:15</option>
          </Select>
        </Field>
      </div>
      <Notice tone="bad" icon={AlertTriangle}>
        Trùng phòng P1 với HSK3 · Tối 2-4-6 lúc 18:00–19:30. Chọn giờ khác hoặc phòng khác.
      </Notice>
      <p className="text-xs text-muted">Học viên và phụ huynh nhận thông báo trong app khi lưu.</p>
    </Dialog>
  );
}

/** [VI] Thời khóa biểu tuần. [EN] Weekly timetable. */
export function ThoiKhoaBieu() {
  const [open, setOpen] = useState<Ses | null>(null);
  const [day, setDay] = useState("2");
  const [by, setBy] = useState("all");
  return (
    <Shell role="staff" active="schedule" wide>
      <PageHead
        title="Thời khóa biểu"
        sub="Tuần 14/12 – 20/12/2026 · 13 buổi · 4 phòng"
        actions={
          <>
            <div className="flex items-center rounded-lg border border-line bg-white">
              <button type="button" aria-label="Tuần trước" className="grid size-10 cursor-pointer place-items-center hover:bg-mist">
                <ChevronLeft className="size-4" aria-hidden />
              </button>
              <span className="px-2 text-sm font-semibold">Tuần này</span>
              <button type="button" aria-label="Tuần sau" className="grid size-10 cursor-pointer place-items-center hover:bg-mist">
                <ChevronRight className="size-4" aria-hidden />
              </button>
            </div>
            <Btn icon={CalendarPlus} className="rounded-lg!">
              Thêm buổi
            </Btn>
          </>
        }
      />
      <Notice tone="bad" icon={AlertTriangle}>
        <p className="font-semibold">2 chỗ trùng lịch tuần này.</p>
        <p>Thứ Tư: GV Mai dạy 2 lớp cùng giờ. Thứ Bảy: phòng P3 có 2 lớp. Bấm vào buổi để dời.</p>
      </Notice>
      <Chips
        label="Xem theo"
        value={by}
        onChange={setBy}
        items={[
          { key: "all", label: "Tất cả" },
          { key: "gv", label: "Theo giáo viên" },
          { key: "room", label: "Theo phòng" },
        ]}
      />
      <div className="hidden grid-cols-7 gap-2 lg:grid">
        {DAYS.map((d, i) => (
          <div key={d} className="min-w-0">
            <p className={`mb-2 rounded-lg px-2 py-1.5 text-center text-sm font-bold ${i === 5 ? "bg-ink text-white" : "bg-white text-ink"}`}>{d}</p>
            <div className="space-y-2">
              {WEEK.filter((s) => s.d === i).map((s) => (
                <SesBlock key={s.cls + s.t} s={s} onClick={() => setOpen(s)} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-3 lg:hidden">
        <Chips label="Ngày" value={day} onChange={setDay} items={DAYS.map((d, i) => ({ key: String(i), label: d, count: WEEK.filter((s) => s.d === i && s.clash).length || undefined }))} />
        <div className="space-y-2">
          {WEEK.filter((s) => s.d === Number(day)).map((s) => (
            <SesBlock key={s.cls + s.t} s={s} onClick={() => setOpen(s)} />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded border border-red-ink bg-red-tint" /> Trùng lịch
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded border border-orange bg-orange-soft" /> Buổi bù
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded border border-line bg-mist" /> Đã báo nghỉ
        </span>
      </div>
      {open ? <CancelDialog s={open} onClose={() => setOpen(null)} /> : null}
    </Shell>
  );
}

type Mark = "present" | "late" | "excused" | "absent";
const MARK: Record<Mark, { label: string; on: string }> = {
  present: { label: "Có mặt", on: "bg-ok text-white" },
  late: { label: "Muộn", on: "bg-orange text-ink" },
  excused: { label: "Vắng có phép", on: "bg-ink text-white" },
  absent: { label: "Vắng", on: "bg-red-ink text-white" },
};
const CLASS15 = ["Nguyễn Minh Anh", "Trịnh Gia Bảo", "Phan Ngọc Ánh", "Lê Bảo An", "Đinh Thế Vinh", "Hồ Thu Trang", "Vương Đức Long", "Kiều Mỹ Duyên", "Tạ Quốc Khánh", "Mạc Thanh Hà", "La Minh Tú", "Đào Hải Yến", "Ông Gia Huy", "Quách Ngọc Mai", "Tôn Nữ Vy"];

/** [VI] Điểm danh (GV, điện thoại trước). [EN] Attendance, phone-first. */
export function DiemDanh() {
  const [m, setM] = useState<Record<string, Mark>>(() => Object.fromEntries(CLASS15.map((n, i) => [n, i === 4 ? "excused" : i === 9 ? "late" : "present"])));
  const [saved, setSaved] = useState(false);
  const present = Object.values(m).filter((x) => x === "present" || x === "late").length;
  return (
    <Shell role="teacher" active="classes">
      <PageHead back="Hôm nay" title="Điểm danh" sub="HSK3 · Tối 2-4-6 · Thứ Bảy 19/12 · 19:15–20:45 · Phòng 1" />
      {saved ? (
        <Notice tone="ok" icon={CheckCircle2}>
          Đã lưu lúc 19:22. Bạn sửa được tới 19:22 ngày mai; sau đó nhờ Giáo vụ.
        </Notice>
      ) : null}
      <Card
        title={`${CLASS15.length} học viên`}
        right={
          <Btn variant="ghost" size="sm" icon={Check} className="rounded-lg!" onClick={() => setM(Object.fromEntries(CLASS15.map((n) => [n, "present"])))}>
            Tất cả có mặt
          </Btn>
        }
      >
        <ul className="divide-y divide-line">
          {CLASS15.map((n) => (
            <li key={n} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <Avatar name={n} />
              <span className="min-w-0 flex-1 font-semibold">{n}</span>
              <div className="flex w-full gap-1 sm:w-auto" role="radiogroup" aria-label={`Điểm danh ${n}`}>
                {(Object.keys(MARK) as Mark[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={m[n] === k}
                    onClick={() => setM({ ...m, [n]: k })}
                    className={`min-h-10 flex-1 cursor-pointer rounded-lg px-2 text-xs font-semibold whitespace-nowrap sm:flex-none ${m[n] === k ? MARK[k].on : "bg-mist text-muted hover:text-ink"}`}
                  >
                    {MARK[k].label}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <div className="sticky bottom-16 z-10 flex items-center gap-3 rounded-xl border border-line bg-white/95 p-3 backdrop-blur lg:bottom-4">
        <span className="num flex-1 text-sm">
          <b>{present}</b>/{CLASS15.length} có mặt
        </span>
        <Btn icon={Check} className="rounded-lg!" onClick={() => setSaved(true)}>
          Lưu điểm danh
        </Btn>
      </div>
    </Shell>
  );
}

const PENDING = [
  { id: "1", cls: "HSK3 · Tối 2-4-6", when: "T6 18/12 · 18:00", gv: "Lưu Thanh Mai", att: "14/15", note: "" },
  { id: "2", cls: "Thiếu nhi A2", when: "T6 18/12 · 17:30", gv: "Hà Phương Thảo", att: "9/10", note: "" },
  { id: "3", cls: "Giao tiếp B1", when: "T5 17/12 · 19:45", gv: "Trần Văn Nam", att: "—", note: "GV chưa điểm danh" },
  { id: "4", cls: "HSK2 · Tối 3-5", when: "T5 17/12 · 19:15", gv: "Trần Văn Nam", att: "11/12", note: "Điểm danh lúc 23:40, trễ 3 giờ" },
  { id: "5", cls: "1 kèm 1 · Đinh Thế Vinh", when: "T4 16/12 · 21:00", gv: "Lý Minh Quân", att: "1/1", note: "" },
];

/** [VI] Giáo vụ xác nhận buổi dạy. [EN] Staff confirms taught sessions. */
export function XacNhanBuoi() {
  const [sel, setSel] = useState<string[]>(["1", "2", "5"]);
  const [tab, setTab] = useState("wait");
  const toggle = (id: string) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  return (
    <Shell role="staff" active="schedule" wide>
      <PageHead title="Xác nhận buổi dạy" sub="Buổi chưa xác nhận không được tính vào lương GV." />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <Chips
            label="Lọc"
            value={tab}
            onChange={setTab}
            items={[
              { key: "wait", label: "Chờ xác nhận", count: 5 },
              { key: "done", label: "Đã xác nhận", count: 212 },
            ]}
          />
          <Btn icon={Check} className="ml-auto rounded-lg!" disabled={sel.length === 0}>
            Xác nhận {sel.length} buổi
          </Btn>
        </div>
        <ul className="divide-y divide-line">
          {PENDING.map((p) => {
            const blocked = p.att === "—";
            return (
              <li key={p.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 ${sel.includes(p.id) ? "bg-mist/60" : ""}`}>
                <input type="checkbox" aria-label={`Chọn ${p.cls}`} disabled={blocked} checked={sel.includes(p.id)} onChange={() => toggle(p.id)} className="size-5 accent-[#222]" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{p.cls}</span>
                  <span className="block text-xs text-muted">
                    {p.when} · GV {p.gv}
                  </span>
                  {p.note ? <span className={`mt-0.5 block text-xs font-semibold ${blocked ? "text-red-deep" : "text-orange-ink"}`}>{p.note}</span> : null}
                </span>
                <span className="num flex items-center gap-1 text-sm">
                  <Users className="size-4 text-muted" aria-hidden /> {p.att}
                </span>
                <Btn variant="ghost" size="sm" className="rounded-lg!">
                  {blocked ? "Nhắc GV" : "Xem điểm danh"}
                </Btn>
              </li>
            );
          })}
        </ul>
      </Card>
    </Shell>
  );
}

const HOLIDAYS: [string, string, string, string, number][] = [
  ["01/01", "Tết Dương lịch", "1 ngày", "Cố định", 4],
  ["05/02 – 11/02", "Tết Nguyên đán", "7 ngày", "Âm lịch: 29 tháng Chạp – mùng 5", 31],
  ["16/04", "Giỗ Tổ Hùng Vương", "1 ngày", "Âm lịch: 10/3", 5],
  ["30/04 – 01/05", "Giải phóng miền Nam, Quốc tế Lao động", "2 ngày", "Cố định", 9],
  ["02/09", "Quốc khánh", "1 ngày", "Cố định", 6],
  ["20/11", "Ngày Nhà giáo (nghỉ riêng)", "1 ngày", "Nghỉ riêng của trung tâm", 7],
];

const MOVES: [string, string, string, string][] = [
  ["hsk3", "HSK3 · Tối 2-4-6", "3 buổi", "Nối thêm 3 buổi cuối khóa: 22/03, 24/03, 26/03"],
  ["tn", "Thiếu nhi A2", "2 buổi", "Nối thêm 2 buổi cuối khóa: 16/03, 18/03"],
  ["b1", "Giao tiếp B1", "3 buổi", "Nối thêm 3 buổi cuối khóa; 1 buổi trùng GV Nam, cần chọn tay"],
];

/** [VI] Ngày nghỉ lễ (Chủ TT). [EN] Public holidays (owner). */
export function NgayNghiLe() {
  const [done, setDone] = useState<string[]>([]);
  return (
    <Shell role="owner" active="schedule">
      <PageHead
        title="Ngày nghỉ lễ"
        sub="Năm 2027 · Tết và Giỗ Tổ tính theo âm lịch"
        actions={
          <Btn variant="ghost" icon={CalendarX} className="rounded-lg!">
            Thêm ngày nghỉ riêng
          </Btn>
        }
      />
      <Card title="Lịch nghỉ 2027">
        <ul className="divide-y divide-line">
          {HOLIDAYS.map(([d, n, len, src, hit]) => (
            <li key={n} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="num w-32 shrink-0 font-black">{d}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{n}</span>
                <span className="block text-xs text-muted">
                  {len} · {src}
                </span>
              </span>
              <Pill tone="muted">{hit} buổi bị ảnh hưởng</Pill>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Tết Nguyên đán: 31 buổi cần dời" right={<Pill tone={done.length === MOVES.length ? "ok" : "warn"}>{done.length}/{MOVES.length} lớp đã xử lý</Pill>}>
        <p className="px-4 pt-3 text-sm text-muted">Hệ thống đề xuất nối thêm buổi vào cuối khóa theo lịch cố định của từng lớp, đã kiểm tra trùng GV và phòng.</p>
        <ul className="divide-y divide-line">
          {MOVES.map(([k, c, n, plan]) => {
            const manual = plan.includes("trùng");
            return (
              <li key={k} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {c} <span className="font-normal text-muted">· {n}</span>
                  </span>
                  <span className={`block text-sm ${manual ? "text-red-deep" : "text-muted"}`}>{plan}</span>
                </span>
                {done.includes(k) ? (
                  <Pill tone="ok">
                    <Check className="size-3" aria-hidden /> Đã dời
                  </Pill>
                ) : (
                  <Btn size="sm" variant={manual ? "ghost" : "dark"} className="rounded-lg!" onClick={() => setDone([...done, k])}>
                    {manual ? "Chọn tay" : "Đồng ý dời"}
                  </Btn>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </Shell>
  );
}

const MAKEUPS: [string, string, string, string, string, boolean][] = [
  ["a", "Thứ Tư 23/12 · 18:00–19:30", "HSK3 · Sáng 3-5-7", "Phòng 2", "3 chỗ", false],
  ["b", "Thứ Sáu 25/12 · 19:15–20:45", "HSK3 · Tối 3-5", "Phòng 1", "1 chỗ", false],
  ["c", "Thứ Bảy 26/12 · 09:00–10:30", "HSK3 · Trực tuyến", "Trực tuyến", "5 chỗ", true],
];

/** [VI] HV chọn buổi học bù. [EN] Student picks a make-up session. */
export function HocBu() {
  const [pick, setPick] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const chosen = MAKEUPS.find((x) => x[0] === pick);
  return (
    <Shell role="student" active="classes">
      <PageHead back="Lớp của tôi" title="Học bù" />
      <Card pad>
        <p className="text-sm text-muted">Buổi bạn vắng</p>
        <p className="mt-1 font-heading text-xl font-black">Thứ Hai 14/12 · Bài 17</p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          HSK3 · Tối 2-4-6 <Pill tone="muted">Vắng có phép</Pill>
        </p>
        <p className="mt-3 text-sm">
          Khóa này bạn được học bù <b>3 buổi</b>, đã dùng <b>1</b>.
        </p>
      </Card>
      {ok && chosen ? (
        <Notice tone="ok" icon={CheckCircle2}>
          <p className="font-semibold">
            Đã xếp buổi bù: {chosen[1]} · lớp {chosen[2]}.
          </p>
          <p>Buổi này đã có trong lịch của bạn. GV lớp đó sẽ thấy tên bạn khi điểm danh.</p>
        </Notice>
      ) : (
        <Card title="Buổi cùng bài 17 còn chỗ">
          <ul className="divide-y divide-line">
            {MAKEUPS.map(([k, t, c, r, seats, online]) => (
              <li key={k}>
                <label className={`flex cursor-pointer items-center gap-3 px-4 py-3 ${pick === k ? "bg-mist" : "hover:bg-mist/50"}`}>
                  <input type="radio" name="mk" checked={pick === k} onChange={() => setPick(k)} className="size-4 accent-[#222]" />
                  <span className="min-w-0 flex-1">
                    <span className="num block font-semibold">{t}</span>
                    <span className="flex flex-wrap items-center gap-1 text-xs text-muted">
                      <Clock className="size-3" aria-hidden /> {c} · {online ? <Video className="size-3" aria-hidden /> : <MapPin className="size-3" aria-hidden />} {r}
                    </span>
                  </span>
                  <Pill tone="ok">{seats}</Pill>
                </label>
              </li>
            ))}
          </ul>
          <div className="border-t border-line p-4">
            <Btn className="w-full rounded-lg! sm:w-auto" disabled={!pick} onClick={() => setOk(true)}>
              Đăng ký học bù
            </Btn>
          </div>
        </Card>
      )}
    </Shell>
  );
}
