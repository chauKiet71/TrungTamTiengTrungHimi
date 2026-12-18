// [VI] Cấu hình test của app web: chỉ tìm test trong src, bỏ qua bản build `.next` (bản standalone chép cả tsconfig
//      và mã vào đó từ G1-13, làm vitest quét thừa, chạy test hai lần và báo cảnh báo).
// [EN] Web app test config: only look for tests under src and skip the `.next` build (the standalone output copies
//      tsconfig files and code there since G1-13, which made vitest scan it, run tests twice and print warnings).
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    dir: "src",
    exclude: ["**/node_modules/**", "**/.next/**"],
  },
});
