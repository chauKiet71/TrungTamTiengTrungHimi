/**
 * [VI] Gom các việc cần làm khi tắt worker (đóng hàng đợi, ngắt Redis) để chạy đúng một lần.
 * [EN] Collects worker shutdown tasks (close queues, disconnect Redis) so they run exactly once.
 * @req 9.1
 */

type Task = () => Promise<void> | void;

/**
 * [VI] Tạo bộ tắt: `add` đăng ký việc, `run` chạy theo thứ tự ngược (mở sau đóng trước).
 *      Một việc lỗi không chặn các việc còn lại; lỗi được trả về để ghi nhật ký, không bị nuốt.
 * [EN] Create a shutdown registry: `add` registers a task, `run` executes them in reverse order
 *      (last opened, first closed). One failing task does not block the rest; errors are
 *      returned for logging, never swallowed.
 * @req 9.1
 */
export function createShutdown(): { add: (task: Task) => void; run: () => Promise<unknown[]> } {
  const tasks: Task[] = [];
  let running: Promise<unknown[]> | undefined;

  return {
    add(task) {
      tasks.push(task);
    },
    run() {
      running ??= (async () => {
        const errors: unknown[] = [];
        for (const task of [...tasks].reverse()) {
          try {
            await task();
          } catch (error) {
            errors.push(error);
          }
        }
        return errors;
      })();
      return running;
    },
  };
}
