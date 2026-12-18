/**
 * [VI] Khung hiện 10 mã dự phòng 2FA đúng một lần (G1-09), dùng lại ở trang Bảo mật khi tạo lại mã (G1-11): chép, tải
 *      về .txt, phải đánh dấu "đã lưu" mới bấm tiếp được.
 * [EN] Panel that shows the 10 2FA recovery codes exactly once (G1-09), reused on the Security page when codes are
 *      regenerated (G1-11): copy, download as .txt, and tick "saved" before continuing.
 * @req 3A, 10
 */
"use client";
import { Check, Download, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CopyButton } from "./copy-button";
import { Button } from "@ttt/ui";

/**
 * [VI] Danh sách mã kèm nút chép, tải về và xác nhận đã lưu. `notice` hiện trên cùng; `onDone` chạy khi bấm nút cuối.
 * [EN] The code list with copy, download and a saved checkbox. `notice` shows on top; `onDone` runs on the last button.
 * @req 3A, 10
 */
export function RecoveryCodes({
  codes,
  account,
  notice,
  doneLabel,
  onDone,
}: {
  codes: string[];
  account: string;
  notice?: ReactNode;
  doneLabel: string;
  onDone: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const text = codes.join("\n");

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const download = () => {
    const body = [
      "Mã dự phòng xác thực hai lớp - Trung tâm tiếng Trung",
      `Tài khoản: ${account}`,
      `Tạo lúc: ${new Date().toLocaleString("vi-VN")}`,
      "Mỗi mã dùng được một lần. Cất ở nơi an toàn, không gửi cho ai.",
      "",
      text,
      "",
    ].join("\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `ma-du-phong-${account}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {notice}
      <div>
        <h3 ref={headingRef} tabIndex={-1} className="font-heading text-lg focus:outline-none">
          Lưu 10 mã dự phòng
        </h3>
        <p className="mt-1 text-sm text-muted">
          Mất hoặc đổi điện thoại thì dùng một mã ở đây thay cho mã 6 số. Mỗi mã dùng một lần.{" "}
          <span className="font-semibold text-ink">Mã chỉ hiện lần này.</span>
        </p>
      </div>
      <ul
        aria-label="Mã dự phòng"
        className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-ctl border border-line bg-surface-2 p-4 font-mono text-base tracking-wider"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <CopyButton text={text} label="Chép tất cả" />
        <Button type="button" variant="secondary" onClick={download}>
          <Download className="size-4" aria-hidden />
          Tải về (.txt)
        </Button>
      </div>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-ctl border border-line p-3">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => {
            setSaved(event.target.checked);
          }}
          className="mt-0.5 size-5 shrink-0 accent-brand"
        />
        <span className="text-sm">
          Tôi đã lưu các mã này ở nơi an toàn (sổ tay, trình quản lý mật khẩu), không chụp gửi cho
          ai.
        </span>
      </label>
      <Button
        type="button"
        disabled={!saved || leaving}
        aria-busy={leaving}
        className="w-full"
        onClick={() => {
          setLeaving(true);
          onDone();
        }}
      >
        {leaving ? (
          <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
        ) : (
          <Check className="size-5" aria-hidden />
        )}
        {doneLabel}
      </Button>
    </div>
  );
}
