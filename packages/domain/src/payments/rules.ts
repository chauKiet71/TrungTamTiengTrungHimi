/**
 * [VI] Luật thuần của chuyển khoản học phí (I.5, G2-15):
 *      - Mã chuyển khoản `HM` + 8 ký tự ngẫu nhiên trong bảng 32 ký tự (bỏ 0/O/1/I dễ nhầm), không chứa tên HV/lớp.
 *      - Tìm mã trong nội dung chuyển khoản ngân hàng gửi về (không phân biệt hoa thường, bỏ ký tự lạ) cho G2-16.
 *      - Chuỗi VietQR theo chuẩn EMVCo của NAPAS (chuyển tới tài khoản, có số tiền và nội dung), kết thúc bằng CRC16.
 *      Không chạm DB.
 * [EN] Pure tuition transfer rules (I.5, G2-15):
 *      - Transfer code `HM` + 8 random characters from a 32-character alphabet (no confusable 0/O/1/I), never a name.
 *      - Finding codes in the bank's transfer note (case-insensitive, junk characters dropped) for G2-16.
 *      - The VietQR string per NAPAS's EMVCo profile (to-account transfer with amount and note), ending in a CRC16.
 *      No DB access.
 * @req I.5
 */
import { randomInt } from "node:crypto";

/** [VI] Bảng ký tự của mã (32 ký tự). / [EN] The code alphabet (32 characters). */
export const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
/** [VI] Tiền tố mã. / [EN] Code prefix. */
export const CODE_PREFIX = "HM";
/** [VI] Dạng đầy đủ của mã. / [EN] The full code pattern. */
export const CODE_RE = /^HM[2-9A-HJ-NP-Z]{8}$/;

/**
 * [VI] Sinh một mã mới. `pick` cho test truyền nguồn ngẫu nhiên riêng.
 * [EN] Generates a new code. `pick` lets tests supply their own randomness.
 * @req I.5
 */
export function generatePaymentCode(pick: (max: number) => number = randomInt): string {
  let body = "";
  for (let i = 0; i < 8; i += 1) body += CODE_ALPHABET[pick(CODE_ALPHABET.length)] ?? "";
  return `${CODE_PREFIX}${body}`;
}

/**
 * [VI] Có đúng dạng mã không. / [EN] Whether a string is a well-formed code.
 * @req I.5
 */
export function isPaymentCode(value: string): boolean {
  return CODE_RE.test(value);
}

/**
 * [VI] Các mã có trong nội dung chuyển khoản: bỏ dấu, viết hoa, bỏ mọi ký tự không phải chữ/số rồi tìm `HM` + 8 ký
 *      tự. Trả các mã khác nhau theo thứ tự gặp.
 * [EN] Codes found in a transfer note: accents stripped, uppercased, everything but letters/digits dropped, then
 *      `HM` + 8 characters. Returns distinct codes in order of appearance.
 * @req I.5
 */
export function findPaymentCodes(note: string): string[] {
  const squeezed = note
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  const found = squeezed.match(/HM[2-9A-HJ-NP-Z]{8}/g) ?? [];
  return [...new Set(found)];
}

/** [VI] Một trường TLV của EMVCo. / [EN] One EMVCo TLV field. */
function tlv(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

/**
 * [VI] CRC-16/CCITT-FALSE (đa thức 0x1021, khởi tạo 0xFFFF), 4 ký tự hex in hoa, theo chuẩn EMVCo.
 * [EN] CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF), 4 upper-case hex characters, as EMVCo requires.
 * @req I.5
 */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * [VI] Chuỗi VietQR (QR động, chuyển tới tài khoản `QRIBFTTA`) cho app ngân hàng quét: BIN ngân hàng, số tài khoản,
 *      số tiền (đồng), nội dung (mã chuyển khoản).
 * [EN] The VietQR string (dynamic QR, to-account `QRIBFTTA`) for banking apps: bank BIN, account number, amount (VND)
 *      and note (the transfer code).
 * @req I.5
 */
export function vietQrPayload(input: {
  bankBin: string;
  accountNumber: string;
  amountVnd: number;
  note: string;
}): string {
  const beneficiary = tlv("00", input.bankBin) + tlv("01", input.accountNumber);
  const merchant = tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");
  const body =
    tlv("00", "01") +
    tlv("01", "12") +
    tlv("38", merchant) +
    tlv("53", "704") +
    tlv("54", String(Math.round(input.amountVnd))) +
    tlv("58", "VN") +
    tlv("62", tlv("08", input.note));
  const withTag = `${body}6304`;
  return `${withTag}${crc16(withTag)}`;
}
