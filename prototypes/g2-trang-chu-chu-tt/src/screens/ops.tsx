"use client";
/**
 * [VI] Bản mẫu nhóm Vận hành (chưa có code): tài liệu lớp của GV (G2-08), Giáo vụ duyệt ảnh đại diện (G2-09),
 *      thông báo trong tài khoản HV (G2-13), nhập dữ liệu từ Excel 3 bước có kiểm tra từng dòng (G2-22).
 * [EN] Prototype for operations (not built yet): class materials, avatar approval, in-app notifications, Excel import with per-row checks.
 */
import { useState } from "react";
import { AlertTriangle, Bell, CalendarClock, Check, CheckCircle2, Download, FileSpreadsheet, FileText, Lock, Music, Upload, Wallet, X } from "lucide-react";
import { Btn } from "@/components/bits";
import { Card, Chips, Dialog, PageHead, Pill, Shell } from "@/components/shell";

/** [VI] Tài liệu lớp (GV). [EN] Class materials (teacher). */
export function TaiLieu() {
  return (
    <Shell role="teacher" active="classes">
      <PageHead back="HSK3 · Tối 2-4-6" title="Tài liệu lớp" sub="15 học viên tải được" />
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line bg-white p-6 text-center hover:border-ink/30">
        <Upload className="size-7 text-muted" aria-hidden />
        <span className="font-semibold">Chọn tệp hoặc kéo thả vào đây</span>
        <span className="text-xs text-muted">PDF, Word, ảnh, MP3 · tối đa 50 MB mỗi tệp</span>
        <input type="file" className="sr-only" />
      </label>
      <div className="flex items-center gap-3 rounded-xl border border-line bg-white p-3">
        <FileText className="size-5 text-muted" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">De-luyen-HSK3-so-5.pdf</p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-mist">
            <div className="h-full w-2/3 rounded-full bg-red" />
          </div>
        </div>
        <span className="num text-xs text-muted">67%</span>
      </div>
      <Card title="Đã tải lên" right={<span className="text-sm text-muted">8 tệp</span>}>
        <ul className="divide-y divide-line">
          {[
            [FileText, "Từ mới bài 19.pdf", "1,2 MB · hôm qua", "Bài 19"],
            [Music, "Nghe bài 18.mp3", "6,8 MB · 16/12", "Bài 18"],
            [FileText, "Ngữ pháp 把 câu.docx", "420 KB · 14/12", "Bài 17"],
            [FileText, "Đề kiểm tra giữa khóa.pdf", "860 KB · 10/12", "Kiểm tra"],
          ].map(([Icon, n, s, tag]) => {
            const I = Icon as typeof FileText;
            return (
              <li key={n as string} className="flex items-center gap-3 px-4 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-mist">
                  <I className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{n as string}</span>
                  <span className="block text-xs text-muted">{s as string}</span>
                </span>
                <Pill tone="muted">{tag as string}</Pill>
              </li>
            );
          })}
        </ul>
      </Card>
      <p className="flex items-start gap-1.5 text-xs text-muted">
        <Lock className="mt-px size-3 shrink-0" aria-hidden /> Chỉ thành viên lớp tải được. Mỗi lần tải dùng một liên kết tạm, hết hạn sau 5 phút.
      </p>
    </Shell>
  );
}

const AVATARS = [
  { id: "1", name: "Lâm Tuệ Nhi", role: "Học viên", color: "from-orange to-red" },
  { id: "2", name: "Trần Văn Nam", role: "Giáo viên", color: "from-ink to-muted" },
  { id: "3", name: "Đinh Thế Vinh", role: "Học viên", color: "from-red to-red-deep", flag: "Ảnh có chữ, có thể là số điện thoại" },
  { id: "4", name: "Hồ Thu Trang", role: "Học viên", color: "from-ok to-ink" },
];

/** [VI] Duyệt ảnh đại diện (Giáo vụ). [EN] Avatar approval (staff). */
export function DuyetAnh() {
  const [left, setLeft] = useState(AVATARS);
  const [reject, setReject] = useState<string | null>(null);
  return (
    <Shell role="staff" active="students" wide>
      <PageHead title="Duyệt ảnh đại diện" sub="Ảnh chưa duyệt chỉ chủ ảnh thấy. Người khác vẫn thấy chữ cái đầu tên." />
      {left.length === 0 ? (
        <Card pad>
          <div className="flex flex-col items-center py-8 text-center">
            <CheckCircle2 className="size-10 text-ok" aria-hidden />
            <p className="mt-2 font-semibold">Đã duyệt hết.</p>
          </div>
        </Card>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {left.map((a) => (
            <li key={a.id} className={`overflow-hidden rounded-xl border bg-white ${a.flag ? "border-red-ink" : "border-line"}`}>
              <div className={`grid aspect-square place-items-center bg-linear-to-br ${a.color}`}>
                <span className="font-heading text-5xl font-black text-white/90">{a.name.split(" ").at(-1)?.[0]}</span>
              </div>
              <div className="p-3">
                <p className="font-semibold">{a.name}</p>
                <p className="text-xs text-muted">{a.role} · gửi 2 giờ trước</p>
                {a.flag ? (
                  <p className="mt-1 flex items-start gap-1 text-xs font-semibold text-red-deep">
                    <AlertTriangle className="mt-px size-3 shrink-0" aria-hidden /> {a.flag}
                  </p>
                ) : null}
                <div className="mt-3 flex gap-2">
                  <Btn size="sm" variant="ghost" icon={X} className="flex-1 rounded-lg!" onClick={() => setReject(a.id)}>
                    Từ chối
                  </Btn>
                  <Btn size="sm" variant="dark" icon={Check} className="flex-1 rounded-lg!" onClick={() => setLeft(left.filter((x) => x.id !== a.id))}>
                    Duyệt
                  </Btn>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {reject ? (
        <Dialog
          title="Từ chối ảnh"
          onClose={() => setReject(null)}
          footer={
            <>
              <Btn variant="ghost" className="rounded-lg!" onClick={() => setReject(null)}>
                Hủy
              </Btn>
              <Btn
                className="rounded-lg!"
                onClick={() => {
                  setLeft(left.filter((x) => x.id !== reject));
                  setReject(null);
                }}
              >
                Từ chối và báo người gửi
              </Btn>
            </>
          }
        >
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-semibold">Lý do</legend>
            {["Ảnh có số điện thoại hoặc thông tin liên lạc", "Không phải ảnh chân dung", "Ảnh không phù hợp", "Khác"].map((r, i) => (
              <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line px-3 text-sm">
                <input type="radio" name="r" defaultChecked={i === 0} className="size-4 accent-[#222]" /> {r}
              </label>
            ))}
          </fieldset>
        </Dialog>
      ) : null}
    </Shell>
  );
}

const NOTES = [
  { id: "1", icon: Wallet, t: "Học phí đợt 3 đến hạn 05/01/2027", s: "2.400.000 đ · còn 17 ngày", when: "08:00", unread: true },
  { id: "2", icon: CalendarClock, t: "Lớp HSK3 nghỉ Thứ Năm 24/12", s: "GV ốm. Buổi bù: Thứ Bảy 26/12, 18:00", when: "Hôm qua", unread: true },
  { id: "3", icon: FileText, t: "Cô Mai đã đăng tài liệu mới", s: "Từ mới bài 19.pdf", when: "Hôm qua", unread: true },
  { id: "4", icon: CheckCircle2, t: "Đã nhận học phí đợt 2", s: "2.400.000 đ · biên nhận BN-2026-1103-031", when: "03/11", unread: false },
  { id: "5", icon: Bell, t: "Ảnh đại diện của bạn đã được duyệt", s: "", when: "28/10", unread: false },
];

/** [VI] Thông báo (HV). [EN] Notifications (student). */
export function ThongBao() {
  const [tab, setTab] = useState("all");
  const [read, setRead] = useState<string[]>([]);
  const list = NOTES.filter((n) => tab === "all" || (n.unread && !read.includes(n.id)));
  const unread = NOTES.filter((n) => n.unread && !read.includes(n.id)).length;
  return (
    <Shell role="student" active="home">
      <PageHead
        title="Thông báo"
        actions={
          unread ? (
            <Btn variant="ghost" size="sm" icon={Check} className="rounded-lg!" onClick={() => setRead(NOTES.map((n) => n.id))}>
              Đánh dấu đã đọc hết
            </Btn>
          ) : null
        }
      />
      <Chips
        label="Lọc"
        value={tab}
        onChange={setTab}
        items={[
          { key: "all", label: "Tất cả" },
          { key: "unread", label: "Chưa đọc", count: unread },
        ]}
      />
      <Card>
        {list.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">Bạn đã đọc hết thông báo.</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((n) => {
              const isUnread = n.unread && !read.includes(n.id);
              const I = n.icon;
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => setRead([...read, n.id])} className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left hover:bg-mist/50 ${isUnread ? "bg-red-tint/40" : ""}`}>
                    <span className={`grid size-10 shrink-0 place-items-center rounded-full ${isUnread ? "bg-ink text-white" : "bg-mist text-muted"}`}>
                      <I className="size-4.5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm ${isUnread ? "font-bold" : "font-medium"}`}>{n.t}</span>
                      {n.s ? <span className="block text-xs text-muted">{n.s}</span> : null}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="text-xs text-muted">{n.when}</span>
                      {isUnread ? <span className="size-2.5 rounded-full bg-red" aria-label="Chưa đọc" /> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </Shell>
  );
}

const ROWS: { n: number; name: string; phone: string; cls: string; err?: string; warn?: string }[] = [
  { n: 2, name: "Phạm Gia Hân", phone: "0903 112 334", cls: "Thiếu nhi A2" },
  { n: 3, name: "Đặng Tuấn Kiệt", phone: "0987 220 118", cls: "HSK2 · Tối 3-5" },
  { n: 4, name: "Nguyễn Minh Anh", phone: "0912 345 678", cls: "HSK3 · Tối 2-4-6", err: "SĐT trùng với HV0087 Nguyễn Minh Anh: bỏ qua để không tạo trùng" },
  { n: 5, name: "Bùi Thanh Tâm", phone: "09123", cls: "HSK1", err: "SĐT chưa đúng" },
  { n: 6, name: "Lý Gia Kỳ", phone: "0938 554 210", cls: "HSK5", warn: "Không có lớp “HSK5”: chỉ tạo hồ sơ, chưa xếp lớp" },
  { n: 7, name: "Võ Thảo My", phone: "0971 663 902", cls: "Giao tiếp B1" },
];

/** [VI] Nhập dữ liệu từ Excel (Chủ TT). [EN] Excel import (owner). */
export function NhapDuLieu() {
  const [step, setStep] = useState(3);
  const ok = 46;
  return (
    <Shell role="owner" active="students" wide>
      <PageHead title="Nhập dữ liệu từ Excel" sub="Kiểm tra hết từng dòng trước khi ghi. Tài khoản tạo ra chưa kích hoạt cho tới khi Giáo vụ gửi mật khẩu." />
      <ol className="flex gap-2">
        {["Chọn loại", "Tải tệp lên", "Kiểm tra", "Xong"].map((l, i) => (
          <li key={l} className="flex-1">
            <button type="button" onClick={() => setStep(i + 1)} className="w-full cursor-pointer text-left">
              <span className={`block h-1.5 rounded-full ${i + 1 <= step ? "scarf" : "bg-line"}`} />
              <span className={`mt-1.5 block text-xs font-semibold ${i + 1 === step ? "text-ink" : "text-muted"}`}>
                {i + 1}. {l}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {step === 1 ? (
        <Card pad>
          <div className="grid gap-2 sm:grid-cols-3">
            {["Học viên", "Giáo viên", "Khóa học", "Lớp học", "Xếp lớp", "Công nợ đầu kỳ"].map((t, i) => (
              <button key={t} type="button" onClick={() => setStep(2)} className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-lg border p-3 text-left ${i === 0 ? "border-ink bg-mist ring-1 ring-ink" : "border-line hover:border-ink/30"}`}>
                <FileSpreadsheet className="size-6 text-ok" aria-hidden />
                <span>
                  <span className="block font-semibold">{t}</span>
                  <span className="flex items-center gap-1 text-xs text-red-ink">
                    <Download className="size-3" aria-hidden /> Tải file mẫu
                  </span>
                </span>
              </button>
            ))}
          </div>
        </Card>
      ) : step === 2 ? (
        <button type="button" className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line bg-white p-10 text-center hover:border-ink/30" onClick={() => setStep(3)}>
          <Upload className="size-8 text-muted" aria-hidden />
          <span className="font-semibold">Chọn tệp .xlsx theo đúng file mẫu Học viên</span>
          <span className="text-xs text-muted">Tối đa 2.000 dòng mỗi lần</span>
        </button>
      ) : step === 3 ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            {[
              ["Hợp lệ", ok, "text-ok"],
              ["Cảnh báo", 1, "text-orange-ink"],
              ["Lỗi, bỏ qua", 2, "text-red-deep"],
            ].map(([l, n, c]) => (
              <div key={l as string} className="rounded-xl border border-line bg-white p-4">
                <p className="text-sm text-muted">{l}</p>
                <p className={`num font-heading text-3xl font-black ${c}`}>{n}</p>
              </div>
            ))}
          </div>
          <Card title="hoc-vien-2026.xlsx · 49 dòng" right={<Chips label="Lọc" value="issue" onChange={() => undefined} items={[{ key: "issue", label: "Có vấn đề", count: 3 }, { key: "all", label: "Tất cả", count: 49 }]} />}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="px-4 py-2 font-medium">Dòng</th>
                    <th className="px-2 py-2 font-medium">Họ tên</th>
                    <th className="px-2 py-2 font-medium">SĐT</th>
                    <th className="px-2 py-2 font-medium">Lớp</th>
                    <th className="px-4 py-2 font-medium">Kết quả</th>
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map((r) => (
                    <tr key={r.n} className={`border-t border-line ${r.err ? "bg-red-tint/50" : r.warn ? "bg-orange-soft/50" : ""}`}>
                      <td className="num px-4 py-2.5 text-muted">{r.n}</td>
                      <td className="px-2 py-2.5 font-semibold">{r.name}</td>
                      <td className="num px-2 py-2.5">{r.phone}</td>
                      <td className="px-2 py-2.5">{r.cls}</td>
                      <td className="px-4 py-2.5">
                        {r.err ? <span className="text-xs font-semibold text-red-deep">{r.err}</span> : r.warn ? <span className="text-xs font-semibold text-orange-ink">{r.warn}</span> : <Pill tone="ok">Hợp lệ</Pill>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <div className="flex flex-wrap justify-end gap-2">
            <Btn variant="ghost" icon={Download} className="rounded-lg!">
              Tải danh sách lỗi
            </Btn>
            <Btn icon={Check} className="rounded-lg!" onClick={() => setStep(4)}>
              Nhập {ok + 1} dòng hợp lệ
            </Btn>
          </div>
        </>
      ) : (
        <Card pad>
          <div className="flex flex-col items-center py-6 text-center">
            <CheckCircle2 className="size-12 text-ok" aria-hidden />
            <h2 className="mt-2 font-heading text-xl font-black">Đã nhập {ok + 1} học viên</h2>
            <p className="text-sm text-muted">Lô NHAP-2026-1219-01 · hủy được cả lô trong 24 giờ nếu nhập nhầm.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Btn variant="ghost" className="rounded-lg!">
                Hủy cả lô
              </Btn>
              <Btn className="rounded-lg!">Xem danh sách học viên</Btn>
            </div>
          </div>
        </Card>
      )}
    </Shell>
  );
}
