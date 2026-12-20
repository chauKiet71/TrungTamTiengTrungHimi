/**
 * [VI] Trang chuyển khoản một đợt học phí của HV (I.5, G2-15): mã VietQR (số tiền và nội dung điền sẵn), ngân hàng, số
 *      tài khoản, chủ tài khoản, số tiền và nội dung chuyển khoản (mã ngẫu nhiên, không chứa tên HV hay lớp), mỗi
 *      dòng có nút chép. Trang tự hỏi lại trạng thái mỗi 3 giây và đổi sang "Đã nhận đủ" khi tiền về. Đợt của người
 *      khác thì 404; chuyển khoản đang tắt thì hướng dẫn đóng tại quầy.
 * [EN] The student's transfer page for one installment (I.5, G2-15): a VietQR code (amount and note prefilled), bank,
 *      account number, account name, amount and transfer note (a random code, never the student's or class name),
 *      each with a copy button. The page polls every 3 seconds and switches to "Fully received" when money arrives.
 *      Someone else's installment is a 404; with transfers disabled it points to paying at the desk.
 * @req I.5, 9, 10
 */
import { paymentsRuntime, transferInstructions } from "@ttt/domain/payments";
import { NoticeBox, buttonClass } from "@ttt/ui";
import { ArrowLeft, CircleCheck, Landmark } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Suspense, type ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { TransferStatus } from "@/components/tuition/transfer-status";
import { amountDigits, groupAccount, qrLabel, transferStatusHref } from "@/lib/payment-messages";
import { vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";
import { dueText, formatVnd, installmentLabel, MY_TUITION_PAGE } from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Chuyển khoản học phí" };

/**
 * [VI] Trang chuyển khoản. / [EN] The transfer page.
 * @req I.5
 */
export default function TransferPage(props: PageProps<"/hoc-phi/thanh-toan/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton h-12 rounded-ctl" />
          <div className="skeleton h-80 rounded-card" />
        </div>
      }
    >
      <TransferScreen {...props} />
    </Suspense>
  );
}

/** [VI] Khung chung của trang. / [EN] Shared page frame. */
function Frame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={MY_TUITION_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand underline-offset-4 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Học phí
      </Link>
      <h1 className="mt-1 font-heading text-3xl">{title}</h1>
      {subtitle ? <p className="mt-1 text-muted">{subtitle}</p> : null}
      <div className="mt-5 space-y-5">{children}</div>
    </div>
  );
}

/**
 * [VI] Đọc hướng dẫn chuyển khoản của đợt. / [EN] Reads the installment's transfer instructions.
 * @req I.5, 9
 */
async function TransferScreen({ params }: PageProps<"/hoc-phi/thanh-toan/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const result = await transferInstructions(paymentsRuntime(), session, id);
  if (!result.ok && result.reason === "not_found") notFound();

  if (!result.ok && result.reason === "paid") {
    return (
      <Frame title="Chuyển khoản học phí">
        <section
          data-testid="transfer-paid"
          className="flex flex-col items-center gap-3 rounded-card border border-success/25 bg-success-soft px-6 py-10 text-center"
        >
          <CircleCheck className="size-12 text-success" aria-hidden />
          <p role="status" className="font-heading text-2xl text-success">
            Đã nhận đủ tiền đợt này
          </p>
          <p className="max-w-md text-muted">
            Cảm ơn bạn. Biên nhận nằm trong mục “Đã đóng” ở trang Học phí.
          </p>
          <Link href={MY_TUITION_PAGE} className={buttonClass({ variant: "primary" })}>
            Về trang Học phí
          </Link>
        </section>
      </Frame>
    );
  }

  if (!result.ok) {
    return (
      <Frame title="Chuyển khoản học phí">
        <NoticeBox tone="warning" title="Trung tâm chưa mở chuyển khoản">
          Bạn đóng tiền mặt tại quầy, Giáo vụ sẽ in biên nhận ngay. Khi trung tâm mở chuyển khoản,
          nút “Chuyển khoản” sẽ hiện ở trang Học phí.
        </NoticeBox>
      </Frame>
    );
  }

  const { view } = result;
  const { installment, bank, code } = view;
  const today = vnDay(new Date());
  // [VI] SVG do máy chủ vẽ từ chuỗi VietQR của chính hệ thống (BIN, số TK, số tiền, mã), không có chữ người dùng nhập.
  // [EN] SVG drawn on the server from the system's own VietQR string (BIN, account, amount, code); no user input.
  const qrSvg = await QRCode.toString(view.qrPayload, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
  });

  return (
    <Frame
      title="Chuyển khoản học phí"
      subtitle={`${installmentLabel(installment.seq, installment.count)} · ${installment.className} · ${dueText(installment.dueOn, today)}`}
    >
      <TransferStatus
        installmentId={installment.id}
        statusUrl={transferStatusHref(installment.id)}
        remainingVnd={view.amountVnd}
      />

      <section
        aria-label="Thông tin chuyển khoản"
        className="grid gap-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6 md:grid-cols-[auto_1fr]"
      >
        <figure className="flex flex-col items-center gap-3">
          <div
            role="img"
            aria-label={qrLabel(bank.bankShort, code)}
            data-testid="transfer-qr"
            className="size-56 rounded-ctl border border-line bg-white p-3 [&_svg]:size-full"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
          <figcaption className="max-w-56 text-center text-sm text-muted">
            Mở app ngân hàng, chọn <span className="font-semibold text-ink">Quét QR</span>. Số tiền
            và nội dung đã điền sẵn.
          </figcaption>
        </figure>

        <dl className="divide-y divide-line">
          <Row label="Số tiền">
            <span className="font-heading text-3xl font-black tabular-nums">
              {formatVnd(view.amountVnd)}
            </span>
            <CopyButton text={amountDigits(view.amountVnd)} label="Chép số tiền" variant="ghost" />
          </Row>
          <Row label="Nội dung chuyển khoản">
            <span
              data-testid="transfer-code"
              className="rounded-ctl bg-brand-soft px-3 py-1.5 font-mono text-2xl font-bold tracking-[0.15em] text-brand"
            >
              {code}
            </span>
            <CopyButton text={code} label="Chép nội dung" variant="ghost" />
          </Row>
          <Row label="Ngân hàng">
            <span className="flex items-center gap-2 font-semibold">
              <Landmark className="size-4 text-muted" aria-hidden />
              {bank.bankShort}
              <span className="font-normal text-muted">· {bank.bankName}</span>
            </span>
          </Row>
          <Row label="Số tài khoản">
            <span className="font-mono text-lg font-semibold tabular-nums">
              {groupAccount(bank.accountNumber)}
            </span>
            <CopyButton text={bank.accountNumber} label="Chép số tài khoản" variant="ghost" />
          </Row>
          <Row label="Chủ tài khoản">
            <span className="font-semibold">{bank.accountName}</span>
          </Row>
        </dl>
      </section>

      <NoticeBox tone="info" title={`Nhớ ghi đúng nội dung ${code}`}>
        Mã này chỉ dùng cho đợt này và không chứa tên hay lớp của bạn. Ghi đúng mã thì hệ thống tự
        ghi nhận, thường trong vài phút. Chuyển thiếu thì phần còn lại vẫn hiện ở trang Học phí.
      </NoticeBox>
    </Frame>
  );
}

/** [VI] Một dòng thông tin có nhãn. / [EN] One labelled info row. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-3 first:pt-0 last:pb-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">{children}</dd>
    </div>
  );
}
