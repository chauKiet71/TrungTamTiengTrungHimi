"use client";
/**
 * [VI] Các màn còn lại theo phong cách bản 2: Đồng ý của phụ huynh (thẻ chờ với tab Phiếu giấy / Mã SMS, bảng ghi nhận gần đây),
 *      Tình trạng hệ thống (10 mục có mức, bảng ngưỡng, nhóm lỗi), trang Tôi (hồ sơ, giao diện, đăng xuất), Bảo mật tài khoản (2FA, mã dự phòng).
 * [EN] Remaining screens in version-2 style: parental consent (pending cards with Paper/SMS tabs, recent records), system health
 *      (10 checks with levels, thresholds, error groups), the "Me" page (profile, theme, sign out), account security (2FA, recovery codes).
 */
import { useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Clock,
  FileSignature,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Sun,
  UserRound,
} from "lucide-react";
import { Btn, HealthDot } from "@/components/bits";
import { Avatar, Card, Dialog, Field, Info, Input, Notice, PageHead, Pill, Shell, type PillTone } from "@/components/shell";
import { RecoveryCodes } from "@/screens/auth";

const PENDING = [
  { name: "Lâm Tuệ Nhi", code: "HV0102", age: 14, parent: "Lâm Văn Tài (Bố)", phone: "09•• ••• •21", since: "3 ngày" },
  { name: "Hoàng Khánh Linh", code: "HV0152", age: 15, parent: "Ngô Thị Hạnh (Mẹ)", phone: "09•• ••• •56", since: "Hôm nay" },
];

function ConsentCard({ p }: { p: (typeof PENDING)[number] }) {
  const [tab, setTab] = useState<"paper" | "sms">("paper");
  const [sent, setSent] = useState(false);
  return (
    <section className="rounded-xl border border-line bg-white">
      <div className="flex items-start gap-3 border-b border-line p-4">
        <Avatar name={p.name} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {p.name} <span className="font-normal text-muted">· {p.age} tuổi</span>
          </p>
          <p className="text-sm text-muted">
            <span className="font-mono">{p.code}</span> · PH {p.parent}
          </p>
        </div>
        <Pill tone="warn">Chờ {p.since}</Pill>
      </div>
      <div className="flex gap-1 border-b border-line px-4 pt-2" role="tablist">
        {(
          [
            ["paper", "Phiếu giấy", FileSignature],
            ["sms", "Mã SMS", Smartphone],
          ] as const
        ).map(([k, l, Icon]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`-mb-px flex min-h-10 cursor-pointer items-center gap-1.5 border-b-2 px-3 text-sm font-semibold ${tab === k ? "border-red-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            <Icon className="size-4" aria-hidden /> {l}
          </button>
        ))}
      </div>
      <div className="space-y-3 p-4">
        {tab === "paper" ? (
          <>
            <p className="text-sm text-muted">Phụ huynh ký phiếu đồng ý tại trung tâm. Giữ bản giấy trong hồ sơ.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ngày ký" required>
                <Input type="date" defaultValue="2026-12-19" />
              </Field>
              <Field label="Số phiếu" hint="Ghi ở góc phải phiếu.">
                <Input placeholder="PDY-2026-0xx" />
              </Field>
            </div>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-[#222]" />
              Tôi đã thấy chữ ký của phụ huynh trên phiếu.
            </label>
            <Btn icon={Check} className="rounded-lg!">
              Ghi nhận đồng ý
            </Btn>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">
              Gửi mã 6 số tới {p.phone}. Phụ huynh đọc mã cho bạn qua điện thoại. Mã hết hạn sau 10 phút.
            </p>
            {sent ? (
              <>
                <Notice tone="ok" icon={Send}>
                  Đã gửi mã lúc 10:42. Gửi lại được sau 59 giây.
                </Notice>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="w-40">
                    <Field label="Mã phụ huynh đọc">
                      <Input inputMode="numeric" maxLength={6} placeholder="______" className="num text-center font-mono text-lg tracking-[0.4em]" />
                    </Field>
                  </div>
                  <Btn icon={Check} className="rounded-lg!">
                    Xác nhận mã
                  </Btn>
                </div>
              </>
            ) : (
              <Btn variant="dark" icon={Send} className="rounded-lg!" onClick={() => setSent(true)}>
                Gửi mã SMS
              </Btn>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** [VI] Đồng ý của phụ huynh. [EN] Parental consent. */
export function DongYPhuHuynh() {
  return (
    <Shell role="staff" active="students" wide>
      <PageHead title="Đồng ý của phụ huynh" sub="Học viên dưới 18 tuổi chỉ đăng nhập được sau khi phụ huynh đồng ý." />
      <div className="flex items-center gap-2">
        <h2 className="font-heading text-lg font-black">Đang chờ</h2>
        <span className="num rounded bg-red px-1.5 text-xs font-bold text-ink">2</span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
        {PENDING.map((p) => (
          <ConsentCard key={p.code} p={p} />
        ))}
      </div>
      <Card title="Ghi nhận gần đây" right={<span className="text-sm text-muted">30 ngày</span>}>
        <table className="hidden w-full text-sm md:table">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="px-4 py-2 font-medium">Học viên</th>
              <th className="px-2 py-2 font-medium">Phụ huynh</th>
              <th className="px-2 py-2 font-medium">Cách</th>
              <th className="px-2 py-2 font-medium">Ngày</th>
              <th className="px-4 py-2 font-medium">Người ghi</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["Lê Bảo An", "Lê Văn Phúc (Bố)", "Mã SMS", "17/12/2026", "Trần Thị Lan"],
              ["Phạm Gia Hân", "Phạm Thị Thu (Mẹ)", "Phiếu giấy", "10/12/2026", "Lê Thu Hằng"],
              ["Đặng Tuấn Kiệt", "Đặng Văn Long (Bố)", "Phiếu giấy", "02/12/2026", "Trần Thị Lan"],
            ].map((r) => (
              <tr key={r[0]} className="border-t border-line">
                <td className="px-4 py-2.5 font-semibold">{r[0]}</td>
                <td className="px-2 py-2.5">{r[1]}</td>
                <td className="px-2 py-2.5">
                  <Pill tone={r[2] === "Mã SMS" ? "dark" : "muted"}>{r[2]}</Pill>
                </td>
                <td className="num px-2 py-2.5">{r[3]}</td>
                <td className="px-4 py-2.5 text-muted">{r[4]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="divide-y divide-line md:hidden">
          {[
            ["Lê Bảo An", "Mã SMS", "17/12/2026"],
            ["Phạm Gia Hân", "Phiếu giấy", "10/12/2026"],
            ["Đặng Tuấn Kiệt", "Phiếu giấy", "02/12/2026"],
          ].map((r) => (
            <li key={r[0]} className="flex items-center gap-2 px-4 py-3 text-sm">
              <span className="flex-1 font-semibold">{r[0]}</span>
              <Pill tone={r[1] === "Mã SMS" ? "dark" : "muted"}>{r[1]}</Pill>
              <span className="num text-muted">{r[2]}</span>
            </li>
          ))}
        </ul>
      </Card>
    </Shell>
  );
}

type Lv = "ok" | "warn" | "bad" | "none";
const LV: Record<Lv, { label: string; tone: PillTone; dot: "ok" | "warn" | "bad" }> = {
  ok: { label: "Ổn", tone: "ok", dot: "ok" },
  warn: { label: "Cần chú ý", tone: "warn", dot: "warn" },
  bad: { label: "Có sự cố", tone: "bad", dot: "bad" },
  none: { label: "Chưa có số liệu", tone: "muted", dot: "warn" },
};

const CHECKS: { name: string; lv: Lv; value: string; note: string }[] = [
  { name: "Máy chủ ứng dụng", lv: "ok", value: "Chạy 41 ngày", note: "Phản hồi trung bình 180 ms" },
  { name: "Cơ sở dữ liệu", lv: "ok", value: "12 ms", note: "Dung lượng 2,1/20 GB" },
  { name: "Sao lưu hằng đêm", lv: "ok", value: "02:00 hôm nay", note: "Thử khôi phục: 01/12, đạt" },
  { name: "Hàng đợi gửi tin", lv: "warn", value: "37 tin chờ", note: "Ngưỡng chú ý: 20 tin chờ quá 5 phút" },
  { name: "Tin nhắn Zalo", lv: "bad", value: "Lỗi 14 lần", note: "Mã truy cập Zalo OA hết hạn từ 09:12" },
  { name: "Gửi SMS", lv: "ok", value: "99,2% thành công", note: "Số dư 412.000 đ" },
  { name: "Đối soát ngân hàng", lv: "ok", value: "10:30 hôm nay", note: "Lần chạy kế: 11:00" },
  { name: "Lỗi trên app", lv: "warn", value: "23 lỗi / 24 giờ", note: "3 nhóm lỗi mới" },
  { name: "Chứng chỉ HTTPS", lv: "ok", value: "Còn 64 ngày", note: "Tự gia hạn" },
  { name: "Lưu trữ tệp", lv: "none", value: "—", note: "Chưa nối số liệu" },
];

/** [VI] Tình trạng hệ thống. [EN] System health. */
export function HeThong() {
  const count = (l: Lv) => CHECKS.filter((c) => c.lv === l).length;
  return (
    <Shell role="owner" active="system" wide>
      <PageHead
        title="Tình trạng hệ thống"
        sub="Cập nhật lúc 10:42 · tự làm mới mỗi phút"
        actions={
          <Btn variant="ghost" icon={RefreshCw} className="rounded-lg!">
            Làm mới
          </Btn>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(["ok", "warn", "bad", "none"] as Lv[]).map((l) => (
          <div key={l} className={`rounded-xl border bg-white p-4 ${l === "bad" ? "border-red-ink" : "border-line"}`}>
            <p className="flex items-center gap-2 text-sm text-muted">
              <HealthDot tone={LV[l].dot} /> {LV[l].label}
            </p>
            <p className="num mt-1 font-heading text-3xl font-black">{count(l)}</p>
          </div>
        ))}
      </div>
      <Notice tone="bad" icon={AlertTriangle}>
        <p className="font-semibold">Tin nhắn Zalo: mã truy cập Zalo OA hết hạn từ 09:12.</p>
        <p>Nhắc lịch học và học phí qua Zalo đang không gửi được; hệ thống đã chuyển sang SMS. Vào Zalo OA lấy mã mới rồi dán vào phần Cài đặt.</p>
      </Notice>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card title="10 mục theo dõi">
          <ul className="divide-y divide-line">
            {CHECKS.map((c) => (
              <li key={c.name} className="flex items-center gap-3 px-4 py-3">
                <HealthDot tone={LV[c.lv].dot} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{c.name}</span>
                  <span className="block text-xs text-muted">{c.note}</span>
                </span>
                <span className="num hidden text-right text-sm sm:block">{c.value}</span>
                <Pill tone={LV[c.lv].tone}>{LV[c.lv].label}</Pill>
              </li>
            ))}
          </ul>
        </Card>
        <div className="space-y-4">
          <Card title="Ngưỡng cảnh báo">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="px-4 py-2 font-medium">Mục</th>
                  <th className="px-2 py-2 font-medium">Cần chú ý</th>
                  <th className="px-4 py-2 font-medium">Có sự cố</th>
                </tr>
              </thead>
              <tbody className="num">
                {[
                  ["Phản hồi", "> 800 ms", "> 3 s"],
                  ["Tin chờ gửi", "> 20", "> 200"],
                  ["Lỗi / 24 giờ", "> 10", "> 100"],
                  ["Sao lưu", "trễ 2 giờ", "trễ 26 giờ"],
                  ["HTTPS", "< 14 ngày", "< 3 ngày"],
                ].map((r) => (
                  <tr key={r[0]} className="border-t border-line">
                    <td className="px-4 py-2">{r[0]}</td>
                    <td className="px-2 py-2 text-orange-ink">{r[1]}</td>
                    <td className="px-4 py-2 text-red-deep">{r[2]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card title="Nhóm lỗi 24 giờ qua">
            <ul className="divide-y divide-line text-sm">
              {[
                ["Zalo OA: token expired", 14, "Mới"],
                ["Tải ảnh hồ sơ quá 5 MB", 6, "Mới"],
                ["Hết phiên khi đang lưu", 3, "Mới"],
              ].map(([m, n, t]) => (
                <li key={m as string} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{m}</span>
                  <Pill tone="warn">{t}</Pill>
                  <span className="num w-8 text-right font-semibold">{n}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </Shell>
  );
}

/** [VI] Trang Tôi (đang xem với vai Học viên). [EN] "Me" page, student view. */
export function Toi() {
  const [theme, setTheme] = useState("system");
  return (
    <Shell role="student" active="me">
      <PageHead title="Tôi" />
      <Card pad>
        <div className="flex items-center gap-4">
          <Avatar name="Nguyễn Minh Anh" size="lg" />
          <div className="min-w-0">
            <h2 className="font-heading text-xl font-black">Nguyễn Minh Anh</h2>
            <p className="text-sm text-muted">
              Học viên · <span className="font-mono">HV0087</span>
            </p>
            <p className="mt-1 text-sm">HSK3 · Tối 2-4-6</p>
          </div>
        </div>
      </Card>
      <Card title="Hồ sơ">
        <dl className="divide-y divide-line">
          <Info k="Tên đăng nhập">
            <span className="font-mono">hv.minhanh</span>
          </Info>
          <Info k="Ngày sinh">14/05/2009</Info>
          <Info k="Phụ huynh">Nguyễn Văn Hùng (Bố)</Info>
        </dl>
        <p className="border-t border-line px-4 py-2.5 text-xs text-muted">Thông tin sai? Báo Giáo vụ để sửa.</p>
      </Card>
      <Card title="Giao diện" pad>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Giao diện">
          {(
            [
              ["light", "Sáng", Sun],
              ["dark", "Tối", Moon],
              ["system", "Theo máy", Monitor],
            ] as const
          ).map(([k, l, Icon]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={theme === k}
              onClick={() => setTheme(k)}
              className={`flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border text-sm font-semibold ${theme === k ? "border-ink bg-ink text-white" : "border-line hover:bg-mist"}`}
            >
              <Icon className="size-5" aria-hidden /> {l}
            </button>
          ))}
        </div>
      </Card>
      <Card>
        <ul className="divide-y divide-line">
          {[
            [KeyRound, "Đổi mật khẩu"],
            [ShieldCheck, "Bảo mật tài khoản"],
            [UserRound, "Điều khoản sử dụng"],
          ].map(([Icon, l]) => {
            const I = Icon as typeof KeyRound;
            return (
              <li key={l as string}>
                <a href="#" className="flex min-h-13 items-center gap-3 px-4 text-sm font-medium hover:bg-mist">
                  <I className="size-4.5 text-muted" aria-hidden /> <span className="flex-1">{l as string}</span>
                  <ChevronRight className="size-4 text-muted" aria-hidden />
                </a>
              </li>
            );
          })}
        </ul>
      </Card>
      <Btn variant="ghost" icon={LogOut} className="w-full rounded-lg! text-red-deep!">
        Đăng xuất
      </Btn>
    </Shell>
  );
}

/** [VI] Bảo mật tài khoản (Chủ TT). [EN] Account security (owner). */
export function BaoMat() {
  const [dlg, setDlg] = useState<"confirm" | "codes" | null>(null);
  return (
    <Shell role="owner" active="me">
      <PageHead back="Tôi" title="Bảo mật tài khoản" />
      <Card title="Xác thực hai lớp" right={<Pill tone="ok">Đang bật</Pill>}>
        <div className="flex items-start gap-3 p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-ok-soft text-ok">
            <ShieldCheck className="size-5" aria-hidden />
          </span>
          <div className="text-sm">
            <p className="font-semibold">Ứng dụng xác thực trên điện thoại</p>
            <p className="text-muted">Bật từ 02/03/2026. Mỗi lần đăng nhập trên máy lạ cần mã 6 số.</p>
          </div>
        </div>
        <p className="border-t border-line px-4 py-2.5 text-xs text-muted">Chủ trung tâm và Giáo vụ bắt buộc bật, không tắt được.</p>
      </Card>
      <Card title="Mã dự phòng" right={<Pill tone="warn">Còn 3/10 mã</Pill>}>
        <div className="space-y-3 p-4">
          <p className="text-sm">Dùng khi mất điện thoại. Mỗi mã dùng được một lần.</p>
          <Notice tone="warn" icon={AlertTriangle}>
            Sắp hết mã. Hãy tạo bộ mã mới và cất ở nơi an toàn.
          </Notice>
          <Btn variant="dark" icon={RefreshCw} className="rounded-lg!" onClick={() => setDlg("confirm")}>
            Tạo bộ mã mới
          </Btn>
        </div>
      </Card>
      <Card title="Phiên đăng nhập">
        <ul className="divide-y divide-line text-sm">
          {[
            [Monitor, "Chrome trên Windows", "Máy này · Hà Nội", true],
            [Smartphone, "Safari trên iPhone", "Hôm qua 21:14 · Hà Nội", false],
          ].map(([Icon, n, s, cur]) => {
            const I = Icon as typeof Monitor;
            return (
              <li key={n as string} className="flex items-center gap-3 px-4 py-3">
                <I className="size-5 text-muted" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{n as string}</span>
                  <span className="flex items-center gap-1 text-xs text-muted">
                    <Clock className="size-3" aria-hidden /> {s as string}
                  </span>
                </span>
                {cur ? <Pill tone="dark">Đang dùng</Pill> : <Btn variant="ghost" size="sm" className="rounded-lg!">Đăng xuất</Btn>}
              </li>
            );
          })}
        </ul>
      </Card>
      {dlg === "confirm" ? (
        <Dialog
          title="Tạo bộ mã dự phòng mới?"
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn variant="ghost" className="rounded-lg!" onClick={() => setDlg(null)}>
                Hủy
              </Btn>
              <Btn className="rounded-lg!" onClick={() => setDlg("codes")}>
                Tạo bộ mã mới
              </Btn>
            </>
          }
        >
          <p className="text-sm">3 mã cũ còn lại sẽ hết dùng ngay. Nhập mã 6 số trong ứng dụng xác thực để tiếp tục.</p>
          <Field label="Mã xác thực">
            <Input inputMode="numeric" maxLength={6} placeholder="______" className="num text-center font-mono text-lg tracking-[0.4em]" />
          </Field>
        </Dialog>
      ) : null}
      {dlg === "codes" ? (
        <Dialog title="Bộ mã dự phòng mới" onClose={() => setDlg(null)} footer={<Btn className="rounded-lg!" onClick={() => setDlg(null)}>Tôi đã lưu xong</Btn>}>
          <RecoveryCodes />
        </Dialog>
      ) : null}
    </Shell>
  );
}
