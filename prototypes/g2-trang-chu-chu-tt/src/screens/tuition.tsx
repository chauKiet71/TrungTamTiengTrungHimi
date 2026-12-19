"use client";
/**
 * [VI] Bản mẫu nhóm Học phí (chưa có code): cài đặt học phí của Chủ TT (G2-12), học phí của HV (G2-10), trang thanh toán VietQR
 *      tự cập nhật (G2-15), giao dịch và đối soát của Giáo vụ (G2-18), chuyển lớp và bảo lưu có quy đổi tiền (G2-21).
 * [EN] Prototype for tuition (not built yet): owner tuition settings, student fees, VietQR payment page with auto status,
 *      staff transactions and reconciliation, class transfer and deferral with money conversion.
 */
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Banknote, Check, CheckCircle2, Copy, Landmark, Loader2, Lock, PauseCircle, Pencil, Plus, Repeat, Save, Search } from "lucide-react";
import { Btn } from "@/components/bits";
import { Card, Chips, Dialog, Field, Info, Input, Notice, PageHead, Pill, Select, Shell } from "@/components/shell";

function Toggle({ on, label }: { on: boolean; label: string }) {
  const [v, setV] = useState(on);
  return (
    <button type="button" role="switch" aria-checked={v} aria-label={label} onClick={() => setV(!v)} className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors ${v ? "bg-ok" : "bg-line"}`}>
      <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${v ? "left-6" : "left-1"}`} />
    </button>
  );
}

/** [VI] Cài đặt học phí (chỉ Chủ TT). [EN] Tuition settings, owner only. */
export function CaiDatHocPhi() {
  const [bank, setBank] = useState(false);
  return (
    <Shell role="owner" active="finance">
      <PageHead title="Cài đặt học phí" sub="Chỉ Chủ trung tâm xem và sửa. Mỗi thay đổi đều được ghi lại." />
      <Card title="Bảng giá" right={<Btn variant="ghost" size="sm" icon={Plus} className="rounded-lg!">Thêm khóa</Btn>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="px-4 py-2 font-medium">Khóa học</th>
                <th className="px-2 py-2 text-right font-medium">Số buổi</th>
                <th className="px-2 py-2 text-right font-medium">Trọn khóa</th>
                <th className="px-4 py-2 text-right font-medium">Mỗi buổi</th>
              </tr>
            </thead>
            <tbody className="num">
              {[
                ["HSK1", 24, "3.600.000", "150.000"],
                ["HSK2", 30, "4.800.000", "160.000"],
                ["HSK3", 36, "7.200.000", "200.000"],
                ["HSK4", 40, "9.600.000", "240.000"],
                ["Thiếu nhi A1–A2", 32, "4.480.000", "140.000"],
                ["Giao tiếp B1", 24, "5.040.000", "210.000"],
              ].map(([c, n, full, per]) => (
                <tr key={c as string} className="border-t border-line">
                  <td className="px-4 py-2.5 font-semibold">{c}</td>
                  <td className="px-2 py-2.5 text-right">{n}</td>
                  <td className="px-2 py-2.5 text-right font-semibold">{full} đ</td>
                  <td className="px-4 py-2.5 text-right text-muted">{per} đ</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        <Card title="Giảm giá và chia đợt" pad>
          <div className="space-y-4">
            <Field label="Giáo vụ được giảm tối đa" hint="Giảm nhiều hơn mức này cần Chủ TT duyệt.">
              <div className="flex items-center gap-2">
                <Input defaultValue="10" inputMode="numeric" className="num w-24 text-right" />
                <span className="text-sm">%</span>
              </div>
            </Field>
            <Field label="Chia đợt mặc định">
              <Select defaultValue="3 đợt">
                <option>Đóng 1 lần</option>
                <option>2 đợt</option>
                <option>3 đợt</option>
                <option>Theo tháng</option>
              </Select>
            </Field>
            <label className="flex items-center justify-between gap-3 text-sm">
              Giảm 5% khi đóng trọn khóa
              <Toggle on label="Giảm khi đóng trọn khóa" />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm">
              Giảm 10% cho anh chị em ruột
              <Toggle on={false} label="Giảm anh chị em" />
            </label>
          </div>
        </Card>
        <Card title="Nhắc học phí" pad>
          <div className="space-y-4">
            <Field label="Nhắc trước hạn" hint="Mỗi đợt nhắc đúng một lần ở mỗi mốc.">
              <div className="flex flex-wrap gap-1.5">
                {["7 ngày", "3 ngày", "1 ngày", "Đúng hạn", "Quá 3 ngày"].map((d, i) => (
                  <span key={d} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${i === 2 ? "bg-mist text-muted" : "bg-ink text-white"}`}>
                    {d}
                  </span>
                ))}
              </div>
            </Field>
            <Field label="Giờ gửi">
              <Input type="time" defaultValue="19:00" className="w-32" />
            </Field>
            <p className="text-xs text-muted">Không nhắc HV đang bảo lưu và đợt đã đóng đủ.</p>
          </div>
        </Card>
      </div>
      <Card title="Phương thức thanh toán">
        <ul className="divide-y divide-line">
          {[
            ["Chuyển khoản (VietQR, tự đối soát)", true],
            ["Tiền mặt tại quầy", true],
            ["Quẹt thẻ tại quầy", false],
          ].map(([l, on]) => (
            <li key={l as string} className="flex min-h-13 items-center gap-3 px-4 text-sm">
              <span className="flex-1">{l as string}</span>
              <Toggle on={on as boolean} label={l as string} />
            </li>
          ))}
        </ul>
        <div className="border-t border-line p-4">
          <dl className="overflow-hidden rounded-lg border border-line">
            <Info k="Ngân hàng">Vietcombank</Info>
            <Info k="Số tài khoản">
              <span className="num font-mono">•••• •••• 8826</span>
            </Info>
            <Info k="Chủ tài khoản">HO KINH DOANH HIMI CHINESE</Info>
          </dl>
          <Btn variant="ghost" size="sm" icon={Lock} className="mt-3 rounded-lg!" onClick={() => setBank(true)}>
            Sửa tài khoản nhận tiền
          </Btn>
        </div>
      </Card>
      {bank ? (
        <Dialog
          title="Xác nhận lại để sửa tài khoản"
          onClose={() => setBank(false)}
          footer={
            <>
              <Btn variant="ghost" className="rounded-lg!" onClick={() => setBank(false)}>
                Hủy
              </Btn>
              <Btn className="rounded-lg!" onClick={() => setBank(false)}>
                Tiếp tục
              </Btn>
            </>
          }
        >
          <p className="text-sm">Đây là tài khoản HV chuyển học phí vào. Nhập mã 6 số trong ứng dụng xác thực để tiếp tục.</p>
          <Field label="Mã xác thực">
            <Input inputMode="numeric" maxLength={6} placeholder="______" className="num text-center font-mono text-lg tracking-[0.4em]" />
          </Field>
          <Notice tone="warn" icon={AlertTriangle}>
            Sau khi đổi, Giáo vụ nhận thông báo và mã QR cũ của mọi đợt chưa đóng được tạo lại.
          </Notice>
        </Dialog>
      ) : null}
      <div className="sticky bottom-16 z-10 flex justify-end gap-2 rounded-xl border border-line bg-white/95 p-3 backdrop-blur lg:bottom-4">
        <Btn icon={Save} className="rounded-lg!">
          Lưu cài đặt
        </Btn>
      </div>
    </Shell>
  );
}

/** [VI] Học phí của HV. [EN] Student's fees. */
export function HocPhiCuaToi() {
  return (
    <Shell role="student" active="finance">
      <PageHead title="Học phí" sub="HSK3 · Tối 2-4-6 · 7.200.000 đ, chia 3 đợt" />
      <section className="rounded-xl bg-ink p-5 text-white">
        <p className="text-sm text-white/60">Cần đóng</p>
        <p className="num mt-1 font-heading text-4xl font-black">2.400.000 đ</p>
        <p className="mt-1 text-sm">Đợt 3/3 · hạn 05/01/2027 · còn 17 ngày</p>
        <Btn icon={ArrowRight} className="mt-4 w-full rounded-lg! sm:w-auto">
          Đóng học phí
        </Btn>
      </section>
      <Card title="Các đợt">
        <ol className="divide-y divide-line">
          {[
            ["Đợt 1", "2.400.000 đ", "Đã đóng 12/09/2026 · chuyển khoản", "ok"],
            ["Đợt 2", "2.400.000 đ", "Đã đóng 03/11/2026 · tiền mặt", "ok"],
            ["Đợt 3", "2.400.000 đ", "Hạn 05/01/2027", "wait"],
          ].map(([n, m, s, st]) => (
            <li key={n} className="flex items-center gap-3 px-4 py-3">
              <span className={`grid size-9 shrink-0 place-items-center rounded-full ${st === "ok" ? "bg-ok-soft text-ok" : "bg-orange-soft text-orange-ink"}`}>
                {st === "ok" ? <Check className="size-4" aria-hidden /> : <Banknote className="size-4" aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{n}</span>
                <span className="block text-xs text-muted">{s}</span>
              </span>
              <span className="num font-semibold">{m}</span>
            </li>
          ))}
        </ol>
      </Card>
      <Card title="Biên nhận">
        <ul className="divide-y divide-line text-sm">
          {["BN-2026-0912-014 · 2.400.000 đ", "BN-2026-1103-031 · 2.400.000 đ"].map((r) => (
            <li key={r}>
              <a href="#" className="flex min-h-12 items-center gap-2 px-4 font-mono text-xs hover:bg-mist">
                {r}
                <span className="ml-auto font-sans text-sm font-semibold text-red-ink">Xem</span>
              </a>
            </li>
          ))}
        </ul>
      </Card>
    </Shell>
  );
}

function Qr() {
  const cells = Array.from({ length: 21 * 21 }, (_, i) => {
    const x = i % 21;
    const y = Math.floor(i / 21);
    const finder = (a: number, b: number) => x >= a && x < a + 7 && y >= b && y < b + 7 && (x === a || x === a + 6 || y === b || y === b + 6 || (x >= a + 2 && x <= a + 4 && y >= b + 2 && y <= b + 4));
    if (finder(0, 0) || finder(14, 0) || finder(0, 14)) return true;
    if ((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)) return false;
    return (x * 7 + y * 13 + x * y) % 3 === 0;
  });
  return (
    <div className="grid aspect-square w-full max-w-56 grid-cols-[repeat(21,1fr)] rounded-lg bg-white p-3" role="img" aria-label="Mã VietQR">
      {cells.map((on, i) => (
        <span key={i} className={on ? "bg-ink" : ""} />
      ))}
    </div>
  );
}

function CopyRow({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center gap-3 px-4 py-2.5 text-sm">
      <dt className="w-24 shrink-0 text-muted">{k}</dt>
      <dd className={`min-w-0 flex-1 font-semibold ${mono ? "font-mono tracking-wide" : ""}`}>{v}</dd>
      <button type="button" onClick={() => setDone(true)} className="flex min-h-9 cursor-pointer items-center gap-1 rounded-md px-2 text-sm font-semibold text-red-ink hover:bg-mist">
        {done ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />} {done ? "Đã chép" : "Chép"}
      </button>
    </div>
  );
}

/** [VI] Trang thanh toán VietQR, tự cập nhật khi tiền về. [EN] VietQR payment page that updates when money arrives. */
export function ThanhToan() {
  const [paid, setPaid] = useState(false);
  const [sec, setSec] = useState(0);
  useEffect(() => {
    if (paid) return;
    const t = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paid]);
  return (
    <Shell role="student" active="finance">
      <PageHead back="Học phí" title="Đóng học phí" sub="Đợt 3/3 · HSK3 · Tối 2-4-6" />
      {paid ? (
        <Card pad>
          <div className="flex flex-col items-center py-6 text-center">
            <CheckCircle2 className="size-14 text-ok" aria-hidden />
            <h2 className="mt-3 font-heading text-2xl font-black">Đã nhận 2.400.000 đ</h2>
            <p className="mt-1 text-sm text-muted">Lúc 10:47 · 19/12/2026 · biên nhận BN-2026-1219-007</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Btn variant="ghost" className="rounded-lg!">
                Xem biên nhận
              </Btn>
              <Btn className="rounded-lg!">Về trang chủ</Btn>
            </div>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[auto_minmax(0,1fr)]">
          <div className="flex flex-col items-center gap-3 rounded-xl bg-ink p-5 text-white">
            <Qr />
            <p className="text-center text-sm text-white/70">Mở app ngân hàng, quét mã. Số tiền và nội dung đã điền sẵn.</p>
          </div>
          <div className="space-y-4">
            <Card title="Hoặc chuyển khoản tay">
              <dl className="divide-y divide-line">
                <CopyRow k="Ngân hàng" v="Vietcombank" />
                <CopyRow k="Số tài khoản" v="0451 0000 88826" mono />
                <CopyRow k="Chủ TK" v="HO KINH DOANH HIMI CHINESE" />
                <CopyRow k="Số tiền" v="2.400.000" mono />
                <CopyRow k="Nội dung" v="HM7K2QXP" mono />
              </dl>
            </Card>
            <Notice tone="warn" icon={AlertTriangle}>
              Ghi đúng nội dung <b className="font-mono">HM7K2QXP</b> để hệ thống tự nhận tiền. Sai nội dung thì Giáo vụ phải khớp tay, chậm hơn.
            </Notice>
            <div className="flex items-center gap-3 rounded-xl border border-line bg-white p-4">
              <Loader2 className="size-5 animate-spin text-muted" aria-hidden />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">Đang chờ tiền về…</p>
                <p className="num text-muted">Trang tự cập nhật · đã chờ {sec} giây</p>
              </div>
              <button type="button" onClick={() => setPaid(true)} className="cursor-pointer rounded-md border border-dashed border-line px-2 py-1 text-xs text-muted hover:text-ink">
                Giả lập tiền về
              </button>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}

const UNMATCHED = [
  { id: "1", m: "2.400.000 đ", memo: "NGUYEN THI HUONG CK HOC PHI", t: "10:12 hôm nay", hint: "Lê Bảo An (HV0169) · đợt 1 · 2.400.000 đ" },
  { id: "2", m: "1.800.000 đ", memo: "CHUYEN TIEN", t: "09:47 hôm nay", hint: "" },
  { id: "3", m: "3.600.000 đ", memo: "HP THANG 12 MINH ANH HM7K2QX", t: "Hôm qua 20:31", hint: "Nguyễn Minh Anh (HV0087) · mã gần đúng HM7K2QXP" },
];

function MatchDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const tx = UNMATCHED.find((u) => u.id === id)!;
  return (
    <Dialog
      title="Khớp giao dịch"
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" className="rounded-lg!" onClick={onClose}>
            Hủy
          </Btn>
          <Btn className="rounded-lg!" onClick={onClose}>
            Khớp vào khoản thu
          </Btn>
        </>
      }
    >
      <div className="rounded-lg bg-mist p-3 text-sm">
        <p className="num text-lg font-black">{tx.m}</p>
        <p className="font-mono text-xs">{tx.memo}</p>
        <p className="text-xs text-muted">{tx.t}</p>
      </div>
      <Field label="Học viên">
        <label className="flex h-11 items-center gap-2 rounded-lg border border-line px-3">
          <Search className="size-4 text-muted" aria-hidden />
          <input defaultValue={tx.hint ? tx.hint.split(" · ")[0] : ""} placeholder="Tìm theo họ tên hoặc mã HV" className="min-w-0 flex-1 outline-none" />
        </label>
      </Field>
      <Field label="Khoản thu">
        <Select defaultValue="1">
          <option value="1">HSK3 · đợt 3/3 · 2.400.000 đ · hạn 05/01</option>
          <option value="2">Phí tài liệu · 300.000 đ</option>
        </Select>
      </Field>
      <Field label="Ghi chú" required hint="Ghi vào lịch sử, Chủ TT xem được.">
        <Input placeholder="Ví dụ: mẹ HV chuyển, đã gọi xác nhận" />
      </Field>
    </Dialog>
  );
}

/** [VI] Giao dịch và đối soát (Giáo vụ). [EN] Transactions and reconciliation (staff). */
export function GiaoDich() {
  const [tab, setTab] = useState("unmatched");
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Shell role="staff" active="finance" wide>
      <PageHead title="Giao dịch" sub="Đối soát SePay lần cuối 10:30 · lần tới 10:45" />
      <Chips
        label="Mục"
        value={tab}
        onChange={setTab}
        items={[
          { key: "unmatched", label: "Chưa khớp", count: 3 },
          { key: "todo", label: "Cần xử lý", count: 1 },
          { key: "day", label: "Theo ngày" },
          { key: "remind", label: "Lịch sử nhắc" },
        ]}
      />
      {tab === "unmatched" ? (
        <Card>
          <ul className="divide-y divide-line">
            {UNMATCHED.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-mist">
                  <Landmark className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="num block font-black">{u.m}</span>
                  <span className="block truncate font-mono text-xs">{u.memo}</span>
                  <span className="block text-xs text-muted">
                    {u.t} · {u.hint ? <span className="text-ink">Gợi ý: {u.hint}</span> : "Không có gợi ý"}
                  </span>
                </span>
                <Btn size="sm" variant={u.hint ? "dark" : "ghost"} className="rounded-lg!" onClick={() => setOpen(u.id)}>
                  {u.hint ? "Khớp theo gợi ý" : "Khớp tay"}
                </Btn>
              </li>
            ))}
          </ul>
        </Card>
      ) : tab === "todo" ? (
        <Card pad>
          <p className="font-semibold">Tiền thừa 200.000 đ · Trịnh Gia Bảo (HV0121)</p>
          <p className="text-sm text-muted">Chuyển 2.600.000 đ cho đợt 2.400.000 đ · 18/12 21:04</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn variant="dark" className="rounded-lg!">
              Trừ vào đợt sau
            </Btn>
            <Btn variant="ghost" className="rounded-lg!">
              Đề xuất hoàn tiền
            </Btn>
          </div>
          <p className="mt-2 text-xs text-muted">Hoàn tiền cần Chủ TT duyệt.</p>
        </Card>
      ) : tab === "day" ? (
        <Card>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="px-4 py-2 font-medium">Ngày</th>
                <th className="px-2 py-2 text-right font-medium">Số giao dịch</th>
                <th className="px-2 py-2 text-right font-medium">Tự khớp</th>
                <th className="px-4 py-2 text-right font-medium">Tổng tiền</th>
              </tr>
            </thead>
            <tbody className="num">
              {[
                ["19/12", 6, 4, "14.400.000"],
                ["18/12", 11, 10, "27.600.000"],
                ["17/12", 8, 8, "19.200.000"],
              ].map((r) => (
                <tr key={r[0] as string} className="border-t border-line">
                  <td className="px-4 py-2.5 font-semibold">{r[0]}</td>
                  <td className="px-2 py-2.5 text-right">{r[1]}</td>
                  <td className="px-2 py-2.5 text-right">{r[2]}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{r[3]} đ</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-line text-sm">
            {[
              ["19:00 18/12", "Nhắc 3 ngày trước hạn", "12 HV", "Đã gửi 12"],
              ["19:00 15/12", "Nhắc 7 ngày trước hạn", "18 HV", "Đã gửi 17 · 1 lỗi"],
            ].map((r) => (
              <li key={r[0]} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="num w-28 text-muted">{r[0]}</span>
                <span className="flex-1 font-semibold">{r[1]}</span>
                <span>{r[2]}</span>
                <Pill tone={r[3].includes("lỗi") ? "warn" : "ok"}>{r[3]}</Pill>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {open ? <MatchDialog id={open} onClose={() => setOpen(null)} /> : null}
    </Shell>
  );
}

/** [VI] Chuyển lớp và bảo lưu (Giáo vụ). [EN] Class transfer and deferral (staff). */
export function ChuyenLop() {
  const [mode, setMode] = useState("move");
  return (
    <Shell role="staff" active="students">
      <PageHead back="Nguyễn Minh Anh" title="Chuyển lớp và bảo lưu" sub="HV0087 · HSK3 · Tối 2-4-6 · đã học 24/36 buổi" />
      <Chips
        label="Việc"
        value={mode}
        onChange={setMode}
        items={[
          { key: "move", label: "Chuyển lớp" },
          { key: "pause", label: "Bảo lưu" },
        ]}
      />
      {mode === "move" ? (
        <>
          <Card title="Lớp mới" pad>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Chuyển sang lớp" required>
                <Select defaultValue="HSK4 · Cuối tuần">
                  <option>HSK3 · Sáng 3-5-7 (cùng khóa)</option>
                  <option>HSK4 · Cuối tuần</option>
                </Select>
              </Field>
              <Field label="Học từ buổi" required>
                <Input type="date" defaultValue="2027-01-09" />
              </Field>
            </div>
          </Card>
          <Card title="Quy đổi tiền">
            <dl className="divide-y divide-line">
              <Info k="Còn lại ở lớp cũ">12 buổi × 200.000 đ = 2.400.000 đ</Info>
              <Info k="Đã đóng cho phần còn lại">2.400.000 đ (đã đóng đủ 3 đợt)</Info>
              <Info k="Lớp mới cần">16 buổi × 240.000 đ = 3.840.000 đ</Info>
            </dl>
            <div className="flex flex-wrap items-center gap-3 border-t-2 border-ink px-4 py-3">
              <span className="flex-1 font-semibold">Phải đóng thêm</span>
              <span className="num font-heading text-2xl font-black text-red-deep">1.440.000 đ</span>
            </div>
            <p className="border-t border-line px-4 py-2.5 text-xs text-muted">2.400.000 đ còn lại được trừ vào lớp mới. Hệ thống tạo khoản bổ sung 1.440.000 đ, hạn 7 ngày, và nhắc như khoản thường.</p>
          </Card>
          <div className="flex justify-end">
            <Btn icon={Repeat} className="rounded-lg!">
              Chuyển lớp
            </Btn>
          </div>
        </>
      ) : (
        <>
          <Card title="Bảo lưu" pad>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Từ ngày" required>
                <Input type="date" defaultValue="2026-12-21" />
              </Field>
              <Field label="Đến ngày" required hint="Tối đa 6 tháng.">
                <Input type="date" defaultValue="2027-02-28" />
              </Field>
            </div>
            <div className="mt-4">
              <Field label="Lý do" required>
                <Input defaultValue="Đi du học hè 2 tháng" />
              </Field>
            </div>
          </Card>
          <Notice tone="info" icon={PauseCircle}>
            Giữ 12 buổi còn lại (2.400.000 đ) vào số dư của HV. Tạm dừng nhắc học phí. Giáo vụ được nhắc 14 ngày trước ngày hết bảo lưu để xếp lớp.
          </Notice>
          <div className="flex justify-end">
            <Btn icon={PauseCircle} className="rounded-lg!">
              Bảo lưu
            </Btn>
          </div>
        </>
      )}
      <Card title="Số dư học phí" right={<Btn variant="ghost" size="sm" icon={Pencil} className="rounded-lg!">Điều chỉnh</Btn>}>
        <dl className="divide-y divide-line">
          <Info k="Số dư hiện tại">
            <span className="num font-black">0 đ</span>
          </Info>
          <Info k="Lần đổi gần nhất">Chưa có</Info>
        </dl>
      </Card>
    </Shell>
  );
}
