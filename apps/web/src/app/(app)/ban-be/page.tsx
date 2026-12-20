/**
 * [VI] Trang "Bạn bè" của GV/HV (4N, G3-14): lời mời đang chờ (đồng ý / từ chối), bạn bè (nhắn tin, hủy kết bạn, chặn),
 *      người cùng lớp (kết bạn, hủy lời mời, lý do không kết bạn được), lời mời đã gửi, người đã chặn (bỏ chặn). Tên
 *      đã che liên lạc. Admin không có trang này (họ nhắn qua hộp thư Trung tâm).
 * [EN] The teacher/student "Friends" page (4N, G3-14): pending requests (accept / decline), friends (message, unfriend,
 *      block), classmates (add, cancel, why adding is not possible), sent requests, blocked people (unblock). Names are
 *      contact-masked. Admins have no such page (they use the centre inbox).
 * @req 4N, 5, 10
 */
import {
  friendshipsRuntime,
  friendsOverview,
  FRIEND_BLOCKER_TEXT,
  type ClassmateView,
  type FriendBlocker,
  type FriendsOverview,
} from "@ttt/domain/friendships";
import { Badge, buttonClass, initialsOf, NoticeBox } from "@ttt/ui";
import { Check, MessageCircle, ShieldOff, UserPlus, UsersRound, X } from "lucide-react";
import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { ConfirmActionButton } from "@/components/chat/friend-controls";
import { openDirectAction } from "@/lib/chat-actions";
import { FRIENDS_DONE, friendFailureText } from "@/lib/chat-messages";
import {
  answerFriendRequestAction,
  cancelFriendRequestAction,
  relationAction,
  sendFriendRequestAction,
} from "@/lib/friend-actions";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Bạn bè" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const DAY = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/**
 * [VI] Trang Bạn bè. / [EN] The friends page.
 * @req 4N
 */
export default function FriendsPage(props: PageProps<"/ban-be">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-4xl space-y-3 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-40 rounded" />
          <div className="skeleton mt-6 h-24 rounded-card" />
          <div className="skeleton h-40 rounded-card" />
        </div>
      }
    >
      <FriendsScreen {...props} />
    </Suspense>
  );
}

async function FriendsScreen({ searchParams }: PageProps<"/ban-be">) {
  const session = await requireSession();
  const query = await searchParams;
  const view = await friendsOverview(friendshipsRuntime(), session);
  const done = FRIENDS_DONE[first(query.xong) ?? ""];
  const failure = friendFailureText(first(query.loi));

  return (
    <div className="rise mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="font-heading text-3xl leading-tight">Bạn bè</h1>
      <p className="mt-1 max-w-2xl text-muted">
        Chỉ kết bạn được với người đang học chung lớp. Thành bạn rồi mới nhắn tin riêng được; số
        điện thoại, link liên lạc trong tin vẫn được che theo quy định.
      </p>
      {done ? (
        <div className="mt-5">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}
      {failure ? (
        <div className="mt-5">
          <NoticeBox tone="danger" title={failure} live />
        </div>
      ) : null}
      {view ? (
        <FriendsBody view={view} />
      ) : (
        <div className="mt-6">
          <NoticeBox tone="info" title="Trang Bạn bè dành cho giáo viên và học viên.">
            Tài khoản quản trị trả lời GV/HV qua hộp thư Trung tâm ở trang Tin nhắn.
          </NoticeBox>
        </div>
      )}
    </div>
  );
}

/** [VI] Một khối có tiêu đề và số đếm. / [EN] A titled section with a count. */
function Block({
  title,
  count,
  children,
  empty,
}: {
  title: string;
  count: number;
  children: ReactNode;
  empty?: string;
}) {
  if (count === 0 && !empty) return null;
  return (
    <section className="mt-8" aria-label={title}>
      <h2 className="flex items-center gap-2 font-heading text-xl">
        {title}
        {count > 0 ? (
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-sm font-semibold text-muted">
            {count}
          </span>
        ) : null}
      </h2>
      {count === 0 ? (
        <p className="mt-3 rounded-card border border-dashed border-line bg-surface px-4 py-6 text-center text-sm text-muted">
          {empty}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {children}
        </ul>
      )}
    </section>
  );
}

/** [VI] Một dòng người. / [EN] One person row. */
function PersonRow({
  name,
  detail,
  actions,
  testId,
}: {
  name: string;
  detail: ReactNode;
  actions: ReactNode;
  testId: string;
}) {
  return (
    <li
      className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center"
      data-testid={testId}
      data-name={name}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-semibold text-brand"
        >
          {initialsOf(name)}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{name}</p>
          <p className="truncate text-sm text-muted">{detail}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>
    </li>
  );
}

const KIND_TEXT = { TEACHER: "Giáo viên", STUDENT: "Học viên" } as const;

function FriendsBody({ view }: { view: FriendsOverview }) {
  return (
    <>
      <Block title="Lời mời kết bạn" count={view.incoming.length}>
        {view.incoming.map((request) => (
          <PersonRow
            key={request.id}
            testId="friend-incoming"
            name={request.name}
            detail={`Gửi ngày ${DAY.format(request.createdAt)}`}
            actions={<AnswerButtons requestId={request.id} name={request.name} />}
          />
        ))}
      </Block>

      <Block
        title="Bạn bè"
        count={view.friends.length}
        empty="Bạn chưa có bạn bè nào. Kết bạn với người cùng lớp ở bên dưới."
      >
        {view.friends.map((friend) => (
          <PersonRow
            key={friend.friendshipId}
            testId="friend-row"
            name={friend.name}
            detail={
              <>
                {friend.kind ? `${KIND_TEXT[friend.kind]} · ` : ""}Bạn từ {DAY.format(friend.since)}
              </>
            }
            actions={
              <>
                {friend.canChat ? (
                  <form action={openDirectAction}>
                    <input type="hidden" name="userId" value={friend.userId} />
                    <button
                      type="submit"
                      className={buttonClass({ variant: "primary", size: "sm" })}
                      aria-label={`Nhắn tin với ${friend.name}`}
                    >
                      <MessageCircle className="size-4" aria-hidden />
                      Nhắn tin
                    </button>
                  </form>
                ) : (
                  <span className="text-sm text-muted">Không nhắn riêng được</span>
                )}
                <ConfirmActionButton
                  action={relationAction}
                  fields={{ userId: friend.userId, relation: "unfriend" }}
                  label="Hủy kết bạn"
                  icon="unfriend"
                  title={`Hủy kết bạn với ${friend.name}?`}
                  consequence="Hai bạn không nhắn riêng được nữa; tin cũ chỉ còn để đọc. Muốn nhắn lại phải kết bạn lại khi còn chung lớp."
                  confirmLabel="Hủy kết bạn"
                />
                <ConfirmActionButton
                  action={relationAction}
                  fields={{ userId: friend.userId, relation: "block" }}
                  label="Chặn"
                  icon="block"
                  title={`Chặn ${friend.name}?`}
                  consequence="Hai bạn hết là bạn bè, người này không nhắn riêng và không gửi lời mời cho bạn được nữa. Bạn bỏ chặn được bất cứ lúc nào."
                  confirmLabel="Chặn"
                />
              </>
            }
          />
        ))}
      </Block>

      <Block
        title="Người cùng lớp"
        count={view.classmates.length}
        empty="Bạn chưa học chung lớp nào với ai, hoặc mọi người đã là bạn của bạn."
      >
        {view.classmates.map((person) => (
          <PersonRow
            key={person.userId}
            testId="classmate-row"
            name={person.name}
            detail={`${KIND_TEXT[person.kind]} · ${person.classNames.join(", ")}`}
            actions={<ClassmateActions person={person} />}
          />
        ))}
      </Block>

      <Block title="Lời mời đã gửi" count={view.outgoing.length}>
        {view.outgoing.map((request) => (
          <PersonRow
            key={request.id}
            testId="friend-outgoing"
            name={request.name}
            detail={`Gửi ngày ${DAY.format(request.createdAt)} · đang chờ trả lời`}
            actions={<CancelButton requestId={request.id} />}
          />
        ))}
      </Block>

      <Block title="Đã chặn" count={view.blocked.length}>
        {view.blocked.map((person) => (
          <PersonRow
            key={person.userId}
            testId="friend-blocked"
            name={person.name}
            detail={`Chặn từ ${DAY.format(person.since)}`}
            actions={
              <form action={relationAction}>
                <input type="hidden" name="userId" value={person.userId} />
                <input type="hidden" name="relation" value="unblock" />
                <button type="submit" className={buttonClass({ variant: "secondary", size: "sm" })}>
                  <ShieldOff className="size-4" aria-hidden />
                  Bỏ chặn
                </button>
              </form>
            }
          />
        ))}
      </Block>

      <p className="mt-8 flex items-start gap-2 text-sm text-muted">
        <UsersRound className="mt-0.5 size-4 shrink-0" aria-hidden />
        Học viên dưới {view.ageThreshold} tuổi không kết bạn và không nhắn riêng với giáo viên; hãy
        dùng nhóm chat lớp hoặc hộp thư Trung tâm.
      </p>
    </>
  );
}

/** [VI] Nút đồng ý / từ chối một lời mời. / [EN] Accept / decline buttons. */
function AnswerButtons({ requestId, name }: { requestId: string; name: string }) {
  return (
    <form action={answerFriendRequestAction} className="flex gap-2">
      <input type="hidden" name="requestId" value={requestId} />
      <button
        type="submit"
        name="answer"
        value="accept"
        aria-label={`Đồng ý kết bạn với ${name}`}
        className={buttonClass({ variant: "primary", size: "sm" })}
      >
        <Check className="size-4" aria-hidden />
        Đồng ý
      </button>
      <button
        type="submit"
        name="answer"
        value="decline"
        aria-label={`Từ chối lời mời của ${name}`}
        className={buttonClass({ variant: "secondary", size: "sm" })}
      >
        <X className="size-4" aria-hidden />
        Từ chối
      </button>
    </form>
  );
}

/** [VI] Nút hủy lời mình đã gửi. / [EN] Cancel one's own request. */
function CancelButton({ requestId }: { requestId: string }) {
  return (
    <form action={cancelFriendRequestAction}>
      <input type="hidden" name="requestId" value={requestId} />
      <button type="submit" className={buttonClass({ variant: "ghost", size: "sm" })}>
        <X className="size-4" aria-hidden />
        Hủy lời mời
      </button>
    </form>
  );
}

/** [VI] Thao tác với một người cùng lớp theo trạng thái. / [EN] Actions for a classmate by state. */
function ClassmateActions({ person }: { person: ClassmateView }) {
  if (person.state === "none") {
    return (
      <form action={sendFriendRequestAction}>
        <input type="hidden" name="userId" value={person.userId} />
        <button
          type="submit"
          aria-label={`Kết bạn với ${person.name}`}
          className={buttonClass({ variant: "secondary", size: "sm" })}
        >
          <UserPlus className="size-4" aria-hidden />
          Kết bạn
        </button>
      </form>
    );
  }
  if (person.state === "friend") return <Badge tone="success">Đã là bạn</Badge>;
  if (person.state === "incoming" && person.requestId) {
    return <AnswerButtons requestId={person.requestId} name={person.name} />;
  }
  if (person.state === "outgoing" && person.requestId) {
    return (
      <>
        <Badge tone="info">Đã gửi lời mời</Badge>
        <CancelButton requestId={person.requestId} />
      </>
    );
  }
  if (person.state === "blocked") return <Badge tone="neutral">Đã chặn</Badge>;
  const reason = FRIEND_BLOCKER_TEXT[person.state as FriendBlocker] as string | undefined;
  return (
    <span className="max-w-xs text-sm text-muted sm:text-right">
      {reason ?? "Không kết bạn được."}
    </span>
  );
}
