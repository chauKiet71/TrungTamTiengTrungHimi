/**
 * [VI] Trang đăng nhập. Máy tính: bên trái là tấm "mực" có câu Luận Ngữ, bên phải là form. Điện thoại: chỉ form,
 *      logo nhỏ ở trên. Phần tĩnh hiện ngay; phần đọc phiên và lý do (`?ly-do=`) chạy sau trong Suspense.
 *      Đã đăng nhập mà vào đây thì chuyển thẳng vào trong.
 * [EN] Sign-in page. Desktop: an "ink" panel with an Analects line on the left, the form on the right. Phone: form only,
 *      with a small logo on top. The static part shows at once; the session and reason (`?ly-do=`) read streams in
 *      behind Suspense. Visitors who are already signed in go straight inside.
 * @req 3A, 10
 */
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BrandSeal } from "@ttt/ui";
import { noticeForParam, safeNextPath } from "@/lib/auth-messages";
import { peekSessionLookup } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Đăng nhập" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang đăng nhập. / [EN] The sign-in page.
 * @req 3A, 10
 */
export default function SignInPage({ searchParams }: PageProps<"/dang-nhap">) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <InkPanel />
      <section className="flex items-center justify-center px-5 py-12 sm:px-8">
        <div className="rise w-full max-w-[400px]">
          <div className="flex items-center gap-3 lg:hidden">
            <BrandSeal size={40} />
            <span className="font-heading text-lg">
              <span className="text-brand">Himi</span> Chinese
            </span>
          </div>
          <h1 className="mt-8 font-heading text-[2rem] leading-tight lg:mt-0">Đăng nhập</h1>
          <p className="mt-1.5 text-muted">Dùng tài khoản trung tâm đã cấp cho bạn.</p>

          <Suspense fallback={<FormSkeleton />}>
            <SignInGate searchParams={searchParams} />
          </Suspense>

          <div className="mt-8 space-y-2 border-t border-line pt-5 text-sm text-muted">
            <p>
              <span className="font-semibold text-ink">Quên mật khẩu?</span> Liên hệ Giáo vụ để được
              đặt lại.
            </p>
            <p>
              <span className="font-semibold text-ink">Chưa có tài khoản?</span> Trung tâm tạo tài
              khoản khi bạn nhập học, không có đăng ký trực tuyến.
            </p>
            <p>
              <Link
                href="/dieu-khoan"
                className="font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink"
              >
                Điều khoản sử dụng
              </Link>
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

/**
 * [VI] Đọc phiên và tham số URL. Đã đăng nhập thì vào trong; chưa thì hiện form kèm lời nhắn (nếu có).
 * [EN] Reads the session and URL parameters. Signed-in users go inside; others get the form plus any notice.
 */
async function SignInGate({ searchParams }: Pick<PageProps<"/dang-nhap">, "searchParams">) {
  const params = await searchParams;
  const next = safeNextPath(first(params.tiep));
  const lookup = await peekSessionLookup();
  if (lookup.status === "active") redirect(next);
  return <LoginForm notice={noticeForParam(first(params["ly-do"]))} next={next} />;
}

/**
 * [VI] Khung chờ cùng kích thước với form để trang không bị nhảy. / [EN] Placeholder the size of the form, so nothing jumps.
 */
function FormSkeleton() {
  return (
    <div className="mt-8 space-y-5" aria-hidden>
      {[0, 1].map((index) => (
        <div key={index} className="space-y-2">
          <div className="skeleton h-4 w-28 rounded" />
          <div className="skeleton h-12 rounded-ctl" />
        </div>
      ))}
      <div className="skeleton h-11 rounded-ctl" />
    </div>
  );
}

/**
 * [VI] Tấm đen bên trái (chỉ màn hình rộng) theo phong cách bản 2: logo Himi, câu "学而时习之" kèm nghĩa tiếng Việt,
 *      dải khăn đỏ cam và linh vật cánh cụt.
 * [EN] Left black panel (wide screens only) in version-2 style: Himi logo, "学而时习之" with its Vietnamese meaning,
 *      the red-orange scarf band and the penguin mascot.
 */
function InkPanel() {
  return (
    <aside className="relative hidden overflow-hidden bg-nav text-nav-fg lg:flex lg:flex-col lg:justify-between lg:p-12">
      <div className="relative flex items-center gap-3">
        <BrandSeal size={44} />
        <span className="font-heading text-2xl font-black">
          <span className="text-accent">Himi</span> Chinese
        </span>
      </div>
      <figure className="relative max-w-md">
        <blockquote>
          <p
            lang="zh-Hans"
            className="font-hanzi text-4xl leading-snug tracking-[0.2em] text-accent-2"
          >
            学而时习之
          </p>
          <p className="mt-4 font-heading text-2xl leading-snug">
            Học mà thường ôn luyện, chẳng phải vui sao?
          </p>
        </blockquote>
        <figcaption className="mt-3 text-sm text-nav-muted">Luận Ngữ, thiên Học Nhi</figcaption>
      </figure>
      <div className="relative flex items-end justify-between gap-6">
        <p className="max-w-56 text-sm text-nav-muted">
          Lịch học, lớp, học phí và tin nhắn của bạn ở cùng một nơi.
        </p>
        <Image
          src="/brand/mascot.png"
          alt=""
          width={200}
          height={200}
          priority
          className="size-48 shrink-0 object-contain"
        />
      </div>
      <span className="scarf absolute inset-x-0 bottom-0 h-2" aria-hidden />
    </aside>
  );
}
