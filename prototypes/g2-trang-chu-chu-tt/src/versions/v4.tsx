"use client";
/**
 * [VI] Phiên bản 4 "Bento vui": thanh icon hẹp bên trái, lưới ô to nhỏ. Ô lời chào phủ dải khăn đỏ → cam (chữ đen #222 để đủ
 *      tương phản), ô chờ duyệt xếp chồng như bộ thẻ (duyệt thẻ trên cùng, thẻ sau trồi lên), số liệu chữ Nunito cỡ lớn,
 *      vòng chuyên cần, ô hệ thống dạng chấm. Đậm chất thương hiệu nhất trong 4 bản.
 * [EN] Version 4 "Playful bento": slim icon rail, bento grid. Greeting tile on the red → orange scarf band (#222 text for contrast),
 *      approvals as a card stack (approve the top card, the next one rises), large Nunito numbers, attendance ring, dot-grid health tile.
 */
import { ArrowUpRight, Bell, Check, Flag, Lock, MoreHorizontal, Search, Sparkles, UserRoundCheck, X } from "lucide-react";
import { Btn, HealthDot, KindBadge, Mascot, NAV_ICON, Sparkline } from "@/components/bits";
import { useProto } from "@/components/proto";
import { classes, flagged, kpis, me, nav, otherWork, revenueMonths, system, today, trieu, vnd } from "@/lib/data";

function Rail() {
  return (
    <aside className="sticky top-0 hidden h-screen w-[84px] shrink-0 flex-col items-center gap-2 border-r border-line bg-white py-4 lg:flex">
      <Mascot size={60} className="mb-3" />
      <nav aria-label="Menu chính" className="flex flex-col items-center gap-1.5">
        {nav.map((n) => {
          const Icon = NAV_ICON[n.key];
          const active = n.key === "home";
          return (
            <a
              key={n.key}
              href="#"
              title={n.label}
              aria-label={n.label}
              aria-current={active ? "page" : undefined}
              className={`group relative grid size-12 place-items-center rounded-2xl transition-colors ${active ? "scarf text-ink shadow-[0_8px_18px_-8px_rgb(255_76_59/0.8)]" : "text-muted hover:bg-mist hover:text-ink"}`}
            >
              <Icon className="size-5" aria-hidden />
              <span className="pointer-events-none absolute left-full ml-3 hidden rounded-lg bg-ink px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-white group-hover:block">{n.label}</span>
            </a>
          );
        })}
      </nav>
      <span className="mt-auto grid size-11 place-items-center rounded-full bg-ink font-heading text-sm font-black text-white">{me.initials}</span>
    </aside>
  );
}

function Tile({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rise relative overflow-hidden rounded-[28px] p-5 ${className}`}>{children}</section>;
}

function HeroTile() {
  const { approvals } = useProto();
  return (
    <Tile className="scarf min-h-[230px] text-ink md:col-span-2">
      <div className="scarf-stripes absolute inset-0" aria-hidden />
      <div className="relative z-10 max-w-[62%] sm:max-w-[65%]">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-1 text-xs font-bold">
          <Sparkles className="size-3.5 text-red-ink" aria-hidden /> {today.label}
        </p>
        <h1 className="mt-3 font-heading text-[30px] leading-[1.1] font-black sm:text-[40px]">
          你好, chị {me.firstName}!
        </h1>
        <p className="mt-2 text-[15px] font-medium">
          Có <b>{approvals.length} việc</b> chờ chị duyệt. Doanh thu tháng này đang vượt tháng trước <b>12%</b>.
        </p>
      </div>
      <Mascot size={190} className="wave absolute -right-4 -bottom-6 size-40! sm:right-4 sm:size-[190px]!" />
    </Tile>
  );
}

function ApprovalStack() {
  const { approvals, decide } = useProto();
  const [top, ...rest] = approvals;
  return (
    <Tile className="bg-white ring-1 ring-line md:row-span-2 lg:row-span-3">
      <div className="flex items-center gap-2">
        <h2 className="font-heading text-lg font-black">Chờ duyệt</h2>
        <span className="grid h-6 min-w-6 place-items-center rounded-full bg-red-ink px-1.5 text-xs font-bold text-white">{approvals.length}</span>
      </div>
      {!top ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <Mascot size={110} />
          <p className="font-heading text-xl font-black">Xong hết!</p>
          <p className="text-sm text-muted">Không còn yêu cầu nào.</p>
        </div>
      ) : (
        <div className="relative mt-4 pb-5">
          {rest.slice(0, 2).map((r, i) => (
            <div
              key={r.id}
              aria-hidden
              className="absolute inset-x-0 top-0 h-full rounded-3xl border border-line bg-white"
              style={{ transform: `translateY(${(i + 1) * 10}px) scale(${1 - (i + 1) * 0.04})`, zIndex: 2 - i, opacity: 1 - (i + 1) * 0.25 }}
            />
          ))}
          <article key={top.id} className="rise relative z-10 rounded-3xl border border-line bg-white p-4 shadow-[0_18px_40px_-24px_rgb(34_34_34/0.45)]">
            <KindBadge kind={top.kind} />
            <p className="num mt-3 font-heading text-[34px] leading-none font-black text-red-ink">{vnd(top.amount)}</p>
            <p className="mt-2 font-semibold">{top.who}</p>
            <p className="text-sm text-muted">{top.cls}</p>
            <p className="mt-3 text-sm">{top.detail}</p>
            <dl className="mt-3 space-y-1.5 rounded-2xl bg-mist p-3 text-sm">
              {top.facts.slice(0, 3).map((f) => (
                <div key={f.k} className="flex justify-between gap-3">
                  <dt className="text-muted">{f.k}</dt>
                  <dd className="text-right font-semibold">{f.v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-muted">
              {top.by} · {top.when}
            </p>
            <div className="mt-3 grid grid-cols-[1fr_1.5fr] gap-2">
              <Btn variant="ghost" icon={X} onClick={() => decide(top.id, false)}>
                Từ chối
              </Btn>
              <Btn icon={Check} onClick={() => decide(top.id, true)}>
                Duyệt
              </Btn>
            </div>
          </article>
        </div>
      )}
      {rest.length ? (
        <ul className="mt-4 space-y-1.5 text-sm">
          <li className="text-xs font-semibold text-muted">Tiếp theo</li>
          {rest.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 rounded-2xl bg-mist px-3 py-2">
              <span className="truncate">
                {r.kind} · <b>{r.who}</b>
              </span>
              <span className="num shrink-0 font-semibold">{vnd(r.amount)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Tile>
  );
}

function RevenueTile() {
  const max = Math.max(...revenueMonths.map((m) => m.v));
  return (
    <Tile className="bg-white ring-1 ring-line">
      <div className="flex items-start justify-between">
        <p className="text-sm font-semibold text-muted">Doanh thu tháng 12</p>
        <span className="rounded-full bg-ok-soft px-2 py-0.5 text-xs font-bold text-ok">+12%</span>
      </div>
      <p className="num mt-1 font-heading text-[40px] leading-none font-black">{trieu(kpis.revenue)}</p>
      <div className="mt-4 flex h-16 items-end gap-1.5" aria-hidden>
        {revenueMonths.map((m, i) => (
          <div key={m.m} className="flex flex-1 flex-col items-center gap-1">
            <div className={`w-full rounded-lg ${i === revenueMonths.length - 1 ? "scarf" : "bg-red-soft"}`} style={{ height: `${(m.v / max) * 52}px` }} />
            <span className="text-[10px] text-muted">{m.m}</span>
          </div>
        ))}
      </div>
    </Tile>
  );
}

function DebtTile() {
  return (
    <Tile className="bg-orange-soft">
      <p className="text-sm font-semibold text-orange-ink">Công nợ</p>
      <p className="num mt-1 font-heading text-[40px] leading-none font-black">{trieu(kpis.debt)}</p>
      <p className="mt-1 text-sm">
        {kpis.debtStudents} học viên · <b className="text-red-deep">{kpis.debtOverdue} quá hạn</b>
      </p>
      <ul className="mt-3 space-y-1 text-sm">
        {otherWork.overdue.slice(0, 2).map((o) => (
          <li key={o.who} className="flex justify-between gap-2 rounded-xl bg-white/70 px-3 py-1.5">
            <span className="truncate">{o.who}</span>
            <span className="shrink-0 text-xs font-bold text-red-deep">{o.days} ngày</span>
          </li>
        ))}
      </ul>
    </Tile>
  );
}

function StudentsTile() {
  return (
    <Tile className="bg-ink text-white">
      <p className="text-sm font-semibold text-white/70">Học viên đang học</p>
      <div className="flex items-end justify-between gap-2">
        <p className="num mt-1 font-heading text-[48px] leading-none font-black">{kpis.activeStudents}</p>
        <Sparkline values={kpis.studentsTrend} stroke="var(--orange)" className="h-10 w-24" />
      </div>
      <p className="mt-2 text-sm text-orange">+7 HV mới tháng này</p>
    </Tile>
  );
}

function AttendanceTile() {
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <Tile className="flex items-center gap-4 bg-white ring-1 ring-line">
      <svg viewBox="0 0 80 80" className="size-24 shrink-0 -rotate-90" aria-hidden>
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--mist)" strokeWidth="10" />
        <circle cx="40" cy="40" r={r} fill="none" stroke="url(#v4ring)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(kpis.attendance / 100) * c} ${c}`} />
        <defs>
          <linearGradient id="v4ring">
            <stop offset="0" stopColor="#FF4C3B" />
            <stop offset="1" stopColor="#FF8E2D" />
          </linearGradient>
        </defs>
      </svg>
      <div>
        <p className="text-sm font-semibold text-muted">Chuyên cần</p>
        <p className="num font-heading text-[40px] leading-none font-black">{kpis.attendance}%</p>
        <p className="mt-1 text-xs text-muted">Mục tiêu ≥ 90% · đạt</p>
      </div>
    </Tile>
  );
}

function HealthTile() {
  const ok = system.filter((s) => s.tone === "ok").length;
  const warn = system.find((s) => s.tone !== "ok");
  return (
    <Tile className="bg-white ring-1 ring-line">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-black">Hệ thống</h2>
        <span className="num text-sm font-bold">
          {ok}/{system.length} ổn
        </span>
      </div>
      <ul className="mt-3 grid grid-cols-4 gap-2" aria-label="Các mục hệ thống">
        {system.map((s) => (
          <li key={s.label} title={`${s.label}: ${s.value}`} className={`grid h-9 place-items-center rounded-xl ${s.tone === "ok" ? "bg-ok-soft" : "bg-orange-soft ring-2 ring-orange"}`}>
            <HealthDot tone={s.tone} />
            <span className="sr-only">
              {s.label}: {s.value}
            </span>
          </li>
        ))}
      </ul>
      {warn ? (
        <p className="mt-3 text-sm">
          <b className="text-orange-ink">{warn.label}:</b> {warn.value}
        </p>
      ) : null}
    </Tile>
  );
}

function SafetyTile() {
  return (
    <Tile className="bg-white ring-1 ring-line md:col-span-2">
      <h2 className="font-heading text-lg font-black">An toàn và tài khoản</h2>
      <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
        <li className="flex items-center gap-3 rounded-2xl bg-red-tint p-3">
          <Lock className="size-5 shrink-0 text-red-ink" aria-hidden />
          <span className="min-w-0 flex-1 text-sm">
            <b>{otherWork.lockedAdmin.name}</b> bị khóa do sai mật khẩu
          </span>
          <a href="#" className="min-h-10 shrink-0 content-center text-sm font-bold text-red-ink">Mở khóa</a>
        </li>
        <li className="flex items-center gap-3 rounded-2xl bg-orange-soft p-3">
          <UserRoundCheck className="size-5 shrink-0 text-orange-ink" aria-hidden />
          <span className="min-w-0 flex-1 text-sm">
            <b>{otherWork.consentWaiting} HV</b> chờ phụ huynh đồng ý
          </span>
          <a href="#" className="min-h-10 shrink-0 content-center text-sm font-bold text-red-ink">Xem</a>
        </li>
        {flagged.map((f) => (
          <li key={f.id} className="flex items-center gap-3 rounded-2xl bg-mist p-3 sm:col-span-2">
            <Flag className="size-5 shrink-0 text-red" aria-hidden />
            <span className="min-w-0 flex-1 text-sm">
              <span className="block truncate">“{f.text}”</span>
              <span className="text-xs text-muted">
                {f.from} → {f.to} · {f.flag}
              </span>
            </span>
            <a href="#" className="min-h-10 shrink-0 content-center text-sm font-bold text-ink underline underline-offset-2">Bản gốc</a>
          </li>
        ))}
      </ul>
    </Tile>
  );
}

function ClassesTile() {
  return (
    <Tile className="bg-white ring-1 ring-line md:col-span-2 lg:col-span-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-black">Các lớp đang học</h2>
        <a href="#" className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-red-ink">
          Lớp & lịch <ArrowUpRight className="size-4" aria-hidden />
        </a>
      </div>
      <ul className="-mx-5 mt-3 flex snap-x gap-3 overflow-x-auto px-5 pb-1">
        {classes.map((c) => (
          <li key={c.name} className="min-w-[200px] flex-1 snap-start rounded-3xl bg-mist p-4">
            <p className="font-heading font-black">{c.name}</p>
            <p className="text-xs text-muted">{c.teacher}</p>
            <div className="mt-3 flex items-end justify-between">
              <p className="num font-heading text-2xl font-black">
                {c.students}
                <span className="text-sm text-muted">/{c.max}</span>
              </p>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${c.attendance < 80 ? "bg-red-ink text-white" : c.attendance < 90 ? "bg-orange-soft text-orange-ink" : "bg-ok-soft text-ok"}`}>
                CC {c.attendance}%
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Tile>
  );
}

function MobileTop() {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 bg-white/90 px-4 backdrop-blur lg:hidden">
      <Mascot size={40} className="size-10!" />
      <span className="font-heading text-lg font-black">
        <span className="text-red-ink">Himi</span> Chinese
      </span>
      <button type="button" aria-label="Tìm kiếm" className="ml-auto grid size-11 cursor-pointer place-items-center rounded-full hover:bg-mist">
        <Search className="size-5" aria-hidden />
      </button>
      <button type="button" aria-label="Thông báo" className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-mist">
        <Bell className="size-5" aria-hidden />
      </button>
    </header>
  );
}

function BottomNav() {
  const items = nav.filter((n) => ["home", "classes", "students", "tuition"].includes(n.key));
  return (
    <nav aria-label="Menu chính" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white px-2 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))] lg:hidden">
      {items.map((n) => {
        const Icon = NAV_ICON[n.key];
        const active = n.key === "home";
        return (
          <a key={n.key} href="#" aria-current={active ? "page" : undefined} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-bold">
            <span className={`grid h-8 w-12 place-items-center rounded-2xl ${active ? "scarf text-ink" : "text-muted"}`}>
              <Icon className="size-5" aria-hidden />
            </span>
            <span className={active ? "text-ink" : "text-muted"}>{n.label}</span>
          </a>
        );
      })}
      <a href="#" className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-bold text-muted">
        <span className="grid h-8 w-12 place-items-center">
          <MoreHorizontal className="size-5" aria-hidden />
        </span>
        Thêm
      </a>
    </nav>
  );
}

/** [VI] Trang chủ Chủ TT, phiên bản 4. [EN] Owner home, version 4. */
export function V4() {
  return (
    <div className="flex min-h-[calc(100vh-44px)] bg-[#fbf8f6]">
      <Rail />
      <div className="min-w-0 flex-1">
        <MobileTop />
        <main className="mx-auto grid max-w-[1320px] grid-cols-1 gap-4 px-4 pt-4 pb-28 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:pt-6 lg:pb-10">
          <HeroTile />
          <ApprovalStack />
          <RevenueTile />
          <DebtTile />
          <StudentsTile />
          <AttendanceTile />
          <SafetyTile />
          <HealthTile />
          <ClassesTile />
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
