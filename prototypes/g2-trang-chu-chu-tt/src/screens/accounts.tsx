"use client";
/**
 * [VI] Màn Tài khoản theo phong cách bản 2: danh sách (tìm, lọc vai trò và trạng thái, bảng trên máy tính, thẻ trên điện thoại,
 *      hộp thao tác 2 bước: chọn việc rồi xác nhận, có kết quả mật khẩu tạm) và biểu mẫu tạo tài khoản (chọn vai trò bằng thẻ,
 *      gợi ý tên đăng nhập, khối học viên có phụ huynh khi dưới 18 tuổi, màn kết quả hiện mật khẩu tạm một lần).
 * [EN] Accounts screens in version-2 style: list (search, role/status filters, table on desktop, cards on phones, 2-step action
 *      dialog with a temp-password result) and the create form (role cards, username suggestion, student block with guardian under 18,
 *      a success panel showing the temporary password once).
 */
import { useMemo, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, ChevronRight, Copy, KeyRound, Lock, LockOpen, MoreHorizontal, Plus, ShieldOff, ShieldCheck, Timer, UserPlus } from "lucide-react";
import { Btn } from "@/components/bits";
import { Avatar, Card, Chips, Dialog, Field, Input, Notice, PageHead, Pager, Pill, SearchBox, Select, Shell, type PillTone } from "@/components/shell";

type Status = "ACTIVE" | "PENDING_CONSENT" | "LOCKED" | "DEACTIVATED";
const STATUS: Record<Status, { label: string; tone: PillTone }> = {
  ACTIVE: { label: "Hoạt động", tone: "ok" },
  PENDING_CONSENT: { label: "Chờ đồng ý", tone: "warn" },
  LOCKED: { label: "Đang khóa", tone: "bad" },
  DEACTIVATED: { label: "Ngừng hoạt động", tone: "muted" },
};

type Account = {
  id: string;
  name: string;
  user: string;
  role: "Chủ trung tâm" | "Giáo vụ" | "Giáo viên" | "Học viên";
  status: Status;
  last: string;
  me?: boolean;
  twoFa?: boolean;
  note?: string;
  pwLock?: number;
};

const ACCOUNTS: Account[] = [
  { id: "1", name: "Phạm Thu Hoa", user: "chu.hoa", role: "Chủ trung tâm", status: "ACTIVE", last: "Hôm nay 08:02", me: true, twoFa: true },
  { id: "2", name: "Trần Thị Lan", user: "giaovu.lan", role: "Giáo vụ", status: "ACTIVE", last: "Hôm nay 07:51", twoFa: true },
  { id: "3", name: "Lê Thu Hằng", user: "giaovu.hang", role: "Giáo vụ", status: "ACTIVE", last: "Hôm qua 17:30", twoFa: true, pwLock: 11 },
  { id: "4", name: "Lưu Thanh Mai", user: "gv.mai", role: "Giáo viên", status: "ACTIVE", last: "Hôm nay 06:40" },
  { id: "5", name: "Trần Văn Nam", user: "gv.nam", role: "Giáo viên", status: "ACTIVE", last: "18/12 21:14" },
  { id: "6", name: "Chu Đức Bình", user: "gv.binh", role: "Giáo viên", status: "ACTIVE", last: "Chưa đăng nhập", note: "Chưa đổi mật khẩu tạm" },
  { id: "7", name: "Nguyễn Minh Anh", user: "hv.minhanh", role: "Học viên", status: "ACTIVE", last: "Hôm nay 09:20" },
  { id: "8", name: "Lâm Tuệ Nhi", user: "hv.tuenhi", role: "Học viên", status: "PENDING_CONSENT", last: "Chưa đăng nhập" },
  { id: "9", name: "Đỗ Quang Huy", user: "hv.quanghuy", role: "Học viên", status: "LOCKED", last: "15/12 19:02", note: "Lý do: nghỉ giữa khóa, chờ hoàn phí" },
  { id: "10", name: "Vũ Hải Đăng", user: "hv.haidang", role: "Học viên", status: "DEACTIVATED", last: "02/11 20:45" },
];

const ROLE_FILTER = ["Tất cả", "Chủ trung tâm", "Giáo vụ", "Giáo viên", "Học viên"];

function LockedAdmins() {
  return (
    <Notice tone="bad" icon={AlertTriangle}>
      <p className="font-semibold">Một tài khoản quản trị đang bị khóa vì nhập sai mật khẩu 5 lần.</p>
      <p className="mt-1">Lê Thu Hằng (giaovu.hang), tự mở sau 11 phút</p>
      <p className="mt-1 text-muted">Gọi hỏi người đó. Nếu không phải họ nhập sai, có thể ai đó đang dò mật khẩu: đặt lại mật khẩu cho họ.</p>
    </Notice>
  );
}

type ActionKey = "lock" | "unlock" | "reset" | "clear" | "reset2fa";

function ActionsDialog({ a, onClose }: { a: Account; onClose: () => void }) {
  const [act, setAct] = useState<ActionKey | null>(null);
  const [done, setDone] = useState(false);
  const actions: { key: ActionKey; label: string; hint: string; icon: typeof Lock; danger?: boolean; show: boolean }[] = [
    { key: "clear", label: "Mở khóa sai mật khẩu", hint: `còn ${a.pwLock} phút`, icon: Timer, show: !!a.pwLock },
    { key: "reset", label: "Đặt lại mật khẩu", hint: "Tạo mật khẩu tạm, hiện một lần", icon: KeyRound, show: true },
    { key: "unlock", label: "Mở khóa", hint: "Cho đăng nhập lại", icon: LockOpen, show: a.status === "LOCKED" },
    { key: "lock", label: "Khóa tài khoản", hint: "Đăng xuất khỏi mọi thiết bị ngay", icon: Lock, danger: true, show: a.status !== "LOCKED" },
    { key: "reset2fa", label: "Đặt lại xác thực hai lớp", hint: "Chỉ Chủ TT", icon: ShieldOff, danger: true, show: !!a.twoFa && !a.me },
  ];
  const title = act === null ? a.name : act === "lock" ? `Khóa tài khoản của ${a.name}?` : act === "unlock" ? `Mở khóa tài khoản của ${a.name}?` : act === "reset" ? (done ? `Mật khẩu tạm của ${a.name}` : `Đặt lại mật khẩu cho ${a.name}?`) : act === "clear" ? `Cho ${a.name} đăng nhập lại ngay?` : `Đặt lại xác thực hai lớp cho ${a.name}?`;
  const confirm = { lock: "Khóa", unlock: "Mở khóa", reset: "Tạo mật khẩu tạm", clear: "Mở khóa ngay", reset2fa: "Đặt lại 2FA" };
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        act === null ? undefined : done ? (
          <Btn className="rounded-lg!" onClick={onClose}>
            Xong
          </Btn>
        ) : (
          <>
            <Btn variant="ghost" className="rounded-lg!" onClick={() => setAct(null)}>
              Quay lại
            </Btn>
            <Btn className="rounded-lg!" onClick={() => (act === "reset" ? setDone(true) : onClose())}>
              {confirm[act]}
            </Btn>
          </>
        )
      }
    >
      {act === null ? (
        <ul className="-mx-2 space-y-1">
          <li className="mb-2 px-2 text-sm text-muted">
            <span className="font-mono">{a.user}</span> · {a.role}
          </li>
          {actions
            .filter((x) => x.show)
            .map(({ key, label, hint, icon: Icon, danger }) => (
              <li key={key}>
                <button type="button" onClick={() => setAct(key)} className="flex min-h-13 w-full cursor-pointer items-center gap-3 rounded-lg px-2 text-left hover:bg-mist">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${danger ? "bg-red-soft text-red-deep" : "bg-mist text-ink"}`}>
                    <Icon className="size-4.5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm font-semibold ${danger ? "text-red-deep" : ""}`}>{label}</span>
                    <span className="block text-xs text-muted">{hint}</span>
                  </span>
                  <ChevronRight className="size-4 text-muted" aria-hidden />
                </button>
              </li>
            ))}
        </ul>
      ) : act === "lock" ? (
        <>
          <p className="text-sm">Người này bị đăng xuất khỏi mọi thiết bị ngay và không đăng nhập được cho tới khi mở khóa. Dữ liệu vẫn giữ nguyên.</p>
          <Field label="Lý do (không bắt buộc)">
            <Input placeholder="Ví dụ: nghỉ việc, nghi lộ mật khẩu" maxLength={200} />
          </Field>
        </>
      ) : act === "reset" && done ? (
        <>
          <div className="flex items-center gap-2 rounded-lg bg-ink p-4">
            <span className="num flex-1 font-mono text-xl tracking-wider text-white">k7rm-4xqe-p2wd</span>
            <Btn variant="soft" size="sm" icon={Copy} className="rounded-lg!">
              Chép mật khẩu
            </Btn>
          </div>
          <Notice tone="warn" icon={AlertTriangle}>
            <p className="font-semibold">Chỉ hiện lần này. Đóng hộp thoại là mất.</p>
            <p>Đưa trực tiếp cho người này, không nhắn vào nhóm chung.</p>
          </Notice>
        </>
      ) : act === "reset" ? (
        <p className="text-sm">Hệ thống tạo một mật khẩu tạm, chỉ hiện cho bạn một lần. Người này phải đổi mật khẩu ở lần đăng nhập tới và bị đăng xuất khỏi các thiết bị đang mở.</p>
      ) : act === "clear" ? (
        <p className="text-sm">
          Tài khoản đang tạm khóa 15 phút vì nhập sai mật khẩu 5 lần. Còn khoảng <b>{a.pwLock} phút</b> nữa mới tự mở.
        </p>
      ) : act === "unlock" ? (
        <p className="text-sm">Người này đăng nhập lại được ngay.</p>
      ) : (
        <p className="text-sm">Bộ mã xác thực và mã dự phòng cũ hết dùng. Lần đăng nhập tới, người này phải bật lại xác thực hai lớp từ đầu.</p>
      )}
    </Dialog>
  );
}

/** [VI] Danh sách tài khoản. [EN] Account list. */
export function TaiKhoan() {
  const [role, setRole] = useState("Tất cả");
  const [status, setStatus] = useState("all");
  const [open, setOpen] = useState<Account | null>(null);
  const rows = useMemo(() => ACCOUNTS.filter((a) => (role === "Tất cả" || a.role === role) && (status === "all" || a.status === status)), [role, status]);
  const filtered = role !== "Tất cả" || status !== "all";
  return (
    <Shell role="owner" active="accounts" wide>
      <PageHead
        back="Trang chủ"
        title="Tài khoản"
        sub="Tạo tài khoản, khóa khi cần, đặt lại mật khẩu cho người quên."
        actions={
          <Btn icon={UserPlus} className="rounded-lg!">
            Tạo tài khoản
          </Btn>
        }
      />
      <LockedAdmins />
      <Card>
        <div className="space-y-3 border-b border-line p-4">
          <SearchBox placeholder="Tìm theo họ tên hoặc tên đăng nhập" />
          <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:gap-4">
            <Chips label="Vai trò" value={role} onChange={setRole} items={ROLE_FILTER.map((r) => ({ key: r, label: r }))} />
            <span className="hidden h-6 w-px bg-line xl:block" aria-hidden />
            <Chips
              label="Trạng thái"
              value={status}
              onChange={setStatus}
              items={[{ key: "all", label: "Mọi trạng thái" }, ...Object.entries(STATUS).map(([k, v]) => ({ key: k, label: v.label, count: ACCOUNTS.filter((a) => a.status === k).length }))]}
            />
          </div>
        </div>
        <div className="flex items-center justify-between px-4 pt-3 pb-1">
          <h2 className="font-heading text-[15px] font-extrabold">{filtered ? "Kết quả" : "Mọi tài khoản"}</h2>
          <span className="text-sm text-muted">{rows.length} tài khoản</span>
        </div>
        {rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted">
            <p>Không có tài khoản nào khớp.</p>
            <button type="button" onClick={() => (setRole("Tất cả"), setStatus("all"))} className="mt-2 min-h-10 cursor-pointer font-semibold text-red-ink hover:underline">
              Bỏ bộ lọc
            </button>
          </div>
        ) : (
          <>
            <table className="hidden w-full text-sm md:table">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="px-4 py-2 font-medium">Người dùng</th>
                  <th className="px-2 py-2 font-medium">Vai trò</th>
                  <th className="px-2 py-2 font-medium">Trạng thái</th>
                  <th className="px-2 py-2 font-medium">Đăng nhập gần nhất</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} className="border-t border-line hover:bg-mist/50">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={a.name} />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 font-semibold whitespace-nowrap">
                            {a.name}
                            {a.me ? <Pill tone="dark">Bạn</Pill> : null}
                          </p>
                          <p className="font-mono text-xs text-muted">{a.user}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2.5">
                      <p className="whitespace-nowrap">{a.role}</p>
                      {a.role === "Chủ trung tâm" || a.role === "Giáo vụ" ? (
                        <p className={`flex items-center gap-1 text-xs ${a.twoFa ? "text-ok" : "text-red-deep"}`}>
                          <ShieldCheck className="size-3.5" aria-hidden /> {a.twoFa ? "2FA" : "Chưa bật 2FA"}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        <Pill tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Pill>
                        {a.pwLock ? <Pill tone="bad">Sai mật khẩu, khóa {a.pwLock} phút</Pill> : null}
                      </div>
                      {a.note ? <p className="mt-0.5 text-xs text-muted">{a.note}</p> : null}
                    </td>
                    <td className={`px-2 py-2.5 ${a.last === "Chưa đăng nhập" ? "text-muted" : ""}`}>{a.last}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Btn variant="ghost" size="sm" icon={MoreHorizontal} className="rounded-lg!" onClick={() => setOpen(a)}>
                        Thao tác
                      </Btn>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-line border-t border-line md:hidden">
              {rows.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => setOpen(a)} className="flex w-full cursor-pointer items-start gap-3 p-4 text-left">
                    <Avatar name={a.name} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                        {a.name} {a.me ? <Pill tone="dark">Bạn</Pill> : null}
                      </span>
                      <span className="block font-mono text-xs text-muted">
                        {a.user} · {a.role}
                      </span>
                      <span className="mt-1.5 flex flex-wrap gap-1">
                        <Pill tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Pill>
                        {a.pwLock ? <Pill tone="bad">Khóa {a.pwLock} phút</Pill> : null}
                      </span>
                      <span className="mt-1 block text-xs text-muted">{a.last}</span>
                    </span>
                    <MoreHorizontal className="size-5 text-muted" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            <Pager from={1} to={rows.length} total={rows.length + 132} />
          </>
        )}
      </Card>
      {open ? <ActionsDialog a={open} onClose={() => setOpen(null)} /> : null}
    </Shell>
  );
}

const ROLES = [
  { key: "owner", label: "Chủ trung tâm", hint: "Toàn quyền, xem tài chính, duyệt mọi việc." },
  { key: "staff", label: "Giáo vụ", hint: "Xếp lớp, thu học phí, quản lý HV và GV." },
  { key: "teacher", label: "Giáo viên", hint: "Điểm danh, nhập điểm, nhắn tin với lớp." },
  { key: "student", label: "Học viên", hint: "Xem lịch, điểm, học phí. Cần ngày sinh." },
] as const;

/** [VI] Biểu mẫu tạo tài khoản. [EN] Create-account form. */
export function TaoTaiKhoan() {
  const [role, setRole] = useState<(typeof ROLES)[number]["key"]>("student");
  const [name, setName] = useState("Lê Bảo An");
  const [dob, setDob] = useState("2011-03-08");
  const [done, setDone] = useState(false);
  const age = dob ? 2026 - Number(dob.slice(0, 4)) - (dob.slice(5) > "12-19" ? 1 : 0) : null;
  const minor = role === "student" && age !== null && age < 18;
  const suggest = (role === "student" ? "hv." : role === "teacher" ? "gv." : role === "staff" ? "giaovu." : "chu.") + (name.trim().split(" ").pop() ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");

  if (done) {
    return (
      <Shell role="staff" active="accounts">
        <PageHead back="Tài khoản" title="Tạo tài khoản" />
        <Card pad>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-ok" aria-hidden />
            <div>
              <h2 className="font-heading text-xl font-black">Đã tạo tài khoản cho {name}</h2>
              <p className="text-sm text-muted">Học viên · Mã HV0169</p>
            </div>
          </div>
          <dl className="mt-4 divide-y divide-white/10 overflow-hidden rounded-lg bg-ink text-white">
            {[
              ["Tên đăng nhập", suggest],
              ["Mật khẩu tạm", "m3kd-7wqa-x9rp"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center gap-3 px-4 py-3">
                <dt className="w-28 shrink-0 text-sm text-white/60">{k}</dt>
                <dd className="flex-1 font-mono text-lg tracking-wide">{v}</dd>
                <button type="button" className="flex min-h-9 cursor-pointer items-center gap-1 rounded-md px-2 text-sm font-semibold text-orange hover:bg-white/10">
                  <Copy className="size-4" aria-hidden /> Chép
                </button>
              </div>
            ))}
          </dl>
          <div className="mt-3 space-y-2">
            <Notice tone="warn" icon={AlertTriangle}>
              Mật khẩu tạm chỉ hiện lần này. Đưa trực tiếp cho người dùng, không nhắn vào nhóm chung.
            </Notice>
            {minor ? (
              <Notice tone="warn" icon={AlertTriangle}>
                HV dưới 18 tuổi: tài khoản đang chờ phụ huynh đồng ý.
              </Notice>
            ) : null}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Btn variant="ghost" icon={Copy} className="rounded-lg!">
              Chép cả hai
            </Btn>
            {minor ? (
              <Btn icon={Check} className="rounded-lg!">
                Ghi nhận đồng ý ngay
              </Btn>
            ) : null}
            <Btn variant="ghost" icon={Plus} className="rounded-lg!" onClick={() => setDone(false)}>
              Tạo tài khoản khác
            </Btn>
            <Btn variant="ghost" className="rounded-lg!">
              Về danh sách
            </Btn>
          </div>
        </Card>
      </Shell>
    );
  }

  return (
    <Shell role="staff" active="accounts">
      <PageHead back="Tài khoản" title="Tạo tài khoản" sub="Hệ thống tạo mật khẩu tạm và chỉ hiện một lần. Người dùng phải đổi mật khẩu ở lần đăng nhập đầu." />
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), setDone(true))}>
        <Card title="Vai trò" pad>
          <fieldset>
            <legend className="sr-only">Vai trò</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {ROLES.map((r) => {
                const blocked = r.key === "owner" || r.key === "staff";
                return (
                  <label
                    key={r.key}
                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 ${role === r.key ? "border-ink bg-mist ring-1 ring-ink" : "border-line hover:border-ink/30"} ${blocked ? "cursor-not-allowed opacity-50" : ""}`}
                  >
                    <input type="radio" name="role" disabled={blocked} checked={role === r.key} onChange={() => setRole(r.key)} className="mt-1 size-4 accent-[#222]" />
                    <span>
                      <span className="block font-semibold">{r.label}</span>
                      <span className="block text-sm text-muted">{blocked ? "Chỉ Chủ trung tâm tạo được." : r.hint}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </Card>
        <Card title="Thông tin đăng nhập" pad>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Họ tên" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: Lê Bảo An" />
            </Field>
            <Field label="Tên đăng nhập" required hint="Tự gợi ý từ họ tên. Sửa nếu muốn.">
              <Input value={suggest} readOnly className="font-mono" />
            </Field>
          </div>
        </Card>
        {role === "student" ? (
          <Card title="Học viên" pad>
            <div className="max-w-xs">
              <Field label="Ngày sinh" required hint={age !== null ? (minor ? `${age} tuổi, dưới 18: cần phụ huynh đồng ý trước khi đăng nhập.` : `${age} tuổi.`) : undefined}>
                <Input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
              </Field>
            </div>
            <div className="mt-5 rounded-lg border border-line p-4">
              <p className="font-semibold">
                Phụ huynh <span className={minor ? "text-red-ink" : "font-normal text-muted"}>{minor ? "(bắt buộc)" : "(không bắt buộc)"}</span>
              </p>
              {minor ? <p className="mt-0.5 text-sm text-muted">Tài khoản sẽ ở trạng thái chờ cho tới khi phụ huynh đồng ý (phiếu giấy hoặc mã SMS).</p> : null}
              <div className="mt-3 grid gap-4 sm:grid-cols-3">
                <Field label="Họ tên phụ huynh" required={minor}>
                  <Input defaultValue="Lê Văn Phúc" />
                </Field>
                <Field label="Quan hệ" required={minor}>
                  <Select defaultValue="Bố">
                    {["Bố", "Mẹ", "Ông", "Bà", "Anh", "Chị", "Người giám hộ"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Số điện thoại" required={minor} hint="Số di động nhận mã SMS khi xin đồng ý.">
                  <Input placeholder="0912 345 678" inputMode="tel" />
                </Field>
              </div>
            </div>
          </Card>
        ) : null}
        <div className="sticky bottom-16 z-10 flex justify-end gap-2 rounded-xl border border-line bg-white/95 p-3 backdrop-blur lg:bottom-4">
          <Btn variant="ghost" className="rounded-lg!">
            Hủy
          </Btn>
          <Btn type="submit" icon={UserPlus} className="rounded-lg!">
            Tạo tài khoản
          </Btn>
        </div>
      </form>
    </Shell>
  );
}
