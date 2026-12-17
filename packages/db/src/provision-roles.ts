/**
 * [VI] Bật đăng nhập và đặt mật khẩu cho 2 tài khoản DB do migration tạo: `ttt_app` (app) và `retention_owner`
 *      (chỉ dọn audit log quá hạn). Chạy bằng tài khoản chủ schema: `pnpm db:roles`. Chạy lại nhiều lần không sao.
 *      Mật khẩu lấy từ biến môi trường, không bao giờ nằm trong migration hay mã nguồn.
 * [EN] Enables login and sets passwords for the 2 DB roles created by migrations: `ttt_app` (the app) and
 *      `retention_owner` (expired audit purge only). Runs as the schema owner: `pnpm db:roles`. Idempotent.
 *      Passwords come from environment variables, never from migrations or source code.
 * @req 3M, 8.1, 9
 */
import { pathToFileURL } from "node:url";
import { Client } from "pg";
import { loadRootEnv } from "./env";

/** [VI] Một tài khoản cần cấu hình. / [EN] One role to configure. */
export interface RoleSpec {
  name: "ttt_app" | "retention_owner";
  password: string;
  connectionLimit: number;
}

/** [VI] Độ dài mật khẩu tối thiểu. / [EN] Minimum password length. */
export const MIN_ROLE_PASSWORD_LENGTH = 12;

/**
 * [VI] Sinh câu lệnh cho một tài khoản. Luôn tước quyền superuser, tạo DB, tạo role, bỏ qua RLS.
 *      `escapeLiteral` đến từ driver pg để mật khẩu có ký tự đặc biệt vẫn an toàn.
 * [EN] Builds the statements for one role. Always strips superuser, createdb, createrole and bypassrls.
 *      `escapeLiteral` comes from the pg driver so passwords with special characters stay safe.
 */
export function buildRoleSql(spec: RoleSpec, escapeLiteral: (value: string) => string): string[] {
  if (spec.password.length < MIN_ROLE_PASSWORD_LENGTH) {
    throw new Error(
      `[db:roles] mật khẩu ${spec.name} cần ít nhất ${String(MIN_ROLE_PASSWORD_LENGTH)} ký tự / ` +
        `${spec.name} password needs at least ${String(MIN_ROLE_PASSWORD_LENGTH)} characters`,
    );
  }
  return [
    `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${spec.name}') ` +
      `THEN CREATE ROLE ${spec.name} NOLOGIN; END IF; END $$`,
    `ALTER ROLE ${spec.name} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS ` +
      `CONNECTION LIMIT ${String(spec.connectionLimit)} PASSWORD ${escapeLiteral(spec.password)}`,
  ];
}

/** [VI] Chạy từ dòng lệnh. / [EN] Command-line entry point. */
async function main(): Promise<void> {
  loadRootEnv();
  const ownerUrl = process.env.MIGRATE_DATABASE_URL ?? "";
  if (ownerUrl === "") {
    throw new Error("[db:roles] thiếu MIGRATE_DATABASE_URL / MIGRATE_DATABASE_URL is missing");
  }
  const specs: RoleSpec[] = [
    { name: "ttt_app", password: process.env.APP_DB_PASSWORD ?? "", connectionLimit: 60 },
    {
      name: "retention_owner",
      password: process.env.RETENTION_DB_PASSWORD ?? "",
      connectionLimit: 2,
    },
  ];
  const client = new Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    for (const spec of specs) {
      for (const sql of buildRoleSql(spec, (v) => client.escapeLiteral(v))) await client.query(sql);
      console.info(`[db:roles] ${spec.name}: ok`);
    }
  } finally {
    await client.end();
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
