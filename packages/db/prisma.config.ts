/**
 * [VI] Cấu hình Prisma CLI: vị trí schema, migration, lệnh seed, chuỗi kết nối.
 *      Không có DATABASE_URL thì `prisma generate` vẫn chạy (CI), chỉ migrate/seed mới cần.
 * [EN] Prisma CLI config: schema and migration paths, seed command, connection string.
 *      `prisma generate` works without DATABASE_URL (CI); only migrate/seed need it.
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
    url: process.env.DATABASE_URL,
  },
});
