"use client";
/**
 * [VI] Phiên bản 2 "Bảng điều hành": thanh bên đen mascot #222, nền xám nhạt, dày số liệu. Dải 4 chỉ số có đường xu hướng,
 *      bảng chờ duyệt (bấm dòng để mở chi tiết, duyệt ngay trên dòng), biểu đồ vùng doanh thu, bảng lớp, công nợ quá hạn.
 * [EN] Version 2 "Control room": #222 mascot-black sidebar, light grey canvas, information-dense. KPI strip with sparklines,
 *      approval table (click a row for details, approve inline), revenue area chart, class table, overdue debts.
 */
import { Fragment, useState } from "react";
import { AlertTriangle, Bell, Check, ChevronDown, Flag, Lock, MoreHorizontal, Search, UserRoundCheck, X } from "lucide-react";
import { Btn, HealthDot, KindBadge, LogoOnDark, Mascot, NAV_ICON, Sparkline } from "@/components/bits";
import { useProto } from "@/components/proto";
import { classes, flagged, kpis, me, nav, otherWork, revenueMonths, system, today, trieu, vnd } from "@/lib/data";

function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-ink px-3 py-5 text-white lg:flex">
      <div className="px-2">
        <LogoOnDark />
      </div>
      <p className="mt-7 px-3 text-[11px] font-semibold tracking-wider text-white/40 uppercase">Quản lý</p>
      <nav className="mt-2 flex flex-col gap-0.5" aria-label="Menu chính">
        {nav.map((n) => {
          const Icon = NAV_ICON[n.key];
          const active = n.key === "home";
          return (
            <a
              key={n.key}
              href="#"
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                active ? "bg-white/10 text-white" : "text-white/65 hover:bg-white/5 hover:text-white"
              }`}
            >
              {active ? <span className="scarf absolute top-2 bottom-2 left-0 w-1 rounded-full" aria-hidden /> : null}
              <Icon className="size-4.5" aria-hidden />
              {n.label}
              {n.key === "chat" ? <span className="ml-auto rounded bg-red px-1.5 text-[11px] font-bold text-ink">2</span> : null}
            </a>
          );
        })}
      </nav>
      <div className="mt-auto rounded-xl bg-white/5 p-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-full bg-red font-heading text-sm font-black text-ink">{me.initials}</span>
          <div className="min-w-0 text-sm">
            <p className="truncate font-semibold">{me.name}</p>
            <p className="text-xs text-white/50">Chủ trung tâm · Cơ sở 1</p>
          </div>
        </div>
      </div>
    </aside>
  );
}

function Header() {
  const [range, setRange] = useState("Tháng này");
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white">
      <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-2 lg:hidden">
          <Mascot size={36} className="size-9!" />
          <span className="font-heading font-black">
            <span className="text-red-ink">Himi</span> Chinese
          </span>
        </div>
        <button type="button" aria-label="Tìm kiếm" className="ml-auto flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted hover:bg-mist lg:ml-0 lg:w-80">
          <Search className="size-4" aria-hidden />
          <span className="hidden sm:inline">Tìm nhanh</span>
          <kbd className="ml-auto hidden rounded border border-line px-1 text-[11px] sm:inline">Ctrl K</kbd>
        </button>
        <div className="ml-auto hidden items-center rounded-lg bg-mist p-1 text-sm md:flex" role="group" aria-label="Khoảng thời gian">
          {["Hôm nay", "Tháng này", "Quý này"].map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`min-h-8 cursor-pointer rounded-md px-3 font-medium ${range === r ? "bg-white shadow-sm" : "text-muted hover:text-ink"}`}
            >
              {r}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Thông báo" className="relative grid size-10 cursor-pointer place-items-center rounded-lg hover:bg-mist">
          <Bell className="size-5" aria-hidden />
          <span className="absolute top-1.5 right-1.5 grid size-4 place-items-center rounded-full bg-red-ink text-[10px] font-bold text-white">4</span>
        </button>
      </div>
    </header>
  );
}

function KpiStrip() {
  const cells = [
    { label: "Doanh thu tháng 12", value: trieu(kpis.revenue), note: "▲ 12% so với T11", noteTone: "text-ok", trend: kpis.revenueTrend, stroke: "var(--red)" },
    { label: "Công nợ", value: trieu(kpis.debt), note: `${kpis.debtStudents} HV · ${kpis.debtOverdue} quá hạn`, noteTone: "text-orange-ink", trend: [31, 28, 30, 26, 27, 24.75], stroke: "var(--orange)" },
    { label: "HV đang học", value: String(kpis.activeStudents), note: "▲ 7 HV mới", noteTone: "text-ok", trend: kpis.studentsTrend, stroke: "var(--black)" },
    { label: "Chuyên cần TB", value: `${kpis.attendance}%`, note: "Mục tiêu 90%", noteTone: "text-muted", trend: kpis.attendanceTrend, stroke: "var(--ok)" },
  ];
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-white lg:grid-cols-4">
      {cells.map((c, i) => (
        <div key={c.label} className={`p-4 ${i % 2 ? "border-l" : ""} ${i > 1 ? "border-t lg:border-t-0" : ""} ${i === 2 ? "lg:border-l" : ""} border-line`}>
          <p className="text-xs font-medium text-muted">{c.label}</p>
          <div className="mt-1 flex items-end justify-between gap-2">
            <p className="num font-heading text-2xl font-black">{c.value}</p>
            <Sparkline values={c.trend} stroke={c.stroke} className="hidden h-8 w-20 sm:block" />
          </div>
          <p className={`mt-0.5 text-xs font-semibold ${c.noteTone}`}>{c.note}</p>
        </div>
      ))}
    </div>
  );
}

function Card({ title, right, children, className = "" }: { title: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-white ${className}`}>
      <div className="flex min-h-12 items-center gap-2 border-b border-line px-4">
        <h2 className="font-heading text-[15px] font-extrabold">{title}</h2>
        {right ? <div className="ml-auto">{right}</div> : null}
      </div>
      {children}
    </section>
  );
}

function ApprovalTable() {
  const { approvals, decide } = useProto();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card
      title="Chờ duyệt"
      right={<span className="rounded-md bg-red-ink px-2 py-0.5 text-xs font-bold text-white">{approvals.length}</span>}
    >
      {approvals.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted">Không còn yêu cầu nào. Giáo vụ đề xuất thêm thì sẽ hiện ở đây.</p>
      ) : (
        <>
          {/* [VI] Bảng trên máy tính. [EN] Table on desktop. */}
          <table className="hidden w-full text-sm md:table">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="px-4 py-2.5 font-medium">Yêu cầu</th>
                <th className="px-2 py-2.5 text-right font-medium">Số tiền</th>
                <th className="hidden px-2 py-2.5 font-medium 2xl:table-cell">Đề xuất</th>
                <th className="px-4 py-2.5 text-right font-medium">Quyết định</th>
              </tr>
            </thead>
            <tbody>
              {approvals.map((a) => (
                <Fragment key={a.id}>
                  <tr className="border-t border-line align-middle hover:bg-mist/60">
                    <td className="px-4 py-2.5">
                      <button type="button" onClick={() => setOpen(open === a.id ? null : a.id)} aria-expanded={open === a.id} className="flex cursor-pointer items-center gap-2 text-left">
                        <span className="min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="font-semibold whitespace-nowrap">{a.who}</span>
                            <KindBadge kind={a.kind} />
                          </span>
                          <span className="text-xs text-muted">
                            {a.code} · {a.cls}
                          </span>
                        </span>
                        <ChevronDown className={`size-4 text-muted transition-transform ${open === a.id ? "rotate-180" : ""}`} aria-hidden />
                      </button>
                    </td>
                    <td className="num px-2 py-2.5 text-right font-heading text-base font-black whitespace-nowrap">{vnd(a.amount)}</td>
                    <td className="hidden px-2 py-2.5 text-xs text-muted 2xl:table-cell">
                      {a.by.replace("Giáo vụ ", "")}
                      <br />
                      {a.when}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1.5">
                        <button type="button" aria-label={`Từ chối yêu cầu của ${a.who}`} onClick={() => decide(a.id, false)} className="grid size-10 cursor-pointer place-items-center rounded-lg border border-line hover:bg-mist">
                          <X className="size-4" aria-hidden />
                        </button>
                        <Btn size="sm" icon={Check} className="rounded-lg!" onClick={() => decide(a.id, true)}>
                          Duyệt
                        </Btn>
                      </div>
                    </td>
                  </tr>
                  {open === a.id ? (
                    <tr className="bg-mist/60">
                      <td colSpan={5} className="px-4 pt-1 pb-3">
                        <p className="mb-1 text-xs text-muted">{a.by} · {a.when}</p>
                        <p className="text-sm">{a.detail}</p>
                        <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs">
                          {a.facts.map((f) => (
                            <div key={f.k}>
                              <dt className="inline text-muted">{f.k}: </dt>
                              <dd className="inline font-semibold">{f.v}</dd>
                            </div>
                          ))}
                        </dl>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
          {/* [VI] Thẻ trên điện thoại. [EN] Cards on mobile. */}
          <ul className="divide-y divide-line md:hidden">
            {approvals.map((a) => (
              <li key={a.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <KindBadge kind={a.kind} />
                    <p className="mt-1.5 font-semibold">{a.who}</p>
                    <p className="text-xs text-muted">{a.cls}</p>
                  </div>
                  <p className="num font-heading text-lg font-black">{vnd(a.amount)}</p>
                </div>
                <p className="mt-2 text-sm text-muted">{a.detail}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Btn variant="ghost" size="sm" icon={X} className="rounded-lg!" onClick={() => decide(a.id, false)}>
                    Từ chối
                  </Btn>
                  <Btn size="sm" icon={Check} className="rounded-lg!" onClick={() => decide(a.id, true)}>
                    Duyệt
                  </Btn>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function RevenueArea() {
  const max = 200;
  const pts = revenueMonths.map((m, i) => [(i / (revenueMonths.length - 1)) * 100, 100 - (m.v / max) * 100]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join(" ");
  return (
    <Card title="Doanh thu 6 tháng" right={<span className="text-xs text-muted">triệu đồng</span>}>
      <div className="p-4">
        <div className="relative h-44">
          {[0, 50, 100, 150, 200].map((g) => (
            <div key={g} className="absolute inset-x-0 flex items-center gap-2" style={{ bottom: `${(g / max) * 100}%` }}>
              <span className="num w-7 text-right text-[10px] text-muted">{g}</span>
              <span className="h-px flex-1 bg-line" />
            </div>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-y-0 right-0 left-9 h-full w-[calc(100%-36px)]" aria-hidden>
            <defs>
              <linearGradient id="v2fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#FF4C3B" stopOpacity="0.28" />
                <stop offset="1" stopColor="#FF8E2D" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d={`${line} L100,100 L0,100 Z`} fill="url(#v2fill)" />
            <path d={line} fill="none" stroke="#FF4C3B" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
        </div>
        <div className="mt-2 ml-9 flex justify-between text-xs text-muted">
          {revenueMonths.map((m) => (
            <span key={m.m} className={m.m === "T12" ? "font-bold text-red-ink" : ""}>
              {m.m} · <span className="num">{m.v}</span>
            </span>
          ))}
        </div>
      </div>
    </Card>
  );
}

function HealthList() {
  return (
    <Card
      title="Tình trạng hệ thống"
      right={
        <span className="inline-flex items-center gap-1 rounded-md bg-orange-soft px-2 py-0.5 text-xs font-bold text-orange-ink">
          <AlertTriangle className="size-3.5" aria-hidden /> 1 cần chú ý
        </span>
      }
    >
      <ul className="divide-y divide-line text-sm">
        {system.map((s) => (
          <li key={s.label} className={`flex items-center gap-2.5 px-4 py-2 ${s.tone !== "ok" ? "bg-orange-soft/60" : ""}`}>
            <HealthDot tone={s.tone} />
            <span className="flex-1">{s.label}</span>
            <span className={`text-right text-xs ${s.tone === "ok" ? "text-muted" : "font-semibold text-orange-ink"}`}>{s.value}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Alerts() {
  return (
    <Card title="Cần để ý">
      <ul className="divide-y divide-line text-sm">
        <li className="flex items-center gap-3 px-4 py-3">
          <Lock className="size-4 shrink-0 text-red-ink" aria-hidden />
          <span className="flex-1">
            <b>{otherWork.lockedAdmin.name}</b> bị khóa do sai mật khẩu ({otherWork.lockedAdmin.when})
          </span>
          <a href="#" className="min-h-10 content-center text-sm font-semibold text-red-ink hover:underline">Mở khóa</a>
        </li>
        <li className="flex items-center gap-3 px-4 py-3">
          <UserRoundCheck className="size-4 shrink-0 text-orange-ink" aria-hidden />
          <span className="flex-1">{otherWork.consentWaiting} HV dưới 18 tuổi chờ phụ huynh đồng ý</span>
          <a href="#" className="min-h-10 content-center text-sm font-semibold text-red-ink hover:underline">Xem</a>
        </li>
        {flagged.map((f) => (
          <li key={f.id} className="flex items-start gap-3 px-4 py-3">
            <Flag className="mt-0.5 size-4 shrink-0 text-red" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate">“{f.text}”</span>
              <span className="text-xs text-muted">
                {f.from} → {f.to} · {f.flag}
              </span>
            </span>
            <a href="#" className="min-h-10 shrink-0 content-center text-sm font-semibold text-red-ink hover:underline">Xem</a>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ClassTable() {
  return (
    <Card title="Lớp đang chạy" right={<a href="#" className="text-xs font-semibold text-red-ink hover:underline">Tất cả lớp</a>}>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="px-4 py-2 font-medium">Lớp</th>
            <th className="hidden px-2 py-2 font-medium sm:table-cell">Giáo viên</th>
            <th className="px-2 py-2 text-right font-medium">Sĩ số</th>
            <th className="px-4 py-2 text-right font-medium">Chuyên cần</th>
          </tr>
        </thead>
        <tbody>
          {classes.map((c) => (
            <tr key={c.name} className="border-t border-line">
              <td className="px-4 py-2 font-semibold">{c.name}</td>
              <td className="hidden px-2 py-2 text-muted sm:table-cell">{c.teacher}</td>
              <td className="num px-2 py-2 text-right">
                {c.students}/{c.max}
              </td>
              <td className="px-4 py-2 text-right">
                <span className={`num rounded-md px-1.5 py-0.5 text-xs font-bold ${c.attendance < 80 ? "bg-red-soft text-red-deep" : c.attendance < 90 ? "bg-orange-soft text-orange-ink" : "bg-ok-soft text-ok"}`}>
                  {c.attendance}%
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function Overdue() {
  return (
    <Card title="Công nợ quá hạn" right={<span className="num text-xs font-semibold text-orange-ink">{vnd(otherWork.overdue.reduce((s, o) => s + o.amount, 0))}</span>}>
      <ul className="divide-y divide-line text-sm">
        {otherWork.overdue.map((o) => (
          <li key={o.who} className="flex items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{o.who}</span>
              <span className="text-xs text-muted">{o.cls}</span>
            </span>
            <span className="text-right">
              <span className="num block font-semibold">{vnd(o.amount)}</span>
              <span className="text-xs font-semibold text-red-deep">quá {o.days} ngày</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function BottomNav() {
  const items = nav.filter((n) => ["home", "classes", "students", "tuition"].includes(n.key));
  return (
    <nav aria-label="Menu chính" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 bg-ink pb-[env(safe-area-inset-bottom)] text-white lg:hidden">
      {items.map((n) => {
        const Icon = NAV_ICON[n.key];
        const active = n.key === "home";
        return (
          <a key={n.key} href="#" aria-current={active ? "page" : undefined} className={`relative flex min-h-15 flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? "text-white" : "text-white/60"}`}>
            {active ? <span className="scarf absolute top-0 h-1 w-10 rounded-b-full" aria-hidden /> : null}
            <Icon className="size-5" aria-hidden />
            {n.label}
          </a>
        );
      })}
      <a href="#" className="flex min-h-15 flex-col items-center justify-center gap-1 text-[11px] font-medium text-white/60">
        <MoreHorizontal className="size-5" aria-hidden />
        Thêm
      </a>
    </nav>
  );
}

/** [VI] Trang chủ Chủ TT, phiên bản 2. [EN] Owner home, version 2. */
export function V2() {
  const { approvals } = useProto();
  return (
    <div className="flex min-h-[calc(100vh-44px)] bg-mist">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <Header />
        <main className="mx-auto max-w-[1400px] space-y-4 px-4 pt-5 pb-24 sm:px-6 lg:pb-10">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold tracking-wider text-muted uppercase">{today.label}</p>
              <h1 className="font-heading text-2xl font-black sm:text-[28px]">Tổng quan trung tâm</h1>
            </div>
            <p className="text-sm text-muted">
              <b className="text-red-ink">{approvals.length} yêu cầu</b> chờ chị · 9 buổi học hôm nay, 2 đang diễn ra
            </p>
          </div>
          <KpiStrip />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="space-y-4">
              <ApprovalTable />
              <RevenueArea />
            </div>
            <div className="space-y-4">
              <Alerts />
              <HealthList />
            </div>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <ClassTable />
            <Overdue />
          </div>
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
