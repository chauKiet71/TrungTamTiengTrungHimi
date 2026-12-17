/**
 * [VI] Test hợp đồng giữa DB và gói shared: enum Role trong Prisma phải trùng ROLES mà giao diện dùng.
 *      `packages/db` không được import `shared` (ADR-0002), nên phép so khớp nằm ở domain.
 * [EN] Contract test between the DB and shared: the Prisma Role enum must equal the ROLES the UI uses.
 *      `packages/db` may not import `shared` (ADR-0002), so the check lives in domain.
 * @req 2
 * @see ADR-0002
 */
import { Role } from "@ttt/db";
import { ROLES } from "@ttt/shared";
import { describe, expect, it } from "vitest";

describe("db ↔ shared contract", () => {
  it("Role enum matches shared ROLES", () => {
    expect(Object.values(Role).sort()).toEqual([...ROLES].sort());
  });
});
