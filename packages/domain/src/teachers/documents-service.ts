/**
 * [VI] Giấy tờ của GV (3C, G2-02): bằng cấp/chứng chỉ (scan không bắt buộc) và bản hợp đồng (scan bắt buộc). File nằm
 *      trong kho S3 riêng tư, chỉ mở qua link tạm 5 phút, mỗi lần mở ghi audit. Hợp đồng chỉ lưu khi Chủ TT xác nhận có
 *      điều khoản không lôi kéo HV và không trao đổi liên lạc riêng (mục 1). Ghi DB lỗi thì xóa file vừa tải lên.
 * [EN] Teacher documents (3C, G2-02): qualifications/certificates (optional scan) and contract copies (scan required).
 *      Files live in the private S3 store and open only through 5-minute links, each opening audited. A contract is
 *      saved only once the owner confirms the no-poaching, no-private-contact clause (section 1). If the DB write
 *      fails the uploaded file is deleted.
 * @req 3C, 1, 9, 3M
 */
import { randomUUID } from "node:crypto";
import { recordAudit } from "@ttt/audit";
import { z } from "zod";
import type { SessionView } from "../accounts";
import { checkDocument } from "../kernel/documents";
import { vnToday } from "../kernel/vn";
import * as repo from "./repo";
import {
  parseContract,
  parseQualification,
  type ContractInput,
  type FieldIssue,
  type QualificationInput,
} from "./rules";
import { allows, auditActor, type TeachersDeps } from "./service";

const Id = z.uuid();

/** [VI] Lỗi file tải lên. / [EN] Upload failures. */
export type FileFailure = { ok: false; reason: "file_missing" | "file_too_large" | "file_type" };

/** [VI] Kết quả thêm giấy tờ. / [EN] Document add outcome. */
export type AddDocumentResult =
  | { ok: true; id: string }
  | { ok: false; reason: "forbidden" | "not_found" }
  | { ok: false; reason: "invalid"; errors: Record<string, FieldIssue> }
  | FileFailure;

/**
 * [VI] Ghi file vào kho rồi chạy `save`; `save` lỗi thì xóa file. / [EN] Stores the file then runs `save`; deletes the
 *      file if `save` fails.
 */
async function withStoredFile<T>(
  deps: TeachersDeps,
  key: string | null,
  file: { body: Uint8Array; type: string } | null,
  save: () => Promise<T>,
): Promise<T> {
  if (key && file) await deps.files.put(key, file.body, file.type);
  try {
    return await save();
  } catch (error) {
    if (key) await deps.files.delete(key).catch(() => undefined);
    throw error;
  }
}

/**
 * [VI] Thêm bằng cấp/chứng chỉ (Chủ TT, Giáo vụ), kèm scan nếu có. / [EN] Adds a qualification (owner, staff), with a
 *      scan if given.
 * @req 3C, 9
 */
export async function addQualification(
  deps: TeachersDeps,
  session: SessionView,
  input: {
    teacherId: string;
    qualification: QualificationInput;
    file: Uint8Array | null;
    ipAddress?: string;
  },
): Promise<AddDocumentResult> {
  if (!allows(deps, session, "teacher.manage")) return { ok: false, reason: "forbidden" };
  if (!Id.safeParse(input.teacherId).success) return { ok: false, reason: "not_found" };
  const parsed = parseQualification(input.qualification, vnToday(deps.now()));
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  let stored: { body: Uint8Array; type: string; extension: string } | null = null;
  if (input.file && input.file.byteLength > 0) {
    const checked = checkDocument(input.file);
    if (!checked.ok) return checked;
    stored = { body: input.file, type: checked.type, extension: checked.extension };
  }
  const teacher = await repo.findTeacherMinimal(deps.db, input.teacherId);
  if (!teacher) return { ok: false, reason: "not_found" };

  const key = stored
    ? `teachers/${teacher.id}/qualifications/${randomUUID()}.${stored.extension}`
    : null;
  const id = await withStoredFile(deps, key, stored, () =>
    deps.transact(async (tx) => {
      const row = await repo.insertQualification(tx, {
        teacherId: teacher.id,
        ...parsed.value,
        fileKey: key,
        createdById: session.user.id,
      });
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "teacher.qualificationAdded",
        resource: { type: "Teacher", id: teacher.id },
        ip: input.ipAddress,
        metadata: { qualificationId: row.id, kind: parsed.value.kind, withFile: key !== null },
      });
      return row.id;
    }),
  );
  return { ok: true, id };
}

/** [VI] Kết quả xóa bằng cấp. / [EN] Qualification removal outcome. */
export type RemoveQualificationResult =
  { ok: true } | { ok: false; reason: "forbidden" | "not_found" };

/**
 * [VI] Xóa một bằng cấp nhập nhầm (Chủ TT, Giáo vụ), xóa luôn file scan. Có ghi audit.
 * [EN] Removes a mistyped qualification (owner, staff) and its scan. Audited.
 * @req 3C
 */
export async function removeQualification(
  deps: TeachersDeps,
  session: SessionView,
  input: { teacherId: string; qualificationId: string; ipAddress?: string },
): Promise<RemoveQualificationResult> {
  if (!allows(deps, session, "teacher.manage")) return { ok: false, reason: "forbidden" };
  if (!Id.safeParse(input.teacherId).success || !Id.safeParse(input.qualificationId).success) {
    return { ok: false, reason: "not_found" };
  }
  const row = await repo.findQualification(deps.db, input.teacherId, input.qualificationId);
  if (!row) return { ok: false, reason: "not_found" };
  await deps.transact(async (tx) => {
    await repo.deleteQualification(tx, row.id);
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "teacher.qualificationRemoved",
      resource: { type: "Teacher", id: input.teacherId },
      ip: input.ipAddress,
      metadata: { qualificationId: row.id, kind: row.kind },
    });
  });
  // [VI] Xóa file sau khi DB đã xóa: lỗi xóa file chỉ để lại file mồ côi, không mất dữ liệu.
  // [EN] Delete the file after the DB row: a failure only leaves an orphan file, no data is lost.
  if (row.fileKey) await deps.files.delete(row.fileKey).catch(() => undefined);
  return { ok: true };
}

/** [VI] Kết quả mở file. / [EN] File link outcome. */
export type FileLinkResult = { ok: true; url: string } | { ok: false; reason: "not_found" };

/**
 * [VI] Link tạm 5 phút tới scan bằng cấp: Chủ TT, Giáo vụ, chính GV đó. Mỗi lần mở ghi audit.
 * [EN] A 5-minute link to a qualification scan: owners, staff, the teacher themself. Every opening is audited.
 * @req 3C, 9
 */
export async function qualificationFileLink(
  deps: TeachersDeps,
  session: SessionView,
  input: { teacherId: string; qualificationId: string },
): Promise<FileLinkResult> {
  if (!Id.safeParse(input.teacherId).success || !Id.safeParse(input.qualificationId).success) {
    return { ok: false, reason: "not_found" };
  }
  const row = await repo.findQualification(deps.db, input.teacherId, input.qualificationId);
  if (!row?.fileKey || !allows(deps, session, "teacher.viewProfile", row.teacher.userId)) {
    return { ok: false, reason: "not_found" };
  }
  const extension = row.fileKey.split(".").pop() ?? "bin";
  const url = await deps.files.signedUrl(row.fileKey, {
    downloadName: `bang-cap-${row.kind.toLowerCase()}.${extension}`,
  });
  await recordAudit(deps.db, {
    actor: auditActor(session),
    action: "teacher.documentViewed",
    resource: { type: "Teacher", id: input.teacherId },
    metadata: { document: "qualification", qualificationId: row.id },
  });
  return { ok: true, url };
}

/**
 * [VI] Lưu bản hợp đồng (chỉ Chủ TT, chốt tạm 19/12/2026): scan bắt buộc (PDF/JPG/PNG/WebP ≤10 MB, xét nội dung file),
 *      phải xác nhận có điều khoản không lôi kéo HV. Hợp đồng cũ giữ nguyên làm lịch sử.
 * [EN] Saves a contract copy (owners only, provisional decision 19/12/2026): scan required (PDF/JPG/PNG/WebP ≤ 10 MB,
 *      judged by content), the no-poaching clause must be confirmed. Older contracts stay as history.
 * @req 3C, 1, 9
 */
export async function addContract(
  deps: TeachersDeps,
  session: SessionView,
  input: {
    teacherId: string;
    contract: ContractInput;
    file: Uint8Array | null;
    ipAddress?: string;
  },
): Promise<AddDocumentResult> {
  if (!Id.safeParse(input.teacherId).success) return { ok: false, reason: "not_found" };
  const teacher = await repo.findTeacherMinimal(deps.db, input.teacherId);
  if (!teacher) return { ok: false, reason: "not_found" };
  if (!allows(deps, session, "teacher.manageContract", teacher.userId)) {
    return { ok: false, reason: "forbidden" };
  }
  const parsed = parseContract(input.contract);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const checked = checkDocument(input.file);
  if (!checked.ok) return checked;
  const body = input.file;
  if (!body) return { ok: false, reason: "file_missing" };

  const key = `teachers/${teacher.id}/contracts/${randomUUID()}.${checked.extension}`;
  const id = await withStoredFile(deps, key, { body, type: checked.type }, () =>
    deps.transact(async (tx) => {
      const row = await repo.insertContract(tx, {
        teacherId: teacher.id,
        ...parsed.value,
        fileKey: key,
        createdById: session.user.id,
      });
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "teacher.contractAdded",
        resource: { type: "Teacher", id: teacher.id },
        ip: input.ipAddress,
        metadata: { contractId: row.id, kind: parsed.value.kind, nonSolicitation: true },
      });
      return row.id;
    }),
  );
  return { ok: true, id };
}

/**
 * [VI] Link tạm 5 phút tới file hợp đồng: Chủ TT hoặc chính GV đó; Giáo vụ không mở được (file ghi mức lương). Mỗi lần
 *      mở ghi audit.
 * [EN] A 5-minute link to a contract file: owners or the teacher themself; staff cannot (the file states pay). Every
 *      opening is audited.
 * @req 3C, 9, 3M
 */
export async function contractFileLink(
  deps: TeachersDeps,
  session: SessionView,
  input: { teacherId: string; contractId: string },
): Promise<FileLinkResult> {
  if (!Id.safeParse(input.teacherId).success || !Id.safeParse(input.contractId).success) {
    return { ok: false, reason: "not_found" };
  }
  const teacher = await repo.findTeacherMinimal(deps.db, input.teacherId);
  if (!teacher || !allows(deps, session, "teacher.viewContract", teacher.userId)) {
    return { ok: false, reason: "not_found" };
  }
  const row = await repo.findContractFile(deps.db, teacher.id, input.contractId);
  if (!row) return { ok: false, reason: "not_found" };
  const extension = row.fileKey.split(".").pop() ?? "bin";
  const url = await deps.files.signedUrl(row.fileKey, {
    downloadName: `hop-dong-${row.startsOn.toISOString().slice(0, 10)}.${extension}`,
  });
  await recordAudit(deps.db, {
    actor: auditActor(session),
    action: "teacher.documentViewed",
    resource: { type: "Teacher", id: teacher.id },
    metadata: { document: "contract", contractId: row.id },
  });
  return { ok: true, url };
}
