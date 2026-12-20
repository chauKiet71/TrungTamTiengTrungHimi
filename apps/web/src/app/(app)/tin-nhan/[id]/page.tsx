/**
 * [VI] Một cuộc trò chuyện (4O, G3-14): máy tính vẫn thấy danh sách bên trái, điện thoại mở toàn màn hình kèm nút quay
 *      lại. Không thuộc cuộc trò chuyện thì 404 (không lộ là có tồn tại hay không).
 * [EN] One conversation (4O, G3-14): desktop keeps the list on the left, phones open it full screen with a back button.
 *      Not a participant gives a 404 (never revealing whether it exists).
 * @req 4O, 10
 */
import type { Metadata } from "next";
import { Suspense } from "react";
import { ChatScreen, ChatSkeleton } from "@/components/chat/chat-screen";

export const metadata: Metadata = { title: "Tin nhắn" };

/**
 * [VI] Trang một cuộc trò chuyện. / [EN] The single-conversation page.
 * @req 4O
 */
export default function ConversationPage(props: PageProps<"/tin-nhan/[id]">) {
  return (
    <Suspense fallback={<ChatSkeleton />}>
      <Conversation {...props} />
    </Suspense>
  );
}

async function Conversation({ params }: PageProps<"/tin-nhan/[id]">) {
  const { id } = await params;
  return <ChatScreen activeId={id} />;
}
