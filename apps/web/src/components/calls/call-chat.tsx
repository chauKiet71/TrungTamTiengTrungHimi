/**
 * [VI] Khung chat trong phòng học trực tuyến (4P, 6, G4-05): tin gửi qua server action (máy chủ che liên lạc rồi phát
 *      qua LiveKit), tin nhận đọc từ gói dữ liệu chủ đề "chat". Tin của mình hiện ngay ("đang gửi"), lỗi thì cho gửi lại.
 *      Tin bị che thì người gửi thấy câu báo theo mục 6.5. Chat chỉ sống trong buổi học, không lưu.
 * [EN] The online classroom chat (4P, 6, G4-05): sending goes through a server action (the server masks contacts and
 *      broadcasts via LiveKit), receiving reads "chat" data packets. My message shows at once ("sending") and can be
 *      retried on failure. When a message was masked, the sender sees the section 6.5 notice. Chat lives only for the
 *      session; nothing is stored.
 * @req 4P, 6
 */
"use client";
import { ChatFrame, NoticeBox, type ChatMessage as FrameMessage } from "@ttt/ui";
import { RoomEvent, type Room } from "livekit-client";
import { useEffect, useState } from "react";
import { sendCallChatAction } from "@/lib/call-actions";
import { appendChat, CHAT_MASKED_NOTICE, parseChatPacket, type ChatMessage } from "@/lib/call-chat";
import { callBlockLine } from "@/lib/call-messages";

const NO_WINDOW = { opensAt: new Date(0), closesAt: new Date(0) };

/** [VI] Tin đang gửi của mình. / [EN] My message still being sent. */
interface Pending {
  id: string;
  text: string;
  at: string;
  failed: boolean;
}

/**
 * [VI] Khung chat của phòng học. / [EN] The classroom chat box.
 * @req 4P, 6
 */
export function CallChat({ room, sessionId }: { room: Room; sessionId: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [masked, setMasked] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState<Pending[]>([]);
  const [notice, setNotice] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const meId = room.localParticipant.identity;

  useEffect(() => {
    const onData = (payload: Uint8Array, _who?: unknown, _kind?: unknown, topic?: string) => {
      const message = parseChatPacket(payload, topic);
      if (message) setMessages((list) => appendChat(list, message));
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room]);

  const deliver = (item: Pending) => {
    void sendCallChatAction(sessionId, item.text).then((reply) => {
      if (!reply.ok) {
        setPending((list) =>
          list.map((row) => (row.id === item.id ? { ...row, failed: true } : row)),
        );
        setNotice({ tone: "danger", text: callBlockLine(reply.reason, NO_WINDOW) });
        return;
      }
      setPending((list) => list.filter((row) => row.id !== item.id));
      setMessages((list) => appendChat(list, reply.message));
      if (reply.masked) {
        setMasked((ids) => new Set([...ids, reply.message.id]));
        setNotice({ tone: "info", text: CHAT_MASKED_NOTICE });
      } else {
        setNotice(null);
      }
    });
  };

  const send = (text: string) => {
    const item: Pending = {
      id: `nhap-${String(Date.now())}`,
      text,
      at: new Date().toISOString(),
      failed: false,
    };
    setPending((list) => [...list, item]);
    deliver(item);
  };

  const retry = (id: string) => {
    const item = pending.find((row) => row.id === id);
    if (!item) return;
    setPending((list) => list.map((row) => (row.id === id ? { ...row, failed: false } : row)));
    deliver(item);
  };

  const shown: FrameMessage[] = [
    ...messages.map((message) => ({
      id: message.id,
      authorId: message.userId,
      authorName: message.host ? `${message.name} · GV` : message.name,
      body: message.text,
      sentAt: message.at,
      status: "sent" as const,
      masked: masked.has(message.id),
    })),
    ...pending.map((item) => ({
      id: item.id,
      authorId: meId,
      authorName: "",
      body: item.text,
      sentAt: item.at,
      status: item.failed ? ("failed" as const) : ("sending" as const),
    })),
  ];

  return (
    <div className="space-y-2">
      {notice ? <NoticeBox tone={notice.tone} title={notice.text} live /> : null}
      <div className="h-[26rem] overflow-hidden rounded-card border border-line bg-surface">
        <ChatFrame
          title="Chat trong lớp"
          subtitle="Tin chỉ hiện trong buổi học này"
          meId={meId}
          messages={shown}
          onSend={send}
          onRetry={retry}
          empty={{ title: "Chưa có tin nào", hint: "Hỏi bài hoặc chào cả lớp ở đây." }}
        />
      </div>
    </div>
  );
}
