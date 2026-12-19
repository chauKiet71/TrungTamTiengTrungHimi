/**
 * [VI] Server action của trang Cài đặt học phí (I.1, G2-12): lưu cài đặt, lưu tài khoản nhận tiền (kèm mã 2FA khi phiên
 *      chưa xác nhận trong 10 phút), sửa giá một khóa ở bảng giá. Kiểm tra thật nằm trong module tuition và courses;
 *      ở đây đọc form, gọi service rồi về trang kèm `xong=...`. Không ghi số tài khoản, mã 2FA hay số tiền vào log.
 * [EN] Tuition settings server actions (I.1, G2-12): save settings, save the receiving account (with a 2FA code when
 *      the session has not confirmed in the last 10 minutes), edit one course price in the price table. Real checks
 *      live in the tuition and courses modules; this reads the form, calls the service, then redirects with
 *      `xong=...`. Account numbers, 2FA codes and amounts are never logged.
 * @req I.1, 3A, 7
 */
"use server";
import { accountsRuntime, verifyTwoFactor } from "@ttt/domain/accounts";
import { coursesRuntime, setCoursePrice, type CourseFieldIssue } from "@ttt/domain/courses";
import {
  SETTINGS_NUMBER_FIELDS,
  tuitionRuntime,
  updateBankAccount,
  updateTuitionSettings,
  type BankIssue,
  type SettingsInput,
  type SettingsIssue,
  type SettingsNumberField,
} from "@ttt/domain/tuition";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIp } from "./request-info";
import { requireSession } from "./session";
import { SESSION_COOKIE } from "./session-cookie";
import {
  TUITION_SETTINGS_PAGE,
  type BankFailure,
  type SettingsFailure,
} from "./tuition-settings-messages";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(
    `[web] tuition settings ${label} failed`,
    error instanceof Error ? error.message : "unknown",
  );
}

/** [VI] Làm mới các trang dùng cài đặt. / [EN] Refreshes pages that use the settings. */
function refresh() {
  revalidatePath("/quan-tri/hoc-phi", "layout");
  revalidatePath("/quan-tri/khoa-hoc");
}

/** [VI] Trạng thái form cài đặt. / [EN] Settings form state. */
export interface SettingsFormState {
  attempt: number;
  failure?: SettingsFailure;
  errors?: Partial<Record<SettingsNumberField | "methods", SettingsIssue>>;
}

/**
 * [VI] Lưu cài đặt học phí. / [EN] Saves the tuition settings.
 * @req I.1, I.4
 */
export async function saveTuitionSettingsAction(
  previous: SettingsFormState,
  form: FormData,
): Promise<SettingsFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const input: SettingsInput = {
    cashEnabled: form.get("cashEnabled") === "on",
    onlineEnabled: form.get("onlineEnabled") === "on",
    shiftDueOnHolidays: form.get("shiftDueOnHolidays") === "on",
  };
  for (const key of SETTINGS_NUMBER_FIELDS) input[key] = field(form, key);
  let result: Awaited<ReturnType<typeof updateTuitionSettings>>;
  try {
    result = await updateTuitionSettings(
      tuitionRuntime(),
      session,
      input,
      clientIp(await headers()),
    );
  } catch (error) {
    logFailure("save", error);
    return { attempt, failure: "unavailable" };
  }
  if (!result.ok) {
    return result.reason === "invalid"
      ? { attempt, failure: "invalid", errors: result.errors }
      : { attempt, failure: result.reason };
  }
  refresh();
  redirect(`${TUITION_SETTINGS_PAGE}?xong=${result.changed > 0 ? "da-luu" : "khong-doi"}`);
}

/** [VI] Trạng thái form tài khoản. / [EN] Bank account form state. */
export interface BankFormState {
  attempt: number;
  failure?: BankFailure;
  errors?: Partial<Record<"bankBin" | "accountNumber" | "accountName", BankIssue>>;
}

/**
 * [VI] Lưu tài khoản nhận tiền. Có mã 2FA thì nhập mã trước (đúng thì phiên được xác nhận 10 phút), rồi mới lưu.
 * [EN] Saves the receiving account. With a 2FA code, the code is entered first (a correct one confirms the session for
 *      10 minutes), then the account is saved.
 * @req I.1, 3A
 */
export async function saveBankAccountAction(
  previous: BankFormState,
  form: FormData,
): Promise<BankFormState> {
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
  let result: Awaited<ReturnType<typeof updateBankAccount>>;
  try {
    result = await updateBankAccount(
      tuitionRuntime(),
      session,
      {
        bankBin: field(form, "bankBin"),
        accountNumber: field(form, "accountNumber"),
        accountName: field(form, "accountName"),
      },
      ipAddress,
    );
  } catch (error) {
    logFailure("bank", error);
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (!result.ok) {
    return result.reason === "invalid"
      ? { attempt, failure: { reason: "invalid" }, errors: result.errors }
      : { attempt, failure: { reason: result.reason } };
  }
  refresh();
  redirect(`${TUITION_SETTINGS_PAGE}?xong=${result.changed ? "tai-khoan" : "khong-doi"}`);
}

/** [VI] Trạng thái form sửa giá. / [EN] Price form state. */
export interface PriceFormState {
  attempt: number;
  failure?: "forbidden" | "not_found" | "invalid" | "unavailable";
  errors?: Record<string, CourseFieldIssue>;
}

/**
 * [VI] Sửa giá và đơn vị giá của một khóa. / [EN] Edits one course price and unit.
 * @req I.1
 */
export async function setCoursePriceAction(
  previous: PriceFormState,
  form: FormData,
): Promise<PriceFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  let result: Awaited<ReturnType<typeof setCoursePrice>>;
  try {
    result = await setCoursePrice(coursesRuntime(), session, field(form, "courseId"), {
      tuition: field(form, "tuition"),
      priceUnit: field(form, "priceUnit"),
    });
  } catch (error) {
    logFailure("price", error);
    return { attempt, failure: "unavailable" };
  }
  if (!result.ok) {
    if (result.reason === "invalid") return { attempt, failure: "invalid", errors: result.errors };
    return { attempt, failure: result.reason === "code_taken" ? "invalid" : result.reason };
  }
  refresh();
  redirect(`${TUITION_SETTINGS_PAGE}?xong=gia#bang-gia`);
}
