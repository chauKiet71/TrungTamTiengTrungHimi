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
  // [VI] Thư viện CommonJS bị gộp vào (ví dụ web-push) gọi `require("tty")`; bản ESM không có sẵn `require` nên app
  //      chết ngay khi khởi động. Dòng này cấp `require` thật của Node.
  // [EN] Bundled CommonJS libraries (e.g. web-push) call `require("tty")`; ESM output has no `require`, so the app died
  //      at start-up. This line provides Node's real one.
  banner: {
    js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
  },
  sourcemap: true,
  clean: true,
});
