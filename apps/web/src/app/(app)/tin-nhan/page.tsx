/**
 * [VI] Trang "Tin nhắn" (4O, G3-14) cho cả 4 vai trò: danh sách cuộc trò chuyện (1-1 với bạn bè, nhóm lớp, hộp thư
 *      Trung tâm; admin: các hộp thư Trung tâm). Máy tính có cột phải trống mời chọn một cuộc trò chuyện.
 * [EN] The "Messages" page (4O, G3-14) for all 4 roles: the conversation list (1-1 with friends, class groups, the
 *      centre inbox; admins: centre threads). Desktop shows an empty right pane inviting a pick.
 * @req 4O, 10
 */
import type { Metadata } from "next";
import { Suspense } from "react";
import { ChatScreen, ChatSkeleton } from "@/components/chat/chat-screen";

export const metadata: Metadata = { title: "Tin nhắn" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang danh sách tin nhắn. / [EN] The messages list page.
 * @req 4O
 */
export default function MessagesPage(props: PageProps<"/tin-nhan">) {
  return (
    <Suspense fallback={<ChatSkeleton />}>
      <MessagesList {...props} />
    </Suspense>
  );
}

async function MessagesList({ searchParams }: PageProps<"/tin-nhan">) {
  const query = await searchParams;
  return <ChatScreen activeId={null} failure={first(query.loi)} />;
}
