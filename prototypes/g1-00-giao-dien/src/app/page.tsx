"use client";
/**
 * [VI] Trang mở đầu của bản mẫu G1-00: giới thiệu 2 hướng giao diện (mỗi thẻ tự vẽ bằng token của hướng đó),
 *      chọn hướng rồi vào trang chủ của 1 trong 4 vai trò, hoặc xem so sánh song song.
 * [EN] G1-00 prototype landing: presents the 2 UI directions (each card renders with its own direction's tokens),
 *      pick one then open any of the 4 role homes, or open the side-by-side comparison.
 * @req 2A.5
 */
import Link from "next/link";
import { ArrowRight, BookOpenCheck, Check, ClipboardCheck, Columns2, GraduationCap, HandCoins } from "lucide-react";
import { PrototypeBar, ROLES, Seal, type RoleKey } from "@/components/app-shell";
import { usePrototype, type Direction } from "@/components/prototype-provider";
import { Badge, cx } from "@/components/ui";

const DIRECTIONS: { key: Direction; name: string; mood: string; points: string[]; swatches: string[] }[] = [
  {
    key: "a",
    name: "A · Mực & Son",
    mood: "Ấm, thanh lịch, có chất văn hóa Trung Hoa",
    points: ["Nền giấy ấm, tiêu đề có chân", "Nút màu mực, điểm nhấn đỏ son như con dấu", "Khoảng thở rộng, bo góc mềm"],
    swatches: ["bg-bg", "bg-surface", "bg-primary", "bg-brand", "bg-success", "bg-warning"],
  },
  {
    key: "b",
    name: "B · Ngọc bích",
    mood: "Hiện đại, gọn gàng, kiểu phần mềm quản lý",
    points: ["Nền trắng xám, thanh bên tối", "Màu chính xanh ngọc, chữ không chân", "Dày thông tin hơn, bo góc nhỏ"],
    swatches: ["bg-bg", "bg-sidebar", "bg-primary", "bg-info", "bg-success", "bg-warning"],
  },
];

const ROLE_INFO: Record<RoleKey, { icon: typeof HandCoins; sees: string }> = {
  "chu-trung-tam": { icon: HandCoins, sees: "Việc chờ duyệt (duyệt 1 chạm), doanh thu, tình trạng hệ thống, tin bị gắn cờ" },
  "giao-vu": { icon: ClipboardCheck, sees: "Việc hôm nay, tìm nhanh Ctrl+K, giao dịch chưa khớp, công nợ, lịch hẹn" },
  "giao-vien": { icon: GraduationCap, sees: "Buổi dạy hôm nay, điểm danh ≤ 30 giây, nhóm lớp" },
  "hoc-vien": { icon: BookOpenCheck, sees: "Buổi học tới, đóng học phí 2 chạm tới mã QR, chuyên cần, từ mới" },
};

export default function Landing() {
  const { dir, setDir } = usePrototype();
  return (
    <div className="min-h-dvh">
      <PrototypeBar />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
        <div className="flex items-center gap-4">
          <Seal size="lg" />
          <div>
            <p className="text-sm text-muted">Bản mẫu G1-00 · Hệ thống quản lý trung tâm tiếng Trung</p>
            <h1 className="font-heading text-3xl sm:text-4xl">Chọn hướng giao diện</h1>
          </div>
        </div>
        <p className="mt-4 max-w-2xl text-muted">
          Hai hướng dùng chung bố cục và tính năng, chỉ khác màu, kiểu chữ, độ thoáng. Bấm chọn một hướng rồi mở trang chủ của từng vai trò. Phím tắt{" "}
          <kbd className="rounded border border-line bg-surface-2 px-1.5 text-xs font-semibold">D</kbd> đổi hướng ở bất kỳ trang nào.
        </p>

        <div className="mt-8 grid gap-5 md:grid-cols-2">
          {DIRECTIONS.map((d) => {
            const active = dir === d.key;
            return (
              <button
                key={d.key}
                type="button"
                data-dir={d.key}
                onClick={() => setDir(d.key)}
                aria-pressed={active}
                className={cx(
                  "group cursor-pointer rounded-card border-2 bg-bg p-1.5 text-left text-ink transition-colors",
                  active ? "border-brand" : "border-transparent hover:border-line",
                )}
              >
                <div className="rounded-card border border-line bg-surface p-(--pad) shadow-card">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-heading text-2xl">{d.name}</p>
                    {active ? (
                      <Badge tone="brand" icon={Check}>
                        Đang xem
                      </Badge>
                    ) : (
                      <Badge>Bấm để chọn</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-muted">{d.mood}</p>
                  <div className="mt-4 flex gap-2">
                    {d.swatches.map((s) => (
                      <span key={s} className={cx("size-9 rounded-ctl border border-line", s)} />
                    ))}
                  </div>
                  <ul className="mt-4 space-y-1.5 text-sm">
                    {d.points.map((p) => (
                      <li key={p} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden /> {p}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-5 flex flex-wrap items-center gap-2 rounded-ctl bg-surface-2 p-3">
                    <span className="inline-flex min-h-10 items-center rounded-ctl bg-primary px-4 text-sm font-semibold text-primary-fg">Đóng học phí</span>
                    <Badge tone="success">Đã thanh toán</Badge>
                    <Badge tone="danger">Quá 3 ngày</Badge>
                    <span lang="zh-CN" className="ml-auto font-hanzi text-2xl font-bold">
                      汉语
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <h2 className="font-heading mt-12 text-2xl">Mở trang chủ theo vai trò</h2>
        <p className="mt-1 text-muted">Mỗi vai trò mở app ra là thấy việc của mình hôm nay.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(ROLES) as RoleKey[]).map((k) => {
            const Icon = ROLE_INFO[k].icon;
            return (
              <Link
                key={k}
                href={`/${k}`}
                className="group flex flex-col rounded-card border border-line bg-surface p-(--pad) shadow-card transition-colors hover:border-brand"
              >
                <span className="flex size-11 items-center justify-center rounded-ctl bg-brand-soft text-brand">
                  <Icon className="size-6" aria-hidden />
                </span>
                <p className="font-heading mt-3 text-lg">{ROLES[k].label}</p>
                <p className="mt-1 flex-1 text-sm text-muted">{ROLE_INFO[k].sees}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
                  Mở trang chủ <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
              </Link>
            );
          })}
        </div>

        <Link
          href="/so-sanh?role=hoc-vien"
          className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-ctl bg-primary px-5 font-semibold text-primary-fg hover:opacity-90"
        >
          <Columns2 className="size-5" aria-hidden /> So sánh A và B song song
        </Link>
      </main>
    </div>
  );
}
