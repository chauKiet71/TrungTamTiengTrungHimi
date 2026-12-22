// [VI] Chạy trên máy của bạn: gửi file khóa LiveKit tới server bản thử qua SSH, tự thử lại khi Instabox ngắt kết nối.
//      Không in khóa ra màn hình. Cách dùng: node infra/demo/nap-khoa-livekit.mjs "<đường dẫn file khóa>"
// [EN] Runs on your computer: sends the LiveKit key file to the demo server over SSH, retrying when Instabox drops the
//      connection. Never prints the keys. Usage: node infra/demo/nap-khoa-livekit.mjs "<path to key file>"
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error('Cách dùng: node infra/demo/nap-khoa-livekit.mjs "<đường dẫn file khóa>"');
  process.exit(2);
}
const input = readFileSync(file);
const remote = "/data/workspace/ttt/infra/demo/nhap-livekit.sh --tu-file";
for (let attempt = 1; attempt <= 15; attempt += 1) {
  const run = spawnSync("ssh", ["-o", "BatchMode=yes", "himi-demo", remote], {
    input,
    stdio: ["pipe", "inherit", "ignore"],
  });
  // [VI] 255 là lỗi kết nối SSH, mã khác là kết quả thật của lệnh. / [EN] 255 is an SSH failure, others are real results.
  if (run.status !== 255) process.exit(run.status ?? 1);
  console.info(`Kết nối bị ngắt, thử lại lần ${String(attempt)}...`);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000);
}
console.error(
  "Không kết nối được tới server bản thử. Hãy mở link bản thử cho máy thức dậy rồi chạy lại.",
);
process.exit(1);
