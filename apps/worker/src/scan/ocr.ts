/**
 * [VI] OCR bằng Tesseract (G5-02, 6.3.6) qua `tesseract.js`: lõi WASM nên chạy giống nhau trên Windows (máy dev) và
 *      Alpine (Docker trên VPS), không cần cài Tesseract hệ thống. Dữ liệu ngôn ngữ `chi_sim`, `vie`, `eng` lấy từ gói
 *      npm `@tesseract.js-data/*` (bản `4.0.0_best_int`: chỉ LSTM, nén số nguyên, nhỏ và nhanh), chép một lần vào một
 *      thư mục chung (`SCAN_TESSDATA_DIR`, mặc định thư mục tạm) vì `tesseract.js` chỉ đọc một thư mục; không bao giờ
 *      tải từ mạng lúc chạy. Một worker Tesseract (một luồng) được giữ ấm trong tiến trình con quét.
 * [EN] Tesseract OCR (G5-02, 6.3.6) through `tesseract.js`: a WASM core, so it runs the same on Windows (dev) and
 *      Alpine (Docker on the VPS) with no system Tesseract. The `chi_sim`, `vie`, `eng` data come from the
 *      `@tesseract.js-data/*` npm packages (`4.0.0_best_int`: LSTM-only, integer-quantised, small and fast), copied once
 *      into one shared folder (`SCAN_TESSDATA_DIR`, default a temp folder) since `tesseract.js` reads a single folder;
 *      nothing is downloaded at run time. One single-threaded Tesseract worker stays warm in the scanning child.
 * @req 6.3.6
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createWorker, OEM, type Worker } from "tesseract.js";

/** [VI] Ngôn ngữ OCR theo mục 6.3.6. / [EN] OCR languages per section 6.3.6. */
export const OCR_LANGUAGES = ["vie", "chi_sim", "eng"] as const;

/** [VI] Bộ máy OCR. / [EN] An OCR engine. */
export interface OcrEngine {
  /** [VI] Đọc chữ trong một ảnh PNG/JPEG đã chuẩn bị. / [EN] Reads the text of a prepared PNG/JPEG. */
  recognize(image: Uint8Array): Promise<string>;
  close(): Promise<void>;
}

const require = createRequire(import.meta.url);

/**
 * [VI] Gom file dữ liệu ngôn ngữ vào một thư mục (chép khi thiếu hoặc khác kích thước), trả đường dẫn.
 * [EN] Gathers the language data files into one folder (copied when missing or of a different size), returns it.
 * @req 6.3.6
 */
export function prepareTessdata(target = process.env.SCAN_TESSDATA_DIR?.trim()): string {
  const dir = target || join(tmpdir(), "ttt-tessdata-4.0.0_best_int");
  mkdirSync(dir, { recursive: true });
  for (const lang of OCR_LANGUAGES) {
    const name = `${lang}.traineddata.gz`;
    const pkg = require(`@tesseract.js-data/${lang}`) as { langPath: string };
    const source = join(dirname(pkg.langPath), "4.0.0_best_int", name);
    const dest = join(dir, name);
    if (!existsSync(dest) || statSync(dest).size !== statSync(source).size)
      copyFileSync(source, dest);
  }
  return dir;
}

/**
 * [VI] Tạo bộ máy OCR; worker Tesseract chỉ khởi tạo ở lần đọc đầu (mất vài giây để nạp 3 ngôn ngữ).
 * [EN] Creates the OCR engine; the Tesseract worker starts on the first read (loading 3 languages takes seconds).
 * @req 6.3.6
 */
export function createOcrEngine(): OcrEngine {
  let worker: Promise<Worker> | null = null;
  const start = async () =>
    createWorker([...OCR_LANGUAGES], OEM.LSTM_ONLY, {
      langPath: prepareTessdata(),
      cacheMethod: "none",
      gzip: true,
    });
  return {
    async recognize(image) {
      worker ??= start().catch((error: unknown) => {
        worker = null;
        throw error;
      });
      const ready = await worker;
      const result = await ready.recognize(Buffer.from(image));
      return result.data.text;
    },
    async close() {
      const current = worker;
      worker = null;
      if (current) await (await current).terminate();
    },
  };
}
