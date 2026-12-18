/**
 * [VI] Nút sao chép dùng chung (khóa 2FA, mã dự phòng, mật khẩu tạm của G1-11). Chép xong đổi thành "Đã chép" 2 giây,
 *      trình đọc màn hình đọc được thay đổi đó.
 * [EN] Shared copy button (2FA key, recovery codes, G1-11 temporary passwords). After copying it reads "Copied" for
 *      2 seconds, and screen readers announce the change.
 * @req 3A, 10
 */
"use client";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@ttt/ui";

/**
 * [VI] Nút sao chép `text` vào bộ nhớ tạm. / [EN] Button that copies `text` to the clipboard.
 * @req 10
 */
export function CopyButton({
  text,
  label,
  variant = "secondary",
  className,
}: {
  text: string;
  label: string;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      setCopied(false);
    }, 2000);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);
  return (
    <Button
      type="button"
      variant={variant}
      className={className}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
        });
      }}
    >
      {copied ? (
        <Check className="size-4 text-success" aria-hidden />
      ) : (
        <Copy className="size-4" aria-hidden />
      )}
      <span aria-live="polite">{copied ? "Đã chép" : label}</span>
    </Button>
  );
}
