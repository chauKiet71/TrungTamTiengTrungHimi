/**
 * [VI] Vòng phát sự kiện của worker (ADR-0003 mục 2, G2-04): nghe `LISTEN outbox_new` trên một kết nối Postgres riêng
 *      để phát ngay khi có sự kiện, và dù không nghe được vẫn tự hỏi lại DB mỗi 1 giây. Mỗi vòng phát hết hàng chờ.
 *      Lỗi chỉ ghi tên lỗi rồi chờ vòng sau; sự kiện chưa phát vẫn nằm trong outbox nên không mất khi worker khởi động
 *      lại.
 * [EN] The worker's event dispatch loop (ADR-0003 section 2, G2-04): listens to `LISTEN outbox_new` on a dedicated
 *      Postgres connection to dispatch right away, and polls the DB every second even without it. Each round drains
 *      the backlog. Errors only log the error name and wait for the next round; undispatched events stay in the outbox,
 *      so nothing is lost when the worker restarts.
 * @req 11
 * @see ADR-0003
 */
import pg from "pg";

/** [VI] Tùy chọn vòng phát. / [EN] Dispatch loop options. */
export interface DispatcherOptions {
  /** [VI] Một vòng phát (phát hết hàng chờ). / [EN] One round (drains the backlog). */
  dispatch: () => Promise<unknown>;
  /** [VI] Chuỗi kết nối cho kênh LISTEN; bỏ trống thì chỉ tự hỏi lại. / [EN] LISTEN connection; omit to poll only. */
  connectionString?: string;
  /** [VI] Bao lâu tự hỏi lại một lần (mặc định 1 giây). / [EN] Poll interval (default 1 second). */
  pollMs?: number;
}

/** [VI] Vòng phát đang chạy. / [EN] A running dispatch loop. */
export interface Dispatcher {
  start: () => Promise<void>;
  /** [VI] Dừng, chờ vòng đang chạy xong, đóng kênh LISTEN. / [EN] Stops, awaits the running round, closes LISTEN. */
  stop: () => Promise<void>;
  /** [VI] Đánh thức ngay (test, hoặc khi vừa ghi sự kiện). / [EN] Wakes it now. */
  wake: () => void;
}

const errorName = (error: unknown) => (error instanceof Error ? error.name : typeof error);

/**
 * [VI] Tạo vòng phát. / [EN] Creates the dispatch loop.
 * @req 11
 */
export function createDispatcher(options: DispatcherOptions): Dispatcher {
  const pollMs = options.pollMs ?? 1000;
  // [VI] Cờ đặt từ hàm khác (wake, stop), nên để trong một đối tượng. / [EN] Flags set from other closures.
  const state = { stopped: false, pending: false };
  let wakeUp: (() => void) | null = null;
  let loop: Promise<void> = Promise.resolve();
  let listener: pg.Client | null = null;

  const wake = () => {
    state.pending = true;
    wakeUp?.();
  };

  const sleep = () =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(done, pollMs);
      function done() {
        clearTimeout(timer);
        wakeUp = null;
        resolve();
      }
      wakeUp = done;
    });

  const listen = async () => {
    if (!options.connectionString) return;
    const client = new pg.Client({ connectionString: options.connectionString });
    client.on("error", (error) => {
      // [VI] Mất kênh LISTEN: vẫn tự hỏi lại mỗi giây. / [EN] LISTEN lost: polling still runs every second.
      console.error("[worker] kênh outbox_new lỗi / outbox_new channel error:", errorName(error));
      listener = null;
    });
    client.on("notification", wake);
    try {
      await client.connect();
      await client.query("LISTEN outbox_new");
      listener = client;
    } catch (error) {
      console.error("[worker] không nghe được outbox_new / cannot LISTEN:", errorName(error));
      await client.end().catch(() => undefined);
    }
  };

  // [VI] Mỗi vòng đều hỏi DB (hết giờ chờ cũng là "hỏi lại"). Có tín hiệu đến trong lúc đang phát thì phát tiếp ngay,
  //      không ngủ.
  // [EN] Every round checks the DB (a timeout also means "check again"). A signal arriving mid-round starts the next
  //      round at once, without sleeping.
  // [VI] Đọc cờ qua hàm để TS không "đóng băng" giá trị sau await. / [EN] Read flags via a function (no stale narrowing).
  const shouldSleep = (): boolean => !state.stopped && !state.pending;
  const run = async () => {
    while (!state.stopped) {
      state.pending = false;
      try {
        await options.dispatch();
      } catch (error) {
        console.error("[worker] phát sự kiện lỗi / dispatch failed:", errorName(error));
      }
      if (shouldSleep()) await sleep();
    }
  };

  return {
    start: async () => {
      await listen();
      loop = run();
    },
    stop: async () => {
      state.stopped = true;
      wakeUp?.();
      await loop;
      await listener?.end().catch(() => undefined);
      listener = null;
    },
    wake,
  };
}
