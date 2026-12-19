/**
 * [VI] Lệnh chạy trên máy chủ: phát lại một sự kiện cho một consumer (thường sau khi sửa lỗi khiến sự kiện vào
 *      dead-letter). Chạy consumer trực tiếp, không qua hàng đợi; consumer đã xử lý rồi thì bỏ qua (idempotent).
 *      Mỗi lần chạy ghi audit `event.replayed` với tác vụ hệ thống `worker.events-replay`.
 *      Cách chạy: `pnpm events:replay --event <eventId> --consumer <tên consumer>`
 * [EN] Server-side command: replays one event for one consumer (usually after fixing the bug that dead-lettered it).
 *      Runs the consumer directly, not through the queue; an already-consumed event is skipped (idempotent). Every run
 *      is audited as `event.replayed` by the system job `worker.events-replay`.
 *      Usage: `pnpm events:replay --event <eventId> --consumer <consumer name>`
 * @req 11
 * @see ADR-0003
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { consumerRoutes, eventsRuntime, replayEvent } from "@ttt/domain/events";
import { describeReplay, parseReplayArgs } from "./events/replay-args";
import { CONSUMERS } from "./events/registry";

const rootEnv = fileURLToPath(new URL("../../../.env", import.meta.url));
if (!process.env.DATABASE_URL && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const args = parseReplayArgs(process.argv.slice(2));
if (!args.ok) {
  console.error(args.message);
  process.exit(2);
}

const deps = eventsRuntime();
try {
  const result = await replayEvent(deps, consumerRoutes(CONSUMERS), args.value);
  const line = describeReplay(result, args.value.consumer);
  if (result.ok) console.info(line);
  else console.error(line);
  process.exitCode = result.ok ? 0 : 1;
} finally {
  await deps.db.$disconnect();
}
