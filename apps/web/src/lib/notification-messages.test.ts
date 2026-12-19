/**
 * [VI] Test chữ thông báo: số trên chuông, nhãn đọc màn hình, giờ tương đối theo giờ Việt Nam.
 * [EN] Notification copy tests: bell count, screen-reader label, relative time in Vietnam time.
 * @req 3K, 10
 */
import { describe, expect, it } from "vitest";
import { bellLabel, KIND_LABEL, timeAgo, unreadBadge } from "./notification-messages";

describe("notification-messages", () => {
  it("số trên chuông / bell count", () => {
    expect(unreadBadge(0)).toBeNull();
    expect(unreadBadge(7)).toBe("7");
    expect(unreadBadge(120)).toBe("99+");
    expect(bellLabel(0)).toBe("Thông báo");
    expect(bellLabel(3)).toBe("Thông báo, 3 chưa đọc");
    expect(KIND_LABEL.TUITION_REMINDER).toBe("Nhắc học phí");
  });

  it("giờ tương đối theo giờ Việt Nam / relative time in Vietnam time", () => {
    // [VI] 10:00 ngày 19/12 giờ VN. / [EN] 10:00 on 19/12 Vietnam time.
    const now = new Date("2026-12-19T03:00:00.000Z");
    expect(timeAgo(new Date("2026-12-19T02:59:40.000Z"), now)).toBe("Vừa xong");
    expect(timeAgo(new Date("2026-12-19T02:55:00.000Z"), now)).toBe("5 phút trước");
    expect(timeAgo(new Date("2026-12-19T00:00:00.000Z"), now)).toBe("3 giờ trước");
    // [VI] 23:30 ngày 18/12 giờ VN là hôm qua. / [EN] 23:30 on 18/12 Vietnam time is yesterday.
    expect(timeAgo(new Date("2026-12-18T16:30:00.000Z"), now)).toBe("Hôm qua 23:30");
    expect(timeAgo(new Date("2026-12-15T01:00:00.000Z"), now)).toBe("15/12 08:00");
    expect(timeAgo(new Date("2025-11-02T01:00:00.000Z"), now)).toBe("02/11/2025 08:00");
  });
});
