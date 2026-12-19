"use client";
/**
 * [VI] Màn Giáo viên theo phong cách bản 2: danh sách (cột mức lương chỉ Chủ TT thấy, banner GV chưa có hồ sơ), hồ sơ (bằng cấp,
 *      hợp đồng có trạng thái, mức lương có hộp đặt lương, hộp cho nghỉ việc), biểu mẫu sửa hồ sơ, và "Hồ sơ của tôi" cho GV (không có lương người khác).
 * [EN] Teacher screens in version-2 style: list (salary column for owners only, banner for teachers without a profile), profile
 *      (qualifications, contract with status, salary with a set-rate dialog, end-employment dialog), edit form, and "My profile" for teachers.
 */
import { useState } from "react";
import { AlertTriangle, Award, BadgeDollarSign, FileText, Lock, Pencil, Plus, Save, UserMinus } from "lucide-react";
import { Btn } from "@/components/bits";
import { Avatar, Card, Chips, Dialog, Field, Info, Input, Notice, PageHead, Pill, SearchBox, Select, Shell, type PillTone } from "@/components/shell";

type Contract = "NOT_STARTED" | "ACTIVE" | "EXPIRING" | "EXPIRED";
const CT: Record<Contract, { label: string; tone: PillTone }> = {
  NOT_STARTED: { label: "Chưa bắt đầu", tone: "muted" },
  ACTIVE: { label: "Còn hiệu lực", tone: "ok" },
  EXPIRING: { label: "Sắp hết hạn", tone: "warn" },
  EXPIRED: { label: "Hết hạn", tone: "bad" },
};

const TEACHERS: { name: string; user: string; type: string; ct: Contract; classes: number; rate: string; left?: boolean; hsk: string }[] = [
  { name: "Lưu Thanh Mai", user: "gv.mai", type: "Toàn thời gian", ct: "ACTIVE", classes: 4, rate: "350.000 đ/buổi", hsk: "HSK6" },
  { name: "Trần Văn Nam", user: "gv.nam", type: "Bán thời gian", ct: "EXPIRING", classes: 3, rate: "280.000 đ/buổi", hsk: "HSK5" },
  { name: "Chu Đức Bình", user: "gv.binh", type: "Cộng tác viên", ct: "NOT_STARTED", classes: 0, rate: "Chưa đặt", hsk: "HSK5" },
  { name: "Hà Phương Thảo", user: "gv.thao", type: "Toàn thời gian", ct: "ACTIVE", classes: 5, rate: "12.000.000 đ/tháng", hsk: "HSK6" },
  { name: "Lý Minh Quân", user: "gv.quan", type: "Bán thời gian", ct: "EXPIRED", classes: 0, rate: "250.000 đ/buổi", hsk: "HSK4", left: true },
];

/** [VI] Danh sách giáo viên; owner=false để xem bản Giáo vụ (không có cột lương). [EN] Teacher list; owner=false hides the salary column. */
export function GiaoVien({ owner = true }: { owner?: boolean }) {
  const [f, setF] = useState("working");
  const rows = TEACHERS.filter((t) => (f === "working" ? !t.left : f === "left" ? t.left : true));
  return (
    <Shell role={owner ? "owner" : "staff"} active="teachers" wide>
      <PageHead title="Giáo viên" sub="12 giáo viên đang dạy" />
      <Notice tone="warn" icon={AlertTriangle}>
        <p className="font-semibold">1 tài khoản giáo viên chưa có hồ sơ.</p>
        <p className="mt-0.5">
          Nguyễn Hồng Vân (gv.van).{" "}
          <a href="#" className="font-semibold text-red-ink hover:underline">
            Tạo hồ sơ
          </a>
        </p>
      </Notice>
      <Card>
        <div className="space-y-3 border-b border-line p-4">
          <SearchBox placeholder="Tìm theo họ tên hoặc tên đăng nhập" />
          <Chips
            label="Trạng thái"
            value={f}
            onChange={setF}
            items={[
              { key: "working", label: "Đang dạy", count: 12 },
              { key: "left", label: "Đã nghỉ việc", count: 2 },
              { key: "all", label: "Tất cả", count: 14 },
            ]}
          />
        </div>
        <table className="hidden w-full text-sm md:table">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="px-4 py-2 font-medium">Giáo viên</th>
              <th className="px-2 py-2 font-medium">Loại hợp đồng</th>
              <th className="px-2 py-2 font-medium">Hợp đồng</th>
              <th className="px-2 py-2 text-right font-medium">Lớp đang dạy</th>
              {owner ? (
                <th className="px-4 py-2 text-right font-medium">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="size-3" aria-hidden /> Mức lương
                  </span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.user} className="cursor-pointer border-t border-line hover:bg-mist/50">
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <Avatar name={t.name} />
                    <div>
                      <p className="flex items-center gap-1.5 font-semibold">
                        {t.name} {t.left ? <Pill tone="muted">Đã nghỉ việc</Pill> : null}
                      </p>
                      <p className="font-mono text-xs text-muted">
                        {t.user} · {t.hsk}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-2 py-2.5">{t.type}</td>
                <td className="px-2 py-2.5">
                  <Pill tone={CT[t.ct].tone}>{CT[t.ct].label}</Pill>
                </td>
                <td className="num px-2 py-2.5 text-right">{t.classes}</td>
                {owner ? <td className={`num px-4 py-2.5 text-right ${t.rate === "Chưa đặt" ? "font-semibold text-red-deep" : ""}`}>{t.rate}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="divide-y divide-line md:hidden">
          {rows.map((t) => (
            <li key={t.user}>
              <a href="#" className="flex items-start gap-3 p-4">
                <Avatar name={t.name} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t.name}</span>
                  <span className="block text-xs text-muted">
                    {t.type} · {t.classes} lớp
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <Pill tone={CT[t.ct].tone}>{CT[t.ct].label}</Pill>
                    {owner ? <span className="num text-xs text-muted">{t.rate}</span> : null}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </Card>
      {owner ? <p className="flex items-center gap-1.5 text-xs text-muted"><Lock className="size-3" aria-hidden /> Cột mức lương chỉ Chủ trung tâm thấy. Giáo vụ xem danh sách này không có cột đó.</p> : null}
    </Shell>
  );
}

function SalaryDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState("Theo buổi");
  return (
    <Dialog
      title="Đặt mức lương"
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" className="rounded-lg!" onClick={onClose}>
            Hủy
          </Btn>
          <Btn className="rounded-lg!" onClick={onClose}>
            Lưu mức lương
          </Btn>
        </>
      }
    >
      <p className="text-sm text-muted">Trần Văn Nam · Bán thời gian</p>
      <Field label="Cách tính">
        <Select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option>Theo buổi</option>
          <option>Theo giờ</option>
          <option>Theo tháng</option>
        </Select>
      </Field>
      <Field label={kind === "Theo tháng" ? "Lương tháng (đồng)" : kind === "Theo giờ" ? "Đơn giá mỗi giờ (đồng)" : "Đơn giá mỗi buổi (đồng)"} required>
        <Input defaultValue="300.000" inputMode="numeric" className="num text-right" />
      </Field>
      <Field label="Áp dụng từ" required hint="Các buổi trước ngày này vẫn tính theo mức cũ.">
        <Input type="date" defaultValue="2027-01-01" />
      </Field>
      <Notice tone="info" icon={Lock}>
        Chỉ Chủ trung tâm thấy và sửa được mức lương. Mỗi lần đổi đều được ghi lại.
      </Notice>
    </Dialog>
  );
}

function LeaveDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      title="Cho Trần Văn Nam nghỉ việc?"
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" className="rounded-lg!" onClick={onClose}>
            Hủy
          </Btn>
          <Btn className="rounded-lg!" onClick={onClose}>
            Cho nghỉ việc
          </Btn>
        </>
      }
    >
      <Notice tone="bad" icon={AlertTriangle}>
        <p className="font-semibold">GV đang dạy 3 lớp. Hãy xếp GV khác cho các lớp này trước.</p>
        <p className="mt-1">HSK2 · Tối 3-5, Giao tiếp B1, Thiếu nhi A1</p>
      </Notice>
      <Field label="Ngày nghỉ việc" required>
        <Input type="date" defaultValue="2026-12-31" />
      </Field>
      <Field label="Lý do" required>
        <Input placeholder="Ví dụ: chuyển công tác" />
      </Field>
      <p className="text-sm text-muted">Tài khoản đăng nhập bị khóa từ ngày nghỉ việc. Hồ sơ và lịch sử dạy vẫn giữ.</p>
    </Dialog>
  );
}

function TeacherBody({ owner, self }: { owner: boolean; self?: boolean }) {
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        <Card title="Thông tin">
          <dl className="divide-y divide-line">
            <Info k="Ngày sinh">07/08/1990</Info>
            <Info k="Số điện thoại">0987 654 321</Info>
            <Info k="Email">nam.tran@himi.vn</Info>
            <Info k="Trình độ tiếng Trung">HSK5 · 2019</Info>
            <Info k="Ngày vào làm">01/06/2024</Info>
          </dl>
        </Card>
        <Card title="Hợp đồng" right={<Pill tone="warn">Sắp hết hạn</Pill>}>
          <dl className="divide-y divide-line">
            <Info k="Loại">Bán thời gian</Info>
            <Info k="Hiệu lực">01/01/2026 – 31/12/2026</Info>
            <Info k="Còn lại">
              <span className="font-semibold text-orange-ink">12 ngày</span>
            </Info>
            <Info k="Tệp hợp đồng">
              <a href="#" className="inline-flex items-center gap-1 text-red-ink hover:underline">
                <FileText className="size-3.5" aria-hidden /> HD-2026-014.pdf
              </a>
            </Info>
          </dl>
        </Card>
      </div>
      <Card title="Bằng cấp" right={self ? null : <Btn variant="ghost" size="sm" icon={Plus} className="rounded-lg!">Thêm</Btn>}>
        <ul className="divide-y divide-line">
          {[
            ["Cử nhân Ngôn ngữ Trung Quốc", "ĐH Hà Nội · 2012"],
            ["HSK cấp 5 (264/300)", "Hanban · 2019"],
            ["Chứng chỉ giảng dạy tiếng Trung quốc tế", "CTCSOL · 2021"],
          ].map(([t, s]) => (
            <li key={t} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-orange-soft text-orange-ink">
                <Award className="size-4.5" aria-hidden />
              </span>
              <span>
                <span className="block font-semibold">{t}</span>
                <span className="text-muted">{s}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>
      {owner ? (
        <Card title="Mức lương" right={<Pill tone="dark"><Lock className="size-3" aria-hidden /> Chỉ Chủ TT</Pill>}>
          <dl className="divide-y divide-line">
            <Info k="Hiện tại">
              <span className="num text-lg font-black">280.000 đ</span> <span className="text-muted">/ buổi</span>
            </Info>
            <Info k="Áp dụng từ">01/01/2026</Info>
            <Info k="Trước đó">
              <span className="num text-muted">250.000 đ/buổi (06/2024 – 12/2025)</span>
            </Info>
          </dl>
        </Card>
      ) : null}
      {self ? (
        <Notice tone="info" icon={Lock}>
          Muốn sửa thông tin? Nhờ Giáo vụ. Mức lương của bạn có trong phiếu lương hằng tháng.
        </Notice>
      ) : null}
    </>
  );
}

/** [VI] Hồ sơ giáo viên (Chủ TT xem). [EN] Teacher profile (owner view). */
export function HoSoGiaoVien() {
  const [dlg, setDlg] = useState<"salary" | "leave" | null>(null);
  return (
    <Shell role="owner" active="teachers">
      <PageHead back="Giáo viên" title="Trần Văn Nam" />
      <Card pad>
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name="Trần Văn Nam" size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-xl font-black">Trần Văn Nam</h2>
              <Pill tone="ok">Đang dạy</Pill>
            </div>
            <p className="text-sm text-muted">
              <span className="font-mono">gv.nam</span> · 3 lớp đang dạy · 412 buổi đã dạy
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn variant="soft" icon={BadgeDollarSign} className="rounded-lg!" onClick={() => setDlg("salary")}>
              Đặt mức lương
            </Btn>
            <Btn variant="dark" icon={Pencil} className="rounded-lg!">
              Sửa hồ sơ
            </Btn>
            <Btn variant="ghost" icon={UserMinus} className="rounded-lg!" onClick={() => setDlg("leave")}>
              Cho nghỉ việc
            </Btn>
          </div>
        </div>
      </Card>
      <TeacherBody owner />
      {dlg === "salary" ? <SalaryDialog onClose={() => setDlg(null)} /> : null}
      {dlg === "leave" ? <LeaveDialog onClose={() => setDlg(null)} /> : null}
    </Shell>
  );
}

/** [VI] Sửa hồ sơ giáo viên. [EN] Edit teacher profile. */
export function SuaGiaoVien() {
  return (
    <Shell role="owner" active="teachers">
      <PageHead back="Trần Văn Nam" title="Sửa hồ sơ giáo viên" />
      <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
        <Card title="Thông tin" pad>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Họ tên" required>
              <Input defaultValue="Trần Văn Nam" />
            </Field>
            <Field label="Ngày sinh">
              <Input type="date" defaultValue="1990-08-07" />
            </Field>
            <Field label="Số điện thoại" required>
              <Input defaultValue="0987 654 321" inputMode="tel" />
            </Field>
            <Field label="Email">
              <Input defaultValue="nam.tran@himi.vn" type="email" />
            </Field>
            <Field label="Trình độ tiếng Trung">
              <Select defaultValue="HSK5">
                {["HSK3", "HSK4", "HSK5", "HSK6", "Người bản ngữ"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </Field>
            <Field label="Ngày vào làm" required>
              <Input type="date" defaultValue="2024-06-01" />
            </Field>
          </div>
        </Card>
        <Card title="Hợp đồng" pad>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Loại hợp đồng" required>
              <Select defaultValue="Bán thời gian">
                <option>Toàn thời gian</option>
                <option>Bán thời gian</option>
                <option>Cộng tác viên</option>
              </Select>
            </Field>
            <Field label="Ngày bắt đầu" required>
              <Input type="date" defaultValue="2026-01-01" />
            </Field>
            <Field label="Ngày kết thúc" hint="Để trống nếu không thời hạn.">
              <Input type="date" defaultValue="2026-12-31" />
            </Field>
          </div>
        </Card>
        <Notice tone="info" icon={Lock}>
          Mức lương không sửa ở đây. Dùng nút “Đặt mức lương” trong hồ sơ để mỗi lần đổi đều có ngày áp dụng.
        </Notice>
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

/** [VI] Hồ sơ giáo viên của tôi (GV tự xem, chỉ đọc, không có lương). [EN] Teacher's own profile, read-only, no salary. */
export function HoSoCuaToi() {
  return (
    <Shell role="teacher" active="me">
      <PageHead back="Tôi" title="Hồ sơ giáo viên của tôi" />
      <Card pad>
        <div className="flex items-center gap-4">
          <Avatar name="Trần Văn Nam" size="lg" />
          <div>
            <h2 className="font-heading text-xl font-black">Trần Văn Nam</h2>
            <p className="text-sm text-muted">Bán thời gian · 3 lớp đang dạy</p>
          </div>
        </div>
      </Card>
      <Notice tone="warn" icon={AlertTriangle}>
        Hợp đồng của bạn hết hạn ngày 31/12/2026 (còn 12 ngày). Trung tâm sẽ liên hệ để gia hạn.
      </Notice>
      <TeacherBody owner={false} self />
    </Shell>
  );
}
