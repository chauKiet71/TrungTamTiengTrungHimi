/**
 * [VI] Test chat trong phòng học trực tuyến. / [EN] In-room chat tests.
 * @req 4P, 6
 */
import { describe, expect, it } from "vitest";
import { appendChat, CHAT_KEEP, parseChatPacket, type ChatMessage } from "./call-chat";

const message = (id: string, at: string): ChatMessage => ({
  id,
  userId: "u",
  name: "Minh",
  host: false,
  text: "chào cô",
  at,
});
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

describe("Chat trong phòng / In-room chat", () => {
  it("reads only well-formed chat packets", () => {
    const row = message("a", "2027-03-03T11:40:00.000Z");
    expect(parseChatPacket(encode(row), "chat")).toEqual(row);
    expect(parseChatPacket(encode(row), "other")).toBeNull();
    expect(parseChatPacket(encode({ ...row, text: "" }), "chat")).toBeNull();
    expect(parseChatPacket(encode({ ...row, host: "yes" }), "chat")).toBeNull();
    expect(parseChatPacket(new TextEncoder().encode("{"), "chat")).toBeNull();
  });

  it("drops duplicates, sorts by time and keeps the last messages", () => {
    const first = message("a", "2027-03-03T11:41:00.000Z");
    const second = message("b", "2027-03-03T11:40:00.000Z");
    const list = appendChat(appendChat([], first), second);
    expect(list.map((row) => row.id)).toEqual(["b", "a"]);
    expect(appendChat(list, first)).toHaveLength(2);
    let many: ChatMessage[] = [];
    for (let i = 0; i < CHAT_KEEP + 5; i += 1) {
      many = appendChat(many, message(String(i), new Date(i * 1000).toISOString()));
    }
    expect(many).toHaveLength(CHAT_KEEP);
    expect(many[0]?.id).toBe("5");
  });
});
