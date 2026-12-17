/**
 * [VI] Tạo Prisma client qua driver adapter `pg` (Prisma 7 bỏ engine Rust). Mỗi tiến trình (web, realtime, worker)
 *      tạo đúng một client khi khởi động rồi dùng chung. Code nghiệp vụ không nhận client này trực tiếp mà nhận
 *      `ModuleDb<M>` (xem model-owner.ts).
 * [EN] Builds the Prisma client on the `pg` driver adapter (Prisma 7 dropped the Rust engine). Each process (web,
 *      realtime, worker) creates exactly one client at start-up and shares it. Business code never receives this
 *      client directly; it gets a `ModuleDb<M>` (see model-owner.ts).
 * @req 11
 * @see ADR-0001, ADR-0002
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

/** [VI] Kiểu client đầy đủ, chỉ dùng ở tầng hạ tầng. / [EN] Full client type, for infrastructure code only. */
export type DbClient = PrismaClient;

/** [VI] Tùy chọn kết nối. / [EN] Connection options. */
export interface DbClientOptions {
  /** [VI] Chuỗi kết nối Postgres. / [EN] Postgres connection string. */
  connectionString: string;
  /** [VI] Số kết nối tối đa trong pool. / [EN] Maximum pool size. */
  maxConnections?: number;
}

/**
 * [VI] Tạo client mới. Báo lỗi ngay khi thiếu chuỗi kết nối để không chạy nhầm cấu hình rỗng.
 * [EN] Creates a new client. Fails fast on a missing connection string rather than running half-configured.
 */
export function createDbClient({
  connectionString,
  maxConnections = 10,
}: DbClientOptions): DbClient {
  if (connectionString.trim() === "") {
    throw new Error("[db] DATABASE_URL trống / DATABASE_URL is empty");
  }
  const adapter = new PrismaPg({ connectionString, max: maxConnections });
  return new PrismaClient({ adapter });
}
