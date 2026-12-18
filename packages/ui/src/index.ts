/**
 * [VI] Design system dùng chung: token hướng A "Mực & Son" (file `tokens.css`) và component theo mục 2A.3. Component
 *      có hook nằm trong file "use client" riêng; phần còn lại (kiểu dáng, nút, thẻ, huy hiệu…) dùng được cả ở Server
 *      Component. Xem mọi component với dữ liệu mẫu ở trang `/dev/ui` (chỉ bật khi chạy dev).
 * [EN] Shared design system: direction A "Ink & Vermilion" tokens (`tokens.css`) and the components of section 2A.3.
 *      Hook-based components live in their own "use client" files; the rest (styles, button, cards, badges…) also work
 *      in Server Components. See every component with sample data at `/dev/ui` (dev only).
 * @req 10
 * @see implementation-plan 2A.3
 */
export { Avatar, Badge, STATUS_BADGES, StatusBadge, type StatusKey } from "./badge";
export { BrandSeal, Button, type ButtonProps } from "./button";
export { WeekCalendar, MonthCalendar, type CalendarEvent } from "./calendar";
export { CHAT_MAX_LENGTH, ChatFrame, type ChatMessage } from "./chat";
export { CommandPalette, REMOTE_MIN_CHARS, type CommandItem } from "./command-palette";
export { DataTable, type Column, type DataTableProps } from "./data-table";
export { ConfirmDialog, Dialog } from "./dialog";
export {
  EmptyIllustration,
  EmptyState,
  ErrorState,
  NoticeBox,
  Skeleton,
  SkeletonRows,
  type Illustration,
  type NoticeTone,
} from "./feedback";
export { describedBy, Field } from "./field";
export {
  addDays,
  addMonths,
  longDay,
  monthLabel,
  shortDay,
  todayInVietnam,
  weekDays,
} from "./logic/calendar";
export { compareValues, paginate, sortRows, type SortDir, type SortState } from "./logic/table";
export { foldText, initialsOf, matchScore, rankByQuery } from "./logic/text";
export { Pagination } from "./pagination";
export { Segmented, type SegmentOption } from "./segmented";
export { Stepper, StepForm, type Step } from "./step-form";
export {
  buttonClass,
  cx,
  FIELD_CLASS,
  TONE_SOFT,
  TONE_TEXT,
  type ButtonSize,
  type ButtonVariant,
  type Tone,
} from "./styles";
export {
  Card,
  Progress,
  Section,
  Stat,
  StateView,
  type EmptyCopy,
  type ErrorCopy,
  type ViewState,
} from "./surface";
export { TaskCard } from "./task-card";
export { ToastProvider, useToast, type ToastInput } from "./toast";
