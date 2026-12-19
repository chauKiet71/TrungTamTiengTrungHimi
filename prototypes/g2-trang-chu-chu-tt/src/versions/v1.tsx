"use client";
/**
 * [VI] Phiên bản 1 "Trắng sáng": nền trắng chủ đạo như trang ứng dụng trong cẩm nang, thanh bên trắng có logo ngang,
 *      lời chào kèm linh vật, 4 ô số liệu, thẻ duyệt có đủ thông tin và 2 nút, cột phải là biểu đồ, hệ thống, tin gắn cờ, lớp.
 * [EN] Version 1 "Bright white": white-first like the guideline's app page, white sidebar with the wide logo,
 *      greeting with mascot, 4 KPI tiles, approval cards with full context and 2 buttons, right column with chart, health, flags, classes.
 */
import { useState } from "react";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flag,
  Lock,
  MoreHorizontal,
  Search,
  TrendingUp,
  UserRoundCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Bar, Btn, HealthDot, Heading, KindBadge, LogoWide, Mascot, NAV_ICON } from "@/components/bits";
import { useProto } from "@/components/proto";
import { classes, flagged, kpis, me, nav, otherWork, revenueMonths, system, today, trieu, vnd } from "@/lib/data";

function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-white px-4 py-5 lg:flex">
      <div className="px-2">
        <LogoWide className="h-9 w-auto" />
      </div>
      <nav className="mt-7 flex flex-col gap-1" aria-label="Menu chính">
        {nav.map((n) => {
          const Icon = NAV_ICON[n.key];
          const active = n.key === "home";
          return (
            <a
              key={n.key}
              href="#"
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-full px-4 text-[15px] font-semibold transition-colors ${
                active ? "bg-red-soft text-red-deep" : "text-muted hover:bg-mist hover:text-ink"
              }`}
            >
              <Icon className="size-5" aria-hidden />
              {n.label}
              {n.key === "tuition" ? <span className="ml-auto rounded-full bg-orange-soft px-2 text-xs text-orange-ink">3</span> : null}
            </a>
          );
        })}
      </nav>
      <div className="mt-auto flex items-center gap-3 rounded-2xl bg-mist p-3">
        <span className="grid size-10 place-items-center rounded-full bg-ink font-heading font-extrabold text-white">{me.initials}</span>
        <div className="min-w-0 text-sm">
          <p className="truncate font-semibold">{me.name}</p>
          <p className="text-muted">Chủ trung tâm</p>
        </div>
      </div>
    </aside>
  );
}

function TopBar() {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-white/90 px-4 backdrop-blur sm:px-6">
      <div className="lg:hidden">
        <LogoWide className="h-7 w-auto" />
      </div>
      <button
        type="button"
        aria-label="Tìm kiếm"
        className="ml-auto flex h-11 cursor-pointer items-center gap-2 rounded-full border border-line bg-mist px-4 text-sm text-muted hover:border-ink/20 lg:ml-0 lg:w-96"
      >
        <Search className="size-4" aria-hidden />
        <span className="hidden sm:inline">Tìm học viên, lớp, giáo viên…</span>
        <kbd className="ml-auto hidden rounded-md border border-line bg-white px-1.5 text-xs sm:inline">Ctrl K</kbd>
      </button>
      <button type="button" aria-label="Thông báo, 4 chưa đọc" className="relative grid size-11 cursor-pointer place-items-center rounded-full hover:bg-mist lg:ml-auto">
        <Bell className="size-5" aria-hidden />
        <span className="absolute top-2 right-2 size-2.5 rounded-full bg-red ring-2 ring-white" />
      </button>
    </header>
  );
}

function Chip({ href, tone, icon: Icon, text }: { href: string; tone: "red" | "ink" | "orange"; icon: typeof Wallet; text: string }) {
  const c = { red: "bg-red-ink text-white", ink: "bg-ink text-white", orange: "bg-white text-orange-ink ring-1 ring-orange/40" }[tone];
  return (
    <a href={href} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold ${c}`}>
      <Icon className="size-4" aria-hidden /> {text}
    </a>
  );
}

function Hero({ pending }: { pending: number }) {
  return (
    <section className="rise relative overflow-hidden rounded-[28px] bg-red-tint p-5 sm:p-7">
      <div className="relative z-10 max-w-xl pr-20 sm:pr-0">
        <p className="text-sm font-semibold text-red-deep">{today.label}</p>
        <h1 className="mt-1 font-heading text-[28px] leading-tight font-black sm:text-4xl">Chào buổi sáng, chị {me.firstName}!</h1>
        <p className="mt-2 text-muted">Hôm nay có vài việc cần chị quyết. Mọi thứ khác đang chạy ổn.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Chip href="#duyet" tone="red" icon={Wallet} text={`${pending} việc chờ duyệt`} />
          <Chip href="#co" tone="ink" icon={Flag} text={`${flagged.length} tin bị gắn cờ`} />
          <Chip href="#he-thong" tone="orange" icon={AlertTriangle} text="1 mục hệ thống" />
        </div>
      </div>
      <Mascot size={150} className="wave absolute -right-6 -bottom-6 w-28! h-28! sm:right-8 sm:bottom-auto sm:top-1/2 sm:h-37.5! sm:w-37.5! sm:-translate-y-1/2" />
    </section>
  );
}

function Kpis() {
  const items = [
    { label: "Doanh thu tháng 12", value: trieu(kpis.revenue), note: kpis.revenueDelta, icon: TrendingUp, accent: "text-red", noteTone: "text-ok" },
    { label: "Công nợ", value: trieu(kpis.debt), note: `${kpis.debtStudents} HV · ${kpis.debtOverdue} quá hạn`, icon: Wallet, accent: "text-orange", noteTone: "text-orange-ink" },
    { label: "Học viên đang học", value: String(kpis.activeStudents), note: kpis.studentsDelta, icon: Users, accent: "text-ink", noteTone: "text-ok" },
    { label: "Chuyên cần", value: `${kpis.attendance}%`, note: "Mục tiêu ≥ 90%", icon: CheckCircle2, accent: "text-ok", noteTone: "text-muted" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {items.map(({ label, value, note, icon: Icon, accent, noteTone }) => (
        <div key={label} className="rounded-3xl border border-line bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted">{label}</p>
            <Icon className={`size-5 shrink-0 ${accent}`} aria-hidden />
          </div>
          <p className="num mt-2 font-heading text-[26px] leading-none font-black sm:text-3xl">{value}</p>
          <p className={`mt-2 text-xs font-medium sm:text-sm ${noteTone}`}>{note}</p>
        </div>
      ))}
    </div>
  );
}

function Approvals() {
  const { approvals, decide } = useProto();
  const [open, setOpen] = useState<string | null>("ap1");
  return (
    <section id="duyet" className="scroll-mt-20">
      <Heading count={approvals.length}>Chờ chị duyệt</Heading>
      {approvals.length === 0 ? (
        <div className="flex items-center gap-4 rounded-3xl border border-line bg-white p-5">
          <Mascot size={72} />
          <div>
            <p className="font-heading text-lg font-extrabold">Xong hết rồi!</p>
            <p className="text-sm text-muted">Khi Giáo vụ đề xuất giảm giá vượt mức, hoàn tiền hay xóa khoản thu, yêu cầu sẽ hiện ở đây.</p>
          </div>
        </div>
      ) : (
        <ul className="space-y-3">
          {approvals.map((a) => {
            const expanded = open === a.id;
            return (
              <li key={a.id} className="rise rounded-3xl border border-line bg-white p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <KindBadge kind={a.kind} />
                    <p className="mt-2 font-semibold">
                      {a.who} <span className="font-normal text-muted">· {a.cls}</span>
                    </p>
                    <p className="mt-1 text-sm text-muted">{a.detail}</p>
                  </div>
                  <p className="num shrink-0 font-heading text-xl font-black sm:text-2xl">{vnd(a.amount)}</p>
                </div>
                {expanded ? (
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl bg-mist p-3 text-sm sm:grid-cols-4">
                    {a.facts.map((f) => (
                      <div key={f.k}>
                        <dt className="text-xs text-muted">{f.k}</dt>
                        <dd className="font-medium">{f.v}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOpen(expanded ? null : a.id)}
                    aria-expanded={expanded}
                    className="mr-auto min-h-10 cursor-pointer text-left text-xs text-muted hover:text-ink"
                  >
                    {a.by} · {a.when} · <span className="font-semibold underline underline-offset-2">{expanded ? "Ẩn chi tiết" : "Xem chi tiết"}</span>
                  </button>
                  <Btn variant="ghost" icon={X} onClick={() => decide(a.id, false)}>
                    Từ chối
                  </Btn>
                  <Btn icon={Check} onClick={() => decide(a.id, true)}>
                    Duyệt
                  </Btn>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function OtherWork() {
  const rows = [
    { icon: Lock, tone: "bg-red-soft text-red-deep", title: `${otherWork.lockedAdmin.name} bị khóa do nhập sai mật khẩu`, sub: `Lúc ${otherWork.lockedAdmin.when} · tự mở sau 15 phút`, cta: "Mở khóa" },
    { icon: UserRoundCheck, tone: "bg-orange-soft text-orange-ink", title: `${otherWork.consentWaiting} học viên dưới 18 tuổi chờ phụ huynh đồng ý`, sub: "Chưa đăng nhập được", cta: "Xem" },
    { icon: Clock, tone: "bg-mist text-ink", title: "3 buổi dạy chưa được Giáo vụ xác nhận", sub: "Buổi chưa xác nhận chưa tính lương", cta: "Xem" },
  ];
  return (
    <section>
      <Heading>Việc khác hôm nay</Heading>
      <ul className="divide-y divide-line rounded-3xl border border-line bg-white">
        {rows.map(({ icon: Icon, tone, title, sub, cta }) => (
          <li key={title} className="flex items-center gap-3 p-4">
            <span className={`grid size-10 shrink-0 place-items-center rounded-full ${tone}`}>
              <Icon className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{title}</p>
              <p className="text-xs text-muted">{sub}</p>
            </div>
            <a href="#" className="flex min-h-11 shrink-0 items-center gap-0.5 rounded-full px-3 text-sm font-semibold text-red-ink hover:bg-red-tint">
              {cta} <ChevronRight className="size-4" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Revenue() {
  const max = Math.max(...revenueMonths.map((m) => m.v));
  return (
    <section className="rounded-3xl border border-line bg-white p-5">
      <Heading action={<span className="text-xs text-muted">triệu đồng</span>}>Doanh thu 6 tháng</Heading>
      <div className="flex h-40 items-end gap-2.5" aria-hidden>
        {revenueMonths.map((m, i) => {
          const last = i === revenueMonths.length - 1;
          return (
            <div key={m.m} className="flex flex-1 flex-col items-center gap-1.5">
              <span className={`num text-xs ${last ? "font-bold text-red-ink" : "text-muted"}`}>{m.v}</span>
              <div className={`w-full rounded-t-xl ${last ? "scarf" : "bg-[#ffe1db]"}`} style={{ height: `${(m.v / max) * 110}px` }} />
              <span className="text-xs text-muted">{m.m}</span>
            </div>
          );
        })}
      </div>
      <table className="sr-only">
        <caption>Doanh thu theo tháng, triệu đồng</caption>
        <tbody>
          {revenueMonths.map((m) => (
            <tr key={m.m}>
              <th>{m.m}</th>
              <td>{m.v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Health() {
  const bad = system.filter((s) => s.tone !== "ok");
  return (
    <section id="he-thong" className="scroll-mt-20 rounded-3xl border border-line bg-white p-5">
      <Heading action={<span className="rounded-full bg-orange-soft px-2.5 py-0.5 text-xs font-bold text-orange-ink">{bad.length} cần chú ý</span>}>
        Tình trạng hệ thống
      </Heading>
      {bad.map((s) => (
        <div key={s.label} className="mb-3 flex items-start gap-2.5 rounded-2xl bg-orange-soft p-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-orange-ink" aria-hidden />
          <p>
            <span className="font-semibold">{s.label}:</span> {s.value}
          </p>
        </div>
      ))}
      <ul className="grid grid-cols-1 gap-y-2 text-sm sm:grid-cols-2">
        {system
          .filter((s) => s.tone === "ok")
          .map((s) => (
            <li key={s.label} className="flex items-center gap-2">
              <HealthDot tone="ok" />
              <span className="text-muted">{s.label}</span>
            </li>
          ))}
      </ul>
    </section>
  );
}

function Flags() {
  return (
    <section id="co" className="scroll-mt-20 rounded-3xl border border-line bg-white p-5">
      <Heading count={flagged.length}>Tin nhắn bị gắn cờ</Heading>
      <ul className="space-y-3">
        {flagged.map((f) => (
          <li key={f.id} className="rounded-2xl bg-mist p-3.5 text-sm">
            <div className="flex justify-between gap-2 text-xs text-muted">
              <span>
                <b className="text-ink">{f.from}</b> → {f.to}
              </span>
              <span>{f.when}</span>
            </div>
            <p className="mt-1.5">“{f.text}”</p>
            <div className="mt-1 flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-deep">
                <Flag className="size-3.5" aria-hidden /> {f.flag}
              </span>
              <a href="#" className="flex min-h-11 items-center px-1 text-sm font-semibold text-ink underline underline-offset-2">
                Xem bản gốc
              </a>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">Mỗi lần xem bản gốc được ghi vào nhật ký.</p>
    </section>
  );
}

function Classes() {
  return (
    <section className="rounded-3xl border border-line bg-white p-5">
      <Heading>Sĩ số và chuyên cần</Heading>
      <ul className="space-y-3.5">
        {classes.map((c) => (
          <li key={c.name}>
            <div className="mb-1.5 flex items-center justify-between text-sm">
              <span className="font-semibold">{c.name}</span>
              <span className={`num text-xs font-semibold ${c.attendance < 80 ? "text-red-deep" : "text-muted"}`}>
                {c.students}/{c.max} HV · CC {c.attendance}%
              </span>
            </div>
            <Bar value={(c.students / c.max) * 100} tone={c.students >= c.max ? "orange" : "red"} label={`Sĩ số ${c.name}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function BottomNav() {
  const items = nav.filter((n) => ["home", "classes", "students", "tuition"].includes(n.key));
  return (
    <nav aria-label="Menu chính" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
      {items.map((n) => {
        const Icon = NAV_ICON[n.key];
        const active = n.key === "home";
        return (
          <a key={n.key} href="#" aria-current={active ? "page" : undefined} className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${active ? "text-red-ink" : "text-muted"}`}>
            <span className={`grid h-7 w-12 place-items-center rounded-full ${active ? "bg-red-soft" : ""}`}>
              <Icon className="size-5" aria-hidden />
            </span>
            {n.label}
          </a>
        );
      })}
      <a href="#" className="flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted">
        <span className="grid h-7 w-12 place-items-center">
          <MoreHorizontal className="size-5" aria-hidden />
        </span>
        Thêm
      </a>
    </nav>
  );
}

/** [VI] Trang chủ Chủ TT, phiên bản 1. [EN] Owner home, version 1. */
export function V1() {
  const { approvals } = useProto();
  return (
    <div className="flex min-h-[calc(100vh-44px)] bg-white">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <TopBar />
        <main className="mx-auto max-w-6xl space-y-6 px-4 pt-5 pb-28 sm:px-6 lg:pb-12">
          <Hero pending={approvals.length} />
          <Kpis />
          <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
            <div className="space-y-6">
              <Approvals />
              <OtherWork />
            </div>
            <div className="space-y-4">
              <Revenue />
              <Health />
              <Flags />
              <Classes />
            </div>
          </div>
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
