/**
 * [VI] Đo tỷ lệ che nhầm trên bộ câu không được che (mục 6.4): phải ≤ 1%, in tỷ lệ ra màn hình và liệt kê câu bị che
 *      nhầm để dễ sửa.
 * [EN] Measures the false-positive rate on the must-not-mask sentence set (section 6.4): must be ≤ 1%; prints the
 *      rate and lists any wrongly masked sentence to ease fixing.
 * @req 6, 6.1
 * @see requirements 6.4
 */
import { describe, expect, it } from "vitest";
import { guardText } from "./index";
import { NO_MASK_SENTENCES } from "./no-mask-fixture";

describe("không che nhầm / no false positives", () => {
  it("bộ câu có ít nhất 300 câu / the set has at least 300 sentences", () => {
    expect(NO_MASK_SENTENCES.length).toBeGreaterThanOrEqual(300);
  });

  it("tỷ lệ che nhầm ≤ 1% / false-positive rate ≤ 1%", () => {
    const wrong = NO_MASK_SENTENCES.map((sentence) => ({ sentence, result: guardText(sentence) }))
      .filter(({ result }) => result.masked)
      .map(({ sentence, result }) => `${sentence} → ${result.text}`);
    const rate = wrong.length / NO_MASK_SENTENCES.length;
    console.info(
      `[contact-guard] che nhầm / false positives: ${String(wrong.length)}/${String(NO_MASK_SENTENCES.length)} = ${(rate * 100).toFixed(2)}%`,
    );
    for (const line of wrong) console.info(`  ${line}`);
    expect(rate).toBeLessThanOrEqual(0.01);
  });
});
