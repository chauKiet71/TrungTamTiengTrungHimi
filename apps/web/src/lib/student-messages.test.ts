/**
 * [VI] Test chữ màn hình HV: lỗi từng ô (kể cả ô phụ huynh), lời báo khi lưu/đổi trạng thái, câu xác nhận.
 * [EN] Student screen copy tests: per-field errors (guardian fields too), save/status notices, confirmations.
 * @req 3B
 */
import { describe, expect, it } from "vitest";
import {
  fieldErrorText,
  noticeForStatusFailure,
  noticeForUpdateFailure,
  statusDoneText,
  STUDENT_STATUS_KEYS,
  STUDENT_STATUS_PARAM,
} from "./student-messages";

describe("fieldErrorText", () => {
  it("uses specific text when there is one", () => {
    expect(fieldErrorText("phone", "invalid")).toContain("0901 234 567");
    expect(fieldErrorText("guardians.1.phone", "invalid")).toContain("0901 234 567");
  });

  it("falls back to the field name", () => {
    expect(fieldErrorText("guardians.0.relationship", "required")).toBe("Vui lòng nhập quan hệ.");
    expect(fieldErrorText("mystery", "invalid")).toBe("Ô này chưa đúng.");
  });
});

describe("notices", () => {
  it("counts field errors on an invalid save", () => {
    expect(
      noticeForUpdateFailure({ reason: "invalid", errors: { phone: "invalid", email: "invalid" } })
        .title,
    ).toBe("Còn 2 ô cần sửa.");
  });

  it("explains the account change after a status change", () => {
    expect(statusDoneText("DROPPED", "deactivated")).toBe(
      "Đã chuyển sang “Đã nghỉ”. Tài khoản HV đã bị vô hiệu và đăng xuất.",
    );
    expect(statusDoneText("RESERVED", "none")).toBe("Đã chuyển sang “Bảo lưu”.");
    expect(noticeForStatusFailure({ reason: "conflict" }).tone).toBe("warning");
  });

  it("has a distinct URL parameter per status", () => {
    const params = STUDENT_STATUS_KEYS.map((key) => STUDENT_STATUS_PARAM[key]);
    expect(new Set(params).size).toBe(params.length);
  });
});
