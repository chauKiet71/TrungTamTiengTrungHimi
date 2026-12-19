/**
 * [VI] Nút "In biên nhận" (I.2, I.3, G2-07): mở hộp in của trình duyệt; khi in chỉ còn tờ biên nhận (xem globals.css).
 * [EN] The "Print receipt" button (I.2, I.3, G2-07): opens the browser's print dialog; only the receipt prints (see
 *      globals.css).
 * @req I.2, I.3
 */
"use client";
import { Button } from "@ttt/ui";
import { Printer } from "lucide-react";

/**
 * [VI] Nút in trang hiện tại; `label` đổi chữ trên nút (phiếu hoàn dùng "In phiếu hoàn").
 * [EN] Prints the current page; `label` changes the button text (the refund slip uses "Print refund slip").
 * @req I.2, I.3
 */
export function PrintButton({ label = "In biên nhận" }: { label?: string }) {
  return (
    <Button type="button" variant="dark" icon={Printer} onClick={() => window.print()}>
      {label}
    </Button>
  );
}
