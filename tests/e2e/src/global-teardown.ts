/**
 * [VI] Chạy một lần sau mọi test (kể cả khi test hỏng): xóa toàn bộ tài khoản "e2e-", hồ sơ HV, đồng ý và file scan.
 * [EN] Runs once after all tests (failed ones too): deletes every "e2e-" account, student record, consent and scan file.
 * @req 13
 * @see implementation-plan G1-14
 */
import { closeTestDb, deleteTestData } from "./support/accounts";

/**
 * [VI] Bước dọn dẹp chung. / [EN] The shared cleanup step.
 * @req 13
 */
export default async function globalTeardown(): Promise<void> {
  const removed = await deleteTestData();
  console.info(`[e2e] đã xóa ${String(removed)} tài khoản thử / removed test accounts`);
  await closeTestDb();
}
