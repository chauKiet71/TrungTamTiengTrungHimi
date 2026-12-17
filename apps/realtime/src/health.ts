/**
 * [VI] Máy chủ HTTP nhỏ cho tiến trình realtime. Hiện chỉ có /healthz để Docker và ô
 *      "Tình trạng hệ thống" biết tiến trình còn sống. Socket.IO gắn vào máy chủ này ở G3-07.
 * [EN] Small HTTP server for the realtime process. For now it only serves /healthz so Docker and
 *      the "System health" tile know the process is alive. Socket.IO attaches to it in G3-07.
 * @req 4O, 9.1
 */
import { createServer, type Server } from "node:http";

/**
 * [VI] Tạo máy chủ: GET /healthz trả 200 kèm tên dịch vụ, mọi đường khác trả 404.
 *      Không trả phiên bản hay thông tin hệ thống để tránh lộ thông tin (mục 9).
 * [EN] Create the server: GET /healthz returns 200 with the service name, everything else 404.
 *      No version or host details are returned, to avoid leaking information (section 9).
 * @req 9, 9.1
 */
export function createHealthServer(service: string): Server {
  return createServer((req, res) => {
    if (req.method === "GET" && req.url === "/healthz") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ ok: true, service }));
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false }));
  });
}
