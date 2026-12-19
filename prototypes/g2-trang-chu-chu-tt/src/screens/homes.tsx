"use client";
/**
 * [VI] Trang chủ Giáo vụ, Giáo viên, Học viên theo bảng 2A.2 của kế hoạch, cùng phong cách bản 2 với trang chủ Chủ TT:
 *      Giáo vụ: dải chỉ số + buổi chờ xác nhận, giao dịch chưa khớp, công nợ quá hạn, lịch hẹn.
 *      Giáo viên: buổi dạy hôm nay có "Vào lớp"/"Điểm danh". Học viên: buổi học tới, nhắc học phí "Đóng học phí", chuyên cần, tài liệu.
 * [EN] Staff, teacher and student home pages following plan table 2A.2, in the same version-2 style as the owner home.
 */
import { ArrowRight, BookOpen, CalendarClock, Check, ClipboardCheck, Clock, FileText, Landmark, MapPin, Phone, Video, Wallet } from "lucide-react";
import { Btn, Mascot } from "@/components/bits";
import { Card, PageHead, Pill, Shell } from "@/components/shell";

function Kpi({ label, value, sub, alert }: { label: string; value: string; sub: string; alert?: boolean }) {
  return (
    <div className={`rounded-xl border bg-white p-4 ${alert ? "border-red-ink" : "border-line"}`}>
      <p className="text-sm text-muted">{label}</p>
      <p className={`num mt-1 font-heading text-[28px] leading-none font-black ${alert ? "text-red-deep" : ""}`}>{value}</p>
      <p className="mt-1.5 text-xs text-muted">{sub}</p>
    </div>
  );
}

/** [VI] Trang chủ Giáo vụ. [EN] Staff home. */
export function TrangChuGiaoVu() {
  return (
    <Shell role="staff" active="home" wide>
      <PageHead eyebrow="Thứ Bảy, 19/12/2026" title="Chào chị Lan" sub="Hôm nay có 14 buổi học, 3 việc cần làm trước 12:00." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Buổi chờ xác nhận" value="5" sub="GV đã dạy, chưa chốt điểm danh" alert />
        <Kpi label="Giao dịch chưa khớp" value="3" sub="Chuyển khoản không rõ nội dung" alert />
        <Kpi label="Công nợ quá hạn" value="18,4 tr" sub="11 học viên" />
        <Kpi label="Lịch hẹn hôm nay" value="4" sub="2 tư vấn, 2 test đầu vào" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card title="Buổi chờ xác nhận" right={<a href="#" className="text-sm font-semibold text-red-ink hover:underline">Xem tất cả</a>}>
            <ul className="divide-y divide-line">
              {[
                ["HSK3 · Tối 2-4-6", "Thứ Sáu 18/12, 18:00", "Lưu Thanh Mai", "14/15 có mặt"],
                ["Thiếu nhi A2", "Thứ Sáu 18/12, 17:30", "Hà Phương Thảo", "9/10 có mặt"],
                ["Giao tiếp B1", "Thứ Năm 17/12, 19:30", "Trần Văn Nam", "Chưa điểm danh"],
              ].map(([c, t, gv, a]) => (
                <li key={c} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{c}</span>
                    <span className="block text-xs text-muted">
                      {t} · GV {gv}
                    </span>
                  </span>
                  <Pill tone={a === "Chưa điểm danh" ? "bad" : "muted"}>{a}</Pill>
                  <Btn size="sm" variant={a === "Chưa điểm danh" ? "ghost" : "dark"} icon={a === "Chưa điểm danh" ? Phone : Check} className="rounded-lg!">
                    {a === "Chưa điểm danh" ? "Nhắc GV" : "Xác nhận"}
                  </Btn>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Giao dịch chưa khớp" right={<Pill tone="bad">3</Pill>}>
            <ul className="divide-y divide-line">
              {[
                ["2.400.000 đ", "NGUYEN THI HUONG CK HOC PHI", "10:12 hôm nay", "Gợi ý: Lê Bảo An (HV0169)"],
                ["1.800.000 đ", "CHUYEN TIEN", "09:47 hôm nay", "Không có gợi ý"],
                ["3.600.000 đ", "HP THANG 12 MINH ANH", "Hôm qua 20:31", "Gợi ý: Nguyễn Minh Anh (HV0087)"],
              ].map(([m, n, t, g]) => (
                <li key={n} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-mist">
                    <Landmark className="size-4.5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="num block text-sm font-black">{m}</span>
                    <span className="block truncate font-mono text-xs text-muted">{n}</span>
                    <span className={`block text-xs ${g.startsWith("Gợi ý") ? "text-ink" : "text-muted"}`}>
                      {t} · {g}
                    </span>
                  </span>
                  <Btn size="sm" variant="ghost" className="rounded-lg!">
                    Khớp
                  </Btn>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Lịch hẹn hôm nay">
            <ol className="divide-y divide-line">
              {[
                ["09:30", "Tư vấn", "Chị Phạm Thu (mẹ bé Gia Hân, 9 tuổi)"],
                ["11:00", "Test đầu vào", "Đinh Thế Vinh · mục tiêu HSK4"],
                ["14:00", "Tư vấn", "Anh Hoàng Long · lớp giao tiếp đi làm"],
                ["16:30", "Test đầu vào", "Mai Phương · HSK2"],
              ].map(([h, k, who]) => (
                <li key={h} className="flex items-start gap-3 px-4 py-3">
                  <span className="num w-12 shrink-0 pt-0.5 text-sm font-black">{h}</span>
                  <span className="min-w-0">
                    <Pill tone={k === "Tư vấn" ? "warn" : "dark"}>{k}</Pill>
                    <span className="mt-1 block text-sm">{who}</span>
                  </span>
                </li>
              ))}
            </ol>
          </Card>
          <Card title="Công nợ quá hạn" right={<a href="#" className="text-sm font-semibold text-red-ink hover:underline">Gọi nhắc</a>}>
            <ul className="divide-y divide-line text-sm">
              {[
                ["Đỗ Quang Huy", "4.200.000 đ", "38 ngày"],
                ["Trịnh Gia Bảo", "2.400.000 đ", "21 ngày"],
                ["Phan Ngọc Ánh", "1.900.000 đ", "9 ngày"],
              ].map(([n, m, d]) => (
                <li key={n} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="flex-1 font-semibold">{n}</span>
                  <span className="num">{m}</span>
                  <Pill tone={parseInt(d) > 30 ? "bad" : "warn"}>{d}</Pill>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </Shell>
  );
}

const SESSIONS = [
  { time: "17:30 – 19:00", cls: "Thiếu nhi A2", room: "Phòng 2", n: 10, state: "done" as const, lesson: "Bài 12: 我的家" },
  { time: "19:15 – 20:45", cls: "HSK3 · Tối 2-4-6", room: "Phòng 1", n: 15, state: "now" as const, lesson: "Bài 18: 我们去旅游吧" },
  { time: "21:00 – 22:00", cls: "1 kèm 1 · Đinh Thế Vinh", room: "Trực tuyến", n: 1, state: "next" as const, lesson: "Luyện nói HSK4" },
];

/** [VI] Trang chủ Giáo viên ("Hôm nay"). [EN] Teacher home ("Today"). */
export function TrangChuGiaoVien() {
  return (
    <Shell role="teacher" active="home">
      <PageHead eyebrow="Thứ Bảy, 19/12/2026" title="Hôm nay của cô Mai" sub="3 buổi dạy · 1 buổi chưa điểm danh" />
      <section className="scarf relative overflow-hidden rounded-xl p-5 text-ink">
        <p className="text-sm font-semibold">Đang diễn ra · 19:15 – 20:45</p>
        <h2 className="mt-1 font-heading text-2xl font-black">HSK3 · Tối 2-4-6</h2>
        <p className="mt-0.5 text-sm font-medium">Phòng 1 · 15 học viên · Bài 18: 我们去旅游吧</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Btn variant="dark" icon={ClipboardCheck} className="rounded-lg!">
            Điểm danh
          </Btn>
          <Btn variant="ghost" icon={BookOpen} className="rounded-lg! border-transparent!">
            Giáo án bài 18
          </Btn>
        </div>
        <Mascot size={96} className="pointer-events-none absolute -right-2 -bottom-3 hidden sm:block" />
      </section>
      <Card title="Buổi dạy hôm nay">
        <ol className="divide-y divide-line">
          {SESSIONS.map((s) => (
            <li key={s.cls} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
              <span className={`num w-28 shrink-0 text-sm font-black ${s.state === "done" ? "text-muted" : ""}`}>{s.time}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{s.cls}</span>
                <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  <span className="inline-flex items-center gap-1">
                    {s.room === "Trực tuyến" ? <Video className="size-3" aria-hidden /> : <MapPin className="size-3" aria-hidden />} {s.room}
                  </span>
                  · {s.n} HV · {s.lesson}
                </span>
              </span>
              {s.state === "done" ? (
                <Pill tone="ok">
                  <Check className="size-3" aria-hidden /> Đã điểm danh
                </Pill>
              ) : s.state === "now" ? (
                <Btn size="sm" icon={ClipboardCheck} className="rounded-lg!">
                  Điểm danh
                </Btn>
              ) : (
                <Btn size="sm" variant="dark" icon={Video} className="rounded-lg!">
                  Vào lớp
                </Btn>
              )}
            </li>
          ))}
        </ol>
      </Card>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        <Card title="Cần làm">
          <ul className="divide-y divide-line text-sm">
            {[
              ["Nhập điểm kiểm tra giữa khóa · HSK3", "Hạn 21/12"],
              ["Trả lời 2 tin nhắn phụ huynh · Thiếu nhi A2", "Từ hôm qua"],
            ].map(([t, d]) => (
              <li key={t} className="flex items-center gap-3 px-4 py-3">
                <span className="flex-1">{t}</span>
                <Pill tone="warn">{d}</Pill>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Tuần này">
          <dl className="grid grid-cols-3 divide-x divide-line text-center">
            {[
              ["11", "buổi đã dạy"],
              ["4", "buổi còn lại"],
              ["95%", "HV có mặt"],
            ].map(([v, l]) => (
              <div key={l} className="px-2 py-4">
                <dd className="num font-heading text-2xl font-black">{v}</dd>
                <dt className="text-xs text-muted">{l}</dt>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </Shell>
  );
}

/** [VI] Trang chủ Học viên. [EN] Student home. */
export function TrangChuHocVien() {
  return (
    <Shell role="student" active="home">
      <PageHead eyebrow="Thứ Bảy, 19/12/2026" title="Chào Minh Anh" sub={<span lang="zh">加油！</span>} />
      <Card pad className="relative overflow-hidden">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-muted">
          <CalendarClock className="size-4" aria-hidden /> Buổi học tới
        </p>
        <h2 className="mt-1 font-heading text-2xl font-black">Thứ Hai 21/12 · 19:15</h2>
        <p className="mt-0.5 text-sm">HSK3 · Tối 2-4-6 · Phòng 1 · cô Lưu Thanh Mai</p>
        <p className="mt-2 text-sm text-muted">
          Chuẩn bị: <span lang="zh">第十九课</span> (bài 19), học thuộc 20 từ mới.
        </p>
        <Mascot size={84} className="pointer-events-none absolute -right-1 -bottom-2 hidden sm:block" />
      </Card>
      <section className="flex flex-wrap items-center gap-4 rounded-xl border border-orange bg-orange-soft p-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-white">
          <Wallet className="size-5 text-orange-ink" aria-hidden />
        </span>
        <div className="min-w-48 flex-1">
          <p className="font-semibold">Học phí tháng 1/2027: 2.400.000 đ</p>
          <p className="text-sm">Hạn đóng 05/01/2027 · còn 17 ngày</p>
        </div>
        <Btn icon={ArrowRight} className="w-full rounded-lg! sm:w-auto">
          Đóng học phí
        </Btn>
      </section>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        <Card title="Chuyên cần" right={<Pill tone="ok">Tốt</Pill>}>
          <div className="p-4">
            <p className="num font-heading text-4xl font-black">
              96<span className="text-xl">%</span>
            </p>
            <p className="text-sm text-muted">23/24 buổi · vắng 1 buổi có phép</p>
            <div className="mt-3 flex flex-wrap gap-1" aria-label="12 buổi gần nhất">
              {Array.from({ length: 12 }, (_, i) => (
                <span key={i} className={`h-6 flex-1 rounded ${i === 7 ? "bg-orange" : "bg-ok"}`} title={i === 7 ? "Vắng có phép" : "Có mặt"} />
              ))}
            </div>
          </div>
        </Card>
        <Card title="Tài liệu mới">
          <ul className="divide-y divide-line text-sm">
            {[
              ["Từ mới bài 19 (PDF)", "cô Mai · hôm qua"],
              ["Nghe bài 18 (MP3)", "cô Mai · 16/12"],
              ["Đề luyện HSK3 số 4", "Giáo vụ · 12/12"],
            ].map(([t, s]) => (
              <li key={t}>
                <a href="#" className="flex items-center gap-3 px-4 py-3 hover:bg-mist">
                  <FileText className="size-4.5 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{t}</span>
                    <span className="flex items-center gap-1 text-xs text-muted">
                      <Clock className="size-3" aria-hidden /> {s}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </Shell>
  );
}
