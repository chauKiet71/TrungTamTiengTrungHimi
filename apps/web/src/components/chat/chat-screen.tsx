/**
 * [VI] Màn Tin nhắn dùng chung cho `/tin-nhan` và `/tin-nhan/[id]` (G3-14): máy tính hai cột (danh sách bên trái,
 *      cuộc trò chuyện bên phải), điện thoại một cột (danh sách, bấm vào thì mở cuộc trò chuyện toàn màn hình). GV/HV
 *      thấy 1-1, nhóm lớp, hộp thư Trung tâm; admin thấy các hộp thư Trung tâm cần trả lời. Không có khóa mã hóa chat
 *      (máy chủ chưa cấu hình) thì báo nhẹ nhàng thay vì lỗi trang.
 * [EN] The shared Messages screen for `/tin-nhan` and `/tin-nhan/[id]` (G3-14): two columns on desktop (list left,
 *      conversation right), one on phones (the list; tapping opens the conversation full screen). Teachers/students
 *      see 1-1s, class groups and the centre inbox; admins see centre threads to answer. Without a chat encryption key
 *      (server not configured) it says so gently instead of failing the page.
 * @req 4O, 10
 */
import {
  chatRuntime,
  conversationList,
  conversationView,
  isAdminSession,
  type ChatDeps,
} from "@ttt/domain/chat";
import { NoticeBox } from "@ttt/ui";
import { MessagesSquare } from "lucide-react";
import { notFound } from "next/navigation";
import { openFailureText } from "@/lib/chat-messages";
import { requireSession } from "@/lib/session";
import { AutoRefresh } from "./auto-refresh";
import { ChatThread } from "./chat-thread";
import { ConversationList } from "./conversation-list";

/** [VI] Chiều cao vùng chat: trừ thanh trên và thanh dưới (điện thoại). / [EN] Chat height: minus the top bar and the
 *      phone bottom bar. */
const HEIGHT =
  "h-[calc(100dvh-4rem-var(--nav-height)-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-4rem)]";

/**
 * [VI] Màn Tin nhắn; `activeId` là cuộc trò chuyện đang mở (null ở trang danh sách).
 * [EN] The Messages screen; `activeId` is the open conversation (null on the list page).
 * @req 4O
 */
export async function ChatScreen({
  activeId,
  failure,
}: {
  activeId: string | null;
  failure?: string;
}) {
  const session = await requireSession();
  let deps: ChatDeps;
  try {
    deps = chatRuntime();
  } catch {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="font-heading text-3xl">Tin nhắn</h1>
        <div className="mt-5">
          <NoticeBox tone="warning" title="Tin nhắn chưa được bật trên máy chủ.">
            Trung tâm cần cài khóa mã hóa tin nhắn trước khi dùng. Hãy báo quản trị kỹ thuật.
          </NoticeBox>
        </div>
      </div>
    );
  }
  const now = new Date();
  const [items, view] = await Promise.all([
    conversationList(deps, session),
    activeId ? conversationView(deps, session, activeId) : Promise.resolve(null),
  ]);
  if (activeId && !view) notFound();
  const admin = isAdminSession(session);
  const offerCenter = !admin && !items.some((item) => item.kind === "CENTER");
  const failureText = openFailureText(failure);

  return (
    <div
      className={`mx-auto grid max-w-6xl gap-4 lg:grid-cols-[22rem_minmax(0,1fr)] lg:px-6 lg:py-6 ${HEIGHT}`}
    >
      <AutoRefresh seconds={30} />
      <aside
        className={`min-h-0 flex-col overflow-hidden bg-surface lg:flex lg:rounded-card lg:border lg:border-line lg:shadow-card ${view ? "hidden" : "flex"}`}
      >
        <div className="border-b border-line px-4 pt-4 pb-3">
          {/* [VI] Khi đang mở một cuộc trò chuyện, tên cuộc trò chuyện là h1. / [EN] With a conversation open, its
              title is the h1. */}
          {view ? (
            <h2 className="font-heading text-2xl leading-tight">Tin nhắn</h2>
          ) : (
            <h1 className="font-heading text-2xl leading-tight">Tin nhắn</h1>
          )}
          <p className="mt-0.5 text-sm text-muted">
            {admin
              ? "Hộp thư Trung tâm: GV/HV thấy câu trả lời dưới tên “Trung tâm”."
              : "Thông tin liên lạc trong tin sẽ được che theo quy định của trung tâm."}
          </p>
        </div>
        {failureText ? (
          <div className="p-3">
            <NoticeBox tone="danger" title={failureText} live />
          </div>
        ) : null}
        <ConversationList items={items} activeId={activeId} now={now} offerCenter={offerCenter} />
      </aside>
      {view ? (
        <div className="min-h-0">
          <ChatThread key={view.id} initial={view} meId={session.user.id} />
        </div>
      ) : (
        <div className="hidden min-h-0 place-items-center rounded-card border border-dashed border-line bg-surface lg:grid">
          <div className="max-w-sm px-6 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-brand-soft text-brand">
              <MessagesSquare className="size-7" aria-hidden />
            </span>
            <p className="mt-4 font-heading text-xl">Chọn một cuộc trò chuyện</p>
            <p className="mt-1 text-sm text-muted">
              {admin
                ? "Chọn một hộp thư bên trái để đọc và trả lời."
                : "Nhắn nhóm lớp, bạn bè hoặc hộp thư Trung tâm. Ảnh và tệp chỉ GV gửi được trong nhóm lớp."}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * [VI] Khung chờ cùng bố cục với màn tin nhắn. / [EN] Placeholder with the messages layout.
 * @req 10
 */
export function ChatSkeleton() {
  return (
    <div
      aria-hidden
      className="mx-auto grid max-w-6xl gap-4 px-4 py-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:px-6"
    >
      <div className="space-y-3">
        <div className="skeleton h-8 w-32 rounded" />
        <div className="skeleton h-16 rounded-card" />
        <div className="skeleton h-16 rounded-card" />
        <div className="skeleton h-16 rounded-card" />
      </div>
      <div className="skeleton hidden h-[60dvh] rounded-card lg:block" />
    </div>
  );
}
