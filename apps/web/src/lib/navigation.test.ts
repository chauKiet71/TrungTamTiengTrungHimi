/**
 * [VI] Test menu theo vai trò, mục đang mở, chia thanh dưới đáy và lệnh tìm kiếm.
 * [EN] Tests for role menus, the active item, the bottom-bar split and search commands.
 * @req 10
 */
import { describe, expect, it } from "vitest";
import { Home } from "lucide-react";
import { BOTTOM_NAV_MAX, commandsFor, isActive, navFor, splitForBottomNav } from "./navigation";

describe("navigation", () => {
  it("menu theo vai trò, admin thắng khi nhiều vai trò / menus by role, admin wins", () => {
    expect(navFor(["OWNER"]).map((i) => i.href)).toContain("/quan-tri/tai-khoan");
    expect(navFor(["STAFF", "TEACHER"]).map((i) => i.href)).toContain("/quan-tri/tai-khoan");
    // [VI] Chỉ Chủ TT có mục "Hệ thống" (G1-15). / [EN] Only owners get "System" (G1-15).
    expect(navFor(["OWNER"]).map((i) => i.href)).toContain("/quan-tri/he-thong");
    expect(navFor(["STAFF"]).map((i) => i.href)).not.toContain("/quan-tri/he-thong");
    expect(navFor(["TEACHER"]).map((i) => i.label)).toEqual([
      "Hôm nay",
      "Lịch dạy",
      "Lớp của tôi",
      "Tài liệu",
      "Tôi",
    ]);
    // [VI] G2-01: admin có "Học viên"; GV, HV thì không. / [EN] G2-01: admins get "Students"; teachers, students do not.
    expect(navFor(["STAFF"]).map((i) => i.label)).toEqual([
      "Trang chủ",
      "Lớp học",
      "Lịch học",
      "Học viên",
      "Học phí",
      "Tuyển sinh",
      "Giáo viên",
      "Tài khoản",
      "Tôi",
    ]);
    expect(navFor(["OWNER"]).map((i) => i.href)).toContain("/quan-tri/hoc-vien");
    expect(navFor(["TEACHER"]).map((i) => i.href)).not.toContain("/quan-tri/hoc-vien");
    expect(navFor(["STUDENT"]).map((i) => i.href)).toEqual([
      "/",
      "/lich-hoc",
      "/lop-cua-toi",
      "/hoc-phi",
      "/tai-khoan",
    ]);
    // [VI] G2-07: HV có "Học phí" riêng; admin có trang công nợ; GV không có. / [EN] G2-07: students get their own
    //      tuition page; admins the debt page; teachers neither.
    expect(navFor(["OWNER"]).map((i) => i.href)).toContain("/quan-tri/hoc-phi");
    expect(navFor(["TEACHER"]).map((i) => i.href)).not.toContain("/hoc-phi");
    expect(navFor(["TEACHER"]).map((i) => i.href)).not.toContain("/quan-tri/hoc-phi");
    expect(navFor(["STUDENT"]).length).toBeLessThanOrEqual(BOTTOM_NAV_MAX);
    // [VI] G2-05: cả 4 vai trò có thời khóa biểu. / [EN] G2-05: all 4 roles get the timetable.
    for (const role of ["OWNER", "STAFF", "TEACHER", "STUDENT"] as const) {
      expect(navFor([role]).map((i) => i.href)).toContain("/lich-hoc");
    }
    // [VI] G2-03: admin có "Lớp học"; GV, HV có "Lớp của tôi". / [EN] G2-03: admins get "Classes"; others "My classes".
    expect(navFor(["OWNER"]).map((i) => i.href)).toContain("/quan-tri/lop-hoc");
    expect(navFor(["TEACHER"]).map((i) => i.href)).not.toContain("/quan-tri/lop-hoc");
  });

  it("thanh dưới đáy tối đa 5 nút và luôn có Tôi / bottom bar has at most 5 buttons and always Me", () => {
    for (const roles of [["OWNER"], ["STAFF"], ["TEACHER"], ["STUDENT"]] as const) {
      const { shown, more, last } = splitForBottomNav(navFor(roles));
      const buttons = shown.length + (more.length > 0 ? 1 : 0) + (last ? 1 : 0);
      expect(buttons).toBeLessThanOrEqual(BOTTOM_NAV_MAX);
      expect([...shown, ...(last ? [last] : [])].map((i) => i.href)).toContain("/tai-khoan");
    }
  });

  it("mục đang mở khớp trang con, không khớp nửa chừng / active matches sub-pages only", () => {
    expect(isActive("/", "/")).toBe(true);
    expect(isActive("/quan-tri/tai-khoan", "/")).toBe(false);
    expect(isActive("/tai-khoan/bao-mat", "/tai-khoan")).toBe(true);
    expect(isActive("/quan-tri/tai-khoan", "/tai-khoan")).toBe(false);
    expect(isActive("/tai-khoan-x", "/tai-khoan")).toBe(false);
    expect(isActive("/quan-tri/tai-khoan/tao-moi", "/quan-tri/tai-khoan")).toBe(true);
  });

  it("quá 5 mục thì gom vào Thêm / over 5 items go under More", () => {
    const item = (n: number) => ({ href: `/${String(n)}`, label: String(n), icon: Home });
    const seven = Array.from({ length: 7 }, (_, i) => item(i));
    expect(splitForBottomNav(seven).shown).toHaveLength(3);
    expect(splitForBottomNav(seven).more.map((i) => i.label)).toEqual(["3", "4", "5"]);
    expect(splitForBottomNav(seven).last?.label).toBe("6");
    expect(splitForBottomNav(seven.slice(0, 5))).toMatchObject({ more: [], last: null });
  });

  it("lệnh tạo tài khoản chỉ có cho admin / create-account command is admin only", () => {
    const ids = (roles: Parameters<typeof commandsFor>[0]) => commandsFor(roles).map((c) => c.id);
    expect(ids(["STAFF"])).toContain("action:create-account");
    expect(ids(["STUDENT"])).not.toContain("action:create-account");
    expect(ids(["OWNER"])).toContain("action:parental-consent");
    expect(ids(["TEACHER"])).not.toContain("action:parental-consent");
    expect(ids(["STAFF"])).toContain("action:create-teacher");
    expect(ids(["OWNER"])).toContain("action:create-class");
    expect(ids(["TEACHER"])).not.toContain("action:create-class");
    expect(ids(["TEACHER"])).not.toContain("action:create-teacher");
    expect(ids(["STAFF"])).toContain("action:photo-review");
    expect(ids(["STUDENT"])).not.toContain("action:photo-review");
    // [VI] G6-05: chỉ admin gửi thông báo. / [EN] G6-05: only admins send notices.
    expect(ids(["STAFF"])).toContain("action:broadcast");
    expect(ids(["TEACHER"])).not.toContain("action:broadcast");
    expect(ids(["STUDENT"])).not.toContain("action:broadcast");
    expect(ids(["OWNER"])).toContain("action:tuition-settings");
    expect(ids(["STAFF"])).not.toContain("action:tuition-settings");
    // [VI] G2-13: mọi vai trò có lệnh "Thông báo". / [EN] G2-13: every role gets "Notifications".
    for (const role of ["OWNER", "STAFF", "TEACHER", "STUDENT"] as const) {
      expect(ids([role])).toContain("action:notifications");
    }
    expect(ids(["STUDENT"])).toContain("theme:dark");
    // [VI] G2-08: HV có lệnh "Tài liệu"; GV đã có trong menu nên không trùng. / [EN] G2-08: students get a
    //      "Materials" command; teachers already have it in the menu, so no duplicate.
    expect(ids(["STUDENT"])).toContain("action:materials");
    expect(ids(["TEACHER"])).toContain("nav:/tai-lieu");
    expect(ids(["TEACHER"])).not.toContain("action:materials");
    expect(ids(["STAFF"])).not.toContain("action:materials");
    // [VI] G3-14: Tin nhắn cho mọi vai trò, Bạn bè cho GV/HV, giám sát cho Chủ TT. / [EN] G3-14 commands.
    for (const role of ["OWNER", "STAFF", "TEACHER", "STUDENT"] as const) {
      expect(ids([role])).toContain("action:messages");
    }
    expect(ids(["STUDENT"])).toContain("action:friends");
    expect(ids(["TEACHER"])).toContain("action:friends");
    expect(ids(["STAFF"])).not.toContain("action:friends");
    expect(ids(["OWNER"])).toContain("action:chat-oversight");
    expect(ids(["OWNER"])).toContain("action:friendship-admin");
    expect(ids(["STAFF"])).not.toContain("action:chat-oversight");
    expect(
      commandsFor(["TEACHER"]).every((c) => c.href !== undefined || c.id.startsWith("theme:")),
    ).toBe(true);
  });
});
