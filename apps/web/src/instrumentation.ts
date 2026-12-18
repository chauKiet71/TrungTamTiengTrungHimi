/**
 * [VI] Móc của Next.js (G1-15, mục 9.1): mọi lỗi khi xử lý request phía server (trang, server action, route handler)
 *      được ghi vào sổ lỗi tự host, đã lọc dữ liệu cá nhân. Chỗ xảy ra lỗi ghi theo mẫu route ("/quan-tri/[id]"), không
 *      ghi đường dẫn thật hay chuỗi truy vấn. Chỉ chạy ở runtime Node (Edge không có Prisma).
 * [EN] Next.js hook (G1-15, section 9.1): every server-side request error (page, server action, route handler) is
 *      written to the self-hosted error log, scrubbed of personal data. The location is the route pattern
 *      ("/quan-tri/[id]"), never the real path or query string. Runs only in the Node runtime (Edge has no Prisma).
 * @req 9.1
 */
import type { Instrumentation } from "next";

/**
 * [VI] Next gọi hàm này khi một request lỗi. Ghi lỗi thất bại thì bỏ qua, không làm request lỗi thêm.
 * [EN] Next calls this when a request fails. A failed write is ignored and never adds another error.
 * @req 9.1
 */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { opsRuntime, reportError } = await import("@ttt/domain/ops");
  await reportError(opsRuntime(), error, {
    service: "web",
    location: `${context.routeType} ${context.routePath}`,
  });
};
