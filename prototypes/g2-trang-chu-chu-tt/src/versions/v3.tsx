"use client";
/**
 * [VI] Phiên bản 3 "Hộp việc": không thanh bên, menu ngang trên đầu. Mọi việc cần Chủ TT xử lý (duyệt tiền, tài khoản bị khóa,
 *      đồng ý phụ huynh, tin gắn cờ, hệ thống) gom thành một danh sách có lọc. Chọn một việc thì khung phải hiện đủ thông tin
 *      và nút xử lý; trên điện thoại khung này trượt lên từ đáy. Số liệu tháng thu gọn thành một dải nhỏ.
 * [EN] Version 3 "Work inbox": no sidebar, horizontal top menu. Everything the owner must handle is one filterable list.
 *      Selecting an item shows full context and actions in the right pane; on phones it slides up as a sheet. KPIs shrink to a strip.
 */
import { useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Check,
  ChevronRight,
  Eye,
  Flag,
  Lock,
  MoreHorizontal,
  Search,
  Unlock,
  UserRoundCheck,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { Btn, KindBadge, LogoWide, Mascot, NAV_ICON, Sparkline } from "@/components/bits";
import { useProto } from "@/components/proto";
import { flagged, kpis, me, nav, otherWork, system, today, trieu, vnd, type Approval } from "@/lib/data";

type Group = "money" | "safety" | "system";

type Item = {
  id: string;
  group: Group;
  icon: LucideIcon;
  tone: string;
  title: string;
  sub: string;
  amount?: number;
  when: string;
  urgent?: boolean;
  approval?: Approval;
  body: ReactNode;
  primary: { label: string; icon: LucideIcon };
  secondary?: { label: string; icon: LucideIcon };
};

const FILTERS: { key: "all" | Group; label: string }[] = [
  { key: "all", label: "Tất cả" },
  { key: "money", label: "Tiền" },
  { key: "safety", label: "An toàn" },
  { key: "system", label: "Hệ thống" },
];

function useItems(): Item[] {
  const { approvals } = useProto();
  return useMemo(() => {
    const money: Item[] = approvals.map((a) => ({
      id: a.id,
      group: "money",
      icon: Wallet,
      tone: a.kind === "Hoàn tiền" ? "bg-orange-soft text-orange-ink" : a.kind === "Xóa khoản thu" ? "bg-ink text-white" : "bg-red-soft text-red-deep",
      title: `${a.kind}: ${a.who}`,
      sub: `${a.cls} · ${a.by}`,
      amount: a.amount,
      when: a.when,
      urgent: a.kind === "Hoàn tiền",
      approval: a,
      body: null,
      primary: { label: "Duyệt", icon: Check },
      secondary: { label: "Từ chối", icon: X },
    }));
    const lock: Item = {
      id: "lock",
      group: "safety",
      icon: Lock,
      tone: "bg-red-soft text-red-deep",
      title: `${otherWork.lockedAdmin.name} bị khóa`,
      sub: "Nhập sai mật khẩu 5 lần",
      when: otherWork.lockedAdmin.when,
      urgent: true,
      body: (
        <div className="space-y-3 text-sm">
          <p>
            Tài khoản <b>{otherWork.lockedAdmin.user}</b> bị khóa lúc {otherWork.lockedAdmin.when} vì nhập sai mật khẩu 5 lần. Tài khoản tự mở sau 15 phút.
          </p>
          <p className="rounded-2xl bg-mist p-3 text-muted">Nếu chị Hằng vừa báo quên mật khẩu thì mở khóa sớm. Nếu không phải chị ấy thử, nên đặt lại mật khẩu.</p>
        </div>
      ),
      primary: { label: "Mở khóa sớm", icon: Unlock },
      secondary: { label: "Đặt lại mật khẩu", icon: Lock },
    };
    const consent: Item = {
      id: "consent",
      group: "safety",
      icon: UserRoundCheck,
      tone: "bg-orange-soft text-orange-ink",
      title: `${otherWork.consentWaiting} HV chờ phụ huynh đồng ý`,
      sub: "Dưới 18 tuổi, chưa đăng nhập được",
      when: "2 ngày",
      body: (
        <ul className="space-y-2 text-sm">
          {["Lâm Tuệ Nhi · 15 tuổi · Thiếu nhi K03", "Hồ Gia Bảo · 16 tuổi · HSK1 K20"].map((s) => (
            <li key={s} className="flex items-center justify-between rounded-2xl bg-mist p-3">
              {s}
              <span className="text-xs font-semibold text-orange-ink">Chờ</span>
            </li>
          ))}
        </ul>
      ),
      primary: { label: "Ghi nhận đồng ý", icon: UserRoundCheck },
    };
    const flags: Item[] = flagged.map((f) => ({
      id: f.id,
      group: "safety",
      icon: Flag,
      tone: "bg-ink text-white",
      title: `Tin gắn cờ từ ${f.from}`,
      sub: f.flag,
      when: f.when,
      body: (
        <div className="space-y-3 text-sm">
          <p className="text-muted">
            {f.from} ({f.fromRole}) → {f.to}
          </p>
          <p className="rounded-2xl rounded-tl-sm bg-mist p-3.5 text-[15px]">“{f.text}”</p>
          <p className="text-xs text-muted">Hệ thống đã che phần liên lạc. Xem bản gốc sẽ được ghi vào nhật ký.</p>
        </div>
      ),
      primary: { label: "Xem bản gốc", icon: Eye },
      secondary: { label: "Bỏ cờ", icon: X },
    }));
    const sys: Item[] = system
      .filter((s) => s.tone !== "ok")
      .map((s) => ({
        id: `sys-${s.label}`,
        group: "system" as const,
        icon: AlertTriangle,
        tone: "bg-orange-soft text-orange-ink",
        title: s.label,
        sub: s.value,
        when: "3 giờ",
        body: (
          <div className="space-y-3 text-sm">
            <p>Hóa đơn HĐ-00418 của học viên Trịnh Bảo Ngọc phát hành lỗi: nhà cung cấp báo sai mã số thuế người mua.</p>
            <p className="rounded-2xl bg-mist p-3 text-muted">Quá 24 giờ chưa xử lý thì ô tình trạng chuyển đỏ.</p>
          </div>
        ),
        primary: { label: "Phát hành lại", icon: Check },
      }));
    return [...money, lock, consent, ...flags, ...sys];
  }, [approvals]);
}

function TopNav() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-4 px-4 sm:px-6">
        <LogoWide className="h-7 w-auto sm:h-8" />
        <nav aria-label="Menu chính" className="ml-4 hidden items-center gap-1 xl:flex">
          {nav.slice(0, 7).map((n) => (
            <a
              key={n.key}
              href="#"
              aria-current={n.key === "home" ? "page" : undefined}
              className={`relative flex h-16 items-center px-3 text-sm font-semibold ${n.key === "home" ? "text-ink" : "text-muted hover:text-ink"}`}
            >
              {n.label}
              {n.key === "home" ? <span className="scarf absolute inset-x-3 bottom-0 h-1 rounded-t-full" aria-hidden /> : null}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" aria-label="Tìm kiếm" className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-mist">
            <Search className="size-5" aria-hidden />
          </button>
          <button type="button" aria-label="Thông báo" className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-mist">
            <Bell className="size-5" aria-hidden />
          </button>
          <span className="ml-1 grid size-10 place-items-center rounded-full bg-ink font-heading text-sm font-black text-white">{me.initials}</span>
        </div>
      </div>
    </header>
  );
}

function Pulse() {
  const cells = [
    { k: "Doanh thu T12", v: trieu(kpis.revenue), trend: kpis.revenueTrend, c: "var(--red)" },
    { k: "Công nợ", v: trieu(kpis.debt), trend: [31, 28, 30, 26, 27, 24.75], c: "var(--orange)" },
    { k: "HV đang học", v: String(kpis.activeStudents), trend: kpis.studentsTrend, c: "var(--black)" },
    { k: "Chuyên cần", v: `${kpis.attendance}%`, trend: kpis.attendanceTrend, c: "var(--ok)" },
  ];
  return (
    <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0">
      {cells.map((c) => (
        <a key={c.k} href="#" className="flex min-w-[176px] snap-start items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 hover:border-ink/20">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">{c.k}</p>
            <p className="num font-heading text-xl font-black whitespace-nowrap">{c.v}</p>
          </div>
          <Sparkline values={c.trend} stroke={c.c} className="h-7 w-14" fill={false} />
        </a>
      ))}
    </div>
  );
}

function Detail({ item, onClose, onDone }: { item: Item | undefined; onClose?: () => void; onDone: (id: string) => void }) {
  const { decide, toast } = useProto();
  if (!item) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <Mascot size={120} />
        <p className="font-heading text-xl font-black">Hết việc rồi, chị {me.firstName} ơi!</p>
        <p className="max-w-xs text-sm text-muted">Việc mới từ Giáo vụ và hệ thống sẽ hiện ở danh sách bên trái.</p>
      </div>
    );
  }
  const a = item.approval;
  const act = (primary: boolean) => {
    if (a) decide(a.id, primary);
    else {
      onDone(item.id);
      toast(`${primary ? item.primary.label : item.secondary?.label}: ${item.title}`);
    }
    onClose?.();
  };
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start gap-3 border-b border-line p-5">
        {onClose ? (
          <button type="button" aria-label="Quay lại danh sách" onClick={onClose} className="-ml-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-mist">
            <ArrowLeft className="size-5" aria-hidden />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          {a ? <KindBadge kind={a.kind} /> : <span className="text-xs font-semibold text-muted">{item.sub}</span>}
          <h2 className="mt-1.5 font-heading text-xl leading-snug font-black">{a ? a.who : item.title}</h2>
          {a ? (
            <p className="text-sm text-muted">
              {a.code} · {a.cls}
            </p>
          ) : null}
        </div>
        {a ? <p className="num shrink-0 font-heading text-2xl font-black text-red-ink">{vnd(a.amount)}</p> : null}
      </div>
      <div className="flex-1 overflow-y-auto p-5">
        {a ? (
          <div className="space-y-4 text-sm">
            <p className="text-[15px]">{a.detail}</p>
            <dl className="divide-y divide-line rounded-2xl border border-line">
              {a.facts.map((f) => (
                <div key={f.k} className="flex justify-between gap-4 px-4 py-2.5">
                  <dt className="text-muted">{f.k}</dt>
                  <dd className="text-right font-semibold">{f.v}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-muted">
              Đề xuất bởi {a.by} lúc {a.when}. Duyệt xong có 6 giây để hoàn tác.
            </p>
          </div>
        ) : (
          item.body
        )}
      </div>
      <div className="flex gap-2 border-t border-line p-4">
        {item.secondary ? (
          <Btn variant="ghost" icon={item.secondary.icon} className="flex-1" onClick={() => act(false)}>
            {item.secondary.label}
          </Btn>
        ) : null}
        <Btn icon={item.primary.icon} className="flex-[1.4]" onClick={() => act(true)}>
          {item.primary.label}
        </Btn>
      </div>
    </div>
  );
}

function BottomNav() {
  const items = nav.filter((n) => ["home", "classes", "students", "tuition"].includes(n.key));
  return (
    <nav aria-label="Menu chính" className="fixed inset-x-3 bottom-3 z-30 grid grid-cols-5 rounded-full bg-ink p-1.5 text-white shadow-[0_12px_32px_-12px_rgb(0_0_0/0.5)] xl:hidden">
      {items.map((n) => {
        const Icon = NAV_ICON[n.key];
        const active = n.key === "home";
        return (
          <a key={n.key} href="#" aria-label={n.label} aria-current={active ? "page" : undefined} className={`flex min-h-12 items-center justify-center rounded-full ${active ? "scarf text-ink" : "text-white/70"}`}>
            <Icon className="size-5" aria-hidden />
          </a>
        );
      })}
      <a href="#" aria-label="Thêm" className="flex min-h-12 items-center justify-center rounded-full text-white/70">
        <MoreHorizontal className="size-5" aria-hidden />
      </a>
    </nav>
  );
}

/** [VI] Trang chủ Chủ TT, phiên bản 3. [EN] Owner home, version 3. */
export function V3() {
  const all = useItems();
  const [done, setDone] = useState<string[]>([]);
  const items = all.filter((i) => !done.includes(i.id));
  const markDone = (id: string) => setDone((d) => [...d, id]);
  const [filter, setFilter] = useState<"all" | Group>("all");
  const [selected, setSelected] = useState<string | null>("ap1");
  const [sheet, setSheet] = useState(false);
  const shown = items.filter((i) => filter === "all" || i.group === filter);
  const current = items.find((i) => i.id === selected) ?? shown[0];

  return (
    <div className="min-h-[calc(100vh-44px)] bg-mist">
      <TopNav />
      <main className="mx-auto max-w-[1280px] space-y-5 px-4 pt-6 pb-28 sm:px-6 xl:pb-10">
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted">{today.label}</p>
            <h1 className="font-heading text-[26px] leading-tight font-black sm:text-3xl">
              Chị {me.firstName} có <span className="text-red-ink">{items.length} việc</span> cần xử lý
            </h1>
          </div>
        </div>
        <Pulse />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <section aria-label="Danh sách việc" className="overflow-hidden rounded-3xl border border-line bg-white">
            <div className="flex gap-1.5 overflow-x-auto border-b border-line p-3" role="group" aria-label="Lọc việc">
              {FILTERS.map((f) => {
                const n = items.filter((i) => f.key === "all" || i.group === f.key).length;
                return (
                  <button
                    key={f.key}
                    type="button"
                    aria-pressed={filter === f.key}
                    onClick={() => setFilter(f.key)}
                    className={`flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold ${
                      filter === f.key ? "bg-ink text-white" : "text-muted hover:bg-mist"
                    }`}
                  >
                    {f.label}
                    <span className={`num rounded-full px-1.5 text-xs ${filter === f.key ? "bg-white/20" : "bg-mist"}`}>{n}</span>
                  </button>
                );
              })}
            </div>
            {shown.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted">Không còn việc ở nhóm này.</p>
            ) : (
              <ul className="divide-y divide-line">
                {shown.map((i) => {
                  const Icon = i.icon;
                  const active = current?.id === i.id;
                  return (
                    <li key={i.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(i.id);
                          setSheet(true);
                        }}
                        aria-current={active ? "true" : undefined}
                        className={`relative flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left transition-colors ${active ? "lg:bg-red-tint" : "hover:bg-mist/70"}`}
                      >
                        {active ? <span className="scarf absolute inset-y-2 left-0 hidden w-1 rounded-r-full lg:block" aria-hidden /> : null}
                        <span className={`grid size-10 shrink-0 place-items-center rounded-2xl ${i.tone}`}>
                          <Icon className="size-5" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            {i.urgent ? <span className="size-2 shrink-0 rounded-full bg-red" aria-label="Gấp" /> : null}
                            <span className="truncate text-[15px] font-semibold">{i.title}</span>
                          </span>
                          <span className="block truncate text-xs text-muted">{i.sub}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          {i.amount ? <span className="num block text-sm font-bold">{vnd(i.amount)}</span> : null}
                          <span className="text-xs text-muted">{i.when}</span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted lg:hidden" aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section aria-label="Chi tiết việc" className="sticky top-20 hidden h-[calc(100vh-200px)] min-h-[520px] overflow-hidden rounded-3xl border border-line bg-white lg:block">
            <Detail item={current} onDone={markDone} />
          </section>
        </div>
      </main>
      {sheet && current ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Chi tiết việc">
          <button type="button" aria-label="Đóng" className="absolute inset-0 bg-ink/40" onClick={() => setSheet(false)} />
          <div className="rise absolute inset-x-0 bottom-0 max-h-[88vh] overflow-hidden rounded-t-[28px] bg-white">
            <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-line" aria-hidden />
            <div className="h-[80vh]">
              <Detail item={current} onDone={markDone} onClose={() => setSheet(false)} />
            </div>
          </div>
        </div>
      ) : null}
      <BottomNav />
    </div>
  );
}
