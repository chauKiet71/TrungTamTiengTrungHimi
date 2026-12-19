"use client";
/**
 * [VI] Màn Học viên theo phong cách bản 2: danh sách (tìm không dấu, lọc trạng thái, bảng/thẻ), hồ sơ (thông tin, phụ huynh
 *      ẩn số điện thoại tới khi bấm "Xem liên lạc", lớp đang học, hộp đổi trạng thái) và biểu mẫu sửa hồ sơ.
 * [EN] Student screens in version-2 style: list (accent-free search, status filter, table/cards), profile (info, guardian with phone
 *      hidden until "Xem liên lạc", current classes, status-change dialog) and the edit form.
 */
import { useState } from "react";
import { AlertTriangle, Eye, Pencil, Phone, RefreshCw, Save, UserPlus } from "lucide-react";
import { Btn } from "@/components/bits";
import { Avatar, Card, Chips, Dialog, Field, Info, Input, Notice, PageHead, Pager, Pill, SearchBox, Select, Shell, type PillTone } from "@/components/shell";

type St = "ACTIVE" | "RESERVED" | "DROPPED" | "COMPLETED";
const ST: Record<St, { label: string; tone: PillTone }> = {
  ACTIVE: { label: "Đang học", tone: "ok" },
  RESERVED: { label: "Bảo lưu", tone: "warn" },
  DROPPED: { label: "Đã nghỉ", tone: "muted" },
  COMPLETED: { label: "Hoàn thành", tone: "dark" },
};

const STUDENTS: { code: string; name: string; dob: string; st: St; cls: string; consent?: boolean }[] = [
  { code: "HV0087", name: "Nguyễn Minh Anh", dob: "14/05/2009", st: "ACTIVE", cls: "HSK3 · Tối 2-4-6" },
  { code: "HV0102", name: "Lâm Tuệ Nhi", dob: "02/09/2012", st: "ACTIVE", cls: "Thiếu nhi A2", consent: true },
  { code: "HV0115", name: "Đỗ Quang Huy", dob: "21/01/2001", st: "RESERVED", cls: "HSK4 · Cuối tuần" },
  { code: "HV0121", name: "Trịnh Gia Bảo", dob: "11/11/2010", st: "ACTIVE", cls: "HSK2 · Tối 3-5" },
  { code: "HV0133", name: "Phan Ngọc Ánh", dob: "30/06/1998", st: "ACTIVE", cls: "Giao tiếp B1" },
  { code: "HV0140", name: "Vũ Hải Đăng", dob: "08/03/2004", st: "DROPPED", cls: "—" },
  { code: "HV0152", name: "Hoàng Khánh Linh", dob: "19/07/2011", st: "ACTIVE", cls: "Thiếu nhi A2", consent: true },
  { code: "HV0061", name: "Bùi Đức Mạnh", dob: "25/12/1995", st: "COMPLETED", cls: "HSK3 (đã xong)" },
];

/** [VI] Danh sách học viên. [EN] Student list. */
export function HocVien() {
  const [st, setSt] = useState("all");
  const rows = STUDENTS.filter((s) => st === "all" || s.st === st);
  return (
    <Shell role="staff" active="students" wide>
      <PageHead
        title="Học viên"
        sub="168 học viên · 142 đang học"
        actions={
          <Btn icon={UserPlus} className="rounded-lg!">
            Thêm học viên
          </Btn>
        }
      />
      <Notice tone="warn" icon={AlertTriangle}>
        <span className="font-semibold">2 học viên dưới 18 tuổi đang chờ phụ huynh đồng ý.</span>{" "}
        <a href="#" className="font-semibold text-red-ink underline-offset-2 hover:underline">
          Ghi nhận đồng ý
        </a>
      </Notice>
      <Card>
        <div className="space-y-3 border-b border-line p-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <SearchBox placeholder="Tìm theo họ tên (gõ không dấu cũng được) hoặc mã HV" />
          </div>
          <Chips
            label="Trạng thái"
            value={st}
            onChange={setSt}
            items={[{ key: "all", label: "Tất cả", count: 168 }, ...(Object.keys(ST) as St[]).map((k) => ({ key: k, label: ST[k].label, count: { ACTIVE: 142, RESERVED: 9, DROPPED: 12, COMPLETED: 5 }[k] }))]}
          />
        </div>
        <table className="hidden w-full text-sm md:table">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="px-4 py-2 font-medium">Học viên</th>
              <th className="px-2 py-2 font-medium">Mã HV</th>
              <th className="px-2 py-2 font-medium">Ngày sinh</th>
              <th className="px-2 py-2 font-medium">Lớp đang học</th>
              <th className="px-4 py-2 font-medium">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.code} className="cursor-pointer border-t border-line hover:bg-mist/50">
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <Avatar name={s.name} />
                    <span className="font-semibold">{s.name}</span>
                  </div>
                </td>
                <td className="num px-2 py-2.5 font-mono text-muted">{s.code}</td>
                <td className="num px-2 py-2.5">{s.dob}</td>
                <td className="px-2 py-2.5">{s.cls}</td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    <Pill tone={ST[s.st].tone}>{ST[s.st].label}</Pill>
                    {s.consent ? <Pill tone="warn">Chờ PH đồng ý</Pill> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="divide-y divide-line md:hidden">
          {rows.map((s) => (
            <li key={s.code}>
              <a href="#" className="flex items-start gap-3 p-4">
                <Avatar name={s.name} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{s.name}</span>
                  <span className="block text-xs text-muted">
                    <span className="font-mono">{s.code}</span> · {s.dob}
                  </span>
                  <span className="mt-0.5 block text-sm">{s.cls}</span>
                  <span className="mt-1.5 flex flex-wrap gap-1">
                    <Pill tone={ST[s.st].tone}>{ST[s.st].label}</Pill>
                    {s.consent ? <Pill tone="warn">Chờ PH đồng ý</Pill> : null}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
        <Pager from={1} to={25} total={168} />
      </Card>
    </Shell>
  );
}

function StatusDialog({ onClose }: { onClose: () => void }) {
  const [to, setTo] = useState<St>("RESERVED");
  return (
    <Dialog
      title="Đổi trạng thái học viên"
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" className="rounded-lg!" onClick={onClose}>
            Hủy
          </Btn>
          <Btn className="rounded-lg!" onClick={onClose}>
            Lưu trạng thái
          </Btn>
        </>
      }
    >
      <p className="text-sm">
        Hiện tại: <Pill tone="ok">Đang học</Pill>
      </p>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold">Chuyển sang</legend>
        {(["RESERVED", "DROPPED", "COMPLETED"] as St[]).map((k) => (
          <label key={k} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 ${to === k ? "border-ink bg-mist" : "border-line"}`}>
            <input type="radio" name="st" checked={to === k} onChange={() => setTo(k)} className="size-4 accent-[#222]" />
            <span className="font-medium">{ST[k].label}</span>
          </label>
        ))}
      </fieldset>
      <Field label="Lý do" required hint="Ghi vào lịch sử hồ sơ. Giáo vụ và Chủ TT xem được.">
        <Input defaultValue="Đi du học hè 2 tháng, xin bảo lưu" />
      </Field>
      {to === "DROPPED" ? (
        <Notice tone="warn" icon={AlertTriangle}>
          HV sẽ được rút khỏi 1 lớp đang học. Học phí đã đóng không tự hoàn: tạo yêu cầu hoàn tiền riêng nếu cần.
        </Notice>
      ) : null}
    </Dialog>
  );
}

/** [VI] Hồ sơ học viên. [EN] Student profile. */
export function HoSoHocVien() {
  const [shown, setShown] = useState(false);
  const [dlg, setDlg] = useState(false);
  return (
    <Shell role="staff" active="students">
      <PageHead back="Học viên" title="Nguyễn Minh Anh" />
      <Card pad>
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name="Nguyễn Minh Anh" size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-xl font-black">Nguyễn Minh Anh</h2>
              <Pill tone="ok">Đang học</Pill>
            </div>
            <p className="text-sm text-muted">
              <span className="font-mono">HV0087</span> · 17 tuổi · Nhập học 03/2025
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn variant="ghost" icon={RefreshCw} className="rounded-lg!" onClick={() => setDlg(true)}>
              Đổi trạng thái
            </Btn>
            <Btn variant="dark" icon={Pencil} className="rounded-lg!">
              Sửa hồ sơ
            </Btn>
          </div>
        </div>
      </Card>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        <Card title="Thông tin">
          <dl className="divide-y divide-line">
            <Info k="Ngày sinh">14/05/2009</Info>
            <Info k="Giới tính">Nữ</Info>
            <Info k="Trường">THPT Chu Văn An</Info>
            <Info k="Nguồn biết đến">Bạn bè giới thiệu</Info>
            <Info k="Tài khoản">
              <span className="font-mono">hv.minhanh</span> · <Pill tone="ok">Hoạt động</Pill>
            </Info>
          </dl>
        </Card>
        <Card
          title="Phụ huynh"
          right={
            shown ? null : (
              <Btn variant="ghost" size="sm" icon={Eye} className="rounded-lg!" onClick={() => setShown(true)}>
                Xem liên lạc
              </Btn>
            )
          }
        >
          <dl className="divide-y divide-line">
            <Info k="Họ tên">Nguyễn Văn Hùng</Info>
            <Info k="Quan hệ">Bố</Info>
            <Info k="Số điện thoại">
              {shown ? (
                <a href="#" className="num inline-flex items-center gap-1 text-red-ink">
                  <Phone className="size-3.5" aria-hidden /> 0912 345 678
                </a>
              ) : (
                <span className="num text-muted">09•• ••• •78</span>
              )}
            </Info>
            <Info k="Đồng ý của phụ huynh">
              <Pill tone="ok">Đã ghi nhận 03/03/2025</Pill>
            </Info>
          </dl>
          {shown ? <p className="border-t border-line px-4 py-2 text-xs text-muted">Lượt xem này đã được ghi lại.</p> : null}
        </Card>
      </div>
      <Card title="Lớp đang học" right={<span className="text-sm text-muted">1 lớp</span>}>
        <ul className="divide-y divide-line">
          {[
            { n: "HSK3 · Tối 2-4-6", t: "Lưu Thanh Mai", p: "24/36 buổi", a: "96%" },
          ].map((c) => (
            <li key={c.n} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{c.n}</span>
                <span className="text-muted">GV {c.t}</span>
              </span>
              <span className="num text-muted">{c.p}</span>
              <Pill tone="ok">Chuyên cần {c.a}</Pill>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Lịch sử hồ sơ">
        <ol className="space-y-3 p-4 text-sm">
          {[
            ["12/09/2026", "Trần Thị Lan", "Thêm vào lớp HSK3 · Tối 2-4-6"],
            ["03/03/2025", "Trần Thị Lan", "Ghi nhận phụ huynh đồng ý (phiếu giấy)"],
            ["03/03/2025", "Trần Thị Lan", "Tạo hồ sơ"],
          ].map(([d, who, what]) => (
            <li key={d + what} className="flex gap-3">
              <span className="num w-24 shrink-0 text-muted">{d}</span>
              <span>
                {what} <span className="text-muted">· {who}</span>
              </span>
            </li>
          ))}
        </ol>
      </Card>
      {dlg ? <StatusDialog onClose={() => setDlg(false)} /> : null}
    </Shell>
  );
}

/** [VI] Sửa hồ sơ học viên. [EN] Edit student profile. */
export function SuaHocVien() {
  const [err, setErr] = useState(false);
  return (
    <Shell role="staff" active="students">
      <PageHead back="Nguyễn Minh Anh" title="Sửa hồ sơ học viên" sub={<span className="font-mono">HV0087</span>} />
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), setErr(true))}>
        {err ? (
          <Notice tone="bad" icon={AlertTriangle}>
            <p className="font-semibold">Chưa lưu được: còn 1 ô cần sửa.</p>
            <p>Những gì bạn đã nhập vẫn còn nguyên.</p>
          </Notice>
        ) : null}
        <Card title="Thông tin học viên" pad>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Họ tên" required>
              <Input defaultValue="Nguyễn Minh Anh" />
            </Field>
            <Field label="Ngày sinh" required>
              <Input type="date" defaultValue="2009-05-14" />
            </Field>
            <Field label="Giới tính">
              <Select defaultValue="Nữ">
                <option>Nam</option>
                <option>Nữ</option>
                <option>Không nêu</option>
              </Select>
            </Field>
            <Field label="Trường đang học">
              <Input defaultValue="THPT Chu Văn An" />
            </Field>
            <Field label="Số điện thoại học viên" error={err ? "Số điện thoại chưa đúng. Ví dụ: 0912 345 678" : undefined}>
              <Input defaultValue="0912 34" invalid={err} inputMode="tel" />
            </Field>
            <Field label="Nguồn biết đến">
              <Select defaultValue="Bạn bè giới thiệu">
                {["Bạn bè giới thiệu", "Facebook", "Tìm trên Google", "Đi ngang qua", "Khác"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </Field>
          </div>
        </Card>
        <Card title="Phụ huynh" pad>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Họ tên phụ huynh" required>
              <Input defaultValue="Nguyễn Văn Hùng" />
            </Field>
            <Field label="Quan hệ" required>
              <Select defaultValue="Bố">
                {["Bố", "Mẹ", "Ông", "Bà", "Người giám hộ"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </Field>
            <Field label="Số điện thoại" required>
              <Input defaultValue="0912 345 678" inputMode="tel" />
            </Field>
          </div>
        </Card>
        <Card title="Ghi chú nội bộ" pad>
          <Field label="Ghi chú" hint="Chỉ Giáo vụ và Chủ TT xem được. Không ghi thông tin sức khỏe.">
            <textarea rows={3} defaultValue="Muốn thi HSK3 tháng 3/2027." className="w-full rounded-lg border border-line p-3 text-[15px] outline-none focus:border-ink/50" />
          </Field>
        </Card>
        <div className="sticky bottom-16 z-10 flex justify-end gap-2 rounded-xl border border-line bg-white/95 p-3 backdrop-blur lg:bottom-4">
          <Btn variant="ghost" className="rounded-lg!">
            Hủy
          </Btn>
          <Btn type="submit" icon={Save} className="rounded-lg!">
            Lưu thay đổi
          </Btn>
        </div>
      </form>
    </Shell>
  );
}
