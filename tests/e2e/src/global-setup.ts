/**
 * [VI] Chạy một lần trước mọi test: kiểm DB ở máy, dọn tài khoản "e2e-" còn sót từ lần chạy hỏng, xóa bộ đếm đăng
 *      nhập sai của địa chỉ máy mình, và đặt mã lần chạy (E2E_RUN) cho tên tài khoản. Biến môi trường đặt ở đây được
 *      chuyển sang các tiến trình test.
 * [EN] Runs once before all tests: checks the DB is local, removes "e2e-" accounts left over by a crashed run, clears
 *      the local address's failed sign-in counter, and sets the run id (E2E_RUN) used in account names. Env vars set
 *      here reach the test worker processes.
 * @req 13
 * @see implementation-plan G1-14
 */
import { randomBytes } from "node:crypto";
import { closeTestDb, deleteTestData } from "./support/accounts";
import { resetLoopbackSignInThrottle } from "./support/throttle";

/**
 * [VI] Bước chuẩn bị chung. / [EN] The shared setup step.
 * @req 13
 */
export default async function globalSetup(): Promise<void> {
  process.env.E2E_RUN = randomBytes(3).toString("hex");
  const leftovers = await deleteTestData();
  if (leftovers > 0) {
    console.info(`[e2e] đã dọn ${String(leftovers)} tài khoản sót / removed leftovers`);
  }
  await closeTestDb();
  await resetLoopbackSignInThrottle();
}
