/**
 * [VI] Trang công khai đọc điều khoản sử dụng (3A), mở được cả khi chưa đăng nhập: người dùng đọc trước khi nhận tài
 *      khoản, phụ huynh đọc trước khi đồng ý cho con (G1-10). Trang tĩnh, không đọc phiên.
 * [EN] Public page with the terms of use (3A), reachable without signing in: users can read them before receiving an
 *      account, parents before consenting for their child (G1-10). Static, never reads the session.
 * @req 3A, 8.2
 */
import { TERMS } from "@ttt/domain/accounts";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { TermsKeyPoints, TermsSections, termsVersionLabel } from "@/components/terms-content";
import { BrandSeal } from "@ttt/ui";

export const metadata: Metadata = { title: TERMS.title };

/**
 * [VI] Trang điều khoản. / [EN] The terms page.
 * @req 3A, 8.2
 */
export default function TermsPage() {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface/90">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <BrandSeal size={36} />
            <span className="truncate font-heading text-lg">
              <span className="text-brand">Himi</span> Chinese
            </span>
          </div>
          <Link
            href="/"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-ctl px-3 whitespace-nowrap text-[15px] font-semibold transition-colors duration-150 hover:bg-surface-2"
          >
            <ArrowLeft className="size-5" aria-hidden />
            <span>Quay lại</span>
          </Link>
        </div>
      </header>
      <main className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <h1 className="font-heading text-[2rem] leading-tight">{TERMS.title}</h1>
        <p className="mt-1.5 text-muted">Bản ngày {termsVersionLabel()}</p>
        <div className="mt-8">
          <TermsKeyPoints />
        </div>
        <div className="mt-10 max-w-prose">
          <TermsSections headingLevel={2} />
        </div>
      </main>
    </div>
  );
}
