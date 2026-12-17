/**
 * [VI] Thông tin về request dùng chung cho các server action: IP người dùng.
 * [EN] Request details shared by server actions: the client IP.
 * @req 3A, 9
 */
import "server-only";
import { isIP } from "node:net";

/**
 * [VI] IP người dùng: Caddy đặt X-Forwarded-For, lấy phần tử đầu. Dùng để ghi vào phiên, audit log và đếm lần sai
 *      theo mạng. Giá trị không phải IP hợp lệ thì bỏ, để chuỗi rác không thành khóa Redis hay dữ liệu trong DB.
 * [EN] Client IP: Caddy sets X-Forwarded-For; take the first entry. Stored on the session and audit log and used to
 *      count failures per network. Anything that is not a valid IP is dropped, so junk never becomes a Redis key or
 *      DB data.
 * @req 3A, 9
 */
export function clientIp(list: Headers): string | undefined {
  const forwarded = list.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || list.get("x-real-ip")?.trim();
  return ip && isIP(ip) !== 0 ? ip : undefined;
}
