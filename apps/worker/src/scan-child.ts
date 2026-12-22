/**
 * [VI] Điểm vào tiến trình con của bộ quét (G5-01). Worker chính `fork` file này với độ ưu tiên CPU thấp (nice) và
 *      giới hạn bộ nhớ; tiến trình con nhận từng file qua IPC, trích chữ bằng `extractText`, gửi lại kết quả. OCR nặng
 *      CPU chạy ở đây nên vòng sự kiện của worker chính (phát sự kiện, consumer, tác vụ định kỳ) không bị chặn. Mất kết
 *      nối với tiến trình cha thì tự thoát.
 * [EN] Entry point of the scanner's child process (G5-01). The main worker `fork`s this file at low CPU priority (nice)
 *      with a memory cap; the child takes one file at a time over IPC, extracts text with `extractText`, and sends the
 *      result back. CPU-heavy OCR runs here, so the main worker's event loop (dispatch, consumers, scheduled jobs) is
 *      never blocked. Exits when the parent disconnects.
 * @req 6.3.6
 */
import { createExtractors, extractText, type ScanInput } from "./scan/engine";
import { createOcrEngine } from "./scan/ocr";

interface Request {
  id: number;
  input: ScanInput;
}

const ocr = createOcrEngine();
const extractors = createExtractors(ocr);

process.on("disconnect", () => {
  void ocr.close().finally(() => process.exit(0));
});
process.on("message", (message: Request) => {
  void extractText(message.input, extractors).then(
    (extract) => process.send?.({ id: message.id, ok: true, extract }),
    (error: unknown) =>
      // [VI] Chỉ gửi tên lỗi: thông báo lỗi của thư viện có thể chứa nội dung file.
      // [EN] Only the error name: library messages may quote file content.
      process.send?.({
        id: message.id,
        ok: false,
        error: error instanceof Error ? error.name : "Error",
      }),
  );
});
process.send?.({ ready: true });
