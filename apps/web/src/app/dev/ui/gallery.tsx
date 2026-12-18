/**
 * [VI] Phần tương tác của `/dev/ui`: mỗi nhóm thành phần một khối, dữ liệu mẫu tiếng Việt có cả chữ Hán (để soát font
 *      Noto Sans SC), công tắc trạng thái chung áp cho mọi thành phần có trạng thái, nút đổi sáng/tối.
 * [EN] Interactive part of `/dev/ui`: one block per component group, Vietnamese sample data with Chinese characters
 *      (to check the Noto Sans SC font), a shared state switch applied to every stateful component, a light/dark button.
 * @req 10
 * @see implementation-plan 2A.3
 */
"use client";
import {
  addDays,
  Avatar,
  Badge,
  Button,
  ChatFrame,
  CommandPalette,
  ConfirmDialog,
  DataTable,
  Dialog,
  EmptyState,
  ErrorState,
  FIELD_CLASS,
  Field,
  MonthCalendar,
  NoticeBox,
  Pagination,
  Progress,
  Section,
  Segmented,
  SkeletonRows,
  Stat,
  STATUS_BADGES,
  StatusBadge,
  StepForm,
  TaskCard,
  ToastProvider,
  useToast,
  WeekCalendar,
  type CalendarEvent,
  type ChatMessage,
  type Column,
  type CommandItem,
  type StatusKey,
  type ViewState,
} from "@ttt/ui";
import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Plus,
  Search,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { ThemeToggle } from "@/components/shell/theme-toggle";

interface StudentRow {
  id: string;
  name: string;
  chinese: string;
  level: string;
  attendance: number;
  status: StatusKey;
}

const STUDENTS: readonly StudentRow[] = [
  {
    id: "s1",
    name: "Nguyễn Minh Anh",
    chinese: "阮明英",
    level: "HSK 3",
    attendance: 96,
    status: "paid",
  },
  {
    id: "s2",
    name: "Trần Thu Hà",
    chinese: "陈秋河",
    level: "HSK 2",
    attendance: 88,
    status: "unpaid",
  },
  {
    id: "s3",
    name: "Lê Quốc Bảo",
    chinese: "黎国宝",
    level: "HSK 4",
    attendance: 72,
    status: "overdue",
  },
  {
    id: "s4",
    name: "Phạm Gia Hân",
    chinese: "范嘉欣",
    level: "HSK 1",
    attendance: 100,
    status: "paid",
  },
  {
    id: "s5",
    name: "Đỗ Hoàng Long",
    chinese: "杜黄龙",
    level: "HSK 3",
    attendance: 91,
    status: "pendingConsent",
  },
  {
    id: "s6",
    name: "Vũ Ngọc Mai",
    chinese: "武玉梅",
    level: "HSK 2",
    attendance: 84,
    status: "paid",
  },
  {
    id: "s7",
    name: "Bùi Đức Thắng",
    chinese: "裴德胜",
    level: "HSK 5",
    attendance: 65,
    status: "locked",
  },
];

const COLUMNS: readonly Column<StudentRow>[] = [
  {
    key: "name",
    header: "Học viên",
    cell: (row) => (
      <span className="flex items-center gap-3">
        <Avatar name={row.name} size="sm" />
        <span>
          <span className="block font-semibold">{row.name}</span>
          <span className="block text-sm text-muted" lang="zh">
            {row.chinese}
          </span>
        </span>
      </span>
    ),
    sortValue: (row) => row.name,
    mobile: "title",
  },
  {
    key: "level",
    header: "Trình độ",
    cell: (row) => row.level,
    sortValue: (row) => row.level,
    mobile: "subtitle",
  },
  {
    key: "attendance",
    header: "Chuyên cần",
    cell: (row) => `${String(row.attendance)}%`,
    sortValue: (row) => row.attendance,
    align: "end",
    mobile: "meta",
  },
  {
    key: "status",
    header: "Học phí",
    cell: (row) => <StatusBadge status={row.status} />,
    sortValue: (row) => STATUS_BADGES[row.status].label,
    mobile: "badge",
  },
];

const STATE_OPTIONS = [
  { value: "ready", label: "Sẵn sàng" },
  { value: "loading", label: "Đang tải" },
  { value: "empty", label: "Trống" },
  { value: "error", label: "Lỗi" },
] as const;

const COMMANDS: readonly CommandItem[] = [
  { id: "home", label: "Trang chủ", group: "Đi tới", href: "#", keywords: "trang chu" },
  { id: "classes", label: "Lớp & lịch", group: "Đi tới", icon: CalendarDays, href: "#" },
  {
    id: "fees",
    label: "Học phí",
    group: "Đi tới",
    icon: Wallet,
    href: "#",
    keywords: "hoc phi tien",
  },
  { id: "new", label: "Tạo học viên", group: "Thao tác", icon: Plus, href: "#" },
];

/**
 * [VI] Một khối trong thư viện, có tiêu đề và mô tả. / [EN] One gallery block with a title and description.
 */
function Block({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="scroll-mt-24 border-t border-line pt-8">
      <h2 id={id} className="font-heading text-2xl">
        {title}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-muted">{note}</p>
      <div className="mt-5">{children}</div>
    </section>
  );
}

/**
 * [VI] Thư viện giao diện (bọc trong ToastProvider). / [EN] The UI gallery (wrapped in a ToastProvider).
 * @req 10
 */
export function Gallery({ today }: { today: string }) {
  return (
    <ToastProvider>
      <GalleryBody today={today} />
    </ToastProvider>
  );
}

/**
 * [VI] Nội dung thư viện. / [EN] Gallery content.
 */
function GalleryBody({ today }: { today: string }) {
  const [state, setState] = useState<ViewState>("ready");
  const toast = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [page, setPage] = useState(3);
  const [segment, setSegment] = useState<"week" | "month">("week");
  const [weekOf, setWeekOf] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selectedDay, setSelectedDay] = useState(today);
  const [name, setName] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: "m1",
      authorId: "t1",
      authorName: "Cô Lan",
      body: "Chào cả lớp, tối nay mình học bài 12: 我们一起去吃饭吧。",
      sentAt: `${addDays(today, -1)}T19:05:00+07:00`,
    },
    {
      id: "m2",
      authorId: "me",
      authorName: "Minh Anh",
      body: "Dạ em đã chuẩn bị bài rồi ạ.",
      sentAt: `${addDays(today, -1)}T19:07:00+07:00`,
    },
    {
      id: "m3",
      authorId: "t1",
      authorName: "Cô Lan",
      body: "Số điện thoại của bạn đã được ẩn",
      masked: true,
      sentAt: `${today}T08:15:00+07:00`,
    },
    {
      id: "m4",
      authorId: "me",
      authorName: "Minh Anh",
      body: "Em gửi lại bài tập nhé cô.",
      status: "failed",
      sentAt: `${today}T08:20:00+07:00`,
    },
  ]);

  const events: CalendarEvent[] = [
    {
      id: "e1",
      date: today,
      start: "18:00",
      end: "19:30",
      title: "HSK 3 · Lớp tối",
      detail: "Phòng 201 · Cô Lan",
    },
    {
      id: "e2",
      date: addDays(today, 1),
      start: "08:00",
      end: "09:30",
      title: "HSK 1 · Lớp sáng",
      tone: "info",
    },
    {
      id: "e3",
      date: addDays(today, 2),
      start: "19:00",
      end: "20:30",
      title: "Giao tiếp 口语",
      tone: "success",
    },
    { id: "e4", date: addDays(today, 2), start: "14:00", title: "Thi thử HSK 4", tone: "warning" },
    { id: "e5", date: addDays(today, 9), start: "18:00", title: "Họp phụ huynh", tone: "danger" },
  ];

  const nameError =
    name.length > 0 && name.trim().length < 2 ? "Họ tên cần ít nhất 2 ký tự." : undefined;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-(--z-sticky) border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 flex-1 basis-64 items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-wide text-warning uppercase">
                Chỉ môi trường dev
              </p>
              <h1 className="font-heading text-xl">Thư viện giao diện</h1>
            </div>
            <ThemeToggle />
          </div>
          <Segmented<ViewState>
            label="Trạng thái dữ liệu"
            value={state}
            options={STATE_OPTIONS}
            onChange={setState}
          />
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        <Block
          id="buttons"
          title="Nút, huy hiệu, avatar"
          note="Mọi nút cao tối thiểu 44px; nút đang xử lý tự khóa."
        >
          <div className="flex flex-wrap gap-3">
            <Button variant="primary">Lưu</Button>
            <Button variant="secondary">Hủy</Button>
            <Button variant="ghost">Bỏ qua</Button>
            <Button variant="danger" icon={Trash2}>
              Xóa
            </Button>
            <Button variant="danger-soft">Khóa tài khoản</Button>
            <Button loading>Đang lưu</Button>
            <Button disabled>Không bấm được</Button>
            <Button size="sm">Nhỏ</Button>
            <Button size="lg">To</Button>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {(Object.keys(STATUS_BADGES) as StatusKey[]).map((key) => (
              <StatusBadge key={key} status={key} />
            ))}
            <Badge tone="brand">HSK 3</Badge>
            <Badge tone="info">Mới</Badge>
          </div>
          <div className="mt-5 flex items-center gap-3">
            {STUDENTS.slice(0, 4).map((s) => (
              <Avatar key={s.id} name={s.name} />
            ))}
            <Avatar name="Phạm Gia Hân" size="lg" />
          </div>
        </Block>

        <Block
          id="feedback"
          title="Thông báo, hộp thoại, toast"
          note="Thông báo nói rõ chuyện gì xảy ra và làm gì tiếp."
        >
          <div className="grid gap-3 md:grid-cols-2">
            <NoticeBox tone="info" title="Lớp HSK 3 đổi phòng">
              Từ thứ Hai tuần sau, lớp học ở phòng 305.
            </NoticeBox>
            <NoticeBox tone="success" title="Đã lưu điểm danh">
              32/34 học viên có mặt.
            </NoticeBox>
            <NoticeBox
              tone="warning"
              title="Còn 2 mã dự phòng"
              action={<Button size="sm">Tạo mã mới</Button>}
            >
              Tạo bộ mới trước khi dùng hết.
            </NoticeBox>
            <NoticeBox tone="danger" title="Không gửi được tin nhắn">
              Kiểm tra mạng rồi bấm Thử lại.
            </NoticeBox>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                toast({ title: "Đã lưu", body: "Thông tin học viên đã được cập nhật." });
              }}
            >
              Toast thành công
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                toast({
                  title: "Đã xóa buổi học",
                  tone: "info",
                  action: {
                    label: "Hoàn tác",
                    onClick: () => {
                      toast({ title: "Đã khôi phục buổi học" });
                    },
                  },
                });
              }}
            >
              Toast có Hoàn tác
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                toast({
                  title: "Không lưu được",
                  body: "Máy chủ đang bận, thử lại sau.",
                  tone: "danger",
                });
              }}
            >
              Toast lỗi
            </Button>
            <Button
              onClick={() => {
                setDialogOpen(true);
              }}
            >
              Mở hộp thoại
            </Button>
            <Button
              variant="danger-soft"
              onClick={() => {
                setConfirmOpen(true);
              }}
            >
              Hỏi xác nhận
            </Button>
            <Button
              variant="ghost"
              icon={Search}
              onClick={() => {
                setPaletteOpen(true);
              }}
            >
              Tìm nhanh
            </Button>
          </div>
        </Block>

        <Block
          id="states"
          title="Trống, lỗi, đang tải"
          note="Ba trạng thái mọi màn hình dữ liệu phải có."
        >
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-card border border-line bg-surface p-4">
              <EmptyState
                title="Chưa có học viên"
                hint="Thêm học viên đầu tiên để bắt đầu xếp lớp."
                illustration="people"
                action={<Button icon={Plus}>Thêm học viên</Button>}
              />
            </div>
            <div className="rounded-card border border-line bg-surface p-4">
              <ErrorState action={<Button variant="secondary">Thử lại</Button>} />
            </div>
            <div className="rounded-card border border-line bg-surface p-4">
              <SkeletonRows rows={4} />
            </div>
          </div>
        </Block>

        <Block
          id="cards"
          title="Thẻ số liệu, tiến độ, việc cần làm"
          note="Theo công tắc trạng thái ở thanh trên."
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat
              label="Học viên đang học"
              value="128"
              note="+6 tháng này"
              icon={Users}
              state={state}
            />
            <Stat
              label="Học phí chưa thu"
              value="12,4 tr"
              note="9 học viên"
              tone="warning"
              icon={Wallet}
              state={state}
            />
            <Stat
              label="Chuyên cần tuần"
              value="93%"
              tone="success"
              icon={ClipboardCheck}
              state={state}
            />
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div className="space-y-4 rounded-card border border-line bg-surface p-5">
              <Progress value={72} label="Tiến độ giáo trình HSK 3" />
              <Progress value={45} label="Học phí đã thu" tone="warning" />
              <Progress value={100} label="Điểm danh tuần này" tone="success" />
            </div>
            <div className="space-y-3">
              <TaskCard
                icon={ClipboardCheck}
                title="Điểm danh lớp HSK 3 · Lớp tối"
                meta="18:00 – 19:30 · Phòng 201"
                due="Hôm nay"
                urgent
                actions={<Button size="sm">Điểm danh</Button>}
              />
              <TaskCard
                icon={BookOpen}
                tone="info"
                title="Chấm bài tập 第十二课"
                meta="14 bài chưa chấm"
                due="Thứ Sáu"
              />
            </div>
          </div>
          <Section
            className="mt-5"
            title="Lớp hôm nay"
            icon={CalendarDays}
            count={2}
            state={state}
            empty={{ title: "Hôm nay không có lớp", illustration: "calendar" }}
            action={
              <Button size="sm" variant="ghost">
                Xem lịch
              </Button>
            }
          >
            <ul className="divide-y divide-line">
              <li className="py-3">HSK 3 · Lớp tối — 18:00</li>
              <li className="py-3">Giao tiếp 口语 — 19:00</li>
            </ul>
          </Section>
        </Block>

        <Block
          id="forms"
          title="Biểu mẫu và form nhiều bước"
          note="Nhãn luôn hiện, lỗi nằm ngay dưới ô và được đọc to."
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-card border border-line bg-surface p-5">
              <Field
                id="demo-name"
                label="Họ và tên"
                hint="Viết có dấu, ví dụ Nguyễn Minh Anh."
                error={nameError}
              >
                <input
                  id="demo-name"
                  className={FIELD_CLASS}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                  }}
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={nameError ? "demo-name-hint demo-name-error" : "demo-name-hint"}
                />
              </Field>
              <Field id="demo-note" label="Ghi chú" optional>
                <textarea id="demo-note" className={FIELD_CLASS} rows={3} />
              </Field>
              <Segmented<"week" | "month">
                label="Kiểu lịch"
                value={segment}
                options={[
                  { value: "week", label: "Tuần", icon: CalendarDays },
                  { value: "month", label: "Tháng" },
                ]}
                onChange={setSegment}
              />
            </div>
            <div className="rounded-card border border-line bg-surface p-5">
              <StepForm
                finishLabel="Tạo lớp"
                onFinish={() => {
                  toast({ title: "Đã tạo lớp (mẫu)" });
                }}
                steps={[
                  {
                    id: "info",
                    title: "Thông tin lớp",
                    content: <p className="text-muted">Tên lớp, trình độ, giáo viên.</p>,
                  },
                  {
                    id: "schedule",
                    title: "Lịch học",
                    content: <p className="text-muted">Ngày trong tuần, giờ học.</p>,
                  },
                  {
                    id: "confirm",
                    title: "Xác nhận",
                    content: <p className="text-muted">Kiểm tra lại rồi tạo lớp.</p>,
                  },
                ]}
              />
            </div>
          </div>
        </Block>

        <Block
          id="table"
          title="Bảng dữ liệu"
          note="Màn hình rộng là bảng; điện thoại là thẻ. Bấm tiêu đề cột để sắp xếp."
        >
          <DataTable<StudentRow>
            label="Học viên mẫu"
            columns={COLUMNS}
            rows={state === "empty" ? [] : STUDENTS}
            rowKey={(row) => row.id}
            rowLabel={(row) => row.name}
            state={state === "empty" ? "ready" : state}
            empty={{
              title: "Không có học viên nào",
              hint: "Thử bỏ bớt bộ lọc.",
              illustration: "search",
            }}
            pageSize={5}
            selectable
            bulkActions={(selected, clear) => (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  toast({ title: `Đã nhắc học phí ${String(selected.length)} học viên (mẫu)` });
                  clear();
                }}
              >
                Nhắc học phí
              </Button>
            )}
          />
          <div className="mt-5">
            <Pagination page={page} pageCount={12} onPageChange={setPage} label="Phân trang mẫu" />
          </div>
        </Block>

        <Block
          id="calendar"
          title="Lịch tuần và tháng"
          note="Điện thoại xem theo danh sách ngày; máy tính xem 7 cột."
        >
          {segment === "week" ? (
            <WeekCalendar
              weekOf={weekOf}
              today={today}
              events={state === "empty" ? [] : events}
              state={state === "empty" ? "ready" : state}
              empty={{ title: "Tuần này không có lớp", illustration: "calendar" }}
              onWeekChange={setWeekOf}
            />
          ) : (
            <MonthCalendar
              month={month}
              today={today}
              events={state === "empty" ? [] : events}
              state={state === "empty" ? "ready" : state}
              selected={selectedDay}
              onSelect={setSelectedDay}
              onMonthChange={setMonth}
            />
          )}
        </Block>

        <Block
          id="chat"
          title="Khung chat"
          note="Enter để gửi, Shift+Enter xuống dòng. Tin gửi lỗi có nút Thử lại."
        >
          <div className="h-[32rem]">
            <ChatFrame
              title="HSK 3 · Lớp tối"
              subtitle="34 thành viên"
              meId="me"
              messages={state === "empty" ? [] : messages}
              state={state === "empty" ? "ready" : state}
              empty={{
                title: "Chưa có tin nhắn",
                hint: "Gửi lời chào đến cả lớp.",
                illustration: "chat",
              }}
              onSend={(text) => {
                setMessages((list) => [
                  ...list,
                  {
                    id: `m${String(list.length + 1)}`,
                    authorId: "me",
                    authorName: "Minh Anh",
                    body: text,
                    sentAt: new Date().toISOString(),
                  },
                ]);
              }}
              onRetry={(id) => {
                setMessages((list) =>
                  list.map((m) => (m.id === id ? { ...m, status: "sent" } : m)),
                );
              }}
            />
          </div>
        </Block>
      </main>

      <Dialog
        open={dialogOpen}
        onClose={() => {
          setDialogOpen(false);
        }}
        title="Đổi phòng học"
        description="Học viên sẽ nhận thông báo ngay."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setDialogOpen(false);
              }}
            >
              Hủy
            </Button>
            <Button
              onClick={() => {
                setDialogOpen(false);
              }}
            >
              Lưu
            </Button>
          </>
        }
      >
        <Field id="demo-room" label="Phòng mới">
          <input id="demo-room" className={FIELD_CLASS} defaultValue="305" />
        </Field>
      </Dialog>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
        }}
        onConfirm={() => {
          setConfirmOpen(false);
          toast({ title: "Đã khóa tài khoản (mẫu)" });
        }}
        title="Khóa tài khoản Lê Quốc Bảo?"
        consequence="Học viên sẽ bị đăng xuất ngay và không đăng nhập được cho tới khi mở khóa."
        confirmLabel="Khóa tài khoản"
        danger
      />
      <CommandPalette
        open={paletteOpen}
        onClose={() => {
          setPaletteOpen(false);
        }}
        commands={COMMANDS}
        onSelect={(item) => {
          setPaletteOpen(false);
          toast({ title: `Đã chọn: ${item.label}`, tone: "info" });
        }}
      />
    </div>
  );
}
