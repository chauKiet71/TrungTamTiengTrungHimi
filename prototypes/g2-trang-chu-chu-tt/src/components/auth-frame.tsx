/**
 * [VI] Khung cho màn chưa vào app (đăng nhập, bắt đầu, nhập mã 2FA): nửa trái nền đen #222 có dải khăn và linh vật,
 *      nửa phải nền trắng chứa biểu mẫu. Trên điện thoại chỉ còn một dải đen mỏng có logo ở đầu.
 * [EN] Frame for pre-app screens (sign-in, onboarding, 2FA code): left half #222 with scarf band and mascot,
 *      right half white with the form. On phones only a thin black band with the logo remains on top.
 */
import type { ReactNode } from "react";
import { LogoOnDark, Mascot } from "@/components/bits";

export function AuthFrame({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="grid min-h-[calc(100vh-44px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="relative hidden overflow-hidden bg-ink p-10 text-white lg:flex lg:flex-col">
        <LogoOnDark />
        <div className="relative z-10 mt-auto max-w-sm">{aside}</div>
        <div className="scarf scarf-stripes absolute -right-24 bottom-40 h-24 w-[140%] -rotate-12 opacity-90" aria-hidden />
        <Mascot size={220} className="absolute right-10 bottom-24 z-10" />
        <p className="relative z-10 mt-8 text-xs text-white/40">Hệ thống quản lý nội bộ · chỉ dành cho học viên, giáo viên và nhân viên trung tâm</p>
      </div>
      <div className="flex flex-col bg-white">
        <div className="flex h-14 items-center bg-ink px-4 lg:hidden">
          <LogoOnDark />
        </div>
        <div className="flex flex-1 items-start justify-center px-5 py-8 sm:items-center sm:py-12">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </div>
    </div>
  );
}
