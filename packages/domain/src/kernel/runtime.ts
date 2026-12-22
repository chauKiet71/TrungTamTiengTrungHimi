/**
 * [VI] Tài nguyên dùng chung của một tiến trình (web, realtime, worker): một Prisma client và một Redis client,
 *      tạo khi dùng lần đầu. Giữ trên globalThis để chế độ dev của Next (nạp lại module) không mở thêm pool.
 *      Cấu hình đọc từ biến môi trường DATABASE_URL, REDIS_URL, TWO_FACTOR_ENCRYPTION_KEY. App tự nạp .env trước khi
 *      gọi tới đây.
 * [EN] Per-process shared resources (web, realtime, worker): one Prisma client and one Redis client, created on
 *      first use. Kept on globalThis so Next dev mode (module reloads) does not open extra pools.
 *      Config comes from DATABASE_URL, REDIS_URL and TWO_FACTOR_ENCRYPTION_KEY. Apps load .env themselves before
 *      calling in here.
 * @req 11
 * @see ADR-0001, ADR-0002
 */
import { loadEncryptionKey, parseEncryptionKey } from "@ttt/crypto";
import { createDbClient, Prisma, type DbClient, type ModuleDb } from "@ttt/db";
import { createClient } from "redis";
import { createS3FileStore, type FileStore } from "./file-store";
import { createFakeSmsSender, NO_SMS_PROVIDER, type SmsSender } from "./sms";

export type { DbClient, ModuleDb };

interface RuntimeCache {
  db?: DbClient;
  files?: FileStore;
  redis?: Promise<RedisClient>;
  chatKey?: Buffer;
}

const cache = ((globalThis as { __tttRuntime?: RuntimeCache }).__tttRuntime ??= {});

/**
 * [VI] Đọc biến môi trường bắt buộc, thiếu thì báo lỗi rõ ràng thay vì chạy với cấu hình rỗng.
 * [EN] Reads a required environment variable; fails loudly instead of running half-configured.
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(
      `[kernel] thiếu biến môi trường ${name} / missing environment variable ${name}`,
    );
  }
  return value;
}

/**
 * [VI] Prisma client của tiến trình, tạo một lần.
 * [EN] The process-wide Prisma client, created once.
 * @req 11
 */
export function getDb(): DbClient {
  cache.db ??= createDbClient({ connectionString: requireEnv("DATABASE_URL") });
  return cache.db;
}

/**
 * [VI] Khóa mã hóa bí mật 2FA từ TWO_FACTOR_ENCRYPTION_KEY (base64, 32 byte). Sai dạng thì báo lỗi ngay khi dùng.
 * [EN] The 2FA secret encryption key from TWO_FACTOR_ENCRYPTION_KEY (base64, 32 bytes). Malformed keys fail on use.
 * @req 9
 */
export function getTwoFactorKey(): Buffer {
  return parseEncryptionKey(requireEnv("TWO_FACTOR_ENCRYPTION_KEY"));
}

/**
 * [VI] Khóa mã hóa bản gốc tin nhắn chat (G3-04, mục 6.5), tách riêng khóa 2FA. Đọc từ file CHAT_ENCRYPTION_KEY_FILE
 *      (secret trên máy chủ, khuyến nghị) hoặc biến CHAT_ENCRYPTION_KEY (base64, 32 byte). Khóa không nằm trong DB
 *      và không có trong bản sao lưu; mất khóa thì không đọc lại được bản gốc.
 * [EN] The chat original-text encryption key (G3-04, section 6.5), separate from the 2FA key. Read from the
 *      CHAT_ENCRYPTION_KEY_FILE server secret (preferred) or CHAT_ENCRYPTION_KEY (base64, 32 bytes). The key is not
 *      in the database nor in backups; losing it makes the originals unreadable.
 * @req 6, 9
 */
export function getChatKey(): Buffer {
  cache.chatKey ??= loadEncryptionKey(
    { value: process.env.CHAT_ENCRYPTION_KEY, file: process.env.CHAT_ENCRYPTION_KEY_FILE },
    "CHAT_ENCRYPTION_KEY",
  );
  return cache.chatKey;
}

/**
 * [VI] Kho file S3 của tiến trình, cấu hình từ S3_ENDPOINT, S3_PUBLIC_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY,
 *      S3_SECRET_KEY.
 * [EN] The process S3 file store, configured from S3_ENDPOINT, S3_PUBLIC_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY,
 *      S3_SECRET_KEY.
 * @req 9, 11
 */
export function getFileStore(): FileStore {
  cache.files ??= createS3FileStore({
    endpoint: requireEnv("S3_ENDPOINT"),
    publicEndpoint: process.env.S3_PUBLIC_ENDPOINT?.trim() || undefined,
    region: process.env.S3_REGION ?? "us-east-1",
    bucket: requireEnv("S3_BUCKET"),
    accessKeyId: requireEnv("S3_ACCESS_KEY"),
    secretAccessKey: requireEnv("S3_SECRET_KEY"),
  });
  return cache.files;
}

/**
 * [VI] Bên gửi SMS theo SMS_PROVIDER. Chỉ có "fake" (hộp thư /dev/sms), và chỉ ngoài production; production chưa có
 *      nhà cung cấp thì mọi lần gửi báo lỗi.
 * [EN] The SMS sender per SMS_PROVIDER. Only "fake" exists (the /dev/sms inbox), and only outside production; in
 *      production without a provider every send fails.
 * @req 3A
 */
export async function getSmsSender(): Promise<SmsSender> {
  const provider = process.env.SMS_PROVIDER ?? "fake";
  if (provider === "fake" && process.env.NODE_ENV !== "production") {
    return createFakeSmsSender(await getRedis());
  }
  return NO_SMS_PROVIDER;
}

/** [VI] Client bên trong một transaction. / [EN] The client inside a transaction. */
export type TxClient = Prisma.TransactionClient;

/** [VI] Hàm chạy một khối việc trong một transaction. / [EN] Runs a unit of work inside one transaction. */
export type Transact = <T>(work: (tx: TxClient) => Promise<T>) => Promise<T>;

/** [VI] Giới hạn mặc định của một transaction (Prisma mặc định 5 giây, máy bận là quá). / [EN] Default transaction limit. */
const TX_TIMEOUT_MS = 15_000;
/** [VI] Chờ một kết nối trống trong pool. / [EN] Wait for a free pool connection. */
const TX_MAX_WAIT_MS = 10_000;
/** [VI] Prisma chờ thêm chừng này để Postgres luôn là bên ngắt trước. / [EN] Prisma's slack so Postgres always cuts first. */
const TX_GRACE_MS = 5_000;

/**
 * [VI] Unit of work (ADR-0002 mục 4): mọi ghi trong `work` cùng thành công hoặc cùng hủy. Service nhận hàm này qua
 *      deps, thu hẹp `tx` về `ModuleDb` của mình và của audit trước khi đưa xuống repo.
 *      Quá giờ thì để Postgres ngắt cả kết nối (`transaction_timeout`, từ bản 17), không để Prisma: Prisma gửi
 *      ROLLBACK khi một thao tác nhiều lệnh (ghi cha kèm con) còn dở, các lệnh còn lại chạy tiếp ngoài transaction và
 *      để lại dữ liệu ghi dở. Postgres cũ hơn không có tham số này thì câu lệnh không làm gì.
 * [EN] Unit of work (ADR-0002 section 4): every write in `work` commits or rolls back together. Services receive this
 *      through deps and narrow `tx` to their own `ModuleDb` and the audit one before handing it to repos.
 *      On timeout Postgres drops the whole connection (`transaction_timeout`, version 17+) rather than Prisma: Prisma
 *      sends ROLLBACK while a multi-statement operation (parent with nested children) is mid-way, and its remaining
 *      statements then run outside the transaction, leaving half-written data. On older Postgres the query is a no-op.
 * @req 11
 * @see ADR-0002
 */
export function transactionRunner(db: DbClient, options?: { timeoutMs?: number }): Transact {
  const limitMs = options?.timeoutMs ?? TX_TIMEOUT_MS;
  return (work) =>
    db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT set_config(name, ${String(limitMs)}, true) FROM pg_settings WHERE name = 'transaction_timeout'`;
        return work(tx);
      },
      { timeout: limitMs + TX_GRACE_MS, maxWait: TX_MAX_WAIT_MS },
    );
}

/**
 * [VI] Lỗi trùng khóa duy nhất của Postgres (Prisma P2002), ví dụ hai admin cùng tạo một tên đăng nhập (G1-11).
 * [EN] A Postgres unique-key violation (Prisma P2002), e.g. two admins creating the same username at once (G1-11).
 * @req 11
 */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * [VI] Mở một kết nối Redis. Lỗi mạng thoáng qua chỉ ghi log, client tự kết nối lại, tiến trình không sập.
 * [EN] Opens a Redis connection. Transient network errors are only logged; the client reconnects and the process survives.
 */
async function connectRedis(url: string) {
  const client = createClient({ url });
  client.on("error", (error: unknown) => {
    console.error("[kernel] redis error", error instanceof Error ? error.message : error);
  });
  await client.connect();
  return client;
}

/** [VI] Redis client đã kết nối. / [EN] A connected Redis client. */
export type RedisClient = Awaited<ReturnType<typeof connectRedis>>;

/**
 * [VI] Redis client của tiến trình, kết nối một lần. Kết nối hỏng thì lần gọi sau thử lại từ đầu.
 * [EN] The process-wide Redis client, connected once. A failed connect is retried from scratch on the next call.
 * @req 11
 */
export function getRedis(): Promise<RedisClient> {
  const pending = (cache.redis ??= connectRedis(requireEnv("REDIS_URL")).catch((error: unknown) => {
    cache.redis = undefined;
    throw error;
  }));
  return pending;
}
