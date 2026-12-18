/**
 * [VI] "Điện thoại giả" cho 2FA: giữ bí mật TOTP và trả mã 6 số chưa từng dùng. Máy chủ từ chối mã của chu kỳ đã dùng
 *      (chặn dùng lại) và chỉ nhận lệch ±1 chu kỳ 30 giây, nên khi hết chu kỳ mới trong cửa sổ thì chờ sang chu kỳ sau.
 * [EN] A fake phone for 2FA: keeps the TOTP secret and returns 6-digit codes never used before. The server refuses codes
 *      from an already-used step (replay guard) and only accepts ±1 step of 30 s, so when the window has no fresh step
 *      left it waits for the next period.
 * @req 13
 * @see implementation-plan G1-14
 */
import { TOTP_PERIOD_SECONDS, totpCode, totpStep } from "@ttt/crypto";

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * [VI] Ứng dụng xác thực giả của một tài khoản thử. / [EN] The fake authenticator app of one test account.
 * @req 13
 */
export class TotpDevice {
  private lastStep: number | null = null;

  constructor(readonly secret: string) {}

  /**
   * [VI] Mã 6 số của một chu kỳ chưa dùng, trong cửa sổ máy chủ chấp nhận. / [EN] A code for an unused step inside the accepted window.
   * @req 13
   */
  async nextCode(): Promise<string> {
    for (;;) {
      const current = totpStep(new Date());
      const step = this.lastStep === null ? current : Math.max(current, this.lastStep + 1);
      if (step <= current + 1) {
        this.lastStep = step;
        return totpCode(this.secret, step);
      }
      const msIntoPeriod = Date.now() % (TOTP_PERIOD_SECONDS * 1000);
      await sleep(TOTP_PERIOD_SECONDS * 1000 - msIntoPeriod + 200);
    }
  }

  /**
   * [VI] Một mã sai chắc chắn (khác mọi mã trong cửa sổ). / [EN] A code that is surely wrong (differs from every code in the window).
   * @req 13
   */
  wrongCode(): string {
    const current = totpStep(new Date());
    const valid = new Set([-1, 0, 1].map((offset) => totpCode(this.secret, current + offset)));
    for (let candidate = 0; ; candidate++) {
      const code = String(candidate).padStart(6, "0");
      if (!valid.has(code)) return code;
    }
  }
}
