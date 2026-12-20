/**
 * [VI] Server action của phần Hóa đơn điện tử (mục U, G2B-07): lưu cài đặt kết nối (kèm mã 2FA khi phiên chưa xác nhận
 *      trong 10 phút), phát hành / phát hành lại một hóa đơn, sửa người mua của hóa đơn chưa phát hành, HV lưu thông
 *      tin xuất hóa đơn. Kiểm tra thật nằm trong module invoicing; ở đây đọc form, gọi service rồi về trang. Không ghi
 *      thông tin đăng nhập nhà cung cấp, mã 2FA hay mã số thuế vào log.
 * [EN] E-invoice server actions (section U, G2B-07): save the connection settings (with a 2FA code when the session has
 *      not confirmed in the last 10 minutes), issue / re-issue one invoice, edit the buyer of an unissued invoice, and
 *      the student's own buyer details. Real checks live in the invoicing module; this reads the form, calls the
 *      service, then redirects. Provider credentials, 2FA codes and tax codes are never logged.
 * @req U, 3A, 7
 */
"use server";
import { accountsRuntime, verifyTwoFactor } from "@ttt/domain/accounts";
import {
  invoicingRuntime,
  issueInvoice,
  saveInvoiceBuyer,
  saveInvoiceSettings,
  saveMyInvoiceBuyer,
  type BuyerField,
  type InvoiceFieldIssue,
  type InvoiceSettingsField,
} from "@ttt/domain/invoicing";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  INVOICE_SETTINGS_PAGE,
  invoiceHref,
  type BuyerFailure,
  type InvoiceSettingsFailure,
  type IssueFailure,
} from "./invoice-messages";
import { clientIp } from "./request-info";
import { requireSession } from "./session";
import { SESSION_COOKIE } from "./session-cookie";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(
    `[web] invoicing ${label} failed`,
    error instanceof Error ? error.message : "unknown",
  );
}

/** [VI] Làm mới các trang dùng hóa đơn. / [EN] Refreshes pages that show invoices. */
function refresh() {
  revalidatePath("/quan-tri/hoa-don", "layout");
  revalidatePath("/hoa-don", "layout");
  revalidatePath("/hoc-phi");
}

/** [VI] Đọc các ô người mua. / [EN] Reads the buyer fields. */
const buyerInput = (form: FormData) => ({
  kind: field(form, "kind"),
  companyName: field(form, "companyName"),
  taxCode: field(form, "taxCode"),
  address: field(form, "address"),
  email: field(form, "email"),
});

/** [VI] Trạng thái form cài đặt. / [EN] Settings form state. */
export interface InvoiceSettingsFormState {
  attempt: number;
  failure?: InvoiceSettingsFailure;
  errors?: Partial<Record<InvoiceSettingsField, InvoiceFieldIssue>>;
}

/**
 * [VI] Lưu cài đặt hóa đơn điện tử. Có mã 2FA thì nhập mã trước (đúng thì phiên được xác nhận 10 phút), rồi mới lưu.
 * [EN] Saves the e-invoice settings. With a 2FA code, the code is checked first (a correct one confirms the session
 *      for 10 minutes), then the settings are saved.
 * @req U, 3A
 */
export async function saveInvoiceSettingsAction(
  previous: InvoiceSettingsFormState,
  form: FormData,
): Promise<InvoiceSettingsFormState> {
  const attempt = previous.attempt + 1;
  const ipAddress = clientIp(await headers());
  const code = field(form, "code").trim();
  if (code !== "") {
    let verified: Awaited<ReturnType<typeof verifyTwoFactor>>;
    try {
      verified = await verifyTwoFactor(
        await accountsRuntime(),
        (await cookies()).get(SESSION_COOKIE)?.value,
        { code, ipAddress },
      );
    } catch (error) {
      logFailure("2fa", error);
      return { attempt, failure: { reason: "unavailable" } };
    }
    if (!verified.ok) {
      if (verified.reason === "no_session") redirect("/dang-nhap");
      return {
        attempt,
        failure: verified.reason === "invalid_input" ? { reason: "invalid_code" } : verified,
      };
    }
  }
  // [VI] Đọc phiên sau khi nhập mã để thấy giờ xác nhận mới. / [EN] Read the session after the code to see the new time.
  const session = await requireSession();
  let result: Awaited<ReturnType<typeof saveInvoiceSettings>>;
  try {
    result = await saveInvoiceSettings(
      invoicingRuntime(),
      session,
      {
        provider: field(form, "provider"),
        sellerTaxCode: field(form, "sellerTaxCode"),
        templateCode: field(form, "templateCode"),
        series: field(form, "series"),
        vatRate: field(form, "vatRate"),
        autoIssue: field(form, "autoIssue"),
        staffMayIssue: field(form, "staffMayIssue"),
        username: field(form, "username"),
        secret: field(form, "secret"),
      },
      ipAddress,
    );
  } catch (error) {
    logFailure("settings", error);
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (!result.ok) {
    return result.reason === "invalid"
      ? { attempt, failure: { reason: "invalid" }, errors: result.errors }
      : { attempt, failure: { reason: result.reason } };
  }
  refresh();
  redirect(`${INVOICE_SETTINGS_PAGE}?xong=cai-dat`);
}

/** [VI] Trạng thái nút phát hành. / [EN] Issue button state. */
export interface IssueFormState {
  attempt: number;
  failure?: IssueFailure;
}

/**
 * [VI] Phát hành / phát hành lại một hóa đơn rồi về trang hóa đơn. / [EN] Issues / re-issues one invoice.
 * @req U, 7
 */
export async function issueInvoiceAction(
  previous: IssueFormState,
  form: FormData,
): Promise<IssueFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const invoiceId = field(form, "invoiceId");
  let result: Awaited<ReturnType<typeof issueInvoice>>;
  try {
    result = await issueInvoice(invoicingRuntime(), session, invoiceId);
  } catch (error) {
    logFailure("issue", error);
    return { attempt, failure: { reason: "unavailable" } };
  }
  refresh();
  if (!result.ok) {
    return {
      attempt,
      failure:
        result.reason === "failed"
          ? { reason: "failed", error: result.error }
          : { reason: result.reason },
    };
  }
  redirect(`${invoiceHref(invoiceId)}?xong=phat-hanh`);
}

/** [VI] Trạng thái form người mua. / [EN] Buyer form state. */
export interface BuyerFormState {
  attempt: number;
  failure?: BuyerFailure;
  errors?: Partial<Record<BuyerField, InvoiceFieldIssue>>;
  /** [VI] Đã lưu (form HV ở lại trang). / [EN] Saved (the student form stays on the page). */
  saved?: boolean;
}

/**
 * [VI] Chủ TT/Giáo vụ sửa người mua của hóa đơn chưa phát hành. / [EN] Owner/staff edit an unissued invoice's buyer.
 * @req U, 3M
 */
export async function saveInvoiceBuyerAction(
  previous: BuyerFormState,
  form: FormData,
): Promise<BuyerFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const invoiceId = field(form, "invoiceId");
  let result: Awaited<ReturnType<typeof saveInvoiceBuyer>>;
  try {
    result = await saveInvoiceBuyer(invoicingRuntime(), session, invoiceId, buyerInput(form));
  } catch (error) {
    logFailure("buyer", error);
    return { attempt, failure: "unavailable" };
  }
  if (!result.ok) return { attempt, failure: result.reason, errors: result.errors };
  refresh();
  redirect(`${invoiceHref(invoiceId)}?xong=nguoi-mua`);
}

/**
 * [VI] HV lưu thông tin xuất hóa đơn cho các khoản đóng sau. / [EN] A student saves buyer details for future payments.
 * @req U
 */
export async function saveMyInvoiceBuyerAction(
  previous: BuyerFormState,
  form: FormData,
): Promise<BuyerFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  let result: Awaited<ReturnType<typeof saveMyInvoiceBuyer>>;
  try {
    result = await saveMyInvoiceBuyer(invoicingRuntime(), session, buyerInput(form));
  } catch (error) {
    logFailure("my buyer", error);
    return { attempt, failure: "unavailable" };
  }
  if (!result.ok) return { attempt, failure: result.reason, errors: result.errors };
  refresh();
  return { attempt, saved: true };
}
