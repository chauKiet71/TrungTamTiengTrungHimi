// [VI] Đóng gói app Node thành 1 file. Gói nội bộ @ttt/* là mã TS nguồn nên phải gộp vào.
// [EN] Bundle the Node app into one file. Internal @ttt/* packages ship TS source, so inline them.
import { defineConfig } from "tsup";

export default defineConfig({
  // [VI] index: tiến trình worker; cli-replay: lệnh phát lại sự kiện; scan-child: tiến trình con quét (G5-01).
  // [EN] index: the worker; cli-replay: the replay command; scan-child: the scanning child process (G5-01).
  entry: ["src/index.ts", "src/cli-replay.ts", "src/scan-child.ts"],
  format: ["esm"],
  platform: "node",
  target: "node24",
  noExternal: [/^@ttt\//],
  sourcemap: true,
  clean: true,
});
