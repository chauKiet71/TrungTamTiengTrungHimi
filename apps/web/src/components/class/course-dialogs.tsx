/**
 * [VI] Hộp thêm/sửa khóa học và nút ngừng dùng/dùng lại (3D, G2-03). Mã khóa tự viết hoa, bỏ dấu khi lưu. Khóa đã có
 *      lớp không xóa được, chỉ ngừng dùng: lớp cũ giữ nguyên, lớp mới không chọn được khóa đó.
 * [EN] Create/edit course dialog and the archive/restore button (3D, G2-03). Codes are upper-cased and accent-free when
 *      saved. Courses with classes are never deleted, only archived: old classes stay, new classes cannot pick it.
 * @req 3D, 10
 */
"use client";
import {
  COURSE_LEVELS,
  COURSE_LIMITS,
  PRICE_UNITS,
  type PriceUnitId,
} from "@ttt/domain/courses/client";
import { Button, cx, describedBy, Dialog, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { Archive, ArchiveRestore, Pencil, Plus, Save } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { archiveCourseAction, saveCourseAction, type ClassFormState } from "@/lib/class-actions";
import { classFieldError, COURSE_LEVEL, noticeForClassFailure } from "@/lib/class-messages";
import { PRICE_UNIT_LABEL, PRICE_UNIT_SUFFIX } from "@/lib/tuition-settings-messages";

/** [VI] Một khóa học để sửa. / [EN] A course to edit. */
export interface EditableCourse {
  id: string;
  code: string;
  name: string;
  level: string | null;
  sessionCount: number;
  sessionMinutes: number;
  tuitionVnd: number | null;
  priceUnit: PriceUnitId;
  description: string | null;
}

const VND = new Intl.NumberFormat("vi-VN");

/**
 * [VI] Nút mở hộp thêm/sửa khóa học. Không có `course` là thêm mới. `startOpen` mở sẵn (đi từ "Tạo lớp" khi chưa có
 *      khóa nào).
 * [EN] Button opening the create/edit course dialog. Without `course` it creates. `startOpen` opens it at once (coming
 *      from "Create class" with no course yet).
 * @req 3D
 */
export function CourseDialogButton({
  course,
  startOpen = false,
  canPrice = false,
}: {
  course?: EditableCourse;
  startOpen?: boolean;
  /** [VI] Chỉ Chủ TT nhập giá (G2-12). / [EN] Only owners enter prices (G2-12). */
  canPrice?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  return (
    <>
      {course ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          icon={Pencil}
          onClick={() => setOpen(true)}
          aria-label={`Sửa khóa ${course.code}`}
        >
          <span className="hidden sm:inline">Sửa</span>
        </Button>
      ) : (
        <Button type="button" icon={Plus} onClick={() => setOpen(true)}>
          Thêm khóa học
        </Button>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={course ? `Sửa khóa ${course.code}` : "Thêm khóa học"}
        description="Khóa học là khung chung: số buổi, thời lượng, học phí gợi ý. Lớp tạo theo khóa."
        wide
      >
        {open ? (
          <CourseForm course={course} canPrice={canPrice} onCancel={() => setOpen(false)} />
        ) : null}
      </Dialog>
    </>
  );
}

/** [VI] Form khóa học. / [EN] The course form. */
function CourseForm({
  course,
  canPrice,
  onCancel,
}: {
  course?: EditableCourse;
  canPrice: boolean;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<ClassFormState, FormData>(saveCourseAction, {
    attempt: 0,
  });
  const [values, setValues] = useState({
    code: course?.code ?? "",
    name: course?.name ?? "",
    level: course?.level ?? "",
    sessionCount: course ? String(course.sessionCount) : "",
    sessionMinutes: course ? String(course.sessionMinutes) : "90",
    tuition: course?.tuitionVnd != null ? VND.format(course.tuitionVnd) : "",
    priceUnit: course?.priceUnit ?? "COURSE",
    description: course?.description ?? "",
  });
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  // [VI] Gửi không để React tự xóa form (ô chọn giữ giá trị khi lưu lỗi). / [EN] Submit without React resetting the form.
  const onSubmit = useKeptSubmit(formAction);
  const errors = state.failure?.reason === "invalid" ? state.failure.errors : {};
  const notice = state.failure ? noticeForClassFailure(state.failure) : undefined;
  const errorOf = (key: string) => (errors[key] ? classFieldError(key, errors[key]) : undefined);

  useEffect(() => {
    if (state.attempt === 0) return;
    const bad = formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']");
    bad?.focus();
  }, [state.attempt]);

  type Key = keyof typeof values;
  const bind = (name: Key, hint = false) => ({
    id: `${id}-${name}`,
    name,
    value: values[name],
    onChange: (event: { target: { value: string } }) =>
      setValues((current) => ({ ...current, [name]: event.target.value })),
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": describedBy(`${id}-${name}`, { hint, error: errors[name] }),
  });

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-5" noValidate>
      {course ? <input type="hidden" name="courseId" value={course.id} /> : null}
      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      <div className="grid gap-5 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <Field
          id={`${id}-code`}
          label="Mã khóa"
          hint="Viết hoa, không dấu."
          error={errorOf("code")}
        >
          <input
            {...bind("code", true)}
            maxLength={COURSE_LIMITS.code}
            autoComplete="off"
            placeholder="HSK3"
            className={cx(FIELD_CLASS, "font-mono uppercase")}
          />
        </Field>
        <Field id={`${id}-name`} label="Tên khóa học" error={errorOf("name")}>
          <input
            {...bind("name")}
            maxLength={COURSE_LIMITS.name}
            autoComplete="off"
            placeholder="HSK 3 – 30 buổi"
            className={FIELD_CLASS}
          />
        </Field>
      </div>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field id={`${id}-level`} label="Trình độ" optional error={errorOf("level")}>
          <select {...bind("level")} className={FIELD_CLASS}>
            <option value="">Không ghi</option>
            {COURSE_LEVELS.map((level) => (
              <option key={level} value={level}>
                {COURSE_LEVEL[level] ?? level}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-sessionCount`} label="Số buổi" error={errorOf("sessionCount")}>
          <input
            {...bind("sessionCount")}
            type="number"
            inputMode="numeric"
            min={COURSE_LIMITS.sessionCount.min}
            max={COURSE_LIMITS.sessionCount.max}
            className={FIELD_CLASS}
          />
        </Field>
        <Field id={`${id}-sessionMinutes`} label="Phút mỗi buổi" error={errorOf("sessionMinutes")}>
          <input
            {...bind("sessionMinutes")}
            type="number"
            inputMode="numeric"
            min={COURSE_LIMITS.sessionMinutes.min}
            max={COURSE_LIMITS.sessionMinutes.max}
            step={5}
            className={FIELD_CLASS}
          />
        </Field>
      </div>
      {canPrice ? (
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <Field
            id={`${id}-tuition`}
            label="Học phí gợi ý (đồng)"
            optional
            hint="Điền sẵn khi tạo lớp; mỗi lớp vẫn đặt học phí riêng."
            error={errorOf("tuition")}
          >
            <input
              {...bind("tuition", true)}
              inputMode="numeric"
              autoComplete="off"
              placeholder="4.500.000"
              onBlur={(event) => {
                const digits = event.target.value.replace(/\D/g, "");
                if (digits)
                  setValues((current) => ({ ...current, tuition: VND.format(Number(digits)) }));
              }}
              className={FIELD_CLASS}
            />
          </Field>
          <Field id={`${id}-priceUnit`} label="Tính theo">
            <select {...bind("priceUnit")} className={FIELD_CLASS}>
              {PRICE_UNITS.map((value) => (
                <option key={value} value={value}>
                  {PRICE_UNIT_LABEL[value]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      ) : (
        <p className="rounded-ctl bg-surface-2 px-3 py-2.5 text-sm text-muted">
          {course?.tuitionVnd != null
            ? `Học phí gợi ý: ${VND.format(course.tuitionVnd)}đ ${PRICE_UNIT_SUFFIX[course.priceUnit]}. `
            : "Chưa có học phí gợi ý. "}
          Chủ trung tâm đặt giá ở trang <strong>Cài đặt học phí</strong>.
        </p>
      )}
      <Field id={`${id}-description`} label="Mô tả" optional error={errorOf("description")}>
        <textarea
          {...bind("description")}
          rows={3}
          maxLength={COURSE_LIMITS.description}
          className={cx(FIELD_CLASS, "min-h-24 py-2.5")}
        />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Quay lại
        </Button>
        <Button type="submit" icon={course ? Save : Plus} loading={pending}>
          {course ? "Lưu khóa học" : "Thêm khóa học"}
        </Button>
      </div>
    </form>
  );
}

/**
 * [VI] Nút ngừng dùng/dùng lại một khóa, có hộp xác nhận. / [EN] Archive/restore button with a confirmation.
 * @req 3D
 */
export function ArchiveCourseButton({
  courseId,
  code,
  archived,
  openClasses,
}: {
  courseId: string;
  code: string;
  archived: boolean;
  openClasses: number;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ClassFormState, FormData>(
    archiveCourseAction,
    { attempt: 0 },
  );
  const notice = state.failure ? noticeForClassFailure(state.failure) : undefined;
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        icon={archived ? ArchiveRestore : Archive}
        onClick={() => setOpen(true)}
        aria-label={archived ? `Dùng lại khóa ${code}` : `Ngừng dùng khóa ${code}`}
      >
        <span className="hidden sm:inline">{archived ? "Dùng lại" : "Ngừng dùng"}</span>
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={archived ? `Dùng lại khóa ${code}` : `Ngừng dùng khóa ${code}`}
      >
        <form action={formAction} className="space-y-5">
          <input type="hidden" name="courseId" value={courseId} />
          <input type="hidden" name="archived" value={archived ? "0" : "1"} />
          {notice ? (
            <NoticeBox tone={notice.tone} title={notice.title} live>
              {notice.body}
            </NoticeBox>
          ) : null}
          <p className="text-[15px]">
            {archived
              ? "Khóa học hiện lại trong ô chọn khi tạo lớp mới."
              : openClasses > 0
                ? `Khóa đang có ${String(openClasses)} lớp chưa kết thúc. Các lớp này vẫn học bình thường; chỉ lớp mới không chọn được khóa này.`
                : "Lớp mới không chọn được khóa này nữa. Các lớp cũ giữ nguyên."}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Quay lại
            </Button>
            <Button type="submit" variant={archived ? "primary" : "danger"} loading={pending}>
              {archived ? "Dùng lại" : "Ngừng dùng"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
