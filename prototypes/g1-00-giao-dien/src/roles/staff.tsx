"use client";
/**
 * [VI] Trang chủ Giáo vụ = "Hôm nay": ô tìm kiếm chung (Ctrl+K), thao tác nhanh, buổi dạy chờ xác nhận,
 *      giao dịch chưa khớp (gợi ý khoản thu khớp nhất, gán 1 chạm), lịch hẹn tuyển sinh, công nợ quá hạn, buổi bị dời do nghỉ lễ.
 * [EN] Academic-staff home = "Today": global search (Ctrl+K), quick actions, sessions awaiting confirmation,
 *      unmatched bank transfers (best-match suggestion, 1-tap assign), enrolment appointments, overdue fees, holiday reschedules.
 * @req 2A.2, 2A.4, 3F, 3I.2, 3I.5, Q, S
 */
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Banknote,
  CalendarClock,
  CalendarX2,
  Check,
  CheckCheck,
  ClipboardCheck,
  FileSpreadsheet,
  Link2,
  Phone,
  Plus,
  Search,
  TriangleAlert,
  UserPlus,
  Video,
  School,
} from "lucide-react";
import { Avatar, Badge, Button, Card, Section, Sheet } from "@/components/ui";
import { usePrototype } from "@/components/prototype-provider";
import { staff, vnd } from "@/lib/mock";
import { Greeting } from "./owner";

/**
 * [VI] Bảng lệnh tìm kiếm: gõ để lọc HV, lớp, lead, GV. Mở bằng Ctrl+K hoặc bấm ô tìm kiếm.
 * [EN] Search command palette: type to filter students, classes, leads, teachers. Opens with Ctrl+K or a click.
 */
function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
  // [VI] Tìm không dấu: gõ "minh anh" vẫn ra "Minh Anh". [EN] Accent-insensitive: "minh anh" matches "Minh Anh".
  const results = useMemo(() => staff.search.filter((r) => norm(r.label + " " + r.sub).includes(norm(q))), [q]);
  return (
    <Sheet open={open} onClose={onClose} title="Tìm nhanh">
      <label className="flex items-center gap-2 rounded-ctl border border-line bg-surface-2 px-3">
        <Search className="size-5 text-muted" aria-hidden />
        <span className="sr-only">Từ khóa</span>
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Tên học viên, lớp, lead, SĐT…"
          className="min-h-12 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
      </label>
      <ul className="mt-3 space-y-1">
        {results.map((r) => (
          <li key={r.label + r.kind}>
            <button type="button" onClick={onClose} className="flex w-full cursor-pointer items-center gap-3 rounded-ctl p-2.5 text-left hover:bg-surface-2">
              <Avatar name={r.label} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.label}</span>
                <span className="block truncate text-sm text-muted">{r.sub}</span>
              </span>
              <Badge>{r.kind}</Badge>
            </button>
          </li>
        ))}
        {results.length === 0 && <li className="py-6 text-center text-sm text-muted">Không tìm thấy “{q}”. Thử gõ không dấu hoặc số điện thoại.</li>}
      </ul>
    </Sheet>
  );
}

function ToConfirm() {
  const { toast } = usePrototype();
  const [items, setItems] = useState(staff.toConfirm);
  const confirm = (ids: string[]) => {
    const before = items;
    setItems(items.filter((i) => !ids.includes(i.id)));
    toast(ids.length > 1 ? `Đã xác nhận ${ids.length} buổi dạy` : "Đã xác nhận buổi dạy", () => setItems(before));
  };
  return (
    <Section
      title="Buổi dạy chờ xác nhận"
      icon={ClipboardCheck}
      count={items.length}
      empty={{ title: "Không có buổi chờ xác nhận", hint: "Buổi dạy hiện ở đây sau khi GV điểm danh xong." }}
      action={
        items.filter((i) => !i.log.includes("GV ghi")).length > 1 ? (
          <Button variant="secondary" icon={CheckCheck} onClick={() => confirm(items.filter((i) => !i.log.includes("GV ghi")).map((i) => i.id))}>
            <span className="hidden sm:inline">Xác nhận các buổi khớp</span>
            <span className="sm:hidden">Xác nhận khớp</span>
          </Button>
        ) : null
      }
    >
      {items.length === 0 ? (
        <p className="rounded-ctl bg-success-soft p-4 text-center text-sm font-semibold text-success">Đã xác nhận hết buổi dạy.</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((s) => {
            const mismatch = s.log.includes("GV ghi");
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {s.cls} <span className="text-sm font-normal text-muted">· {s.teacher}</span>
                  </p>
                  <p className="text-sm text-muted">{s.time}</p>
                  <p className={`mt-1 flex items-center gap-1.5 text-xs font-medium ${mismatch ? "text-warning" : "text-muted"}`}>
                    {mismatch ? <TriangleAlert className="size-3.5" aria-hidden /> : s.online ? <Video className="size-3.5" aria-hidden /> : <School className="size-3.5" aria-hidden />}
                    Có mặt {s.present} · {s.log}
                  </p>
                </div>
                <Button variant={mismatch ? "secondary" : "primary"} icon={mismatch ? undefined : Check} onClick={() => confirm([s.id])}>
                  {mismatch ? "Đối chiếu" : "Xác nhận"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function Unmatched() {
  const { toast } = usePrototype();
  const [items, setItems] = useState(staff.unmatched);
  const assign = (id: string) => {
    const it = items.find((i) => i.id === id)!;
    const before = items;
    setItems(items.filter((i) => i.id !== id));
    toast(`Đã gán ${vnd(it.amount)} vào ${it.suggest.who} · ${it.suggest.cls}`, () => setItems(before));
  };
  return (
    <Section
      title="Giao dịch chưa khớp"
      icon={Banknote}
      count={items.length}
      empty={{ title: "Mọi giao dịch đã khớp", hint: "Chuyển khoản sai hoặc thiếu mã nội dung sẽ hiện ở đây để bạn gán tay." }}
      skeletonRows={2}
    >
      {items.length === 0 ? (
        <p className="rounded-ctl bg-success-soft p-4 text-center text-sm font-semibold text-success">Mọi giao dịch đã khớp.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((u) => (
            <li key={u.id} className="rounded-ctl border border-line p-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="num font-heading text-lg">{vnd(u.amount)}</p>
                <p className="text-xs text-muted">{u.time}</p>
              </div>
              <p className="mt-0.5 text-sm text-muted">
                Nội dung: <code className="rounded bg-surface-2 px-1.5 py-0.5 text-ink">{u.content}</code>
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-ctl bg-surface-2 p-2.5">
                <Avatar name={u.suggest.who} size="sm" />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{u.suggest.who}</p>
                  <p className="text-muted">{u.suggest.cls}</p>
                </div>
                <Badge tone={u.suggest.match >= 90 ? "success" : "warning"}>Khớp {u.suggest.match}%</Badge>
                <Button icon={Link2} onClick={() => assign(u.id)}>
                  Gán
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Appointments() {
  return (
    <Section title="Lịch hẹn hôm nay" icon={CalendarClock} count={staff.leads.length} empty={{ title: "Hôm nay không có lịch hẹn", hint: "Đặt lịch gọi lại hoặc học thử trong mục Tuyển sinh." }}>
      <ol className="relative space-y-4 border-l-2 border-line pl-5">
        {staff.leads.map((l) => (
          <li key={l.id} className="relative">
            <span className="absolute top-1.5 -left-[27px] size-3 rounded-full border-2 border-surface bg-brand" aria-hidden />
            <p className="num text-sm font-bold text-brand">{l.time}</p>
            <p className="font-medium">{l.who}</p>
            <p className="text-sm text-muted">
              {l.what} · {l.source}
            </p>
            <button type="button" className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-brand hover:underline">
              <Phone className="size-4" aria-hidden /> Ghi kết quả
            </button>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Overdue() {
  return (
    <Section title="Công nợ quá hạn" icon={TriangleAlert} count={staff.overdue.length} empty={{ title: "Không có khoản quá hạn", hint: "Khoản thu quá hạn mà chưa đóng sẽ hiện ở đây." }}>
      <ul className="divide-y divide-line">
        {staff.overdue.map((o) => (
          <li key={o.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <Avatar name={o.who} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{o.who}</p>
              <p className="truncate text-sm text-muted">{o.cls}</p>
            </div>
            <div className="text-right">
              <p className="num font-semibold">{vnd(o.amount)}</p>
              <Badge tone="danger">Quá {o.days} ngày</Badge>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function StaffHome() {
  const [open, setOpen] = useState(false);
  const { view } = usePrototype();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const quick = [
    { label: "Tạo lớp", icon: Plus },
    { label: "Thêm học viên", icon: UserPlus },
    { label: "Ghi nhận tiền mặt", icon: Banknote },
    { label: "Nhập từ Excel", icon: FileSpreadsheet },
  ];

  return (
    <>
      <Greeting
        name={staff.firstName}
        summary={
          <>
            Hôm nay có <strong className="text-ink">3 buổi chờ xác nhận</strong>, <strong className="text-ink">2 giao dịch chưa khớp</strong> và 3 lịch hẹn.
          </>
        }
      />

      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-card border border-line bg-surface px-4 text-left text-muted shadow-card transition-colors hover:border-brand"
      >
        <Search className="size-5" aria-hidden />
        <span className="flex-1">Tìm học viên, lớp, lead, số điện thoại…</span>
        <kbd className="hidden rounded-md border border-line bg-surface-2 px-2 py-0.5 text-xs font-semibold sm:inline">Ctrl K</kbd>
      </button>

      <div className="mt-(--gap) grid grid-cols-2 gap-3 sm:grid-cols-4">
        {quick.map((q) => (
          <button
            key={q.label}
            type="button"
            className="flex min-h-14 cursor-pointer items-center gap-3 rounded-card border border-line bg-surface px-3.5 text-left text-sm font-semibold shadow-card transition-colors hover:bg-surface-2"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-ctl bg-brand-soft text-brand">
              <q.icon className="size-5" aria-hidden />
            </span>
            {q.label}
          </button>
        ))}
      </div>

      {view === "data" && (
        <Card as="div" className="mt-(--gap) flex flex-wrap items-center gap-3 border-warning/40 bg-warning-soft">
          <CalendarX2 className="size-6 shrink-0 text-warning" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">
            <strong>{staff.holiday.name}</strong>: {staff.holiday.sessions} buổi học bị ảnh hưởng. Hệ thống đã đề xuất dời, không trùng GV và phòng.
          </p>
          <Button variant="secondary" icon={ArrowRight}>
            Xem đề xuất
          </Button>
        </Card>
      )}

      <div className="mt-(--gap) grid grid-cols-1 gap-(--gap) lg:grid-cols-5">
        <div className="space-y-(--gap) lg:col-span-3">
          <ToConfirm />
          <Unmatched />
        </div>
        <div className="space-y-(--gap) lg:col-span-2">
          <Appointments />
          <Overdue />
        </div>
      </div>
      {/* [VI] Đổi key khi đóng/mở để ô tìm kiếm luôn trống khi mở lại. [EN] Re-key on open/close so the search box starts empty. */}
      <CommandPalette key={open ? "open" : "closed"} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
