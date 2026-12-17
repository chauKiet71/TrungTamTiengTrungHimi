// [VI] Đóng gói app Node thành 1 file. Gói nội bộ @ttt/* là mã TS nguồn nên phải gộp vào.
// [EN] Bundle the Node app into one file. Internal @ttt/* packages ship TS source, so inline them.
import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node24",
  noExternal: [/^@ttt\//],
  sourcemap: true,
  clean: true,
});
