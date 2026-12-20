/**
 * [VI] Dải "Đang chờ tiền về" trên trang chuyển khoản (I.5, G2-15, G4-08): nối app realtime (Socket.IO, cookie phiên);
 *      tiền về thì máy chủ báo ngay theo mã đợt, trang hỏi lại trạng thái rồi tải lại để hiện kết quả. Đang nối thì chỉ
 *      hỏi lại thưa (30 giây) phòng lỡ tín hiệu; mất kết nối thì quay về hỏi mỗi 3 giây như G2-15. Tab ẩn thì ngừng hỏi.
 * [EN] The "Waiting for the money" strip on the transfer page (I.5, G2-15, G4-08): connects to the realtime app
 *      (Socket.IO, session cookie); when money arrives the server signals the installment id at once and the page
 *      re-checks the status, then refreshes to show the result. While connected it only polls every 30 seconds in
 *      case a signal is missed; without a connection it falls back to the G2-15 3-second poll. Hidden tabs stop.
 * @req I.5, 10
 */
"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { Socket } from "socket.io-client";
import { TRANSFER_POLL_MS, TRANSFER_SAFETY_POLL_MS } from "@/lib/payment-messages";

/**
 * [VI] Dải chờ tiền về, tự hỏi lại trạng thái. / [EN] Waiting strip that polls the status.
 * @req I.5, 10
 */
export function TransferStatus({
  installmentId,
  statusUrl,
  remainingVnd,
}: {
  installmentId: string;
  statusUrl: string;
  remainingVnd: number;
}) {
  const router = useRouter();
  const busy = useRef(false);

  useEffect(() => {
    let stopped = false;
    let live = false;
    let lastCheck = Date.now();
    let socket: Socket | null = null;
    const check = async (force = false) => {
      if (document.visibilityState !== "visible") return;
      if (busy.current) {
        // [VI] Tín hiệu đến lúc đang hỏi: hỏi lại ngay sau đó. / [EN] A signal mid-check: re-check right after.
        if (force) setTimeout(() => void check(true), 500);
        return;
      }
      // [VI] Đang nối realtime thì chỉ hỏi thưa. / [EN] With realtime connected, poll rarely.
      if (!force && live && Date.now() - lastCheck < TRANSFER_SAFETY_POLL_MS) return;
      busy.current = true;
      lastCheck = Date.now();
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
    // [VI] Quay lại tab thì hỏi ngay (tín hiệu lúc tab ẩn bị bỏ qua). / [EN] Re-check on returning to the tab.
    const onVisible = () => {
      if (document.visibilityState === "visible") void check(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    void import("socket.io-client").then(({ io }) => {
      if (stopped) return;
      const options = {
        path: "/socket.io",
        withCredentials: true,
        transports: ["websocket"],
        reconnectionDelay: 2_000,
        reconnectionDelayMax: 30_000,
      };
      const url = process.env.NEXT_PUBLIC_REALTIME_URL;
      socket = url ? io(url, options) : io(options);
      socket.on("connect", () => {
        live = true;
      });
      socket.on("disconnect", () => {
        live = false;
      });
      socket.on("tuition", (payload: { installmentId?: string } | undefined) => {
        if (payload?.installmentId === installmentId) void check(true);
      });
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      socket?.disconnect();
    };
  }, [installmentId, statusUrl, remainingVnd, router]);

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
