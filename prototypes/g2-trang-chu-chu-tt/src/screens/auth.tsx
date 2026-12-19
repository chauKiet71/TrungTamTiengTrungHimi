"use client";
/**
 * [VI] Nhóm màn "Vào app" theo phong cách bản 2: đăng nhập (có thử các thông báo lỗi), nhập mã 2FA (đổi sang mã dự phòng),
 *      ba bước bắt đầu (mật khẩu mới có danh sách kiểm tra trực tiếp, điều khoản, bật 2FA rồi lưu 10 mã dự phòng), điều khoản.
 * [EN] "Getting in" screens in version-2 style: sign-in (with error states), 2FA code (switch to recovery code),
 *      the three onboarding steps (new password with live checklist, terms, 2FA setup then 10 recovery codes), terms page.
 */
import { useState } from "react";
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Copy, Database, Download, Eye, EyeOff, LogOut, MessageSquareLock, ShieldCheck, Smartphone } from "lucide-react";
import { AuthFrame } from "@/components/auth-frame";
import { Btn, LogoOnDark } from "@/components/bits";
import { Field, Input, Notice } from "@/components/shell";

const QUOTE = (
  <div>
    <p className="font-hanzi text-5xl font-bold tracking-wider text-white">学而时习之</p>
    <p className="mt-3 text-lg text-white/85">Học mà thường ôn luyện, chẳng phải vui sao?</p>
    <p className="mt-1 text-sm text-white/50">Luận Ngữ, thiên Học Nhi</p>
    <p className="mt-6 text-sm text-white/70">Lịch học, lớp, học phí và tin nhắn của bạn ở cùng một nơi.</p>
  </div>
);

function Password({ label, value, onChange, invalid }: { label: string; value: string; onChange: (v: string) => void; invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} invalid={invalid} className="pr-12" aria-label={label} />
      <button type="button" aria-label={`${show ? "Ẩn" : "Hiện"} ${label.toLowerCase()}`} onClick={() => setShow(!show)} className="absolute top-0 right-0 grid size-11 cursor-pointer place-items-center text-muted hover:text-ink">
        {show ? <EyeOff className="size-4.5" aria-hidden /> : <Eye className="size-4.5" aria-hidden />}
      </button>
    </div>
  );
}

const LOGIN_STATES = [
  { key: "none", label: "Bình thường" },
  { key: "wrong", label: "Sai mật khẩu" },
  { key: "locked", label: "Tạm khóa" },
  { key: "consent", label: "Chờ phụ huynh" },
  { key: "idle", label: "Hết phiên" },
] as const;

/** [VI] Màn đăng nhập. [EN] Sign-in screen. */
export function DangNhap() {
  const [state, setState] = useState<(typeof LOGIN_STATES)[number]["key"]>("none");
  const [pw, setPw] = useState("");
  return (
    <AuthFrame aside={QUOTE}>
      <div className="mb-6 flex flex-wrap gap-1 rounded-lg bg-mist p-1 text-xs" role="group" aria-label="(Bản mẫu) Xem trạng thái">
        {LOGIN_STATES.map((e) => (
          <button key={e.key} type="button" aria-pressed={state === e.key} onClick={() => setState(e.key)} className={`min-h-8 cursor-pointer rounded-md px-2.5 font-semibold ${state === e.key ? "bg-white shadow-sm" : "text-muted"}`}>
            {e.label}
          </button>
        ))}
      </div>
      {state === "idle" ? (
        <div className="mb-5">
          <Notice tone="info" icon={LogOut}>
            Bạn đã được đăng xuất vì không hoạt động.
          </Notice>
        </div>
      ) : null}
      <h1 className="font-heading text-3xl font-black">Đăng nhập</h1>
      <p className="mt-1 text-muted">Dùng tài khoản trung tâm đã cấp cho bạn.</p>
      {state === "wrong" ? (
        <div className="mt-5">
          <Notice tone="bad" icon={AlertTriangle}>
            <p className="font-semibold">Tên đăng nhập hoặc mật khẩu không đúng.</p>
            <p>Còn 2 lần thử, sai tiếp sẽ bị tạm khóa 15 phút.</p>
          </Notice>
        </div>
      ) : state === "locked" ? (
        <div className="mt-5">
          <Notice tone="bad" icon={AlertTriangle}>
            <p className="font-semibold">Tài khoản tạm khóa do nhập sai nhiều lần.</p>
            <p>Thử lại sau 12 phút. Quên mật khẩu thì liên hệ Giáo vụ để đặt lại.</p>
          </Notice>
        </div>
      ) : state === "consent" ? (
        <div className="mt-5">
          <Notice tone="warn" icon={AlertTriangle}>
            <p className="font-semibold">Tài khoản chưa được kích hoạt.</p>
            <p>Học viên dưới 18 tuổi cần sự đồng ý của phụ huynh. Liên hệ Giáo vụ để hoàn tất.</p>
          </Notice>
        </div>
      ) : null}
      <form className="mt-6 space-y-4" onSubmit={(e) => e.preventDefault()}>
        <Field label="Tên đăng nhập" required>
          <Input key={state} placeholder="ví dụ: gv.lan" defaultValue={state === "none" || state === "idle" ? "" : "hv.minhanh"} autoComplete="username" />
        </Field>
        <Field label="Mật khẩu" required>
          <Password label="Mật khẩu" value={pw} onChange={setPw} invalid={state === "wrong"} />
        </Field>
        <Btn type="submit" className="w-full rounded-lg!" disabled={state === "locked"}>
          Đăng nhập
        </Btn>
      </form>
      <div className="mt-6 space-y-2 border-t border-line pt-5 text-sm text-muted">
        <p>
          <b className="text-ink">Quên mật khẩu?</b> Liên hệ Giáo vụ để được đặt lại.
        </p>
        <p>
          <b className="text-ink">Chưa có tài khoản?</b> Trung tâm tạo tài khoản khi bạn nhập học, không có đăng ký trực tuyến.
        </p>
        <a href="#" className="inline-block min-h-10 content-center font-semibold text-red-ink hover:underline">
          Điều khoản sử dụng
        </a>
      </div>
    </AuthFrame>
  );
}

/** [VI] Màn nhập mã 2FA. [EN] 2FA code screen. */
export function NhapMa2fa() {
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState("");
  return (
    <AuthFrame
      aside={
        <div>
          <ShieldCheck className="size-10 text-orange" aria-hidden />
          <p className="mt-4 font-heading text-2xl font-black">Tài khoản quản trị xem được học phí và lương.</p>
          <p className="mt-2 text-white/70">Mã 6 số trên điện thoại giữ tài khoản an toàn kể cả khi lộ mật khẩu.</p>
        </div>
      }
    >
      <a href="#" className="mb-4 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Đăng xuất
      </a>
      <span className="grid size-12 place-items-center rounded-xl bg-red-soft text-red-deep">
        <Smartphone className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 font-heading text-3xl font-black">Nhập mã xác thực</h1>
      <p className="mt-1 text-muted">
        Tài khoản <b className="font-mono text-ink">giaovu.lan</b> có bật xác thực hai lớp.
      </p>
      <form className="mt-6 space-y-4" onSubmit={(e) => e.preventDefault()}>
        {backup ? (
          <Field label="Mã dự phòng" required hint="Một trong 10 mã bạn đã lưu khi bật xác thực hai lớp. Mỗi mã dùng được một lần.">
            <Input placeholder="xxxx-xxxx-xxxx" className="font-mono tracking-wider" />
          </Field>
        ) : (
          <fieldset>
            <legend className="mb-1 text-sm font-semibold">
              Mã 6 số <span className="text-red-ink">*</span>
            </legend>
            <div className="grid grid-cols-6 gap-2">
              {Array.from({ length: 6 }, (_, i) => (
                <input
                  key={i}
                  inputMode="numeric"
                  maxLength={1}
                  aria-label={`Số thứ ${i + 1}`}
                  value={code[i] ?? ""}
                  onChange={(e) => {
                    const d = e.target.value.replace(/\D/g, "");
                    setCode((code.slice(0, i) + d + code.slice(i + 1)).slice(0, 6));
                    if (d) (e.target.nextElementSibling as HTMLInputElement | null)?.focus();
                  }}
                  className="num h-14 w-full rounded-lg border border-line text-center font-heading text-2xl font-black outline-none focus:border-ink/50 focus:ring-2 focus:ring-red/15"
                />
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">Mở ứng dụng xác thực trên điện thoại, tìm “Himi Chinese” và nhập mã đang hiện.</p>
          </fieldset>
        )}
        <Btn type="submit" className="w-full rounded-lg!">
          Xác nhận
        </Btn>
        <button type="button" onClick={() => setBackup(!backup)} className="min-h-10 w-full cursor-pointer text-sm font-semibold text-red-ink hover:underline">
          {backup ? "Dùng mã từ ứng dụng" : "Không có điện thoại? Dùng mã dự phòng"}
        </button>
      </form>
      <p className="mt-6 border-t border-line pt-5 text-sm text-muted">Mất cả điện thoại lẫn mã dự phòng? Liên hệ Chủ trung tâm để được đặt lại xác thực hai lớp.</p>
    </AuthFrame>
  );
}

const CODES = ["k3m9-p2xq-7hwd", "a8rt-5vzc-m2ne", "q7lp-x4bd-9kfs", "z2wn-h6ty-3rgm", "c5fj-8qsa-w1pv", "u9ek-2dmx-6btz", "m4hr-7cvn-p8ly", "t1gw-9zak-4qde", "e6xs-3nbp-v7rj", "j8dq-5lmt-2wcy"];

function CheckLine({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={`flex items-center gap-2 ${ok ? "text-ok" : "text-muted"}`}>
      {ok ? <CheckCircle2 className="size-4 shrink-0" aria-hidden /> : <span className="size-4 shrink-0 rounded-full border-2 border-line" aria-hidden />}
      <span>{children}</span>
      <span className="sr-only">{ok ? "đạt" : "chưa đạt"}</span>
    </li>
  );
}

/** [VI] Ba bước bắt đầu cho tài khoản quản trị. [EN] Three onboarding steps for an admin account. */
export function BatDau() {
  const [step, setStep] = useState(1);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [agree, setAgree] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [saved, setSaved] = useState(false);
  const steps = ["Đặt mật khẩu mới", "Đồng ý điều khoản", "Bật xác thực hai lớp"];
  const common = ["matkhau123", "12345678910", "password123"].includes(pw.toLowerCase());
  return (
    <div className="min-h-[calc(100vh-44px)] bg-mist">
      <header className="flex h-14 items-center bg-ink px-4 sm:px-6">
        <LogoOnDark />
        <button type="button" className="ml-auto flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white/80 hover:bg-white/10">
          <LogOut className="size-4" aria-hidden /> Đăng xuất
        </button>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="font-heading text-3xl font-black">Chào Trần Thị Lan!</h1>
        <p className="mt-1 text-muted">Trước khi vào làm việc, hãy thiết lập tài khoản. Ba bước, khoảng năm phút.</p>
        <ol className="mt-6 grid grid-cols-3 gap-2" aria-label="Các bước">
          {steps.map((s, i) => {
            const n = i + 1;
            const done = n < step;
            const now = n === step;
            return (
              <li key={s}>
                <button type="button" onClick={() => setStep(n)} aria-current={now ? "step" : undefined} className="w-full cursor-pointer text-left">
                  <span className={`block h-1.5 rounded-full ${done ? "bg-ink" : now ? "scarf" : "bg-line"}`} />
                  <span className={`mt-2 flex items-center gap-1.5 text-xs font-semibold sm:text-sm ${now ? "text-ink" : "text-muted"}`}>
                    {done ? <Check className="size-4 shrink-0 text-ok" aria-hidden /> : <span className="num">{n}.</span>}
                    <span className="truncate">{s}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-4 text-xs font-semibold tracking-wider text-muted uppercase">Bước {step}/3</p>

        {step === 1 ? (
          <section className="mt-2 rounded-xl border border-line bg-white p-5 sm:p-6">
            <h2 className="font-heading text-xl font-black">Đặt mật khẩu của riêng bạn</h2>
            <p className="mt-1 text-sm text-muted">Mật khẩu tạm chỉ dùng cho lần đầu. Mật khẩu mới chỉ mình bạn biết, trung tâm cũng không xem được.</p>
            <div className="mt-5 space-y-4">
              <Field label="Mật khẩu tạm" required hint="Mật khẩu Giáo vụ đưa cho bạn, cũng là mật khẩu vừa dùng để đăng nhập.">
                <Password label="Mật khẩu tạm" value="tam-thoi-01" onChange={() => undefined} />
              </Field>
              <Field label="Mật khẩu mới" required>
                <Password label="Mật khẩu mới" value={pw} onChange={setPw} />
              </Field>
              <ul className="space-y-1.5 rounded-lg bg-mist p-3 text-sm" aria-live="polite">
                <CheckLine ok={pw.length >= 10}>Ít nhất 10 ký tự (đang có {pw.length})</CheckLine>
                <CheckLine ok={pw.length > 0 && !pw.toLowerCase().includes("giaovu.lan")}>Không chứa tên đăng nhập</CheckLine>
                <CheckLine ok={pw.length > 0 && !common}>Không phải mật khẩu quá phổ biến (như matkhau123)</CheckLine>
              </ul>
              <Field label="Nhập lại mật khẩu mới" required>
                <Password label="Nhập lại mật khẩu mới" value={pw2} onChange={setPw2} />
              </Field>
              <ul className="text-sm">
                <CheckLine ok={pw2.length > 0 && pw2 === pw}>Khớp với mật khẩu mới</CheckLine>
              </ul>
              <Notice tone="info">Mẹo: ghép 4–5 từ bạn dễ nhớ thành một câu, ví dụ “sáng nay uống trà sữa ở quận ba”.</Notice>
              <Btn className="w-full rounded-lg! sm:w-auto" onClick={() => setStep(2)}>
                Lưu mật khẩu mới
              </Btn>
            </div>
          </section>
        ) : null}

        {step === 2 ? (
          <section className="mt-2 rounded-xl border border-line bg-white p-5 sm:p-6">
            <h2 className="font-heading text-xl font-black">Đồng ý điều khoản</h2>
            <p className="mt-1 text-sm text-muted">Ba điều quan trọng nhất ở ngay dưới đây. Phần đầy đủ nằm trong khung bên dưới.</p>
            <KeyPoints />
            <div className="mt-4 h-40 overflow-y-auto rounded-lg border border-line p-4 text-sm text-muted" tabIndex={0} aria-label="Toàn văn điều khoản">
              <p className="font-semibold text-ink">Bản ngày 17/12/2026</p>
              {TERMS.map((t) => (
                <div key={t.h} className="mt-3">
                  <p className="font-semibold text-ink">{t.h}</p>
                  <p>{t.b}</p>
                </div>
              ))}
            </div>
            <a href="#" className="mt-1 inline-block min-h-10 content-center text-sm font-semibold text-red-ink hover:underline">
              Mở ở trang riêng
            </a>
            <label className="mt-2 flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3.5 text-sm has-[:checked]:border-ink/40 has-[:checked]:bg-mist">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[#d93a2b]" />
              Tôi đã đọc và đồng ý Điều khoản sử dụng, kể cả việc Chủ trung tâm có thể đọc tin nhắn và thông tin liên lạc riêng sẽ bị che.
            </label>
            <Btn className="mt-4 w-full rounded-lg! sm:w-auto" disabled={!agree} onClick={() => setStep(3)}>
              Đồng ý và tiếp tục
            </Btn>
          </section>
        ) : null}

        {step === 3 && !enabled ? (
          <section className="mt-2 rounded-xl border border-line bg-white p-5 sm:p-6">
            <h2 className="font-heading text-xl font-black">Bật xác thực hai lớp</h2>
            <p className="mt-1 text-sm text-muted">Tài khoản quản trị xem được học phí và lương, nên ngoài mật khẩu cần thêm mã 6 số từ điện thoại của bạn. Lộ mật khẩu, người khác vẫn không vào được.</p>
            <ol className="mt-5 space-y-5">
              <li className="flex gap-3">
                <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white">1</span>
                <div>
                  <p className="font-semibold">Cài ứng dụng xác thực trên điện thoại</p>
                  <p className="text-sm text-muted">Google Authenticator, Microsoft Authenticator hoặc ứng dụng tương tự.</p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white">2</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">Thêm tài khoản bằng mã QR</p>
                  <div className="mt-3 flex flex-wrap items-start gap-4">
                    <FakeQr />
                    <details className="min-w-0 flex-1 text-sm">
                      <summary className="min-h-10 cursor-pointer content-center font-semibold text-red-ink">Không quét được? Nhập khóa bằng tay</summary>
                      <p className="mt-2 rounded-lg bg-mist p-3 font-mono text-base tracking-wider break-all">JBSW Y3DP EHPK 3PXP 4F2Q</p>
                      <Btn variant="ghost" size="sm" icon={Copy} className="mt-2 rounded-lg!">
                        Chép khóa
                      </Btn>
                    </details>
                  </div>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white">3</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">Nhập mã 6 số ứng dụng đang hiện</p>
                  <div className="mt-2 max-w-48">
                    <Input inputMode="numeric" placeholder="000 000" aria-label="Mã 6 số" className="num text-center font-heading text-xl font-black tracking-[0.3em]" />
                  </div>
                </div>
              </li>
            </ol>
            <Btn className="mt-6 w-full rounded-lg! sm:w-auto" icon={ShieldCheck} onClick={() => setEnabled(true)}>
              Bật xác thực hai lớp
            </Btn>
          </section>
        ) : null}

        {step === 3 && enabled ? (
          <section className="mt-2 space-y-4 rounded-xl border border-line bg-white p-5 sm:p-6">
            <Notice tone="ok" icon={CheckCircle2}>
              Đã bật xác thực hai lớp.
            </Notice>
            <RecoveryCodes />
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3.5 text-sm has-[:checked]:border-ink/40 has-[:checked]:bg-mist">
              <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[#d93a2b]" />
              Tôi đã lưu các mã này ở nơi an toàn (sổ tay, trình quản lý mật khẩu), không chụp gửi cho ai.
            </label>
            <Btn className="w-full rounded-lg! sm:w-auto" disabled={!saved}>
              Vào ứng dụng
            </Btn>
          </section>
        ) : null}
      </main>
    </div>
  );
}

/** [VI] Bảng 10 mã dự phòng. [EN] 10 recovery codes panel. */
export function RecoveryCodes() {
  return (
    <div>
      <h2 className="font-heading text-xl font-black">Lưu 10 mã dự phòng</h2>
      <p className="mt-1 text-sm text-muted">Mất điện thoại thì đăng nhập bằng một trong các mã này. Mỗi mã dùng một lần. Mã chỉ hiện lần này.</p>
      <ol className="mt-4 grid grid-cols-1 gap-2 rounded-lg bg-ink p-4 min-[400px]:grid-cols-2">
        {CODES.map((c, i) => (
          <li key={c} className="flex items-center gap-2 font-mono text-[15px] text-white">
            <span className="num w-5 text-right text-xs text-white/40">{i + 1}</span>
            {c}
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn variant="ghost" size="sm" icon={Copy} className="rounded-lg!">
          Chép tất cả
        </Btn>
        <Btn variant="ghost" size="sm" icon={Download} className="rounded-lg!">
          Tải về (.txt)
        </Btn>
      </div>
    </div>
  );
}

function FakeQr() {
  // [VI] Mã QR minh họa (không quét được). [EN] Illustrative QR (not scannable).
  const cells = Array.from({ length: 21 * 21 }, (_, i) => {
    const x = i % 21;
    const y = Math.floor(i / 21);
    const finder = (a: number, b: number) =>
      x >= a && x < a + 7 && y >= b && y < b + 7 && (x === a || x === a + 6 || y === b || y === b + 6 || (x >= a + 2 && x <= a + 4 && y >= b + 2 && y <= b + 4));
    if (finder(0, 0) || finder(14, 0) || finder(0, 14)) return true;
    if ((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)) return false;
    return (x * 7 + y * 13 + x * y) % 3 === 0;
  });
  return (
    <svg viewBox="-1 -1 23 23" className="size-36 shrink-0 rounded-lg border border-line bg-white p-1" role="img" aria-label="Mã QR để thêm tài khoản (minh họa)">
      {cells.map((on, i) => (on ? <rect key={i} x={i % 21} y={Math.floor(i / 21)} width="1" height="1" fill="#222" /> : null))}
    </svg>
  );
}

const TERMS = [
  { h: "1. Ai dùng ứng dụng này", b: "Học viên, giáo viên và nhân viên của trung tâm. Tài khoản do trung tâm cấp, không cho người khác mượn." },
  { h: "2. Tin nhắn", b: "Chủ trung tâm có thể đọc tin nhắn để bảo vệ học viên. Mỗi lần đọc đều được ghi vào nhật ký." },
  { h: "3. Thông tin liên lạc riêng", b: "Số điện thoại, ID mạng xã hội, email gõ trong tin nhắn sẽ bị che tự động." },
  { h: "4. Lưu dữ liệu", b: "Tin nhắn và file lưu 12 tháng rồi xóa. Chứng từ học phí, hóa đơn, lương lưu theo quy định pháp luật." },
];

function KeyPoints() {
  const items = [
    { icon: MessageSquareLock, t: "Chủ trung tâm có thể đọc tin nhắn", d: "Để bảo vệ học viên. Mỗi lần đọc đều được ghi lại." },
    { icon: EyeOff, t: "Thông tin liên lạc riêng sẽ bị che", d: "Số điện thoại, Zalo, email trong tin nhắn bị che tự động." },
    { icon: Database, t: "Dữ liệu lưu 12 tháng", d: "Sau đó tin nhắn và file được xóa. Chứng từ tài chính giữ lâu hơn." },
  ];
  return (
    <ul className="mt-4 grid gap-2 sm:grid-cols-3">
      {items.map(({ icon: Icon, t, d }) => (
        <li key={t} className="rounded-lg border border-line bg-white p-3.5">
          <Icon className="size-5 text-red" aria-hidden />
          <p className="mt-2 text-sm font-semibold">{t}</p>
          <p className="mt-0.5 text-xs text-muted">{d}</p>
        </li>
      ))}
    </ul>
  );
}

/** [VI] Trang điều khoản công khai. [EN] Public terms page. */
export function DieuKhoan() {
  return (
    <div className="min-h-[calc(100vh-44px)] bg-mist">
      <header className="flex h-14 items-center bg-ink px-4 sm:px-6">
        <LogoOnDark />
        <a href="#" className="ml-auto flex min-h-10 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-white/80 hover:bg-white/10">
          <ArrowLeft className="size-4" aria-hidden /> Quay lại
        </a>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-heading text-3xl font-black">Điều khoản sử dụng</h1>
        <p className="mt-1 text-sm text-muted">Bản ngày 17/12/2026</p>
        <KeyPoints />
        <article className="mt-6 space-y-5 rounded-xl border border-line bg-white p-5 sm:p-7">
          {TERMS.map((t) => (
            <section key={t.h}>
              <h2 className="font-heading text-lg font-extrabold">{t.h}</h2>
              <p className="mt-1 text-muted">{t.b}</p>
            </section>
          ))}
        </article>
      </main>
    </div>
  );
}
