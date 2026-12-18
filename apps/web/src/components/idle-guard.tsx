/**
 * [VI] Tự đăng xuất khi không hoạt động (3A: 30 phút, Chủ TT và Giáo vụ 15 phút). Đếm thao tác thật (bấm, gõ, cuộn),
 *      gộp giữa các tab qua localStorage. Còn 60 giây thì hiện hộp hỏi "Tiếp tục làm việc?". Người dùng đang thao tác
 *      trên trang mà không tải trang mới thì cứ 2 phút báo máy chủ một lần để phiên ở máy chủ không hết trước.
 *      Máy chủ vẫn là nơi quyết định: tắt JavaScript hay đóng máy thì phiên vẫn hết đúng giờ.
 * [EN] Signs out after inactivity (3A: 30 minutes, 15 for owner and staff). Counts real activity (click, key, scroll),
 *      shared across tabs through localStorage. With 60 seconds left it asks "Keep working?". While the user is active
 *      without loading new pages, it pings the server every 2 minutes so the server session does not end first.
 *      The server still decides: with JavaScript off or the laptop closed, the session still ends on time.
 * @req 3A, 10
 */
"use client";
import { Clock } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { idleSignOutAction, keepAliveAction, signOutAction } from "@/lib/auth-actions";
import { Button } from "@ttt/ui";

const WARN_BEFORE_MS = 60_000;
const HEARTBEAT_MS = 2 * 60_000;
const STORAGE_KEY = "ttt-last-activity";
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;

/**
 * [VI] Đặt một lần trong khung trang đã đăng nhập. / [EN] Mount once in the signed-in page shell.
 * @req 3A
 */
export function IdleGuard({ idleTimeoutSeconds }: { idleTimeoutSeconds: number }) {
  const idleMs = idleTimeoutSeconds * 1000;
  const lastActivity = useRef(0);
  const lastBeat = useRef(0);
  const lastShared = useRef(0);
  const ending = useRef(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const titleId = useId();
  const bodyId = useId();

  const leave = useCallback((reason?: string) => {
    if (ending.current) return;
    ending.current = true;
    window.location.assign(reason ? `/dang-nhap?ly-do=${reason}` : "/dang-nhap");
  }, []);

  const beat = useCallback(() => {
    lastBeat.current = Date.now();
    keepAliveAction()
      .then((result) => {
        if (!result.active) leave(result.reason);
      })
      .catch(() => {
        // [VI] Mạng chập chờn: thử lại ở nhịp sau. / [EN] Flaky network: try again on the next beat.
      });
  }, [leave]);

  useEffect(() => {
    const start = Date.now();
    lastActivity.current = start;
    lastBeat.current = start;

    const mark = () => {
      const now = Date.now();
      lastActivity.current = now;
      if (now - lastShared.current > 5_000) {
        lastShared.current = now;
        try {
          localStorage.setItem(STORAGE_KEY, String(now));
        } catch {
          // [VI] Chế độ riêng tư có thể chặn localStorage. / [EN] Private mode may block localStorage.
        }
      }
    };
    const fromOtherTab = (event: StorageEvent) => {
      const value = Number(event.newValue);
      if (event.key === STORAGE_KEY && value > lastActivity.current) lastActivity.current = value;
    };

    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, mark, { passive: true });
    window.addEventListener("storage", fromOtherTab);

    const timer = window.setInterval(() => {
      const now = Date.now();
      const idleFor = now - lastActivity.current;
      if (idleFor >= idleMs) {
        if (!ending.current) {
          ending.current = true;
          void idleSignOutAction();
        }
        return;
      }
      setSecondsLeft(
        idleFor >= idleMs - WARN_BEFORE_MS ? Math.ceil((idleMs - idleFor) / 1000) : null,
      );
      if (lastActivity.current > lastBeat.current && now - lastBeat.current >= HEARTBEAT_MS) beat();
    }, 1_000);

    return () => {
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, mark);
      window.removeEventListener("storage", fromOtherTab);
      window.clearInterval(timer);
    };
  }, [idleMs, beat]);

  if (secondsLeft === null) return null;

  const stay = () => {
    lastActivity.current = Date.now();
    setSecondsLeft(null);
    beat();
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="rise w-full max-w-sm rounded-card border border-line bg-surface p-6 shadow-card"
      >
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-warning-soft text-warning">
            <Clock className="size-5" aria-hidden />
          </span>
          <h2 id={titleId} className="font-heading text-xl">
            Bạn còn ở đây không?
          </h2>
        </div>
        <p id={bodyId} className="mt-3 text-muted">
          Để bảo vệ tài khoản, bạn sẽ được đăng xuất sau{" "}
          <strong className="text-ink tabular-nums">{secondsLeft} giây</strong> nếu không thao tác.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <form action={signOutAction}>
            <Button type="submit" variant="secondary" className="w-full sm:w-auto">
              Đăng xuất
            </Button>
          </form>
          <Button type="button" onClick={stay} autoFocus>
            Tiếp tục làm việc
          </Button>
        </div>
      </div>
    </div>
  );
}
