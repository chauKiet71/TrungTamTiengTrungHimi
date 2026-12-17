import { describe, expect, it } from "vitest";
import { ROLE_LABEL_VI, ROLES, isAdminRole, isRole } from "./roles";

describe("vai trò / roles", () => {
  it("has exactly the four roles of section 2, each with a Vietnamese label", () => {
    expect(ROLES).toEqual(["OWNER", "STAFF", "TEACHER", "STUDENT"]);
    for (const role of ROLES) expect(ROLE_LABEL_VI[role]).toBeTruthy();
  });

  it("accepts only known role strings", () => {
    expect(isRole("TEACHER")).toBe(true);
    expect(isRole("teacher")).toBe(false);
    expect(isRole("PARENT")).toBe(false);
    expect(isRole(undefined)).toBe(false);
    expect(isRole(1)).toBe(false);
  });

  it("treats only owner and staff as admin", () => {
    expect(ROLES.filter(isAdminRole)).toEqual(["OWNER", "STAFF"]);
  });
});
