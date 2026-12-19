/**
 * [VI] Server action cho màn hình đồng ý của phụ huynh (3A, G1-10): lưu scan phiếu giấy, gửi mã SMS, nhập mã. Mọi kiểm
 *      tra thật (quyền, tuổi, file, mã) nằm trong module students; ở đây chỉ đọc form, gọi service và chuyển trang.
 *      Ghi nhận xong thì về lại danh sách với `xong=<mã HV>` để hiện lời báo thành công.
 * [EN] Server actions for the parental consent screen (3A, G1-10): save the paper scan, send the SMS code, enter the code.
 *      All real checks (permission, age, file, code) live in the students module; this file reads the form, calls the
 *      service and redirects. After recording, it returns to the list with `xong=<student code>` for a success banner.
 * @req 3A
 */
"use server";
import { confirmConsentCode, recordPaperConsent, sendConsentCode } from "@ttt/domain/students";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ConfirmFailure, PaperFailure, SendFailure } from "./consent-messages";
import { clientIp } from "./request-info";
import { requireSession } from "./session";
import { studentsDeps } from "./runtime";

const PAGE = "/quan-tri/dong-y-phu-huynh";

/** [VI] Trạng thái form phiếu giấy. / [EN] Paper form state. */
export interface PaperState {
  failure?: PaperFailure;
  attempt: number;
}

/** [VI] Trạng thái nút gửi mã. / [EN] Send-code state. */
export interface SendState {
  failure?: SendFailure;
  /** [VI] Lần gửi thành công gần nhất. / [EN] The latest successful send. */
  sent?: { phoneMasked: string; guardianId: string; resendAt: number; expiresAt: number };
  attempt: number;
}

/** [VI] Trạng thái form nhập mã. / [EN] Code form state. */
export interface ConfirmState {
  failure?: ConfirmFailure;
  attempt: number;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

const donePath = (studentCode: string, activated: boolean) =>
  `${PAGE}?xong=${encodeURIComponent(studentCode)}${activated ? "&kich-hoat=1" : ""}`;

/**
 * [VI] Lưu scan phiếu giấy. / [EN] Saves the paper form scan.
 * @req 3A
 */
export async function recordPaperConsentAction(
  previous: PaperState,
  form: FormData,
): Promise<PaperState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const scan = form.get("scan");
  let result: Awaited<ReturnType<typeof recordPaperConsent>>;
  try {
    result = await recordPaperConsent(await studentsDeps(), session, {
      studentId: field(form, "studentId"),
      guardianId: field(form, "guardianId"),
      signedOn: field(form, "signedOn"),
      file: scan instanceof File && scan.size > 0 ? new Uint8Array(await scan.arrayBuffer()) : null,
      ipAddress: clientIp(await headers()),
    });
  } catch (error) {
    console.error("[web] paper consent failed", error instanceof Error ? error.message : "unknown");
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (!result.ok) return { attempt, failure: result };
  redirect(donePath(field(form, "studentCode"), result.accountActivated));
}

/**
 * [VI] Gửi mã SMS tới phụ huynh. / [EN] Sends the SMS code to the guardian.
 * @req 3A
 */
export async function sendConsentCodeAction(
  previous: SendState,
  form: FormData,
): Promise<SendState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const guardianId = field(form, "guardianId");
  let result: Awaited<ReturnType<typeof sendConsentCode>>;
  try {
    result = await sendConsentCode(await studentsDeps(), session, {
      studentId: field(form, "studentId"),
      guardianId,
      ipAddress: clientIp(await headers()),
    });
  } catch (error) {
    console.error(
      "[web] consent code send failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { ...previous, attempt, failure: { reason: "unavailable" } };
  }
  if (!result.ok) return { ...previous, attempt, failure: result };
  const now = Date.now();
  return {
    attempt,
    sent: {
      phoneMasked: result.phoneMasked,
      guardianId,
      resendAt: now + result.resendAfterSeconds * 1000,
      expiresAt: now + result.expiresInSeconds * 1000,
    },
  };
}

/**
 * [VI] Nhập mã phụ huynh đọc lại. / [EN] Enters the code the guardian reads back.
 * @req 3A
 */
export async function confirmConsentCodeAction(
  previous: ConfirmState,
  form: FormData,
): Promise<ConfirmState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  let result: Awaited<ReturnType<typeof confirmConsentCode>>;
  try {
    result = await confirmConsentCode(await studentsDeps(), session, {
      studentId: field(form, "studentId"),
      guardianId: field(form, "guardianId"),
      code: field(form, "code"),
      ipAddress: clientIp(await headers()),
    });
  } catch (error) {
    console.error(
      "[web] consent code check failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (!result.ok) return { attempt, failure: result };
  redirect(donePath(field(form, "studentCode"), result.accountActivated));
}
