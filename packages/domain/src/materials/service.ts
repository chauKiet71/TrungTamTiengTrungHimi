/**
 * [VI] Tài liệu học tập của lớp (3H, G2-08):
 *      - Tải lên: Chủ TT, Giáo vụ (mọi lớp), GV đang phụ trách lớp. Chỉ khi lớp đang tuyển hoặc đang học. Tên, mô tả,
 *        tên file của GV đi qua bộ che liên lạc trước khi lưu (mục 6.1); admin không bị che. Ghi DB lỗi thì xóa file.
 *      - Xem và tải về: admin, GV đang phụ trách, HV đang học lớp. Lớp đã kết thúc: thành viên còn xem 90 ngày
 *        (mục 5). Tải về chỉ qua link tạm 5 phút cấp sau khi kiểm quyền (mục 9); kho file không mở công khai.
 *      - Xóa: admin, hoặc GV đã tải lên khi vẫn còn phụ trách lớp đang mở.
 *      Tải lên, xóa có ghi audit (không ghi tên tài liệu).
 * [EN] Class learning materials (3H, G2-08):
 *      - Upload: owners, staff (any class), the class's current teacher. Only while the class is recruiting or
 *        active. Teacher-entered title, description and file name pass the contact masker first (section 6.1);
 *        admins are not masked. If the DB write fails the file is deleted.
 *      - View and download: admins, the current teacher, students active in the class. Ended classes stay viewable
 *        for members for 90 days (section 5). Downloads only via a 5-minute link issued after the access check
 *        (section 9); the file store is never public.
 *      - Delete: admins, or the uploading teacher while still on an open class.
 *      Uploads and deletions are audited (without the material title).
 * @req 3H, 5, 6.1, 7, 9
 * @see ADR-0002
 */
import { randomUUID } from "node:crypto";
import { recordAudit } from "@ttt/audit";
import { maskContacts } from "@ttt/contact-guard";
import { can, type Actor } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { z } from "zod";
import { toActor, userDisplayNames, type SessionView } from "../accounts";
import {
  classAccessFacts,
  classIdsOfStudent,
  classIdsOfTeacher,
  type ClassAccessFacts,
} from "../classes";
import type { FileStore } from "../kernel/file-store";
import type { DbClient, Transact } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import { studentIdOfUser } from "../students";
import { teacherIdOfUser } from "../teachers";
import * as repo from "./repo";
import {
  MATERIAL_LIMITS,
  checkMaterialFile,
  materialAccess,
  materialKindOf,
  parseMaterialText,
  readableUntil,
  tidyFileName,
  type MaterialAccess,
  type MaterialFieldIssue,
  type MaterialKind,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface MaterialsDeps {
  db: DbClient;
  transact: Transact;
  files: FileStore;
  now: () => Date;
}

/** [VI] Lý do thất bại. / [EN] Failure reasons. */
export type MaterialFailureReason =
  | "forbidden"
  | "not_found"
  | "closed"
  | "invalid"
  | "file_missing"
  | "file_too_large"
  | "file_type";

/** [VI] Một thất bại. / [EN] A failure. */
export interface MaterialFailure {
  ok: false;
  reason: MaterialFailureReason;
  errors?: Partial<Record<"title" | "description", MaterialFieldIssue>>;
}

const fail = (
  reason: MaterialFailureReason,
  errors?: MaterialFailure["errors"],
): MaterialFailure => (errors ? { ok: false, reason, errors } : { ok: false, reason });

const Uuid = z.uuid();
const isUuid = (value: string) => Uuid.safeParse(value).success;

// ───────────── Người xem / Viewer ─────────────

interface Viewer {
  actor: Actor;
  userId: string;
  role: Role;
  isAdmin: boolean;
  teaches: ReadonlySet<string>;
  attends: ReadonlySet<string>;
}

async function viewerOf(deps: MaterialsDeps, session: SessionView): Promise<Viewer> {
  const roles = session.user.roles;
  const role = roles[0];
  if (!role) throw new Error("[materials] phiên không có vai trò / session without a role");
  const actor = toActor(session, deps.now());
  const [teacherId, studentId] = await Promise.all([
    roles.includes("TEACHER") ? teacherIdOfUser(deps.db, session.user.id) : Promise.resolve(null),
    roles.includes("STUDENT") ? studentIdOfUser(deps.db, session.user.id) : Promise.resolve(null),
  ]);
  const [teaches, attends] = await Promise.all([
    teacherId ? classIdsOfTeacher(deps.db, teacherId) : Promise.resolve([]),
    studentId ? classIdsOfStudent(deps.db, studentId) : Promise.resolve([]),
  ]);
  return {
    actor,
    userId: session.user.id,
    role,
    isAdmin: can(actor, "class.manage").allowed,
    teaches: new Set(teaches),
    attends: new Set(attends),
  };
}

const auditActor = (viewer: Viewer) => ({
  kind: "user" as const,
  userId: viewer.userId,
  role: viewer.role,
});

/** [VI] Quyền của người xem trên một lớp. / [EN] The viewer's rights on one class. */
interface Rights {
  view: boolean;
  upload: boolean;
  access: MaterialAccess;
}

function rightsOn(viewer: Viewer, facts: ClassAccessFacts, today: Date): Rights {
  const access = materialAccess(facts, today);
  const context = {
    teachesClass: viewer.teaches.has(facts.id),
    enrolledInClass: viewer.attends.has(facts.id),
  };
  const member = can(viewer.actor, "material.download", context).allowed;
  return {
    // [VI] Admin xem mọi lớp, kể cả lớp đã đóng; thành viên chỉ khi lớp chưa đóng.
    // [EN] Admins see every class, closed ones included; members only while not closed.
    view: viewer.isAdmin || (member && access !== "closed"),
    upload: access === "open" && can(viewer.actor, "material.upload", context).allowed,
    access,
  };
}

async function classFacts(deps: MaterialsDeps, classId: string): Promise<ClassAccessFacts | null> {
  if (!isUuid(classId)) return null;
  return (await classAccessFacts(deps.db, [classId])).get(classId) ?? null;
}

// ───────────── Xem / Views ─────────────

/** [VI] Một tài liệu để hiện. / [EN] A material for display. */
export interface MaterialView {
  id: string;
  title: string;
  description: string | null;
  fileName: string;
  kind: MaterialKind;
  sizeBytes: number;
  uploadedByName: string;
  uploadedByMe: boolean;
  createdAt: Date;
  canDelete: boolean;
}

/** [VI] Tài liệu của một lớp. / [EN] One class's materials. */
export interface ClassMaterialsView {
  class: {
    id: string;
    name: string;
    courseName: string | null;
    status: ClassAccessFacts["status"];
    access: MaterialAccess;
    /** [VI] Hạn cuối còn xem (lớp đã kết thúc). / [EN] Last viewing day (ended classes). */
    readableUntil: Date | null;
  };
  canUpload: boolean;
  isAdmin: boolean;
  items: MaterialView[];
}

/** [VI] Kết quả xem tài liệu của lớp. / [EN] Class materials result. */
export type ClassMaterialsResult = { ok: true; view: ClassMaterialsView } | MaterialFailure;

/**
 * [VI] Tài liệu của một lớp (mới trước) và việc người xem được làm. Không phải thành viên thì như không có lớp.
 * [EN] A class's materials (newest first) and what the viewer may do. Non-members see it as missing.
 * @req 3H, 5, 7
 */
export async function classMaterials(
  deps: MaterialsDeps,
  session: SessionView,
  classId: string,
): Promise<ClassMaterialsResult> {
  const [viewer, facts] = await Promise.all([viewerOf(deps, session), classFacts(deps, classId)]);
  if (!facts) return fail("not_found");
  const rights = rightsOn(viewer, facts, vnToday(deps.now()));
  if (!rights.view) return fail("not_found");
  const rows = await repo.materialsOfClass(deps.db, facts.id);
  const people = await userDisplayNames(
    deps.db,
    rows.map((row) => row.uploadedById),
  );
  return {
    ok: true,
    view: {
      class: {
        id: facts.id,
        name: facts.name,
        courseName: facts.courseName,
        status: facts.status,
        access: rights.access,
        readableUntil: readableUntil(facts),
      },
      canUpload: rights.upload,
      isAdmin: viewer.isAdmin,
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        description: row.description,
        fileName: row.fileName,
        kind: materialKindOf(row.contentType),
        sizeBytes: row.sizeBytes,
        uploadedByName: people.get(row.uploadedById) ?? "—",
        uploadedByMe: row.uploadedById === viewer.userId,
        createdAt: row.createdAt,
        canDelete: viewer.isAdmin || (rights.upload && row.uploadedById === viewer.userId),
      })),
    },
  };
}

/** [VI] Một lớp trên trang tổng hợp tài liệu. / [EN] One class on the materials overview. */
export interface MaterialClassRow {
  id: string;
  name: string;
  courseName: string | null;
  access: MaterialAccess;
  readableUntil: Date | null;
  count: number;
  latestAt: Date | null;
  canUpload: boolean;
}

/**
 * [VI] Các lớp người xem có tài liệu (GV: lớp đang phụ trách; HV: lớp đang học, kể cả lớp đã kết thúc ≤90 ngày), kèm
 *      số tài liệu. Lớp đang mở trước. Admin nhận null (xem tài liệu trong trang từng lớp).
 * [EN] The classes whose materials the viewer can see (teachers: classes they teach; students: classes they attend,
 *      ended ones within 90 days), with counts. Open classes first. Admins get null (they use each class page).
 * @req 3H, 5
 */
export async function myMaterialClasses(
  deps: MaterialsDeps,
  session: SessionView,
): Promise<MaterialClassRow[] | null> {
  const viewer = await viewerOf(deps, session);
  if (viewer.isAdmin) return null;
  const ids = [...new Set([...viewer.teaches, ...viewer.attends])].slice(
    0,
    MATERIAL_LIMITS.maxClasses,
  );
  const [facts, stats] = await Promise.all([
    classAccessFacts(deps.db, ids),
    repo.materialStats(deps.db, ids),
  ]);
  const statOf = new Map(stats.map((row) => [row.classId, row]));
  const today = vnToday(deps.now());
  const rows: MaterialClassRow[] = [];
  for (const item of facts.values()) {
    const rights = rightsOn(viewer, item, today);
    if (!rights.view) continue;
    const stat = statOf.get(item.id);
    rows.push({
      id: item.id,
      name: item.name,
      courseName: item.courseName,
      access: rights.access,
      readableUntil: readableUntil(item),
      count: stat?._count._all ?? 0,
      latestAt: stat?._max.createdAt ?? null,
      canUpload: rights.upload,
    });
  }
  return rows.sort(
    (a, b) =>
      Number(a.access !== "open") - Number(b.access !== "open") ||
      a.name.localeCompare(b.name, "vi"),
  );
}

// ───────────── Tải lên / Upload ─────────────

/** [VI] Kết quả tải lên. / [EN] Upload result. */
export type UploadMaterialResult = { ok: true; id: string; masked: boolean } | MaterialFailure;

/**
 * [VI] Tải một tài liệu lên lớp: kiểm quyền, lớp còn mở, tên/mô tả, file (loại theo nội dung, ≤20 MB); che liên lạc
 *      trong tên, mô tả, tên file nếu người tải không phải admin; ghi file rồi ghi DB + audit trong một transaction.
 * [EN] Uploads one material to a class: checks access, that the class is open, title/description and the file
 *      (content-sniffed, ≤ 20 MB); masks contacts in title, description and file name for non-admins; stores the
 *      file, then the DB row + audit in one transaction.
 * @req 3H, 6.1, 9
 */
export async function uploadMaterial(
  deps: MaterialsDeps,
  session: SessionView,
  input: {
    classId: string;
    title: string;
    description: string;
    fileName: string;
    file: Uint8Array | null;
    ipAddress?: string;
  },
): Promise<UploadMaterialResult> {
  const [viewer, facts] = await Promise.all([
    viewerOf(deps, session),
    classFacts(deps, input.classId),
  ]);
  if (!facts) return fail("not_found");
  const rights = rightsOn(viewer, facts, vnToday(deps.now()));
  if (!rights.view) return fail("not_found");
  if (rights.access !== "open") return fail("closed");
  if (!rights.upload) return fail("forbidden");
  const text = parseMaterialText(input);
  if (!text.ok) return fail("invalid", text.errors);
  const checked = checkMaterialFile(input.file, input.fileName);
  if (!checked.ok) return fail(checked.reason);
  const file = input.file as Uint8Array;

  // [VI] Admin không bị che (mục 6.1); GV thì che tên, mô tả, tên file. / [EN] Admins are not masked (6.1).
  const guard = (value: string) =>
    viewer.isAdmin ? { text: value, masked: false } : maskContacts(value);
  const title = guard(text.value.title);
  const description = text.value.description ? guard(text.value.description) : null;
  const fileName = guard(tidyFileName(input.fileName, checked.extension));
  const masked = title.masked || (description?.masked ?? false) || fileName.masked;

  const key = `materials/${facts.id}/${randomUUID()}.${checked.extension}`;
  await deps.files.put(key, file, checked.type);
  try {
    const id = await deps.transact(async (tx) => {
      const row = await repo.insertMaterial(tx, {
        classId: facts.id,
        title: title.text.slice(0, MATERIAL_LIMITS.titleMax),
        description: description ? description.text.slice(0, MATERIAL_LIMITS.descriptionMax) : null,
        fileName: fileName.text.slice(0, 160),
        fileKey: key,
        contentType: checked.type,
        sizeBytes: file.byteLength,
        uploadedById: viewer.userId,
      });
      await recordAudit(tx, {
        actor: auditActor(viewer),
        action: "material.uploaded",
        resource: { type: "Material", id: row.id },
        ip: input.ipAddress,
        metadata: {
          classId: facts.id,
          kind: checked.kind,
          sizeBytes: file.byteLength,
          masked,
        },
      });
      return row.id;
    });
    return { ok: true, id, masked };
  } catch (error) {
    await deps.files.delete(key).catch(() => undefined);
    throw error;
  }
}

// ───────────── Xóa / Delete ─────────────

/** [VI] Kết quả xóa. / [EN] Delete result. */
export type DeleteMaterialResult = { ok: true; classId: string } | MaterialFailure;

/**
 * [VI] Xóa một tài liệu: admin, hoặc GV đã tải lên khi còn phụ trách lớp đang mở. Xóa DB + audit trước, rồi xóa file
 *      (lỗi xóa file chỉ để lại file mồ côi, không ai tải được vì không còn dòng DB).
 * [EN] Deletes a material: admins, or the uploading teacher while still on an open class. The DB row + audit go first,
 *      then the file (a failed file delete only leaves an orphan nobody can reach, as the row is gone).
 * @req 3H, 9
 */
export async function deleteMaterial(
  deps: MaterialsDeps,
  session: SessionView,
  input: { materialId: string; ipAddress?: string },
): Promise<DeleteMaterialResult> {
  if (!isUuid(input.materialId)) return fail("not_found");
  const row = await repo.findMaterial(deps.db, input.materialId);
  if (!row) return fail("not_found");
  const [viewer, facts] = await Promise.all([
    viewerOf(deps, session),
    classFacts(deps, row.classId),
  ]);
  if (!facts) return fail("not_found");
  const rights = rightsOn(viewer, facts, vnToday(deps.now()));
  if (!rights.view) return fail("not_found");
  if (!viewer.isAdmin && !(rights.upload && row.uploadedById === viewer.userId)) {
    return fail("forbidden");
  }
  const deleted = await deps.transact(async (tx) => {
    const count = await repo.deleteMaterial(tx, row.id);
    if (count === 0) return false;
    await recordAudit(tx, {
      actor: auditActor(viewer),
      action: "material.deleted",
      resource: { type: "Material", id: row.id },
      ip: input.ipAddress,
      metadata: { classId: row.classId, ownUpload: row.uploadedById === viewer.userId },
    });
    return true;
  });
  if (!deleted) return fail("not_found");
  await deps.files.delete(row.fileKey).catch(() => undefined);
  return { ok: true, classId: row.classId };
}

// ───────────── Tải về / Download ─────────────

/** [VI] Kết quả cấp link tải. / [EN] Download link result. */
export type MaterialLinkResult = { ok: true; url: string } | MaterialFailure;

/**
 * [VI] Link tạm 5 phút để tải một tài liệu, chỉ cấp sau khi kiểm người xem còn là thành viên lớp và lớp chưa đóng.
 *      Không có link này thì không tải được (kho file riêng tư).
 * [EN] A 5-minute link to download one material, issued only after checking the viewer is still a class member and
 *      the class is not closed. Without this link the file cannot be fetched (the store is private).
 * @req 3H, 9
 */
export async function materialLink(
  deps: MaterialsDeps,
  session: SessionView,
  materialId: string,
): Promise<MaterialLinkResult> {
  if (!isUuid(materialId)) return fail("not_found");
  const row = await repo.findMaterial(deps.db, materialId);
  if (!row) return fail("not_found");
  const [viewer, facts] = await Promise.all([
    viewerOf(deps, session),
    classFacts(deps, row.classId),
  ]);
  if (!facts || !rightsOn(viewer, facts, vnToday(deps.now())).view) return fail("not_found");
  const url = await deps.files.signedUrl(row.fileKey, { downloadName: row.fileName });
  return { ok: true, url };
}
