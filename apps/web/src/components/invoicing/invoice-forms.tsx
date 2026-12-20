/**
 * [VI] Form của phần Hóa đơn điện tử (mục U, G2B-07):
 *      - Cài đặt kết nối (Chủ TT): nhà cung cấp, mã số thuế, mẫu số, ký hiệu, thuế suất, tên đăng nhập và mật khẩu/khóa
 *        API (để trống = giữ nguyên, không bao giờ hiện lại), tự phát hành, cho Giáo vụ phát hành, ô mã xác thực khi
 *        phiên chưa xác nhận 2FA trong 10 phút.
 *      - Nút Phát hành / Phát hành lại một hóa đơn, báo lỗi ngay dưới nút.
 *      - Form người mua: HV / phụ huynh / công ty (công ty thì hỏi tên, mã số thuế, địa chỉ), email nhận hóa đơn. Dùng
 *        cho Giáo vụ sửa một hóa đơn chưa phát hành và cho HV chọn cách xuất hóa đơn.
 * [EN] E-invoice forms (section U, G2B-07):
 *      - Connection settings (owner): provider, tax code, template, series, VAT rate, API username and password/key
 *        (blank = keep, never shown back), auto-issue, let staff issue, plus a 2FA code field when the session has not
 *        confirmed in the last 10 minutes.
 *      - The Issue / Re-issue button for one invoice, with the error right under it.
 *      - The buyer form: student / guardian / company (company asks name, tax code, address), receiving email. Used by
 *        staff on an unissued invoice and by students choosing how invoices are made out.
 * @req U, 3A, 10
 */
"use client";
import {
  BUYER_KIND_LABEL,
  BUYER_KINDS,
  INVOICE_PROVIDERS,
  INVOICE_VAT_RATES,
  PROVIDER_LABEL,
  READY_PROVIDERS,
  VAT_RATE_LABEL,
  type BuyerKindId,
  type BuyerProfile,
  type InvoiceProviderId,
  type InvoiceVatRateId,
} from "@ttt/domain/invoicing/client";
import { Button, cx, describedBy, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { FileCheck2, RotateCcw, Save, UserRoundPen } from "lucide-react";
import { useActionState, useId, useState, type ReactNode } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  issueInvoiceAction,
  saveInvoiceBuyerAction,
  saveInvoiceSettingsAction,
  saveMyInvoiceBuyerAction,
  type BuyerFormState,
  type InvoiceSettingsFormState,
  type IssueFormState,
} from "@/lib/invoice-actions";
import {
  BUYER_FIELD_ERROR,
  fieldError,
  noticeForBuyerFailure,
  noticeForInvoiceSettingsFailure,
  noticeForIssueFailure,
  SETTINGS_FIELD_ERROR,
} from "@/lib/invoice-messages";

/** [VI] Một nhóm ô có tiêu đề. / [EN] A titled group of fields. */
function Group({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-card border border-line p-4 sm:p-5">
      <legend className="px-1 font-heading text-lg">{title}</legend>
      <p className="mb-4 text-sm text-muted">{note}</p>
      {children}
    </fieldset>
  );
}

/** [VI] Ô bật/tắt dạng thẻ. / [EN] A card-style toggle. */
function Toggle({
  name,
  checked,
  onChange,
  label,
  body,
}: {
  name: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  body: string;
}) {
  return (
    <label
      className={cx(
        "flex min-h-11 cursor-pointer items-start gap-3 rounded-ctl border p-3 transition-colors duration-150 hover:bg-surface-2",
        checked ? "border-brand bg-brand-soft" : "border-line",
      )}
    >
      <input
        type="checkbox"
        name={name}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-5 shrink-0 accent-brand"
      />
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-muted">{body}</span>
      </span>
    </label>
  );
}

// ───────────── Cài đặt / Settings ─────────────

/** [VI] Giá trị cài đặt đưa vào form. / [EN] Settings values fed to the form. */
export interface InvoiceSettingsValues {
  provider: InvoiceProviderId;
  sellerTaxCode: string | null;
  templateCode: string;
  series: string;
  vatRate: InvoiceVatRateId;
  autoIssue: boolean;
  staffMayIssue: boolean;
  hasCredentials: boolean;
  credentialsHint: string | null;
  allowSandbox: boolean;
}

/**
 * [VI] Form cài đặt hóa đơn điện tử. / [EN] The e-invoice settings form.
 * @req U, 3A
 */
export function InvoiceSettingsForm({
  values,
  twoFactorFresh,
}: {
  values: InvoiceSettingsValues;
  twoFactorFresh: boolean;
}) {
  const [state, formAction, pending] = useActionState<InvoiceSettingsFormState, FormData>(
    saveInvoiceSettingsAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const [provider, setProvider] = useState<InvoiceProviderId>(values.provider);
  const [autoIssue, setAutoIssue] = useState(values.autoIssue);
  const [staffMayIssue, setStaffMayIssue] = useState(values.staffMayIssue);
  const errors = state.errors ?? {};
  const notice = state.failure ? noticeForInvoiceSettingsFailure(state.failure) : undefined;
  // [VI] Đã thiếu/sai mã một lần thì luôn hỏi mã. / [EN] After one missing/wrong code, always ask for it.
  const needCode =
    !twoFactorFresh || (state.failure !== undefined && state.failure.reason !== "invalid");
  const err = (key: keyof typeof SETTINGS_FIELD_ERROR) =>
    fieldError(SETTINGS_FIELD_ERROR, key, errors[key]);
  const selectable = (option: InvoiceProviderId) =>
    option === "NONE" ||
    (READY_PROVIDERS.includes(option) && (option !== "SANDBOX" || values.allowSandbox));

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {notice ? (
        <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}

      <Group
        title="Nhà cung cấp"
        note="MISA, Viettel, VNPT mở khi kế toán chốt nhà cung cấp và có tài khoản môi trường thử."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${id}-provider`} label="Kết nối với" error={err("provider")}>
            <select
              id={`${id}-provider`}
              name="provider"
              value={provider}
              onChange={(event) => setProvider(event.target.value as InvoiceProviderId)}
              aria-invalid={err("provider") ? true : undefined}
              aria-describedby={describedBy(`${id}-provider`, { error: err("provider") })}
              className={FIELD_CLASS}
            >
              {INVOICE_PROVIDERS.map((option) => (
                <option key={option} value={option} disabled={!selectable(option)}>
                  {PROVIDER_LABEL[option]}
                  {selectable(option) ? "" : " (chưa mở)"}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id={`${id}-tax`}
            label="Mã số thuế trung tâm"
            hint="10 số, hoặc 10 số-3 số với chi nhánh."
            error={err("sellerTaxCode")}
            optional={provider === "NONE"}
          >
            <input
              id={`${id}-tax`}
              name="sellerTaxCode"
              defaultValue={values.sellerTaxCode ?? ""}
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={err("sellerTaxCode") ? true : undefined}
              aria-describedby={describedBy(`${id}-tax`, {
                hint: true,
                error: err("sellerTaxCode"),
              })}
              className={cx(FIELD_CLASS, "font-mono tracking-wide")}
            />
          </Field>
        </div>
        {provider === "SANDBOX" ? (
          <div className="mt-4">
            <NoticeBox tone="warning" title="Môi trường thử nội bộ">
              Hóa đơn phát hành ở đây chỉ để thử, không gửi cơ quan thuế và không có giá trị pháp
              lý.
            </NoticeBox>
          </div>
        ) : null}
      </Group>

      <Group
        title="Mẫu hóa đơn"
        note="Theo thông báo phát hành hóa đơn đã đăng ký với cơ quan thuế."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id={`${id}-template`} label="Mẫu số" error={err("templateCode")}>
            <input
              id={`${id}-template`}
              name="templateCode"
              defaultValue={values.templateCode}
              autoComplete="off"
              aria-invalid={err("templateCode") ? true : undefined}
              aria-describedby={describedBy(`${id}-template`, { error: err("templateCode") })}
              className={cx(FIELD_CLASS, "font-mono")}
            />
          </Field>
          <Field id={`${id}-series`} label="Ký hiệu" hint="Ví dụ C26TAA." error={err("series")}>
            <input
              id={`${id}-series`}
              name="series"
              defaultValue={values.series}
              autoComplete="off"
              maxLength={6}
              aria-invalid={err("series") ? true : undefined}
              aria-describedby={describedBy(`${id}-series`, { hint: true, error: err("series") })}
              className={cx(FIELD_CLASS, "font-mono uppercase")}
            />
          </Field>
          <Field id={`${id}-vat`} label="Thuế suất" error={err("vatRate")}>
            <select
              id={`${id}-vat`}
              name="vatRate"
              defaultValue={values.vatRate}
              aria-invalid={err("vatRate") ? true : undefined}
              aria-describedby={describedBy(`${id}-vat`, { error: err("vatRate") })}
              className={FIELD_CLASS}
            >
              {INVOICE_VAT_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {VAT_RATE_LABEL[rate]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Group>

      <Group
        title="Thông tin đăng nhập nhà cung cấp"
        note="Được mã hóa khi lưu và không bao giờ hiện lại. Để trống nếu không đổi."
      >
        {values.hasCredentials ? (
          <p className="mb-4 text-sm">
            Đang lưu tài khoản{" "}
            <span className="font-mono font-semibold">
              {values.credentialsHint ?? "(không tên)"}
            </span>
            .
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${id}-user`} label="Tên đăng nhập API" error={err("username")} optional>
            <input
              id={`${id}-user`}
              name="username"
              autoComplete="off"
              aria-invalid={err("username") ? true : undefined}
              aria-describedby={describedBy(`${id}-user`, { error: err("username") })}
              className={FIELD_CLASS}
            />
          </Field>
          <Field id={`${id}-secret`} label="Mật khẩu hoặc khóa API" error={err("secret")} optional>
            <input
              id={`${id}-secret`}
              name="secret"
              type="password"
              autoComplete="new-password"
              aria-invalid={err("secret") ? true : undefined}
              aria-describedby={describedBy(`${id}-secret`, { error: err("secret") })}
              className={FIELD_CLASS}
            />
          </Field>
        </div>
      </Group>

      <Group title="Cách phát hành" note="Mỗi khoản đóng học phí tự có một hóa đơn nháp.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Toggle
            name="autoIssue"
            checked={autoIssue}
            onChange={setAutoIssue}
            label="Tự phát hành"
            body="Hệ thống phát hành nháp trong vòng một phút. Lỗi thì báo Chủ TT và Giáo vụ."
          />
          <Toggle
            name="staffMayIssue"
            checked={staffMayIssue}
            onChange={setStaffMayIssue}
            label="Cho Giáo vụ phát hành"
            body="Giáo vụ bấm phát hành, phát hành lại và sửa người mua của hóa đơn nháp."
          />
        </div>
      </Group>

      {needCode ? (
        <Field
          id={`${id}-code`}
          label="Mã xác thực"
          hint="Mã 6 số trong ứng dụng xác thực, hoặc một mã dự phòng."
        >
          <input
            id={`${id}-code`}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={20}
            aria-describedby={describedBy(`${id}-code`, { hint: true })}
            className={cx(FIELD_CLASS, "w-44 font-mono text-lg tracking-widest")}
          />
        </Field>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" icon={Save} loading={pending}>
          Lưu cài đặt
        </Button>
      </div>
    </form>
  );
}

// ───────────── Phát hành / Issue ─────────────

/**
 * [VI] Nút Phát hành (hoặc Phát hành lại khi đã lỗi). / [EN] The Issue (or Re-issue after a failure) button.
 * @req U
 */
export function IssueButton({ invoiceId, retry }: { invoiceId: string; retry: boolean }) {
  const [state, formAction, pending] = useActionState<IssueFormState, FormData>(
    issueInvoiceAction,
    { attempt: 0 },
  );
  const notice = state.failure ? noticeForIssueFailure(state.failure) : undefined;
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {notice ? (
        <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      <Button type="submit" icon={retry ? RotateCcw : FileCheck2} loading={pending}>
        {retry ? "Phát hành lại" : "Phát hành hóa đơn"}
      </Button>
    </form>
  );
}

// ───────────── Người mua / Buyer ─────────────

const KIND_NOTE: Record<BuyerKindId, string> = {
  STUDENT: "Hóa đơn ghi tên học viên.",
  GUARDIAN: "Hóa đơn ghi tên phụ huynh đầu tiên trong hồ sơ.",
  COMPANY: "Công ty trả học phí cho bạn và cần hóa đơn để hạch toán.",
};

/**
 * [VI] Form người mua. `invoiceId` có = Giáo vụ sửa một hóa đơn; không có = HV chọn cho các khoản đóng của mình.
 * [EN] The buyer form. With `invoiceId` = staff edit one invoice; without = a student chooses for their payments.
 * @req U
 */
export function BuyerForm({
  invoiceId,
  values,
  hasGuardian,
}: {
  invoiceId?: string;
  values: BuyerProfile | null;
  hasGuardian: boolean;
}) {
  const [state, formAction, pending] = useActionState<BuyerFormState, FormData>(
    invoiceId ? saveInvoiceBuyerAction : saveMyInvoiceBuyerAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const [kind, setKind] = useState<BuyerKindId>(values?.kind ?? "STUDENT");
  const errors = state.errors ?? {};
  const notice = state.failure ? noticeForBuyerFailure(state.failure) : undefined;
  const err = (key: keyof typeof BUYER_FIELD_ERROR) =>
    fieldError(BUYER_FIELD_ERROR, key, errors[key]);

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {invoiceId ? <input type="hidden" name="invoiceId" value={invoiceId} /> : null}
      {notice ? (
        <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      {state.saved ? (
        <NoticeBox key={state.attempt} tone="success" title="Đã lưu thông tin xuất hóa đơn." live>
          Áp dụng cho hóa đơn chưa phát hành và các lần đóng sau.
        </NoticeBox>
      ) : null}
      <fieldset>
        <legend className="text-[15px] font-semibold">Hóa đơn đứng tên</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {BUYER_KINDS.map((option) => (
            <label
              key={option}
              className={cx(
                "flex min-h-11 cursor-pointer items-start gap-3 rounded-ctl border p-3 transition-colors duration-150 hover:bg-surface-2",
                kind === option ? "border-brand bg-brand-soft" : "border-line",
              )}
            >
              <input
                type="radio"
                name="kind"
                value={option}
                checked={kind === option}
                onChange={() => setKind(option)}
                className="mt-0.5 size-5 shrink-0 accent-brand"
              />
              <span>
                <span className="block font-semibold">{BUYER_KIND_LABEL[option]}</span>
                <span className="block text-sm text-muted">
                  {option === "GUARDIAN" && !hasGuardian
                    ? "Chưa có phụ huynh trong hồ sơ, hóa đơn sẽ ghi tên học viên."
                    : KIND_NOTE[option]}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {kind === "COMPANY" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field id={`${id}-company`} label="Tên công ty" error={err("companyName")}>
              <input
                id={`${id}-company`}
                name="companyName"
                defaultValue={values?.companyName ?? ""}
                autoComplete="organization"
                aria-invalid={err("companyName") ? true : undefined}
                aria-describedby={describedBy(`${id}-company`, { error: err("companyName") })}
                className={FIELD_CLASS}
              />
            </Field>
          </div>
          <Field id={`${id}-taxcode`} label="Mã số thuế" error={err("taxCode")}>
            <input
              id={`${id}-taxcode`}
              name="taxCode"
              defaultValue={values?.taxCode ?? ""}
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={err("taxCode") ? true : undefined}
              aria-describedby={describedBy(`${id}-taxcode`, { error: err("taxCode") })}
              className={cx(FIELD_CLASS, "font-mono tracking-wide")}
            />
          </Field>
          <Field id={`${id}-address`} label="Địa chỉ công ty" error={err("address")}>
            <input
              id={`${id}-address`}
              name="address"
              defaultValue={values?.address ?? ""}
              autoComplete="street-address"
              aria-invalid={err("address") ? true : undefined}
              aria-describedby={describedBy(`${id}-address`, { error: err("address") })}
              className={FIELD_CLASS}
            />
          </Field>
        </div>
      ) : null}
      <Field
        id={`${id}-email`}
        label="Email nhận hóa đơn"
        hint="Nhà cung cấp gửi hóa đơn vào email này khi phát hành."
        error={err("email")}
        optional
      >
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          defaultValue={values?.email ?? ""}
          autoComplete="email"
          aria-invalid={err("email") ? true : undefined}
          aria-describedby={describedBy(`${id}-email`, { hint: true, error: err("email") })}
          className={FIELD_CLASS}
        />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" variant="secondary" icon={UserRoundPen} loading={pending}>
          {invoiceId ? "Lưu người mua" : "Lưu thông tin xuất hóa đơn"}
        </Button>
      </div>
    </form>
  );
}
