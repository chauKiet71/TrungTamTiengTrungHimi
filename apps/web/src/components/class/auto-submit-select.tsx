/**
 * [VI] Ô chọn tự gửi form khi đổi (lọc theo khóa học ở danh sách lớp, G2-03). Không có JavaScript thì vẫn còn nút "Lọc"
 *      của form bao ngoài.
 * [EN] A select that submits its form on change (course filter on the class list, G2-03). Without JavaScript the
 *      surrounding form's "Filter" button still works.
 * @req 3D, 10
 */
"use client";
import { FIELD_CLASS, cx } from "@ttt/ui";
import type { SelectHTMLAttributes } from "react";

/**
 * [VI] Ô chọn tự gửi. / [EN] Auto-submitting select.
 * @req 10
 */
export function AutoSubmitSelect({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cx(FIELD_CLASS, className)}
      onChange={(event) => event.currentTarget.form?.requestSubmit()}
    />
  );
}
