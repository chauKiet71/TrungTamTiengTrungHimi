/**
 * [VI] Server action của trang "Gửi thông báo" (3K, G6-05): gửi và tìm người nhận. Quyền, đích, độ dài và chống gửi trùng
 *      đều do module notifications kiểm; ở đây chỉ đọc form và trả trạng thái. Không ghi tiêu đề hay nội dung vào log.
 * [EN] "Send a notice" server actions (3K, G6-05): send, and find a recipient. Rights, targets, lengths and double-send
 *      protection are all checked by the notifications module; this file reads the form and returns state. The title and
 *      body are never logged.
 * @req 3K, 7
 */
"use server";
import {
  broadcastRuntime,
  searchBroadcastPeople,
  sendBroadcast,
  type BroadcastErrors,
} from "@ttt/domain/notifications";
import { ROLE_LABEL_VI } from "@ttt/shared";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { BROADCAST_PAGE, type BroadcastUiFailure } from "./broadcast-messages";
import { requireSession } from "./session";

/** [VI] Trạng thái form gửi thông báo. / [EN] Send form state. */
export interface BroadcastFormState {
  attempt: number;
  failure?: BroadcastUiFailure;
  errors?: BroadcastErrors;
  /** [VI] Lần gửi vừa xong; `nextId` là mã cho thông báo kế tiếp. / [EN] The send just done; `nextId` is for the next one. */
  sent?: { recipients: number; nextId: string };
}

/** [VI] Một người trong kết quả tìm. / [EN] One person in the search results. */
export interface BroadcastPerson {
  id: string;
  name: string;
  hint: string;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(
    `[web] broadcast ${label} failed`,
    error instanceof Error ? error.message : "unknown",
  );
}

/**
 * [VI] Gửi thông báo; xong thì trả số người nhận và mã mới để form trống lại.
 * [EN] Sends a notice; on success returns the recipient count and a fresh id so the form clears.
 * @req 3K, 7
 */
export async function sendBroadcastAction(
  previous: BroadcastFormState,
  form: FormData,
): Promise<BroadcastFormState> {
  const attempt = previous.attempt + 1;
  // [VI] Giữ mã đang dùng khi lỗi để gửi lại không bị trùng. / [EN] Keep the current id on failure so retries never double.
  const kept = previous.sent ? { sent: previous.sent } : {};
  const session = await requireSession();
  try {
    const result = await sendBroadcast(broadcastRuntime(), session, {
      id: field(form, "id"),
      scope: field(form, "scope"),
      classId: field(form, "classId"),
      userId: field(form, "userId"),
      title: field(form, "title"),
      body: field(form, "body"),
    });
    if (!result.ok) {
      return {
        attempt,
        failure: result.reason,
        ...(result.errors ? { errors: result.errors } : {}),
        ...kept,
      };
    }
    revalidatePath(BROADCAST_PAGE);
    return { attempt, sent: { recipients: result.recipients, nextId: randomUUID() } };
  } catch (error) {
    logFailure("send", error);
    return { attempt, failure: "unavailable", ...kept };
  }
}

/**
 * [VI] Tìm người nhận (tối đa 8). Dưới 2 ký tự hoặc không phải admin thì rỗng; lỗi hệ thống thì null.
 * [EN] Finds recipients (8 at most). Empty under 2 characters or for non-admins; null on a system error.
 * @req 3K, 7
 */
export async function searchPeopleAction(query: unknown): Promise<BroadcastPerson[] | null> {
  if (typeof query !== "string") return [];
  const text = query.trim().slice(0, 64);
  if (text.length < 2) return [];
  const session = await requireSession();
  try {
    const found = await searchBroadcastPeople(broadcastRuntime(), session, text);
    return found.map((row) => ({
      id: row.id,
      name: row.displayName,
      hint: `${row.username} · ${row.roles.map((role) => ROLE_LABEL_VI[role]).join(", ")}`,
    }));
  } catch (error) {
    logFailure("people search", error);
    return null;
  }
}
