/**
 * [VI] Dữ liệu mẫu cho máy dev: 1 cơ sở và 5 tài khoản phủ đủ 4 vai trò, gồm 1 HV dưới 18 tuổi đang chờ
 *      phụ huynh đồng ý. Chạy lại nhiều lần không tạo trùng và không đổi mật khẩu đã đặt.
 *      Mật khẩu lấy từ SEED_PASSWORD (.env), băm argon2id. Từ chối chạy khi NODE_ENV=production.
 * [EN] Dev seed data: 1 branch and 5 accounts covering all 4 roles, including a minor awaiting parental consent.
 *      Re-running never duplicates rows and never resets passwords already set.
 *      Password comes from SEED_PASSWORD (.env), hashed with argon2id. Refuses to run when NODE_ENV=production.
 * @req 2, 3A, 3B, 3C
 */
import { hash } from "@node-rs/argon2";
import { pathToFileURL } from "node:url";
import { createDbClient, type DbClient } from "./client";
import { loadRootEnv } from "./env";
import type { AccountStatus, ChineseLevel, Role } from "./generated/prisma/client";

/**
 * [VI] Tham số argon2id theo khuyến nghị OWASP. G1-07 phải dùng đúng bộ này khi băm mật khẩu thật.
 * [EN] OWASP-recommended argon2id parameters. G1-07 must hash real passwords with the same set.
 */
export const PASSWORD_HASH_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

const BRANCH = { code: "CS1", name: "Cơ sở chính" } as const;

interface SeedAccount {
  username: string;
  displayName: string;
  role: Role;
  /** [VI] Chủ TT phụ trách mọi cơ sở. / [EN] The owner covers every branch. */
  allBranches?: boolean;
  status?: AccountStatus;
}

const ACCOUNTS: readonly SeedAccount[] = [
  { username: "chutt", displayName: "Chủ trung tâm", role: "OWNER", allBranches: true },
  { username: "giaovu", displayName: "Giáo vụ Hà", role: "STAFF" },
  { username: "gv.lan", displayName: "Cô Lan", role: "TEACHER" },
  { username: "hv.minh", displayName: "Minh", role: "STUDENT" },
  { username: "hv.an", displayName: "Bảo An", role: "STUDENT", status: "PENDING_CONSENT" },
];

/** [VI] Kết quả seed để in ra và để test kiểm. / [EN] Seed summary for logging and tests. */
export interface SeedSummary {
  branchId: string;
  usersByRole: Record<Role, number>;
}

/**
 * [VI] Ngày sinh để HV luôn đúng `years` tuổi so với hôm nay (UTC), giúp dữ liệu mẫu không "lớn lên".
 * [EN] A birth date that keeps the student exactly `years` old relative to today (UTC), so seeds never "age".
 */
export function birthDateForAge(years: number, today: Date = new Date()): Date {
  return new Date(Date.UTC(today.getUTCFullYear() - years, 0, 15));
}

/**
 * [VI] Ghi dữ liệu mẫu trong một transaction. Gọi được từ CLI (`pnpm db:seed`) và từ test tích hợp.
 * [EN] Writes the seed data in one transaction. Callable from the CLI (`pnpm db:seed`) and integration tests.
 */
export async function seedDatabase(db: DbClient, password: string): Promise<SeedSummary> {
  if (password.length < 12) {
    throw new Error(
      "[seed] SEED_PASSWORD cần ít nhất 12 ký tự / SEED_PASSWORD needs at least 12 characters",
    );
  }
  const passwordHash = await hash(password, PASSWORD_HASH_OPTIONS);

  return db.$transaction(async (tx) => {
    const branch = await tx.branch.upsert({
      where: { code: BRANCH.code },
      update: {},
      create: BRANCH,
    });

    const userIds = new Map<string, string>();
    for (const account of ACCOUNTS) {
      const user = await tx.user.upsert({
        where: { username: account.username },
        update: {},
        create: {
          username: account.username,
          displayName: account.displayName,
          passwordHash,
          status: account.status ?? "ACTIVE",
        },
      });
      userIds.set(account.username, user.id);
      await tx.roleGrant.upsert({
        where: { userId_role: { userId: user.id, role: account.role } },
        update: {},
        create: {
          userId: user.id,
          role: account.role,
          branchId: account.allBranches === true ? null : branch.id,
        },
      });
    }

    const idOf = (username: string): string => {
      const id = userIds.get(username);
      if (id === undefined)
        throw new Error(`[seed] thiếu tài khoản / missing account: ${username}`);
      return id;
    };

    await tx.teacher.upsert({
      where: { userId: idOf("gv.lan") },
      update: {},
      create: {
        userId: idOf("gv.lan"),
        branchId: branch.id,
        fullName: "Nguyễn Thị Lan",
        phone: "0900000003",
        email: "gv.lan@example.com",
        specialization: "HSK 3–6, luyện nói",
      },
    });

    const adultLevel: ChineseLevel = "HSK3";
    await tx.student.upsert({
      where: { code: "HV0001" },
      update: {},
      create: {
        code: "HV0001",
        userId: idOf("hv.minh"),
        fullName: "Trần Văn Minh",
        dateOfBirth: new Date(Date.UTC(2001, 4, 14)),
        phone: "0900000004",
        email: "hv.minh@example.com",
        level: adultLevel,
        statusChanges: { create: { toStatus: "STUDYING" } },
      },
    });

    // [VI] HV 15 tuổi: tài khoản chờ phụ huynh đồng ý, đã có phụ huynh, chưa có bản đồng ý (3A).
    // [EN] 15-year-old: account awaits parental consent; guardian on file, no consent yet (3A).
    const minor = await tx.student.upsert({
      where: { code: "HV0002" },
      update: {},
      create: {
        code: "HV0002",
        userId: idOf("hv.an"),
        fullName: "Lê Bảo An",
        dateOfBirth: birthDateForAge(15),
        level: "HSK1",
        statusChanges: { create: { toStatus: "STUDYING" } },
      },
    });
    const guardianCount = await tx.guardian.count({ where: { studentId: minor.id } });
    if (guardianCount === 0) {
      await tx.guardian.create({
        data: {
          studentId: minor.id,
          fullName: "Lê Văn Hùng",
          phone: "0900000005",
          relationship: "Bố",
        },
      });
    }

    const grants = await tx.roleGrant.groupBy({ by: ["role"], _count: { _all: true } });
    const usersByRole: Record<Role, number> = { OWNER: 0, STAFF: 0, TEACHER: 0, STUDENT: 0 };
    for (const g of grants) usersByRole[g.role] = g._count._all;
    return { branchId: branch.id, usersByRole };
  });
}

/** [VI] Chạy từ dòng lệnh. / [EN] Command-line entry point. */
async function main(): Promise<void> {
  loadRootEnv();
  if (process.env.NODE_ENV === "production") {
    throw new Error("[seed] Không seed trên production / refusing to seed production");
  }
  const connectionString = process.env.DATABASE_URL ?? "";
  const password = process.env.SEED_PASSWORD ?? "";
  const db = createDbClient({ connectionString, maxConnections: 2 });
  try {
    const summary = await seedDatabase(db, password);
    console.info("[seed] xong / done", summary.usersByRole);
  } finally {
    await db.$disconnect();
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
