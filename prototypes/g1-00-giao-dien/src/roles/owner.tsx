"use client";
/**
 * [VI] Trang chủ Chủ trung tâm: tình trạng hệ thống, số liệu tháng, việc chờ duyệt (duyệt ngay trên thẻ, 1 chạm,
 *      có hoàn tác), doanh thu 6 tháng, sĩ số và chuyên cần các lớp, tin nhắn bị gắn cờ.
 * [EN] Owner home: system health, monthly figures, pending approvals (approve right on the card, 1 tap,
 *      with undo), 6-month revenue, class size and attendance, flagged messages.
 * @req 2A.2, 2A.4, 3I.1, 3L, 6.5, 9.1
 */
import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Flag,
  GraduationCap,
  HandCoins,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Badge, Button, Progress, Section, Stat } from "@/components/ui";
import { usePrototype } from "@/components/prototype-provider";
import { owner, today, vnd } from "@/lib/mock";

/** [VI] Đầu trang chung cho mọi vai trò. [EN] Shared page header for every role. */
export function Greeting({ name, summary }: { name: string; summary: React.ReactNode }) {
  return (
    <div className="rise mb-6 lg:mb-8">
      <p className="text-sm text-muted">{today.label}</p>
      <h1 className="font-heading mt-1 text-2xl sm:text-3xl">Chào buổi sáng, {name}</h1>
      <p className="mt-1.5 text-muted">{summary}</p>
    </div>
  );
}

/**
 * [VI] Ô tình trạng hệ thống: chỉ Chủ TT thấy. Mỗi mục có chữ + biểu tượng, không chỉ dựa vào màu.
 * [EN] System health tile: owner only. Every item has text + icon, never colour alone.
 */
function SystemHealth() {
  const warn = owner.system.filter((s) => s.tone !== "success").length;
  return (
    <Section
      title="Tình trạng hệ thống"
      icon={Activity}
      empty={{ title: "Chưa có số liệu", hint: "Tác vụ giám sát sẽ cập nhật sau lần chạy đầu tiên (mỗi 5 phút)." }}
      skeletonRows={2}
      action={
        warn ? (
          <Badge tone="warning" icon={AlertTriangle}>
            {warn} mục cần chú ý
          </Badge>
        ) : (
          <Badge tone="success" icon={ShieldCheck}>
            Ổn định
          </Badge>
        )
      }
    >
      <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {owner.system.map((s) => (
          <li key={s.label} className="flex items-start gap-2.5">
            {s.tone === "success" ? (
              <CheckCircle2 className="mt-0.5 size-4.5 shrink-0 text-success" aria-label="Bình thường" />
            ) : (
              <AlertTriangle className="mt-0.5 size-4.5 shrink-0 text-warning" aria-label="Cần chú ý" />
            )}
            <div className="text-sm leading-snug">
              <p className="font-medium">{s.label}</p>
              <p className={s.tone === "success" ? "text-muted" : "font-medium text-warning"}>{s.value}</p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * [VI] Danh sách chờ duyệt: duyệt hoặc từ chối ngay trên thẻ, đủ thông tin để quyết định, có hoàn tác 5 giây.
 * [EN] Approval queue: approve or reject on the card itself, with enough context to decide, plus 5-second undo.
 */
function Approvals() {
  const { toast } = usePrototype();
  const [items, setItems] = useState(owner.approvals);

  const act = (id: string, approved: boolean) => {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    const before = items;
    setItems(items.filter((i) => i.id !== id));
    toast(`${approved ? "Đã duyệt" : "Đã từ chối"}: ${item.kind.toLowerCase()} ${vnd(item.amount)} · ${item.who}`, () => setItems(before));
  };

  return (
    <Section
      title="Chờ bạn duyệt"
      icon={HandCoins}
      count={items.length}
      empty={{ title: "Không có việc chờ duyệt", hint: "Khi Giáo vụ đề xuất giảm giá vượt mức, hoàn tiền hoặc xóa khoản thu, yêu cầu sẽ hiện ở đây." }}
    >
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-ctl bg-success-soft px-4 py-8 text-center text-success">
          <CheckCircle2 className="size-8" aria-hidden />
          <p className="font-semibold">Đã xử lý hết. Không còn việc chờ.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((a) => (
            <li key={a.id} className="rise rounded-ctl border border-line p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <Badge tone={a.kind === "Hoàn tiền" ? "info" : a.kind === "Xóa khoản thu" ? "danger" : "warning"}>{a.kind}</Badge>
                  <p className="mt-2 font-semibold">
                    {a.who} <span className="font-normal text-muted">· {a.cls}</span>
                  </p>
                </div>
                <p className="num font-heading text-xl">{vnd(a.amount)}</p>
              </div>
              <p className="mt-2 text-sm text-muted">{a.detail}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <p className="mr-auto text-xs text-muted">
                  {a.by} · {a.when}
                </p>
                <Button variant="secondary" icon={X} onClick={() => act(a.id, false)}>
                  Từ chối
                </Button>
                <Button icon={Check} onClick={() => act(a.id, true)}>
                  Duyệt
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/**
 * [VI] Biểu đồ cột doanh thu 6 tháng, kèm bảng ẩn cho trình đọc màn hình.
 * [EN] 6-month revenue bar chart, with a hidden table for screen readers.
 */
function RevenueChart() {
  const max = Math.max(...owner.revenueMonths.map((m) => m.v));
  return (
    <Section title="Doanh thu 6 tháng" icon={TrendingUp} empty={{ title: "Chưa có doanh thu", hint: "Số liệu hiện khi có khoản đóng đầu tiên." }} skeletonRows={4}>
      <div className="flex h-44 items-end gap-2 sm:gap-3" aria-hidden>
        {owner.revenueMonths.map((m, i) => {
          const last = i === owner.revenueMonths.length - 1;
          return (
            <div key={m.m} className="flex flex-1 flex-col items-center gap-1.5">
              <span className={`num text-xs ${last ? "font-bold text-brand" : "text-muted"}`}>{m.v}</span>
              <div
                className={`w-full rounded-t-md ${last ? "bg-brand" : "bg-surface-2"} transition-[height] duration-500`}
                style={{ height: `${(m.v / max) * 120}px` }}
              />
              <span className="text-xs text-muted">{m.m}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-muted">Đơn vị: triệu đồng. Tháng 12 tính đến hôm nay.</p>
      <table className="sr-only">
        <caption>Doanh thu theo tháng (triệu đồng)</caption>
        <tbody>
          {owner.revenueMonths.map((m) => (
            <tr key={m.m}>
              <th>{m.m}</th>
              <td>{m.v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function Classes() {
  return (
    <Section title="Sĩ số và chuyên cần" icon={GraduationCap} empty={{ title: "Chưa có lớp nào", hint: "Giáo vụ tạo lớp đầu tiên ở mục Lớp & lịch." }} skeletonRows={4}>
      <ul className="space-y-4">
        {owner.classes.map((c) => {
          const full = c.students >= c.max;
          return (
            <li key={c.name} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5">
              <p className="text-sm font-medium">{c.name}</p>
              <Badge tone={c.attendance >= 90 ? "success" : c.attendance >= 80 ? "neutral" : "warning"}>Chuyên cần {c.attendance}%</Badge>
              <Progress value={(c.students / c.max) * 100} tone={full ? "warning" : "brand"} label={`Sĩ số ${c.name}`} />
              <p className="num text-xs text-muted">
                {c.students}/{c.max} {full && "· đủ"}
              </p>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function Flagged() {
  return (
    <Section
      title="Tin nhắn bị gắn cờ"
      icon={Flag}
      count={owner.flagged.length}
      empty={{ title: "Không có tin bị gắn cờ", hint: "Hệ thống tự che số điện thoại, ID liên lạc và đưa tin vào đây để bạn xem lại." }}
      skeletonRows={2}
    >
      <ul className="space-y-3">
        {owner.flagged.map((f) => (
          <li key={f.id} className="rounded-ctl bg-surface-2 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>
                <span className="font-semibold text-ink">{f.from}</span> → {f.to}
              </span>
              <span>{f.when}</span>
            </div>
            <p className="mt-1.5 text-sm">“{f.text}”</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <Badge tone="brand" icon={Flag}>
                {f.flag}
              </Badge>
              <button type="button" className="min-h-11 cursor-pointer px-1 text-sm font-semibold text-brand hover:underline">
                Xem bản gốc
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">Mỗi lần xem bản gốc đều được ghi vào nhật ký hệ thống.</p>
    </Section>
  );
}

export function OwnerHome() {
  const k = owner.kpis;
  return (
    <>
      <Greeting
        name={owner.firstName}
        summary={
          <>
            Có <strong className="text-ink">3 việc chờ duyệt</strong> và <strong className="text-ink">2 tin nhắn bị gắn cờ</strong>. Hệ thống có 1 mục
            cần chú ý.
          </>
        }
      />
      <div className="grid grid-cols-2 gap-(--gap) lg:grid-cols-4">
        <Stat label="Doanh thu tháng 12" value={vnd(k.revenue)} note={k.revenueDelta} tone="success" icon={TrendingUp} />
        <Stat label="Công nợ" value={vnd(k.debt)} note={`${k.debtStudents} học viên còn nợ`} tone="warning" icon={Wallet} />
        <Stat label="Học viên đang học" value={String(k.activeStudents)} note={k.studentsDelta} tone="success" icon={Users} />
        <Stat label="Chuyên cần trung bình" value={`${k.attendance}%`} note="Mục tiêu ≥ 90%" tone="success" icon={CheckCircle2} />
      </div>
      <div className="mt-(--gap) grid grid-cols-1 gap-(--gap) lg:grid-cols-5">
        <div className="space-y-(--gap) lg:col-span-3">
          <Approvals />
          <SystemHealth />
        </div>
        <div className="space-y-(--gap) lg:col-span-2">
          <RevenueChart />
          <Flagged />
          <Classes />
        </div>
      </div>
    </>
  );
}
