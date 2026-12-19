/**
 * [VI] Dải "Đang chờ tiền về" trên trang chuyển khoản (I.5, G2-15): khi tab đang mở thì hỏi máy chủ mỗi 3 giây; số
 *      còn thiếu đổi (tiền về đủ hay một phần) thì tải lại trang để hiện kết quả. Tab ẩn thì ngừng hỏi. G3 sẽ thay
 *      bằng realtime.
 * [EN] The "Waiting for the money" strip on the transfer page (I.5, G2-15): while the tab is visible it asks the
 *      server every 3 seconds; when the amount owed changes (fully or partly paid) it refreshes the page to show the
 *      result. Hidden tabs stop asking. G3 replaces this with realtime.
 * @req I.5, 10
 */
"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { TRANSFER_POLL_MS } from "@/lib/payment-messages";

/**
 * [VI] Dải chờ tiền về, tự hỏi lại trạng thái. / [EN] Waiting strip that polls the status.
 * @req I.5, 10
 */
export function TransferStatus({
  statusUrl,
  remainingVnd,
}: {
  statusUrl: string;
  remainingVnd: number;
}) {
  const router = useRouter();
  const busy = useRef(false);

  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (busy.current || document.visibilityState !== "visible") return;
      busy.current = true;
      try {
        const response = await fetch(statusUrl, { cache: "no-store" });
        if (!response.ok) return;
        const body = (await response.json()) as { remainingVnd?: number };
        if (
          !stopped &&
          typeof body.remainingVnd === "number" &&
          body.remainingVnd !== remainingVnd
        ) {
          stopped = true;
          router.refresh();
        }
      } catch {
        // [VI] Mất mạng thoáng qua: lần sau hỏi lại. / [EN] Transient network error: try next tick.
      } finally {
        busy.current = false;
      }
    };
    const timer = setInterval(() => void check(), TRANSFER_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [statusUrl, remainingVnd, router]);

  return (
    <p
      data-testid="transfer-waiting"
      className="flex items-center gap-2.5 rounded-ctl border border-line bg-surface-2 px-4 py-3 text-sm"
    >
      <span aria-hidden className="relative flex size-2.5">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand opacity-60 motion-reduce:animate-none" />
        <span className="relative inline-flex size-2.5 rounded-full bg-brand" />
      </span>
      <span>
        <span className="font-semibold">Đang chờ tiền về.</span>{" "}
        <span className="text-muted">Trang tự cập nhật khi trung tâm nhận được tiền.</span>
      </span>
    </p>
  );
}
