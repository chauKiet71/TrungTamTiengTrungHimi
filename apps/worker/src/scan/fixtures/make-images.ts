/**
 * [VI] Sinh ảnh mẫu cho test bộ quét ảnh (G5-02, cách lách 16) từ SVG bằng sharp, rồi commit kết quả để test không phụ
 *      thuộc phông chữ của máy chạy test. Chạy lại: `pnpm --filter @ttt/worker exec tsx src/scan/fixtures/make-images.ts`.
 *      Mọi SĐT, email trong ảnh là số giả.
 * [EN] Builds the image scanner test pictures (G5-02, evasion 16) from SVG with sharp and commits the output, so tests do
 *      not depend on the test machine's fonts. Re-run: `pnpm --filter @ttt/worker exec tsx
 *      src/scan/fixtures/make-images.ts`. Every phone and email in the pictures is fake.
 * @req 6.3.6
 */
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const out = (name: string) => fileURLToPath(new URL(`./images/${name}`, import.meta.url));

const line = (y: number, text: string, size: number, family = "Arial", fill = "#111") =>
  `<text x="40" y="${String(y)}" font-family="${family}" font-size="${String(size)}" fill="${fill}">${text}</text>`;

const svg = (width: number, height: number, background: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}">` +
  `<rect width="100%" height="100%" fill="${background}"/>${body}</svg>`;

const pictures: Record<string, string> = {
  // [VI] Danh thiếp. / [EN] A business card.
  "card.png": svg(
    760,
    360,
    "#fdfaf3",
    line(80, "TRUNG TÂM HOA NGỮ ABC", 34, "Arial", "#8a1c1c") +
      line(150, "Cô Nguyễn Thị Lan", 30) +
      line(215, "ĐT: 0912 345 678", 34) +
      line(280, "lan.hsk@gmail.com", 30),
  ),
  // [VI] Ảnh chụp màn hình chat chế độ tối. / [EN] A dark-mode chat screenshot.
  "chat-dark.png": svg(
    720,
    300,
    "#1e1f22",
    '<rect x="20" y="40" width="660" height="200" rx="24" fill="#2b5278"/>' +
      line(110, "Bạn ơi kết bạn với mình nhé", 30, "Arial", "#ffffff") +
      line(180, "Số mình nè +84 987 654 321", 32, "Arial", "#ffffff"),
  ),
  // [VI] Chữ Hán kèm số. / [EN] Chinese text with a number.
  "chinese.png": svg(
    720,
    220,
    "#ffffff",
    line(90, "老师您好，我的手机号码：", 34, "Microsoft YaHei, SimHei, SimSun") +
      line(165, "0938-112-233", 38),
  ),
  // [VI] Phông kiểu viết tay. / [EN] A handwriting-style font.
  "script.png": svg(
    720,
    200,
    "#fffef6",
    line(120, "Zalo: 0901 223 344", 46, "Segoe Print, Comic Sans MS"),
  ),
  // [VI] Ảnh bài học sạch: ngày, giờ, học phí, chữ Hán. / [EN] A clean lesson picture: date, time, fee, Chinese.
  "lesson.png": svg(
    760,
    300,
    "#ffffff",
    line(80, "Bài 3: 你好 - Xin chào", 34, "Arial, Microsoft YaHei") +
      line(150, "Buổi học 19:30 ngày 17/12/2026", 30) +
      line(220, "Học phí 1.500.000đ - HSK 2", 30),
  ),
};

for (const [name, source] of Object.entries(pictures)) {
  await sharp(Buffer.from(source)).png({ compressionLevel: 9, palette: true }).toFile(out(name));
  console.info(`[fixtures] ${name}`);
}
