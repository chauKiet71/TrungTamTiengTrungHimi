/**
 * [VI] Cấu hình Prisma CLI: vị trí schema, migration, lệnh seed, chuỗi kết nối.
 *      Không có DATABASE_URL thì `prisma generate` vẫn chạy (CI), chỉ migrate/seed mới cần.
 *      Seed chạy bằng tài khoản app (DATABASE_URL), migration chạy bằng chủ schema (MIGRATE_DATABASE_URL).
 * [EN] Prisma CLI config: schema and migration paths, seed command, connection string.
 *      `prisma generate` works without DATABASE_URL (CI); only migrate/seed need it.
 *      Seed runs as the app role (DATABASE_URL); migrations run as the schema owner (MIGRATE_DATABASE_URL).
 * @req 11
 * @see ADR-0002
 */
import { defineConfig } from "prisma/config";
import { loadRootEnv } from "./src/env";

loadRootEnv();

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx src/seed.ts",
  },
  datasource: {
    // [VI] Migrate bằng tài khoản chủ schema. Không có thì dùng DATABASE_URL (máy chỉ có một tài khoản).
    // [EN] Migrate as the schema owner. Falls back to DATABASE_URL when only one account exists.
    url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL,
  },
});
