/**
 * [VI] Kết bạn (mục 4N, mục 5, G3-05):
 *      - GV và HV tìm người trong các lớp mình đang học/dạy (không có danh bạ toàn trung tâm), gửi lời mời, người kia
 *        đồng ý hoặc từ chối; người gửi hủy được lời mời. Đã có lời mời ngược chiều thì gửi lại = đồng ý luôn.
 *      - Hủy kết bạn: lịch sử chat 1-1 thành chỉ đọc, muốn chat lại phải kết bạn lại (và phải còn chung lớp).
 *      - Chặn: kết thúc quan hệ, hủy lời mời đang chờ hai chiều, không mời/nhắn được nữa; bỏ chặn không khôi phục quan hệ.
 *      - Chủ TT xem các quan hệ đang có và hủy bất kỳ quan hệ nào (ghi audit), đổi ngưỡng tuổi GV ↔ HV (ghi audit).
 *      - Lớp kết thúc không làm mất bạn; HV học bù ở lớp khác không mở thêm quyền kết bạn.
 *      Audit chỉ ghi mã, không ghi tên. friendships cùng tầng với notifications nên không tự gửi thông báo: app gửi sau
 *      khi lưu xong (kết quả trả về đủ mã người nhận).
 * [EN] Friendships (section 4N, section 5, G3-05):
 *      - Teachers and students find people in the classes they study/teach (no centre-wide directory), send a request,
 *        the other side accepts or declines; the sender may cancel. Requesting someone who already asked you accepts.
 *      - Unfriending makes the 1-1 history read-only; chatting again needs a new friendship (and a shared class).
 *      - Blocking ends the friendship, cancels pending requests both ways and stops requests/messages; unblocking does
 *        not restore the friendship.
 *      - The owner lists live friendships and revokes any (audited), and sets the teacher ↔ minor age threshold
 *        (audited).
 *      - Classes ending keep friends; a makeup in another class grants nothing.
 *      Audits hold ids only, never names. friendships shares a tier with notifications, so it sends no notification
 *      itself: the app does after the commit (results carry the recipient ids).
 * @req 4N, 5, 7
 */
import { recordAudit } from "@ttt/audit";
import { maskProfileText } from "@ttt/contact-guard";
import { can, type PolicyContext } from "@ttt/policy";
import { accountSummaries, toActor, userDisplayNames, type SessionView } from "../accounts";
import { classMemberRefs, liveClassesOfUser } from "../classes";
import { isUniqueViolation, type DbClient, type Transact, type TxClient } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import { birthDatesOfUsers, studentIdOfUser } from "../students";
import { teacherIdOfUser } from "../teachers";
import * as repo from "./repo";
import {
  FRIEND_LIMITS,
  isAgeRestricted,
  orderedPair,
  parseAgeThreshold,
  requestBlocker,
  type FriendBlocker,
  type PersonFacts,
  type PersonKind,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface FriendshipsDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ADMIN_PAGE_SIZE = 50;

const actorOf = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] ?? "STUDENT",
});

// ───────────── Dữ kiện / Facts ─────────────

/**
 * [VI] Ngưỡng tuổi hiện hành (chưa cài thì 16). / [EN] The current age threshold (16 when unset).
 * @req 4N
 */
export async function minorAgeThreshold(db: DbClient | TxClient): Promise<number> {
  return (await repo.findSettings(db))?.minorAgeThreshold ?? FRIEND_LIMITS.defaultAgeThreshold;
}

/** [VI] GV hay HV, kèm ngày sinh. Không phải cả hai thì null. / [EN] Teacher or student, with birth date. */
async function personFacts(db: DbClient | TxClient, userId: string): Promise<PersonFacts | null> {
  if (await teacherIdOfUser(db, userId)) return { kind: "TEACHER", dateOfBirth: null };
  if (!(await studentIdOfUser(db, userId))) return null;
  const births = await birthDatesOfUsers(db, [userId]);
  return { kind: "STUDENT", dateOfBirth: births.get(userId) ?? null };
}

/** [VI] Hai người đang chung một lớp còn chạy. / [EN] The two share a live class. */
async function shareLiveClass(db: DbClient | TxClient, a: string, b: string): Promise<boolean> {
  const classes = await liveClassesOfUser(db, a);
  if (classes.length === 0) return false;
  const members = await classMemberRefs(
    db,
    classes.map((row) => row.id),
  );
  return members.some((member) => member.userId === b);
}

/** [VI] Mọi dữ kiện của một cặp. / [EN] Every fact about a pair. */
export interface PairFacts {
  from: PersonFacts | null;
  to: PersonFacts | null;
  bothActive: boolean;
  sharesClass: boolean;
  ageRestricted: boolean;
  blocked: boolean;
  friendshipId: string | null;
}

async function pairFacts(
  db: DbClient | TxClient,
  fromUserId: string,
  toUserId: string,
  now: Date,
): Promise<PairFacts> {
  const from = await personFacts(db, fromUserId);
  const to = await personFacts(db, toUserId);
  const accounts = await accountSummaries(db, [fromUserId, toUserId]);
  const bothActive =
    accounts.get(fromUserId)?.status === "ACTIVE" && accounts.get(toUserId)?.status === "ACTIVE";
  const threshold = await minorAgeThreshold(db);
  const ageRestricted = from && to ? isAgeRestricted(from, to, threshold, vnToday(now)) : false;
  const pair = orderedPair(fromUserId, toUserId);
  const live = await repo.findLiveFriendship(db, pair.low, pair.high);
  return {
    from,
    to,
    bothActive,
    sharesClass: await shareLiveClass(db, fromUserId, toUserId),
    ageRestricted,
    blocked: await repo.blockExists(db, fromUserId, toUserId),
    friendshipId: live?.id ?? null,
  };
}

function blockerOf(fromUserId: string, toUserId: string, facts: PairFacts): FriendBlocker | null {
  return requestBlocker({
    fromUserId,
    toUserId,
    from: facts.from,
    to: facts.to,
    bothActive: facts.bothActive,
    sharesClass: facts.sharesClass,
    ageRestricted: facts.ageRestricted,
    blocked: facts.blocked,
    alreadyFriends: facts.friendshipId !== null,
  });
}

const policyContext = (facts: PairFacts): PolicyContext => ({
  sharesClass: facts.sharesClass,
  ageRestricted: facts.ageRestricted,
});

/** [VI] Trạng thái chat 1-1 giữa hai người, cho module chat. / [EN] 1-1 chat state between two people, for chat. */
export interface DirectPairState {
  /** [VI] Đang là bạn. / [EN] Currently friends. */
  friends: boolean;
  /** [VI] Từng là bạn (để còn đọc lịch sử). / [EN] Were friends once (history stays readable). */
  everFriends: boolean;
  blocked: boolean;
  ageRestricted: boolean;
}

/**
 * [VI] Cổng cho chat (G3-06): hai người có đang là bạn, từng là bạn, có chặn nhau, có bị giới hạn tuổi không. Không kiểm
 *      quyền của người gọi.
 * [EN] Port for chat (G3-06): whether two people are friends, ever were, block each other, or are age-restricted.
 *      Does not check the caller's permissions.
 * @req 4N, 4O, 5
 */
export async function directPairState(
  db: DbClient | TxClient,
  a: string,
  b: string,
  now: Date,
): Promise<DirectPairState> {
  const pair = orderedPair(a, b);
  const latest = await repo.findLatestFriendship(db, pair.low, pair.high);
  const personA = await personFacts(db, a);
  const personB = await personFacts(db, b);
  const threshold = await minorAgeThreshold(db);
  return {
    friends: latest !== null && latest.endedAt === null,
    everFriends: latest !== null,
    blocked: await repo.blockExists(db, a, b),
    ageRestricted:
      personA && personB ? isAgeRestricted(personA, personB, threshold, vnToday(now)) : false,
  };
}

/**
 * [VI] Bạn bè đang có của một người (mã tài khoản), cho chat. / [EN] A person's live friends (account ids), for chat.
 * @req 4N, 4O
 */
export async function friendIdsOf(db: DbClient | TxClient, userId: string): Promise<string[]> {
  const rows = await repo.liveFriendshipsOf(db, userId);
  return rows.map((row) => (row.userLowId === userId ? row.userHighId : row.userLowId));
}

// ───────────── Trang Bạn bè / Friends page ─────────────

/** [VI] Trạng thái của một người cùng lớp với mình. / [EN] A classmate's state relative to me. */
export type ClassmateState =
  "none" | "friend" | "incoming" | "outgoing" | "blocked" | FriendBlocker;

/** [VI] Một người cùng lớp. / [EN] One classmate. */
export interface ClassmateView {
  userId: string;
  name: string;
  kind: PersonKind;
  classNames: string[];
  state: ClassmateState;
  /** [VI] Lời mời đang chờ liên quan (để đồng ý/hủy). / [EN] The related pending request (to accept/cancel). */
  requestId: string | null;
}

/** [VI] Một người bạn. / [EN] One friend. */
export interface FriendView {
  friendshipId: string;
  userId: string;
  name: string;
  kind: PersonKind | null;
  since: Date;
  /** [VI] Nhắn riêng được (không bị giới hạn tuổi, tài khoản còn hoạt động). / [EN] 1-1 chat allowed. */
  canChat: boolean;
}

/** [VI] Một lời mời. / [EN] One request. */
export interface RequestView {
  id: string;
  userId: string;
  name: string;
  createdAt: Date;
}

/** [VI] Toàn bộ trang Bạn bè. / [EN] The whole friends page. */
export interface FriendsOverview {
  kind: PersonKind;
  friends: FriendView[];
  incoming: RequestView[];
  outgoing: RequestView[];
  blocked: { userId: string; name: string; since: Date }[];
  classmates: ClassmateView[];
  ageThreshold: number;
}

/**
 * [VI] Trang Bạn bè của GV/HV: bạn bè, lời mời đến/đi, người đã chặn, người cùng lớp kèm trạng thái. Admin và tài
 *      khoản không có hồ sơ GV/HV thì null.
 * [EN] A teacher's/student's friends page: friends, incoming/outgoing requests, blocked people, classmates with their
 *      state. Null for admins and accounts with no teacher/student profile.
 * @req 4N, 5
 */
export async function friendsOverview(
  deps: FriendshipsDeps,
  session: SessionView,
): Promise<FriendsOverview | null> {
  const me = session.user.id;
  const now = deps.now();
  const mine = await personFacts(deps.db, me);
  if (!mine) return null;
  const threshold = await minorAgeThreshold(deps.db);
  const today = vnToday(now);
  const [friendships, incoming, outgoing, myBlocks, blockers, classes] = await Promise.all([
    repo.liveFriendshipsOf(deps.db, me),
    repo.incomingPending(deps.db, me),
    repo.outgoingPending(deps.db, me),
    repo.blocksBy(deps.db, me),
    repo.blockersOf(deps.db, me),
    liveClassesOfUser(deps.db, me),
  ]);
  const members = (
    await classMemberRefs(
      deps.db,
      classes.map((row) => row.id),
    )
  ).filter((member) => member.userId !== me);
  const otherOf = (row: { userLowId: string; userHighId: string }) =>
    row.userLowId === me ? row.userHighId : row.userLowId;
  const friendIds = friendships.map(otherOf);
  const everyone = [
    ...friendIds,
    ...incoming.map((row) => row.fromUserId),
    ...outgoing.map((row) => row.toUserId),
    ...myBlocks.map((row) => row.blockedId),
    ...members.map((member) => member.userId),
  ];
  const [rawNames, accounts, births] = await Promise.all([
    userDisplayNames(deps.db, everyone),
    accountSummaries(deps.db, [...new Set([me, ...everyone])]),
    birthDatesOfUsers(deps.db, everyone),
  ]);
  // [VI] Tên người khác hiện cho GV/HV đã che liên lạc (cách lách 21, G3-11). / [EN] Others' names are shown to
  //      teachers/students with contacts masked (evasion 21, G3-11).
  const names = new Map(Array.from(rawNames, ([id, name]) => [id, maskProfileText(name)] as const));
  const kindByUser = new Map<string, PersonKind>();
  for (const member of members) kindByUser.set(member.userId, member.role);
  const factsOf = (userId: string): PersonFacts | null => {
    const kind = kindByUser.get(userId) ?? (births.has(userId) ? "STUDENT" : null);
    return kind ? { kind, dateOfBirth: births.get(userId) ?? null } : null;
  };
  const restricted = (userId: string) => {
    const other = factsOf(userId);
    return other ? isAgeRestricted(mine, other, threshold, today) : false;
  };
  const active = (userId: string) => accounts.get(userId)?.status === "ACTIVE";
  const name = (userId: string) => names.get(userId) ?? "—";

  const blockedByMe = new Set(myBlocks.map((row) => row.blockedId));
  const blockedMe = new Set(blockers.map((row) => row.blockerId));
  const friendSet = new Set(friendIds);
  const incomingBy = new Map(incoming.map((row) => [row.fromUserId, row.id]));
  const outgoingTo = new Map(outgoing.map((row) => [row.toUserId, row.id]));
  const classNames = new Map(classes.map((row) => [row.id, maskProfileText(row.name)]));

  const grouped = new Map<string, { kind: PersonKind; classNames: string[] }>();
  for (const member of members) {
    const entry = grouped.get(member.userId) ?? { kind: member.role, classNames: [] };
    const label = classNames.get(member.classId);
    if (label && !entry.classNames.includes(label)) entry.classNames.push(label);
    grouped.set(member.userId, entry);
  }
  const classmates: ClassmateView[] = [...grouped.entries()].map(([userId, entry]) => {
    let state: ClassmateState;
    let requestId: string | null = null;
    if (blockedByMe.has(userId)) state = "blocked";
    else if (friendSet.has(userId)) state = "friend";
    else if (incomingBy.has(userId)) {
      state = "incoming";
      requestId = incomingBy.get(userId) ?? null;
    } else if (outgoingTo.has(userId)) {
      state = "outgoing";
      requestId = outgoingTo.get(userId) ?? null;
    } else {
      state =
        requestBlocker({
          fromUserId: me,
          toUserId: userId,
          from: mine,
          to: { kind: entry.kind, dateOfBirth: births.get(userId) ?? null },
          bothActive: active(me) && active(userId),
          sharesClass: true,
          ageRestricted: restricted(userId),
          blocked: blockedMe.has(userId),
          alreadyFriends: false,
        }) ?? "none";
    }
    return {
      userId,
      name: name(userId),
      kind: entry.kind,
      classNames: entry.classNames,
      state,
      requestId,
    };
  });
  classmates.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, "vi"));

  return {
    kind: mine.kind,
    friends: friendships.map((row) => {
      const userId = otherOf(row);
      return {
        friendshipId: row.id,
        userId,
        name: name(userId),
        kind: factsOf(userId)?.kind ?? null,
        since: row.createdAt,
        canChat: active(userId) && !restricted(userId) && !blockedMe.has(userId),
      };
    }),
    incoming: incoming.map((row) => ({
      id: row.id,
      userId: row.fromUserId,
      name: name(row.fromUserId),
      createdAt: row.createdAt,
    })),
    outgoing: outgoing.map((row) => ({
      id: row.id,
      userId: row.toUserId,
      name: name(row.toUserId),
      createdAt: row.createdAt,
    })),
    blocked: myBlocks.map((row) => ({
      userId: row.blockedId,
      name: name(row.blockedId),
      since: row.createdAt,
    })),
    classmates,
    ageThreshold: threshold,
  };
}

// ───────────── Lời mời / Requests ─────────────

/** [VI] Kết quả gửi lời mời. / [EN] Result of sending a request. */
export type SendRequestResult =
  | { ok: true; outcome: "sent" | "accepted"; requestId: string; otherUserId: string }
  | { ok: false; reason: FriendBlocker | "notFound" | "notPermitted" | "pending" };

async function makeFriends(
  tx: TxClient,
  requestId: string,
  fromUserId: string,
  toUserId: string,
  now: Date,
  session: SessionView,
): Promise<boolean> {
  const closed = await repo.closeRequest(tx, requestId, "ACCEPTED", now);
  if (closed === 0) return false;
  const pair = orderedPair(fromUserId, toUserId);
  const created = await repo.insertFriendship(tx, pair.low, pair.high, now);
  await recordAudit(tx, {
    actor: actorOf(session),
    action: "friendship.created",
    resource: { type: "Friendship", id: created.id },
    metadata: { requestId },
  });
  return true;
}

/**
 * [VI] Gửi lời mời kết bạn tới một người cùng lớp. Người kia đã mời mình trước thì thành bạn luôn.
 * [EN] Sends a friend request to a classmate. If they already asked you, you become friends right away.
 * @req 4N, 5
 */
export async function sendFriendRequest(
  deps: FriendshipsDeps,
  session: SessionView,
  toUserId: string,
): Promise<SendRequestResult> {
  if (!UUID_RE.test(toUserId)) return { ok: false, reason: "notFound" };
  const me = session.user.id;
  const now = deps.now();
  const facts = await pairFacts(deps.db, me, toUserId, now);
  const blocker = blockerOf(me, toUserId, facts);
  if (blocker) return { ok: false, reason: blocker };
  if (!can(toActor(session, now), "friend.request", policyContext(facts)).allowed) {
    return { ok: false, reason: "notPermitted" };
  }
  try {
    return await deps.transact(async (tx) => {
      const pending = await repo.findPendingBetween(tx, me, toUserId);
      if (pending && pending.fromUserId === me) return { ok: false, reason: "pending" } as const;
      if (pending) {
        const done = await makeFriends(tx, pending.id, toUserId, me, now, session);
        return done
          ? ({
              ok: true,
              outcome: "accepted",
              requestId: pending.id,
              otherUserId: toUserId,
            } as const)
          : ({ ok: false, reason: "pending" } as const);
      }
      const created = await repo.insertRequest(tx, me, toUserId, now);
      await recordAudit(tx, {
        actor: actorOf(session),
        action: "friendship.requested",
        resource: { type: "FriendRequest", id: created.id },
        metadata: {},
      });
      return { ok: true, outcome: "sent", requestId: created.id, otherUserId: toUserId } as const;
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "pending" };
    throw error;
  }
}

/** [VI] Kết quả trả lời / hủy lời mời. / [EN] Result of answering / cancelling a request. */
export type AnswerRequestResult =
  | { ok: true; outcome: "accepted" | "declined" | "cancelled"; otherUserId: string }
  | { ok: false; reason: FriendBlocker | "notFound" | "notPermitted" | "gone" };

/**
 * [VI] Người nhận đồng ý hoặc từ chối lời mời. Đồng ý thì kiểm lại mọi điều kiện (còn chung lớp, tuổi, chặn).
 * [EN] The recipient accepts or declines. Accepting re-checks every condition (shared class, age, blocks).
 * @req 4N, 5
 */
export async function answerFriendRequest(
  deps: FriendshipsDeps,
  session: SessionView,
  requestId: string,
  accept: boolean,
): Promise<AnswerRequestResult> {
  if (!UUID_RE.test(requestId)) return { ok: false, reason: "notFound" };
  const request = await repo.findRequest(deps.db, requestId);
  if (!request || request.toUserId !== session.user.id) return { ok: false, reason: "notFound" };
  if (request.status !== "PENDING") return { ok: false, reason: "gone" };
  const now = deps.now();
  if (!accept) {
    const closed = await deps.transact(async (tx) => {
      const count = await repo.closeRequest(tx, requestId, "DECLINED", now);
      if (count > 0) {
        await recordAudit(tx, {
          actor: actorOf(session),
          action: "friendship.declined",
          resource: { type: "FriendRequest", id: requestId },
          metadata: {},
        });
      }
      return count;
    });
    return closed > 0
      ? { ok: true, outcome: "declined", otherUserId: request.fromUserId }
      : { ok: false, reason: "gone" };
  }
  const facts = await pairFacts(deps.db, session.user.id, request.fromUserId, now);
  const blocker = blockerOf(session.user.id, request.fromUserId, facts);
  if (blocker) return { ok: false, reason: blocker };
  if (!can(toActor(session, now), "friend.request", policyContext(facts)).allowed) {
    return { ok: false, reason: "notPermitted" };
  }
  try {
    const done = await deps.transact((tx) =>
      makeFriends(tx, requestId, request.fromUserId, session.user.id, now, session),
    );
    return done
      ? { ok: true, outcome: "accepted", otherUserId: request.fromUserId }
      : { ok: false, reason: "gone" };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "alreadyFriends" };
    throw error;
  }
}

/**
 * [VI] Người gửi hủy lời mời còn chờ. / [EN] The sender cancels a still-pending request.
 * @req 4N
 */
export async function cancelFriendRequest(
  deps: FriendshipsDeps,
  session: SessionView,
  requestId: string,
): Promise<AnswerRequestResult> {
  if (!UUID_RE.test(requestId)) return { ok: false, reason: "notFound" };
  const request = await repo.findRequest(deps.db, requestId);
  if (!request || request.fromUserId !== session.user.id) return { ok: false, reason: "notFound" };
  const closed = await repo.closeRequest(deps.db, requestId, "CANCELLED", deps.now());
  return closed > 0
    ? { ok: true, outcome: "cancelled", otherUserId: request.toUserId }
    : { ok: false, reason: "gone" };
}

// ───────────── Hủy kết bạn, chặn / Unfriend, block ─────────────

/** [VI] Kết quả hủy kết bạn, chặn, bỏ chặn. / [EN] Result of unfriend, block, unblock. */
export type RelationResult = { ok: true } | { ok: false; reason: "notFound" | "self" | "gone" };

/**
 * [VI] Hủy kết bạn với một người. Lịch sử chat 1-1 thành chỉ đọc.
 * [EN] Unfriends someone. The 1-1 history becomes read-only.
 * @req 4N, 5
 */
export async function unfriend(
  deps: FriendshipsDeps,
  session: SessionView,
  otherUserId: string,
): Promise<RelationResult> {
  if (!UUID_RE.test(otherUserId)) return { ok: false, reason: "notFound" };
  if (otherUserId === session.user.id) return { ok: false, reason: "self" };
  const pair = orderedPair(session.user.id, otherUserId);
  const live = await repo.findLiveFriendship(deps.db, pair.low, pair.high);
  if (!live) return { ok: false, reason: "gone" };
  const now = deps.now();
  return deps.transact(async (tx) => {
    const ended = await repo.endFriendship(tx, live.id, {
      at: now,
      byId: session.user.id,
      reason: "UNFRIENDED",
    });
    if (ended === 0) return { ok: false, reason: "gone" } as const;
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "friendship.ended",
      resource: { type: "Friendship", id: live.id },
      metadata: { reason: "UNFRIENDED" },
    });
    return { ok: true } as const;
  });
}

/**
 * [VI] Chặn một người: kết thúc quan hệ nếu có, hủy lời mời đang chờ hai chiều. Vẫn thấy tin của nhau trong nhóm lớp.
 * [EN] Blocks someone: ends any friendship and cancels pending requests both ways. Class groups still show both.
 * @req 4N, 5
 */
export async function blockUser(
  deps: FriendshipsDeps,
  session: SessionView,
  otherUserId: string,
): Promise<RelationResult> {
  if (!UUID_RE.test(otherUserId)) return { ok: false, reason: "notFound" };
  const me = session.user.id;
  if (otherUserId === me) return { ok: false, reason: "self" };
  const accounts = await accountSummaries(deps.db, [otherUserId]);
  if (!accounts.has(otherUserId)) return { ok: false, reason: "notFound" };
  const now = deps.now();
  return deps.transact(async (tx) => {
    await repo.insertBlock(tx, me, otherUserId, now);
    await repo.cancelPendingBetween(tx, me, otherUserId, now);
    const pair = orderedPair(me, otherUserId);
    const live = await repo.findLiveFriendship(tx, pair.low, pair.high);
    if (live) {
      await repo.endFriendship(tx, live.id, { at: now, byId: me, reason: "BLOCKED" });
    }
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "friendship.blocked",
      resource: { type: "User", id: otherUserId },
      metadata: { endedFriendshipId: live?.id ?? null },
    });
    return { ok: true } as const;
  });
}

/**
 * [VI] Bỏ chặn. Quan hệ bạn bè cũ không tự quay lại. / [EN] Unblocks. The old friendship does not come back.
 * @req 4N
 */
export async function unblockUser(
  deps: FriendshipsDeps,
  session: SessionView,
  otherUserId: string,
): Promise<RelationResult> {
  if (!UUID_RE.test(otherUserId)) return { ok: false, reason: "notFound" };
  return deps.transact(async (tx) => {
    const removed = await repo.deleteBlock(tx, session.user.id, otherUserId);
    if (removed === 0) return { ok: false, reason: "gone" } as const;
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "friendship.unblocked",
      resource: { type: "User", id: otherUserId },
      metadata: {},
    });
    return { ok: true } as const;
  });
}

// ───────────── Chủ TT / Owner ─────────────

/** [VI] Một quan hệ trên trang Chủ TT. / [EN] One friendship on the owner page. */
export interface AdminFriendshipRow {
  id: string;
  firstName: string;
  secondName: string;
  since: Date;
}

/** [VI] Trang quan hệ bạn bè của Chủ TT. / [EN] The owner's friendships page. */
export interface AdminFriendshipsView {
  rows: AdminFriendshipRow[];
  total: number;
  page: number;
  pageSize: number;
  ageThreshold: number;
}

/**
 * [VI] Các quan hệ bạn bè đang có, mới nhất trước (chỉ Chủ TT). Không có quyền thì null.
 * [EN] Live friendships, newest first (owner only). Null without permission.
 * @req 4N, 7
 */
export async function adminFriendships(
  deps: FriendshipsDeps,
  session: SessionView,
  page: number,
): Promise<AdminFriendshipsView | null> {
  if (!can(toActor(session, deps.now()), "friendship.revokeOthers").allowed) return null;
  const safePage = Number.isInteger(page) && page > 0 ? page : 1;
  const [rows, total] = await repo.listLiveFriendships(deps.db, {
    userIds: null,
    take: ADMIN_PAGE_SIZE,
    skip: (safePage - 1) * ADMIN_PAGE_SIZE,
  });
  const names = await userDisplayNames(
    deps.db,
    rows.flatMap((row) => [row.userLowId, row.userHighId]),
  );
  return {
    rows: rows.map((row) => ({
      id: row.id,
      firstName: names.get(row.userLowId) ?? "—",
      secondName: names.get(row.userHighId) ?? "—",
      since: row.createdAt,
    })),
    total,
    page: safePage,
    pageSize: ADMIN_PAGE_SIZE,
    ageThreshold: await minorAgeThreshold(deps.db),
  };
}

/**
 * [VI] Chủ TT hủy một quan hệ bạn bè bất kỳ (như hủy kết bạn), ghi audit.
 * [EN] The owner revokes any friendship (like an unfriend), audited.
 * @req 4N, 5, 7
 */
export async function revokeFriendship(
  deps: FriendshipsDeps,
  session: SessionView,
  friendshipId: string,
): Promise<RelationResult | { ok: false; reason: "notPermitted" }> {
  const now = deps.now();
  if (!can(toActor(session, now), "friendship.revokeOthers").allowed) {
    return { ok: false, reason: "notPermitted" };
  }
  if (!UUID_RE.test(friendshipId)) return { ok: false, reason: "notFound" };
  const row = await repo.findFriendship(deps.db, friendshipId);
  if (!row) return { ok: false, reason: "notFound" };
  return deps.transact(async (tx) => {
    const ended = await repo.endFriendship(tx, friendshipId, {
      at: now,
      byId: session.user.id,
      reason: "REVOKED",
    });
    if (ended === 0) return { ok: false, reason: "gone" } as const;
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "friendship.revoked",
      resource: { type: "Friendship", id: friendshipId },
      metadata: { userLowId: row.userLowId, userHighId: row.userHighId },
    });
    return { ok: true } as const;
  });
}

/** [VI] Kết quả đổi ngưỡng tuổi. / [EN] Result of changing the age threshold. */
export type UpdateThresholdResult =
  { ok: true; threshold: number } | { ok: false; reason: "notPermitted" | "invalid" };

/**
 * [VI] Chủ TT đổi ngưỡng tuổi GV ↔ HV (10–25), ghi audit kèm giá trị cũ và mới.
 * [EN] The owner changes the teacher ↔ minor age threshold (10–25), audited with old and new values.
 * @req 4N, 7
 */
export async function updateAgeThreshold(
  deps: FriendshipsDeps,
  session: SessionView,
  raw: unknown,
): Promise<UpdateThresholdResult> {
  if (!can(toActor(session, deps.now()), "friendshipSettings.update").allowed) {
    return { ok: false, reason: "notPermitted" };
  }
  const threshold = parseAgeThreshold(raw);
  if (threshold === null) return { ok: false, reason: "invalid" };
  await deps.transact(async (tx) => {
    const before = await minorAgeThreshold(tx);
    await repo.saveSettings(tx, threshold, session.user.id);
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "friendshipSettings.updated",
      resource: { type: "FriendshipSettings", id: "1" },
      metadata: { from: before, to: threshold },
    });
  });
  return { ok: true, threshold };
}
