/**
 * [VI] G2-11: mọi ô ma trận mục 7 của giai đoạn đã xong (task G1-*, G2-*) phải được một service domain kiểm bằng
 *      `can()`. Test quét mã nguồn domain (bỏ file test) tìm chuỗi tên hành động; thiếu là quên lấp ô ma trận.
 *      Giai đoạn sau (G2B, G3...) tự thêm vào danh sách khi xong. Miễn kèm lý do ở `EXEMPT`.
 * [EN] G2-11: every section 7 matrix cell of a finished stage (tasks G1-*, G2-*) must be checked by a domain service
 *      through `can()`. The test scans domain sources (test files excluded) for the action name; a miss means a
 *      forgotten matrix cell. Later stages (G2B, G3...) join the list as they ship. Exemptions carry a reason.
 * @req 7
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ACTIONS, RULES, type Action } from "@ttt/policy";
import { describe, expect, it } from "vitest";

/** [VI] Tiền tố task đã xong. / [EN] Task prefixes already shipped. */
const DONE_STAGES = [/^G1-/, /^G2-/, /^G2B-/, /^G3-/, /^G6-01/, /^G6-02/, /^G6-03/, /^G6-05/];

/**
 * [VI] Hành động được miễn và lý do. / [EN] Exempt actions and why.
 */
const EXEMPT: Partial<Record<Action, string>> = {
  // [VI] Khóa webhook SePay đặt bằng biến môi trường lúc triển khai, chưa có màn hình sửa (chốt tạm G2-11).
  // [EN] The SePay webhook key is a deploy-time environment variable; no edit screen yet (interim G2-11 decision).
  "sepaySettings.update": "env",
};

/** [VI] Đọc mọi file .ts không phải test trong thư mục. / [EN] Reads every non-test .ts file under a folder. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith(".ts") && !entry.name.includes(".test.")
      ? [readFileSync(path, "utf8")]
      : [];
  });
}

describe("ma trận mục 7 được thực thi ở domain / section 7 matrix is enforced in domain", () => {
  const code = sources(import.meta.dirname).join("\n");
  const due = ACTIONS.filter((action) =>
    DONE_STAGES.some((stage) => stage.test(RULES[action].enforcedBy)),
  );

  it("có hành động để kiểm / has actions to check", () => {
    expect(due.length).toBeGreaterThan(40);
  });

  for (const action of due) {
    it(`${action} (${RULES[action].enforcedBy})`, () => {
      if (EXEMPT[action]) return;
      expect(code.includes(`"${action}"`), `${action} chưa được service nào kiểm`).toBe(true);
    });
  }
});
