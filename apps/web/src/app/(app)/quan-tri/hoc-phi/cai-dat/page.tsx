/**
 * [VI] Trang "Cài đặt học phí" (I.1, G2-12), chỉ Chủ TT (người khác 404): thẻ Tài khoản nhận tiền (ngân hàng, số tài
 *      khoản, tên; đổi phải nhập lại mã 2FA), thẻ Bảng giá (mỗi khóa: giá + đơn vị, nút Sửa giá; khóa chưa có giá được
 *      đánh dấu), rồi form cài đặt (chia đợt, giảm giá, nhắc học phí, phương thức thanh toán).
 * [EN] The "Tuition settings" page (I.1, G2-12), owners only (others get a 404): a Receiving account card (bank,
 *      number, name; changing it asks for a 2FA code again), a Price table card (each course: price + unit, an Edit
 *      price button; unpriced courses are flagged), then the settings form (installments, discounts, reminders,
 *      payment methods).
 * @req I.1, I.4, I.5, 7, 10
 */
import { coursesRuntime, listCourses } from "@ttt/domain/courses";
import { tuitionRuntime, tuitionSettingsPage } from "@ttt/domain/tuition";
import { Badge, NoticeBox } from "@ttt/ui";
import { ArrowLeft, Landmark, Tags } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  BankAccountButton,
  CoursePriceButton,
  TuitionSettingsForm,
} from "@/components/tuition/settings-forms";
import { requireSession } from "@/lib/session";
import { formatVnd, TUITION_PAGE } from "@/lib/tuition-messages";
import { PRICE_UNIT_SUFFIX, SETTINGS_DONE } from "@/lib/tuition-settings-messages";

export const metadata: Metadata = { title: "Cài đặt học phí" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang cài đặt học phí. / [EN] The tuition settings page.
 * @req I.1
 */
export default function TuitionSettingsRoute(props: PageProps<"/quan-tri/hoc-phi/cai-dat">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-4xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-56 rounded" />
          <div className="skeleton h-32 rounded-card" />
          <div className="skeleton h-64 rounded-card" />
          <div className="skeleton h-96 rounded-card" />
        </div>
      }
    >
      <SettingsScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc cài đặt, tài khoản và bảng giá (404 với người không phải Chủ TT).
 * [EN] Reads the settings, account and price table (404 for non-owners).
 * @req I.1, 7
 */
async function SettingsScreen({ searchParams }: PageProps<"/quan-tri/hoc-phi/cai-dat">) {
  const session = await requireSession();
  const result = await tuitionSettingsPage(tuitionRuntime(), session);
  if (!result.ok) notFound();
  const courses = await listCourses(coursesRuntime(), session, { includeArchived: false });
  const query = await searchParams;
  const done = SETTINGS_DONE[first(query.xong) ?? ""];
  const { settings, bank, twoFactorFresh } = result.page;
  const priced = courses.ok ? courses.courses : [];
  const unpriced = priced.filter((course) => course.tuitionVnd === null).length;

  return (
    <div className="rise mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={TUITION_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Học phí
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Cài đặt học phí</h1>
      <p className="mt-2 max-w-prose text-muted">
        Chỉ Chủ trung tâm sửa được. Mọi thay đổi được ghi lại; giá và cách chia đợt mới chỉ áp cho
        khoản thu tạo sau.
      </p>

      {done ? (
        <div className="mt-5">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      <section
        aria-labelledby="tai-khoan-title"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
              <Landmark className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 id="tai-khoan-title" className="font-heading text-xl">
                Tài khoản nhận tiền
              </h2>
              {bank ? (
                <dl className="mt-2 space-y-1 text-sm">
                  <div>
                    <dt className="sr-only">Ngân hàng</dt>
                    <dd className="font-semibold">{bank.bankShort}</dd>
                  </div>
                  <div>
                    <dt className="sr-only">Số tài khoản</dt>
                    <dd className="font-mono text-base tracking-wide break-all">
                      {bank.accountNumber}
                    </dd>
                  </div>
                  <div>
                    <dt className="sr-only">Chủ tài khoản</dt>
                    <dd className="text-muted break-words">{bank.accountName}</dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-1 text-sm text-muted">
                  Chưa có. Thêm tài khoản để HV chuyển khoản bằng mã VietQR.
                </p>
              )}
            </div>
          </div>
          <BankAccountButton
            bank={
              bank
                ? {
                    bankBin: bank.bankBin,
                    accountNumber: bank.accountNumber,
                    accountName: bank.accountName,
                  }
                : null
            }
            twoFactorFresh={twoFactorFresh}
          />
        </div>
      </section>

      <section
        id="bang-gia"
        aria-labelledby="bang-gia-title"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="bang-gia-title" className="flex items-center gap-2 font-heading text-xl">
            <Tags className="size-5 text-brand" aria-hidden />
            Bảng giá
          </h2>
          {unpriced > 0 ? (
            <Badge tone="warning">{`${String(unpriced)} khóa chưa có giá`}</Badge>
          ) : null}
        </div>
        <p className="mt-1 text-sm text-muted">
          Giá gợi ý khi tạo lớp. Mỗi lớp vẫn đặt giá riêng được.
        </p>
        {priced.length === 0 ? (
          <p className="mt-4 text-sm text-muted">
            Chưa có khóa học nào.{" "}
            <Link href="/quan-tri/khoa-hoc" className="font-semibold text-brand underline">
              Thêm khóa học
            </Link>
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {priced.map((course) => (
              <li key={course.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold break-words">
                    {course.code} · {course.name}
                  </p>
                  <p className="text-sm text-muted">{course.sessionCount} buổi</p>
                </div>
                <p className="text-right tabular-nums">
                  {course.tuitionVnd !== null ? (
                    <>
                      <span className="font-semibold">{formatVnd(course.tuitionVnd)}</span>{" "}
                      <span className="block text-sm text-muted sm:inline">
                        {PRICE_UNIT_SUFFIX[course.priceUnit]}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm text-warning">Chưa có giá</span>
                  )}
                </p>
                <CoursePriceButton
                  course={{
                    id: course.id,
                    code: course.code,
                    tuitionVnd: course.tuitionVnd,
                    priceUnit: course.priceUnit,
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="quy-tac-title" className="mt-6">
        <h2 id="quy-tac-title" className="mb-3 font-heading text-xl">
          Quy tắc thu
        </h2>
        <TuitionSettingsForm values={settings} hasBank={bank !== null} />
      </section>
    </div>
  );
}
