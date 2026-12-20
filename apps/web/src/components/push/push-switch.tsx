/**
 * [VI] Nút bật/tắt thông báo đẩy cho trình duyệt đang dùng (G4-06, trang "Tôi"). Bật: xin quyền thông báo, đăng ký push
 *      với khóa VAPID, gửi đăng ký lên máy chủ (lưu không được thì hủy đăng ký để hai bên khớp). Tắt: hủy trên trình
 *      duyệt và gỡ trên máy chủ. Trình duyệt không hỗ trợ (iPhone chưa thêm vào Màn hình chính) hoặc đã chặn thì giải
 *      thích, không hiện nút.
 * [EN] Push on/off switch for the current browser (G4-06, "Me" page). On: ask notification permission, subscribe with
 *      the VAPID key, send the subscription to the server (unsubscribe again if saving fails, so both sides agree).
 *      Off: unsubscribe in the browser and remove it on the server. Unsupported browsers (iPhone outside the Home
 *      Screen app) or blocked permission get an explanation, no button.
 * @req 4O, 10
 */
"use client";
import { Button, NoticeBox } from "@ttt/ui";
import { Bell, BellOff } from "lucide-react";
import { useEffect, useState } from "react";
import { removePushAction, savePushAction } from "@/lib/push-actions";
import {
  PUSH_FAILED,
  PUSH_STATE_TEXT,
  type PushSwitchState,
  vapidKeyBytes,
} from "@/lib/push-messages";

/** [VI] Trình duyệt có đủ API push không. / [EN] Whether the browser has the push APIs. */
const supported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

/**
 * [VI] Đăng ký service worker (nếu chưa) rồi chờ sẵn sàng, tối đa 15 giây (cài lỗi thì `ready` chờ mãi).
 * [EN] Registers the service worker if needed, then waits up to 15 s (a failed install leaves `ready` pending forever).
 */
async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("service worker not ready")), 15_000);
    }),
  ]);
}

/**
 * [VI] Thẻ "Thông báo trên thiết bị này". / [EN] The "Notifications on this device" card body.
 * @req 4O
 */
export function PushSwitch({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<PushSwitchState>("checking");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const check = async (): Promise<PushSwitchState> => {
      if (!supported()) return "unsupported";
      if (Notification.permission === "denied") return "denied";
      const current = await (await registration()).pushManager.getSubscription();
      if (!current) return "off";
      // [VI] Gửi lại để máy chủ chắc chắn có (ví dụ sau khi đăng nhập tài khoản khác trên máy này).
      // [EN] Re-send so the server surely has it (e.g. after another account signed in on this device).
      await savePushAction(current.toJSON());
      return "on";
    };
    check()
      .then((next) => {
        if (alive) setState(next);
      })
      .catch(() => {
        if (alive) setState("unsupported");
      });
    return () => {
      alive = false;
    };
  }, []);

  async function turnOn() {
    setBusy(true);
    setFailed(false);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await registration();
      const subscription =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidKeyBytes(publicKey),
        }));
      const saved = await savePushAction(subscription.toJSON());
      if (saved.ok) {
        setState("on");
      } else {
        await subscription.unsubscribe();
        setFailed(true);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setFailed(false);
    try {
      const subscription = await (await registration()).pushManager.getSubscription();
      if (subscription) {
        await removePushAction(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setState("off");
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted" aria-live="polite">
        {PUSH_STATE_TEXT[state]}
      </p>
      {failed ? <NoticeBox tone="danger" title={PUSH_FAILED} live /> : null}
      {state === "off" ? (
        <Button type="button" icon={Bell} loading={busy} onClick={() => void turnOn()}>
          Bật thông báo
        </Button>
      ) : null}
      {state === "on" ? (
        <Button
          type="button"
          variant="secondary"
          icon={BellOff}
          loading={busy}
          onClick={() => void turnOff()}
        >
          Tắt thông báo
        </Button>
      ) : null}
    </div>
  );
}
