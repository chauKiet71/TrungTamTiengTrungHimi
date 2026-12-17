/**
 * [VI] Test cơ chế của can(): nhiều vai trò, giới hạn theo cơ sở, 2FA, hành động lạ, thứ tự lý do, authorize ném lỗi.
 * [EN] Tests for can() mechanics: multiple roles, branch scoping, 2FA, unknown actions, reason priority, authorize throwing.
 * @req 7, 9
 */
import { describe, expect, it } from "vitest";
import { ForbiddenError, authorize, can } from "./can";
import type { Action } from "./rules";
import type { Actor } from "./types";

const BRANCH_A = "branch-a";
const BRANCH_B = "branch-b";

const owner: Actor = {
  userId: "u-owner",
  grants: [{ role: "OWNER", branchId: null }],
  recentTwoFactor: false,
};

describe("can", () => {
  it("allows when any granted role allows", () => {
    const teacherAndStaff: Actor = {
      userId: "u-1",
      grants: [
        { role: "TEACHER", branchId: BRANCH_A },
        { role: "STAFF", branchId: BRANCH_A },
      ],
      recentTwoFactor: false,
    };
    expect(can(teacherAndStaff, "class.manage", { branchId: BRANCH_A })).toMatchObject({
      allowed: true,
      via: "STAFF",
    });
  });

  it("denies staff acting on another branch", () => {
    const staff: Actor = {
      userId: "u-2",
      grants: [{ role: "STAFF", branchId: BRANCH_A }],
      recentTwoFactor: false,
    };
    expect(can(staff, "class.manage", { branchId: BRANCH_B })).toEqual({
      allowed: false,
      reason: "branch",
    });
    expect(can(staff, "class.manage", { branchId: BRANCH_A }).allowed).toBe(true);
  });

  it("lets an all-branch owner act anywhere", () => {
    expect(can(owner, "class.manage", { branchId: BRANCH_B }).allowed).toBe(true);
  });

  it("asks for 2FA on sensitive settings", () => {
    expect(can(owner, "bankAccount.update")).toEqual({
      allowed: false,
      reason: "twoFactorRequired",
    });
    expect(can({ ...owner, recentTwoFactor: true }, "bankAccount.update")).toMatchObject({
      allowed: true,
      audit: true,
    });
  });

  it("denies an unknown action from untrusted input", () => {
    expect(can(owner, "everything.do" as Action)).toEqual({
      allowed: false,
      reason: "notPermitted",
    });
  });

  it("denies an actor with no grants", () => {
    const nobody: Actor = { userId: "u-3", grants: [], recentTwoFactor: true };
    expect(can(nobody, "tuition.view", { ownerUserId: "u-3" })).toEqual({
      allowed: false,
      reason: "notPermitted",
    });
  });

  it("reports the most useful reason across roles", () => {
    const studentAndTeacher: Actor = {
      userId: "u-4",
      grants: [
        { role: "STUDENT", branchId: null },
        { role: "TEACHER", branchId: null },
      ],
      recentTwoFactor: false,
    };
    // [VI] STUDENT không có quyền ghi điểm; TEACHER có nhưng không dạy lớp này → "condition".
    // [EN] STUDENT lacks grade.record; TEACHER has it but does not teach this class → "condition".
    expect(can(studentAndTeacher, "grade.record", {})).toEqual({
      allowed: false,
      reason: "condition",
    });
  });
});

describe("authorize", () => {
  it("returns the decision when allowed", () => {
    expect(authorize(owner, "auditLog.view")).toMatchObject({ allowed: true, via: "OWNER" });
  });

  it("throws ForbiddenError with the reason when denied", () => {
    const student: Actor = {
      userId: "u-5",
      grants: [{ role: "STUDENT", branchId: null }],
      recentTwoFactor: false,
    };
    expect(() => authorize(student, "auditLog.view")).toThrow(ForbiddenError);
    try {
      authorize(student, "tuition.view", { ownerUserId: "someone-else" });
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as ForbiddenError).reason).toBe("condition");
    }
  });
});
