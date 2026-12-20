/**
 * [VI] Server action của Bạn bè (G3-14): gửi / đồng ý / từ chối / hủy lời mời, hủy kết bạn, chặn, bỏ chặn; phần Chủ TT:
 *      hủy quan hệ bạn bè bất kỳ, đổi ngưỡng tuổi GV ↔ HV. Sau khi gửi lời mời hoặc thành bạn, người kia nhận một thông
 *      báo trong app (không ghi tên để không lộ liên lạc). Quyền thật nằm trong module friendships.
 * [EN] Friends server actions (G3-14): send / accept / decline / cancel a request, unfriend, block, unblock; owner side:
 *      revoke any friendship and change the teacher ↔ minor age threshold. After a request or a new friendship the
 *      other person gets an in-app notification (no names, so no contact leaks). Real checks live in friendships.
 * @req 4N, 5, 7
 */
"use server";
import {
  answerFriendRequest,
  blockUser,
  cancelFriendRequest,
  friendshipsRuntime,
  revokeFriendship,
  sendFriendRequest,
  unblockUser,
  unfriend,
  updateAgeThreshold,
} from "@ttt/domain/friendships";
import { notificationsRuntime, notify } from "@ttt/domain/notifications";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FRIENDS_PAGE, FRIENDSHIP_ADMIN_PAGE } from "./chat-messages";
import { requireSession } from "./session";

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(
    `[web] friends ${label} failed`,
    error instanceof Error ? error.message : "unknown",
  );
}

const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Báo người kia trong app; lỗi báo không làm hỏng thao tác. / [EN] In-app notice; failures never undo the action. */
async function tell(userId: string, title: string, body: string, key: string): Promise<void> {
  try {
    await notify(notificationsRuntime().db, {
      userIds: [userId],
      kind: "GENERAL",
      title,
      body,
      href: FRIENDS_PAGE,
      dedupeKey: key,
    });
  } catch (error) {
    logFailure("notify", error);
  }
}

/** [VI] Làm mới trang Bạn bè và danh sách chat rồi chuyển trang. / [EN] Refreshes friends and chat, then redirects. */
function finish(target: string): never {
  revalidatePath(FRIENDS_PAGE);
  revalidatePath("/tin-nhan", "layout");
  redirect(target);
}

/**
 * [VI] Gửi lời mời kết bạn (form có `userId`). Người kia đã mời trước thì thành bạn luôn.
 * [EN] Sends a friend request (form with `userId`). If they already asked, you become friends at once.
 * @req 4N, 5
 */
export async function sendFriendRequestAction(form: FormData): Promise<void> {
  const session = await requireSession();
  let target: string;
  try {
    const result = await sendFriendRequest(friendshipsRuntime(), session, text(form, "userId"));
    if (result.ok) {
      const accepted = result.outcome === "accepted";
      await tell(
        result.otherUserId,
        accepted ? "Hai bạn đã thành bạn bè" : "Bạn có lời mời kết bạn mới",
        accepted
          ? "Lời mời kết bạn của bạn đã được đồng ý. Giờ có thể nhắn tin riêng."
          : "Một người cùng lớp muốn kết bạn với bạn. Mở trang Bạn bè để trả lời.",
        `friend-request:${result.requestId}`,
      );
      target = `${FRIENDS_PAGE}?xong=${accepted ? "thanh-ban" : "da-gui"}`;
    } else {
      target = `${FRIENDS_PAGE}?loi=${result.reason}`;
    }
  } catch (error) {
    logFailure("request", error);
    target = `${FRIENDS_PAGE}?loi=unavailable`;
  }
  finish(target);
}

/**
 * [VI] Đồng ý hoặc từ chối lời mời (form có `requestId`, nút `answer` = "accept" | "decline").
 * [EN] Accepts or declines a request (form with `requestId`, button `answer` = "accept" | "decline").
 * @req 4N, 5
 */
export async function answerFriendRequestAction(form: FormData): Promise<void> {
  const session = await requireSession();
  const accept = text(form, "answer") === "accept";
  let target: string;
  try {
    const requestId = text(form, "requestId");
    const result = await answerFriendRequest(friendshipsRuntime(), session, requestId, accept);
    if (result.ok) {
      if (result.outcome === "accepted") {
        await tell(
          result.otherUserId,
          "Hai bạn đã thành bạn bè",
          "Lời mời kết bạn của bạn đã được đồng ý. Giờ có thể nhắn tin riêng.",
          `friend-accepted:${requestId}`,
        );
      }
      target = `${FRIENDS_PAGE}?xong=${result.outcome === "accepted" ? "thanh-ban" : "da-tu-choi"}`;
    } else {
      target = `${FRIENDS_PAGE}?loi=${result.reason}`;
    }
  } catch (error) {
    logFailure("answer", error);
    target = `${FRIENDS_PAGE}?loi=unavailable`;
  }
  finish(target);
}

/**
 * [VI] Hủy lời mình đã gửi (form có `requestId`). / [EN] Cancels one's own request (form with `requestId`).
 * @req 4N
 */
export async function cancelFriendRequestAction(form: FormData): Promise<void> {
  const session = await requireSession();
  let target: string;
  try {
    const result = await cancelFriendRequest(
      friendshipsRuntime(),
      session,
      text(form, "requestId"),
    );
    target = result.ok
      ? `${FRIENDS_PAGE}?xong=da-huy-loi-moi`
      : `${FRIENDS_PAGE}?loi=${result.reason}`;
  } catch (error) {
    logFailure("cancel", error);
    target = `${FRIENDS_PAGE}?loi=unavailable`;
  }
  finish(target);
}

/** [VI] Thao tác quan hệ theo người (hủy kết bạn, chặn, bỏ chặn). / [EN] Per-person relation actions. */
const RELATION = {
  unfriend: { run: unfriend, done: "da-huy-ket-ban" },
  block: { run: blockUser, done: "da-chan" },
  unblock: { run: unblockUser, done: "da-bo-chan" },
} as const;

/**
 * [VI] Hủy kết bạn / chặn / bỏ chặn (form có `userId`, `relation`). / [EN] Unfriend / block / unblock (form with
 *      `userId`, `relation`).
 * @req 4N, 5
 */
export async function relationAction(form: FormData): Promise<void> {
  const session = await requireSession();
  const key = text(form, "relation");
  const relation = key in RELATION ? RELATION[key as keyof typeof RELATION] : null;
  let target: string;
  try {
    if (!relation) {
      target = `${FRIENDS_PAGE}?loi=notFound`;
    } else {
      const result = await relation.run(friendshipsRuntime(), session, text(form, "userId"));
      target = result.ok
        ? `${FRIENDS_PAGE}?xong=${relation.done}`
        : `${FRIENDS_PAGE}?loi=${result.reason}`;
    }
  } catch (error) {
    logFailure("relation", error);
    target = `${FRIENDS_PAGE}?loi=unavailable`;
  }
  finish(target);
}

/**
 * [VI] Chủ TT hủy một quan hệ bạn bè (form có `friendshipId`, `page`). / [EN] The owner revokes a friendship.
 * @req 4N, 7
 */
export async function revokeFriendshipAction(form: FormData): Promise<void> {
  const session = await requireSession();
  const page = Number(text(form, "page")) || 1;
  let target: string;
  try {
    const result = await revokeFriendship(
      friendshipsRuntime(),
      session,
      text(form, "friendshipId"),
    );
    target = result.ok
      ? `${FRIENDSHIP_ADMIN_PAGE}?trang=${String(page)}&xong=da-huy-ban`
      : `${FRIENDSHIP_ADMIN_PAGE}?loi=${result.reason}`;
  } catch (error) {
    logFailure("revoke", error);
    target = `${FRIENDSHIP_ADMIN_PAGE}?loi=unavailable`;
  }
  revalidatePath(FRIENDSHIP_ADMIN_PAGE);
  redirect(target);
}

/** [VI] Trạng thái form ngưỡng tuổi. / [EN] Age threshold form state. */
export interface ThresholdFormState {
  attempt: number;
  error: string | null;
}

/**
 * [VI] Chủ TT đổi ngưỡng tuổi GV ↔ HV (form có `threshold`). / [EN] The owner changes the age threshold.
 * @req 4N, 7
 */
export async function ageThresholdAction(
  previous: ThresholdFormState,
  form: FormData,
): Promise<ThresholdFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  try {
    const result = await updateAgeThreshold(friendshipsRuntime(), session, text(form, "threshold"));
    if (!result.ok) {
      return {
        attempt,
        error:
          result.reason === "invalid"
            ? "Ngưỡng tuổi là số nguyên từ 10 đến 25."
            : "Chỉ Chủ TT đổi được ngưỡng tuổi.",
      };
    }
  } catch (error) {
    logFailure("threshold", error);
    return { attempt, error: "Chưa lưu được, hãy thử lại sau ít phút." };
  }
  revalidatePath(FRIENDSHIP_ADMIN_PAGE);
  redirect(`${FRIENDSHIP_ADMIN_PAGE}?xong=da-luu-tuoi`);
}
