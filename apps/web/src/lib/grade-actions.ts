/**
 * [VI] Server action của điểm số (3G, G6-01): tạo bài đánh giá, lưu điểm và nhận xét cả bài, xóa bài nhập nhầm. Mọi
 *      kiểm tra thật (quyền, lớp đang học, điểm trong thang, HV của lớp, che liên lạc) nằm trong module grades; ở đây
 *      chỉ đọc form, gọi service, báo HV vừa có điểm trong app, xong thì về bảng điểm kèm `xong=...`. Không ghi điểm hay
 *      nhận xét vào log.
 * [EN] Grade server actions (3G, G6-01): create a test, save a whole test's scores and comments, delete a mistaken
 *      test. Every real check (rights, active class, scale, class roster, contact masking) lives in the grades module;
 *      this file reads the form, calls the service, notifies freshly scored students in-app, then returns to the
 *      gradebook with `xong=...`. Scores and comments are never logged.
 * @req 3G
 */
"use server";
import {
  createAssessment,
  deleteAssessment,
  gradesRuntime,
  saveGrades,
  type AssessmentErrors,
  type EntriesIssue,
} from "@ttt/domain/grades";
import { notificationsRuntime, notify } from "@ttt/domain/notifications";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  GRADES_PAGE,
  gradebookHref,
  NEW_GRADE_NOTICE,
  type GradeFailureReason,
} from "./grade-messages";
import { requireSession } from "./session";

/** [VI] Trạng thái chung của form điểm. / [EN] Shared grade form state. */
export interface GradeFormState {
  attempt: number;
  failure?: GradeFailureReason;
  errors?: AssessmentErrors;
  issue?: EntriesIssue;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

const SCORE_PREFIX = "score:";
const COMMENT_PREFIX = "comment:";

/** [VI] Đọc các ô `score:<mã HV>` và `comment:<mã HV>`. / [EN] Reads `score:<id>` and `comment:<id>` fields. */
function entriesOf(form: FormData) {
  return [...form.keys()]
    .filter((key) => key.startsWith(SCORE_PREFIX))
    .map((key) => {
      const studentId = key.slice(SCORE_PREFIX.length);
      return {
        studentId,
        score: field(form, key),
        comment: field(form, `${COMMENT_PREFIX}${studentId}`),
      };
    });
}

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(`[web] grades ${label} failed`, error instanceof Error ? error.message : "unknown");
}

/** [VI] Làm mới các trang có điểm. / [EN] Refreshes pages showing grades. */
function refresh() {
  revalidatePath(GRADES_PAGE, "layout");
}

/**
 * [VI] Tạo bài đánh giá rồi mở luôn phần nhập điểm của bài. / [EN] Creates a test and opens its score entry.
 * @req 3G
 */
export async function createAssessmentAction(
  previous: GradeFormState,
  form: FormData,
): Promise<GradeFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const classId = field(form, "classId");
  let id: string;
  try {
    const result = await createAssessment(gradesRuntime(), session, {
      classId,
      kind: field(form, "kind"),
      title: field(form, "title"),
      takenOn: field(form, "takenOn"),
      maxScore: field(form, "maxScore"),
    });
    if (!result.ok) {
      return result.reason === "invalid"
        ? { attempt, failure: "invalid", errors: result.errors }
        : { attempt, failure: result.reason };
    }
    id = result.id;
  } catch (error) {
    logFailure("create", error);
    return { attempt, failure: "unavailable" };
  }
  refresh();
  redirect(`${gradebookHref(classId, id)}&xong=tao-bai`);
}

/**
 * [VI] Lưu điểm cả bài; HV vừa có điểm lần đầu nhận thông báo trong app (lỗi gửi báo không làm hỏng việc lưu).
 * [EN] Saves a whole test; students scored for the first time get an in-app notice (notice failures never undo it).
 * @req 3G, 4N
 */
export async function saveGradesAction(
  previous: GradeFormState,
  form: FormData,
): Promise<GradeFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const assessmentId = field(form, "assessmentId");
  let classId: string;
  try {
    const result = await saveGrades(gradesRuntime(), session, {
      assessmentId,
      entries: entriesOf(form),
    });
    if (!result.ok) {
      return result.reason === "bad_entries"
        ? { attempt, failure: "bad_entries", issue: result.issue }
        : { attempt, failure: result.reason === "invalid" ? "bad_entries" : result.reason };
    }
    classId = result.classId;
    if (result.notifyUserIds.length > 0) {
      try {
        await notify(notificationsRuntime().db, {
          userIds: result.notifyUserIds,
          kind: "GENERAL",
          title: NEW_GRADE_NOTICE.title,
          body: NEW_GRADE_NOTICE.body,
          href: GRADES_PAGE,
          dedupeKey: `grade:${assessmentId}`,
        });
      } catch (error) {
        logFailure("notify", error);
      }
    }
  } catch (error) {
    logFailure("save", error);
    return { attempt, failure: "unavailable" };
  }
  refresh();
  redirect(`${gradebookHref(classId, assessmentId)}&xong=luu-diem`);
}

/**
 * [VI] Xóa bài nhập nhầm cùng mọi điểm của bài. / [EN] Deletes a mistaken test with all its scores.
 * @req 3G
 */
export async function deleteAssessmentAction(
  previous: GradeFormState,
  form: FormData,
): Promise<GradeFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  let classId: string;
  try {
    const result = await deleteAssessment(gradesRuntime(), session, field(form, "assessmentId"));
    if (!result.ok)
      return { attempt, failure: result.reason === "invalid" ? "not_found" : result.reason };
    classId = result.classId;
  } catch (error) {
    logFailure("delete", error);
    return { attempt, failure: "unavailable" };
  }
  refresh();
  redirect(`${gradebookHref(classId)}?xong=xoa-bai`);
}
