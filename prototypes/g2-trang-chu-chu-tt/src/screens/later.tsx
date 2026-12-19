"use client";
/**
 * [VI] Bản mẫu các màn giai đoạn sau (chưa có code): tin nhắn kiểu Zalo có che số điện thoại (G3-14), tin bị gắn cờ (G3-12),
 *      phòng học trực tuyến (G4-02/03), nhập điểm và nhận xét (G6-01), bảng lương tháng (G6-02), báo cáo (G6-03), gửi thông báo (G6-05).
 * [EN] Prototype for later phases (not built yet): Zalo-like chat with phone masking, flagged messages, online classroom,
 *      grade entry, monthly payroll, reports, broadcast notifications.
 */
import { useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  EyeOff,
  Flag,
  Hand,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Search,
  Send,
  ShieldAlert,
  Users,
  Video,
} from "lucide-react";
import { Btn } from "@/components/bits";
import { Avatar, Card, Chips, Field, Input, Notice, PageHead, Pill, Select, Shell } from "@/components/shell";

const CONVS = [
  { id: "g", name: "HSK3 · Tối 2-4-6", last: "Minh Anh: Dạ em nộp bài rồi ạ", when: "19:40", unread: 3, group: true },
  { id: "c", name: "Hộp thư Trung tâm", last: "Giáo vụ Lan: Cô xem giúp lịch bù…", when: "18:02", unread: 0, group: true },
  { id: "1", name: "Nguyễn Minh Anh", last: "Em cảm ơn cô ạ", when: "Hôm qua", unread: 0, group: false },
  { id: "2", name: "Phụ huynh bé Tuệ Nhi", last: "Dạ cô cho em hỏi…", when: "Hôm qua", unread: 2, group: false },
];

const MSGS: { me?: boolean; who?: string; text: string; t: string; masked?: boolean; file?: string }[] = [
  { who: "Trịnh Gia Bảo", text: "Cô ơi bài 19 có cần học thuộc đoạn hội thoại không ạ?", t: "19:31" },
  { me: true, text: "Có em nhé, thuộc đoạn 1 và 2. Cô gửi file từ mới ở dưới.", t: "19:33" },
  { me: true, text: "", file: "Từ mới bài 19.pdf · 1,2 MB", t: "19:33" },
  { who: "Lê Bảo An", text: "Bạn nào cần thì nhắn mình số ••• ••• •••• nhé", t: "19:36", masked: true },
  { who: "Nguyễn Minh Anh", text: "Dạ em nộp bài rồi ạ", t: "19:40" },
];

/** [VI] Tin nhắn (GV). [EN] Chat (teacher). */
export function TinNhan() {
  const [open, setOpen] = useState(true);
  return (
    <Shell role="teacher" active="chat" wide>
      <div className="grid h-[calc(100vh-44px-56px-40px-64px)] min-h-[520px] grid-cols-[minmax(0,1fr)] overflow-hidden rounded-xl border border-line bg-white lg:h-[calc(100vh-44px-56px-60px)] md:grid-cols-[300px_minmax(0,1fr)]">
        <aside className={`flex-col border-r border-line ${open ? "hidden md:flex" : "flex"}`}>
          <div className="border-b border-line p-3">
            <label className="flex h-10 items-center gap-2 rounded-lg bg-mist px-3 text-sm">
              <Search className="size-4 text-muted" aria-hidden />
              <input placeholder="Tìm cuộc trò chuyện" className="min-w-0 flex-1 bg-transparent outline-none" />
            </label>
          </div>
          <ul className="flex-1 overflow-y-auto">
            {CONVS.map((c, i) => (
              <li key={c.id}>
                <button type="button" onClick={() => setOpen(true)} className={`flex w-full cursor-pointer items-center gap-3 px-3 py-3 text-left hover:bg-mist ${i === 0 ? "bg-mist" : ""}`}>
                  {c.group ? (
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-red text-ink">
                      <Users className="size-5" aria-hidden />
                    </span>
                  ) : (
                    <Avatar name={c.name} />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className={`truncate text-sm ${c.unread ? "font-bold" : "font-semibold"}`}>{c.name}</span>
                      <span className="ml-auto shrink-0 text-xs text-muted">{c.when}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="truncate text-xs text-muted">{c.last}</span>
                      {c.unread ? <span className="num ml-auto rounded-full bg-red-ink px-1.5 text-[11px] font-bold text-white">{c.unread}</span> : null}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <section className={`min-h-0 flex-col ${open ? "flex" : "hidden md:flex"}`}>
          <header className="flex items-center gap-3 border-b border-line px-4 py-3">
            <button type="button" onClick={() => setOpen(false)} className="cursor-pointer text-sm font-semibold text-muted md:hidden">
              ‹
            </button>
            <span className="grid size-9 place-items-center rounded-full bg-red text-ink">
              <Users className="size-4.5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold">HSK3 · Tối 2-4-6</p>
              <p className="text-xs text-muted">16 thành viên · Minh Anh đang gõ…</p>
            </div>
          </header>
          <ol className="flex-1 space-y-3 overflow-y-auto bg-mist p-4">
            {MSGS.map((m, i) => (
              <li key={i} className={`flex ${m.me ? "justify-end" : ""}`}>
                <div className={`max-w-[80%] ${m.me ? "text-right" : ""}`}>
                  {m.who ? <p className="mb-0.5 text-xs font-semibold text-muted">{m.who}</p> : null}
                  <div className={`inline-block rounded-2xl px-3.5 py-2 text-left text-sm ${m.me ? "rounded-br-md bg-ink text-white" : "rounded-bl-md bg-white"}`}>
                    {m.file ? (
                      <span className="flex items-center gap-2 font-semibold">
                        <Download className="size-4" aria-hidden /> {m.file}
                      </span>
                    ) : (
                      m.text
                    )}
                  </div>
                  {m.masked ? (
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted">
                      <EyeOff className="size-3" aria-hidden /> Đã ẩn thông tin liên lạc
                    </p>
                  ) : null}
                  <p className="num mt-0.5 text-[11px] text-muted">{m.t}{m.me && i === 2 ? " · 14 người đã xem" : ""}</p>
                </div>
              </li>
            ))}
          </ol>
          <form className="flex items-center gap-2 border-t border-line p-3" onSubmit={(e) => e.preventDefault()}>
            <input placeholder="Nhắn tin cho lớp" className="h-11 min-w-0 flex-1 rounded-full bg-mist px-4 text-[15px] outline-none" />
            <button type="submit" aria-label="Gửi" className="grid size-11 cursor-pointer place-items-center rounded-full bg-red-ink text-white">
              <Send className="size-4.5" aria-hidden />
            </button>
          </form>
        </section>
      </div>
    </Shell>
  );
}

const FLAGS = [
  { id: "1", who: "Lê Bảo An (HV, 15 tuổi)", where: "Nhóm HSK3 · Tối 2-4-6", text: "Bạn nào cần thì nhắn mình số ••• ••• •••• nhé", why: "Số điện thoại viết bằng chữ", count: 3 },
  { id: "2", who: "Đinh Thế Vinh (HV)", where: "Chat 1-1 với GV Lý Minh Quân", text: "Thầy add zalo em nha: không chín một…", why: "Số tách qua 4 tin liên tiếp", count: 1 },
  { id: "3", who: "Vương Đức Long (HV)", where: "Nhóm Giao tiếp B1", text: "ig: ••••••••", why: "Tên tài khoản mạng xã hội", count: 1 },
];

/** [VI] Tin bị gắn cờ (Chủ TT). [EN] Flagged messages (owner). */
export function TinGanCo() {
  const [gone, setGone] = useState<string[]>([]);
  return (
    <Shell role="owner" active="chat" wide>
      <PageHead title="Tin bị gắn cờ" sub="Tin đã được che trước khi người nhận thấy. Đọc bản gốc sẽ được ghi lại." />
      <Notice tone="bad" icon={ShieldAlert}>
        <p className="font-semibold">Lê Bảo An vi phạm 3 lần trong 7 ngày.</p>
        <p>Theo quy định, nên tạm khóa chat 7 ngày và báo phụ huynh.</p>
      </Notice>
      <ul className="space-y-3">
        {FLAGS.filter((f) => !gone.includes(f.id)).map((f) => (
          <li key={f.id} className="rounded-xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-start gap-3">
              <Avatar name={f.who.split(" (")[0]} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{f.who}</p>
                <p className="text-xs text-muted">{f.where} · 19:36 hôm nay</p>
              </div>
              <Pill tone={f.count >= 3 ? "bad" : "warn"}>
                <Flag className="size-3" aria-hidden /> {f.count} lần / 7 ngày
              </Pill>
            </div>
            <p className="mt-3 rounded-lg bg-mist px-3 py-2 text-sm">{f.text}</p>
            <p className="mt-1.5 text-xs font-semibold text-red-deep">{f.why}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Btn size="sm" variant="ghost" icon={Lock} className="rounded-lg!">
                Xem bản gốc (ghi lại)
              </Btn>
              <Btn size="sm" variant="ghost" className="rounded-lg!" onClick={() => setGone([...gone, f.id])}>
                Bỏ cờ, che nhầm
              </Btn>
              {f.count >= 3 ? (
                <Btn size="sm" className="rounded-lg!" onClick={() => setGone([...gone, f.id])}>
                  Tạm khóa chat 7 ngày
                </Btn>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

const PEOPLE = ["Lưu Thanh Mai", "Nguyễn Minh Anh", "Trịnh Gia Bảo", "Phan Ngọc Ánh", "Lê Bảo An", "Hồ Thu Trang", "Kiều Mỹ Duyên", "Tạ Quốc Khánh", "Mạc Thanh Hà"];

/** [VI] Phòng học trực tuyến (GV). [EN] Online classroom (teacher). */
export function PhongHoc() {
  const [muted, setMuted] = useState<string[]>(["Phan Ngọc Ánh", "Kiều Mỹ Duyên"]);
  const [side, setSide] = useState(true);
  return (
    <div className="flex h-[calc(100vh-44px)] flex-col bg-[#111] text-white">
      <header className="flex items-center gap-3 px-4 py-3">
        <span className="size-2 animate-pulse rounded-full bg-red" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">HSK3 · Tối 2-4-6 · Bài 18</p>
        <span className="num text-sm text-white/60">38:12</span>
        <Pill tone="dark">15/16 trong phòng</Pill>
      </header>
      <div className="flex min-h-0 flex-1 gap-3 px-3 pb-3">
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-3">
          {PEOPLE.map((p, i) => (
            <div key={p} className={`relative grid min-h-24 place-items-center overflow-hidden rounded-xl ${i === 1 ? "ring-2 ring-orange" : ""} ${i % 3 === 0 ? "bg-[#2a2a2a]" : i % 3 === 1 ? "bg-[#333]" : "bg-[#262626]"}`}>
              <Avatar name={p} />
              <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[11px]">
                {muted.includes(p) ? <MicOff className="size-3 text-red" aria-hidden /> : <Mic className="size-3" aria-hidden />}
                {i === 0 ? "Bạn (GV)" : p.split(" ").at(-1)}
              </span>
              {i === 4 ? <Hand className="absolute top-1.5 right-1.5 size-4 text-orange" aria-label="Giơ tay" /> : null}
            </div>
          ))}
        </div>
        {side ? (
          <aside className="hidden w-72 shrink-0 flex-col rounded-xl bg-[#1c1c1c] md:flex">
            <p className="border-b border-white/10 px-4 py-3 text-sm font-semibold">Người trong phòng</p>
            <ul className="flex-1 overflow-y-auto">
              {PEOPLE.slice(1).map((p) => (
                <li key={p} className="flex items-center gap-2 px-4 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{p}</span>
                  <button
                    type="button"
                    aria-label={muted.includes(p) ? `Cho ${p} bật mic` : `Tắt mic ${p}`}
                    onClick={() => setMuted(muted.includes(p) ? muted.filter((x) => x !== p) : [...muted, p])}
                    className="grid size-8 cursor-pointer place-items-center rounded-lg hover:bg-white/10"
                  >
                    {muted.includes(p) ? <MicOff className="size-4 text-red" aria-hidden /> : <Mic className="size-4" aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
            <p className="border-t border-white/10 px-4 py-2 text-[11px] text-white/50">Chat trong phòng cũng được che số điện thoại.</p>
          </aside>
        ) : null}
      </div>
      <footer className="flex items-center justify-center gap-2 border-t border-white/10 px-3 py-3">
        {[
          [Mic, "Mic"],
          [Video, "Camera"],
          [MonitorUp, "Chia sẻ màn hình"],
          [MicOff, "Tắt mic cả lớp"],
        ].map(([Icon, l]) => {
          const I = Icon as typeof Mic;
          return (
            <button key={l as string} type="button" aria-label={l as string} title={l as string} className="grid size-12 cursor-pointer place-items-center rounded-full bg-white/10 hover:bg-white/20">
              <I className="size-5" aria-hidden />
            </button>
          );
        })}
        <button type="button" aria-label="Người trong phòng" onClick={() => setSide(!side)} className="hidden size-12 cursor-pointer place-items-center rounded-full bg-white/10 hover:bg-white/20 md:grid">
          <MessageSquare className="size-5" aria-hidden />
        </button>
        <button type="button" className="ml-2 flex h-12 cursor-pointer items-center gap-2 rounded-full bg-red-ink px-5 font-semibold">
          <PhoneOff className="size-5" aria-hidden /> Kết thúc
        </button>
      </footer>
    </div>
  );
}

const SCORES: [string, number, number, number, string][] = [
  ["Nguyễn Minh Anh", 92, 88, 85, "Phát âm tốt, cần luyện thêm chữ viết."],
  ["Trịnh Gia Bảo", 74, 70, 61, ""],
  ["Phan Ngọc Ánh", 85, 90, 80, "Tiến bộ rõ phần đọc hiểu."],
  ["Lê Bảo An", 58, 62, 55, ""],
  ["Hồ Thu Trang", 80, 76, 79, ""],
];

/** [VI] Nhập điểm và nhận xét (GV). [EN] Grade entry and comments (teacher). */
export function NhapDiem() {
  return (
    <Shell role="teacher" active="classes" wide>
      <PageHead back="HSK3 · Tối 2-4-6" title="Kiểm tra giữa khóa" sub="Thi thử HSK3 · 13/12/2026 · thang 100 mỗi phần · hạn nhập 21/12" />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="px-4 py-2 font-medium">Học viên</th>
                <th className="w-20 px-2 py-2 text-center font-medium">Nghe</th>
                <th className="w-20 px-2 py-2 text-center font-medium">Đọc</th>
                <th className="w-20 px-2 py-2 text-center font-medium">Viết</th>
                <th className="w-20 px-2 py-2 text-center font-medium">Tổng</th>
                <th className="px-4 py-2 font-medium">Nhận xét (HV và phụ huynh thấy)</th>
              </tr>
            </thead>
            <tbody>
              {SCORES.map(([n, a, b, c, note]) => {
                const total = a + b + c;
                return (
                  <tr key={n} className="border-t border-line">
                    <td className="px-4 py-2 font-semibold">{n}</td>
                    {[a, b, c].map((v, i) => (
                      <td key={i} className="px-2 py-2">
                        <input aria-label={`${n} phần ${i + 1}`} defaultValue={v} inputMode="numeric" className="num h-10 w-full rounded-lg border border-line text-center outline-none focus:border-ink/50" />
                      </td>
                    ))}
                    <td className={`num px-2 py-2 text-center font-black ${total < 180 ? "text-red-deep" : ""}`}>{total}</td>
                    <td className="px-4 py-2">
                      <input aria-label={`Nhận xét ${n}`} defaultValue={note} placeholder="Thêm nhận xét" className="h-10 w-full rounded-lg border border-line px-3 outline-none focus:border-ink/50" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line px-4 py-2.5 text-xs text-muted">Đạt HSK3: tổng từ 180/300. Tổng dưới mức đạt hiện màu đỏ.</p>
      </Card>
      <div className="flex justify-end gap-2">
        <Btn variant="ghost" className="rounded-lg!">
          Lưu nháp
        </Btn>
        <Btn icon={Check} className="rounded-lg!">
          Công bố điểm
        </Btn>
      </div>
    </Shell>
  );
}

const PAY: [string, string, number, number, string, string][] = [
  ["Lưu Thanh Mai", "Toàn thời gian", 52, 0, "Lương tháng", "12.000.000"],
  ["Trần Văn Nam", "Bán thời gian", 34, 2, "280.000 đ/buổi", "9.520.000"],
  ["Hà Phương Thảo", "Toàn thời gian", 48, 0, "Lương tháng", "12.000.000"],
  ["Lý Minh Quân", "Cộng tác viên", 18, 1, "250.000 đ/buổi", "4.500.000"],
];

/** [VI] Bảng lương tháng (Chủ TT). [EN] Monthly payroll (owner). */
export function BangLuong() {
  const [locked, setLocked] = useState(false);
  return (
    <Shell role="owner" active="teachers" wide>
      <PageHead
        title="Bảng lương tháng 12/2026"
        sub="Chỉ tính buổi Giáo vụ đã xác nhận"
        actions={
          <Btn variant="ghost" icon={Download} className="rounded-lg!">
            Xuất Excel
          </Btn>
        }
      />
      <Notice tone="warn" icon={AlertTriangle}>
        3 buổi chưa xác nhận nên chưa vào lương. Nhắc Giáo vụ xác nhận trước khi chốt.
      </Notice>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="px-4 py-2 font-medium">Giáo viên</th>
                <th className="px-2 py-2 text-right font-medium">Buổi đã xác nhận</th>
                <th className="px-2 py-2 text-right font-medium">Chưa xác nhận</th>
                <th className="px-2 py-2 font-medium">Cách tính</th>
                <th className="px-4 py-2 text-right font-medium">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {PAY.map(([n, t, ok, wait, rule, sum]) => (
                <tr key={n} className="border-t border-line">
                  <td className="px-4 py-2.5">
                    <p className="font-semibold">{n}</p>
                    <p className="text-xs text-muted">{t}</p>
                  </td>
                  <td className="num px-2 py-2.5 text-right">{ok}</td>
                  <td className="num px-2 py-2.5 text-right">{wait ? <Pill tone="warn">{wait}</Pill> : <span className="text-muted">0</span>}</td>
                  <td className="px-2 py-2.5 text-muted">{rule}</td>
                  <td className="num px-4 py-2.5 text-right font-black">{sum} đ</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-ink">
                <td className="px-4 py-3 font-semibold" colSpan={4}>
                  Tổng
                </td>
                <td className="num px-4 py-3 text-right font-heading text-xl font-black">38.020.000 đ</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
      <div className="flex justify-end">
        {locked ? (
          <Pill tone="ok">
            <Lock className="size-3" aria-hidden /> Đã chốt 19/12 · GV xem được phiếu lương
          </Pill>
        ) : (
          <Btn icon={Lock} className="rounded-lg!" onClick={() => setLocked(true)}>
            Chốt bảng lương
          </Btn>
        )}
      </div>
    </Shell>
  );
}

const REV = [182, 196, 171, 205, 214, 188, 176, 230, 262, 241, 228, 254];

/** [VI] Báo cáo (Chủ TT). [EN] Reports (owner). */
export function BaoCao() {
  const [range, setRange] = useState("12m");
  const max = Math.max(...REV);
  return (
    <Shell role="owner" active="reports" wide>
      <PageHead
        title="Báo cáo"
        sub="Doanh thu chỉ Chủ trung tâm xem được"
        actions={
          <Btn variant="ghost" icon={Download} className="rounded-lg!">
            Xuất Excel
          </Btn>
        }
      />
      <Chips
        label="Khoảng thời gian"
        value={range}
        onChange={setRange}
        items={[
          { key: "m", label: "Tháng này" },
          { key: "q", label: "Quý này" },
          { key: "12m", label: "12 tháng" },
        ]}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Doanh thu", "2,55 tỷ", "+14% so với năm trước"],
          ["Học viên mới", "214", "+31"],
          ["Tỷ lệ chuyên cần", "92%", "−1 điểm"],
          ["Tỷ lệ học tiếp khóa sau", "68%", "+6 điểm"],
        ].map(([l, v, s]) => (
          <div key={l} className="rounded-xl border border-line bg-white p-4">
            <p className="text-sm text-muted">{l}</p>
            <p className="num mt-1 font-heading text-[28px] leading-none font-black">{v}</p>
            <p className={`mt-1.5 text-xs ${s.startsWith("−") ? "text-red-deep" : "text-ok"}`}>{s}</p>
          </div>
        ))}
      </div>
      <Card title="Doanh thu theo tháng (triệu đồng)">
        <div className="flex h-56 items-end gap-1.5 px-4 pt-6 pb-2 sm:gap-3">
          {REV.map((v, i) => (
            <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <span className="num hidden text-[11px] text-muted sm:block">{v}</span>
              <div className={`w-full rounded-t-md ${i === REV.length - 1 ? "scarf" : "bg-ink"}`} style={{ height: `${(v / max) * 160}px` }} />
              <span className="num text-[11px] text-muted">T{i + 1}</span>
            </div>
          ))}
        </div>
      </Card>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        <Card title="Doanh thu theo khóa">
          <ul className="space-y-3 p-4 text-sm">
            {[
              ["HSK3", 34],
              ["HSK4", 22],
              ["Thiếu nhi", 19],
              ["HSK1–2", 15],
              ["Giao tiếp", 10],
            ].map(([k, p]) => (
              <li key={k as string}>
                <div className="mb-1 flex justify-between">
                  <span className="font-semibold">{k}</span>
                  <span className="num text-muted">{p}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-mist">
                  <div className="h-full rounded-full bg-red" style={{ width: `${p}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Lần xuất gần đây">
          <ul className="divide-y divide-line text-sm">
            {[
              ["Doanh thu 11/2026.xlsx", "Phạm Thu Hoa · 01/12"],
              ["Học viên mới Q4.xlsx", "Phạm Thu Hoa · 15/11"],
            ].map(([f, s]) => (
              <li key={f} className="flex items-center gap-3 px-4 py-3">
                <span className="flex-1 font-semibold">{f}</span>
                <span className="text-xs text-muted">{s}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-line px-4 py-2.5 text-xs text-muted">Mỗi lần xuất đều được ghi lại.</p>
        </Card>
      </div>
    </Shell>
  );
}

/** [VI] Gửi thông báo (Giáo vụ). [EN] Send a notification (staff). */
export function GuiThongBao() {
  const [to, setTo] = useState("class");
  const [title, setTitle] = useState("Lịch nghỉ Tết Nguyên đán 2027");
  const [body, setBody] = useState("Trung tâm nghỉ từ 05/02 đến hết 11/02/2027. Các buổi bị nghỉ được nối thêm vào cuối khóa, lịch mới đã có trong app.");
  return (
    <Shell role="staff" active="home" wide>
      <PageHead title="Gửi thông báo" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card pad>
          <div className="space-y-4">
            <div>
              <p className="mb-1 text-sm font-semibold">
                Gửi tới<span className="text-red-ink"> *</span>
              </p>
              <Chips
                label="Gửi tới"
                value={to}
                onChange={setTo}
                items={[
                  { key: "all", label: "Toàn trung tâm" },
                  { key: "class", label: "Một số lớp" },
                  { key: "one", label: "Từng người" },
                ]}
              />
            </div>
            {to === "class" ? (
              <Field label="Lớp" hint="168 học viên và 112 phụ huynh sẽ nhận.">
                <Select defaultValue="all">
                  <option value="all">Tất cả lớp đang học (14 lớp)</option>
                  <option>HSK3 · Tối 2-4-6</option>
                </Select>
              </Field>
            ) : null}
            <Field label="Tiêu đề" required>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
            </Field>
            <Field label="Nội dung" required hint={`${body.length}/500`}>
              <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={500} className="w-full rounded-lg border border-line p-3 text-[15px] outline-none focus:border-ink/50" />
            </Field>
            <fieldset>
              <legend className="mb-1 text-sm font-semibold">Kênh</legend>
              <div className="flex flex-wrap gap-4 text-sm">
                {["Trong app", "Thông báo đẩy", "Zalo OA"].map((c, i) => (
                  <label key={c} className="flex items-center gap-2">
                    <input type="checkbox" defaultChecked={i < 2} className="size-4 accent-[#222]" /> {c}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap justify-end gap-2">
              <Btn variant="ghost" className="rounded-lg!">
                Hẹn giờ gửi
              </Btn>
              <Btn icon={Send} className="rounded-lg!">
                Gửi ngay
              </Btn>
            </div>
          </div>
        </Card>
        <div>
          <p className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">Xem trước trên điện thoại</p>
          <div className="rounded-[28px] bg-ink p-3">
            <div className="rounded-[20px] bg-mist p-3">
              <div className="rounded-xl bg-white p-3 shadow-sm">
                <p className="text-[11px] font-semibold text-muted">HIMI CHINESE · bây giờ</p>
                <p className="mt-1 text-sm font-bold">{title || "Tiêu đề"}</p>
                <p className="mt-0.5 line-clamp-4 text-xs">{body || "Nội dung"}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}
