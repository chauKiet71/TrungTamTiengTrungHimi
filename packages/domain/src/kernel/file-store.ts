/**
 * [VI] Cổng tới kho file S3 (RustFS ở G1-03). Bucket riêng tư: không ai đọc file trực tiếp, chỉ qua link tạm có chữ ký
 *      sống 5 phút (mục 9). Bản bộ nhớ dùng cho test.
 * [EN] Port to the S3 file store (RustFS since G1-03). The bucket is private: files are never read directly, only
 *      through signed links that live 5 minutes (section 9). The in-memory version is for tests.
 * @req 9, 11
 * @see ADR-0001
 */
import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** [VI] Thời gian sống của link tạm. / [EN] Lifetime of a signed link. */
export const SIGNED_URL_SECONDS = 5 * 60;

/** [VI] Cổng kho file. / [EN] File store port. */
export interface FileStore {
  /** [VI] Ghi một file. / [EN] Writes one file. */
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** [VI] Xóa một file (dọn khi ghi DB thất bại). / [EN] Deletes one file (cleanup when the DB write fails). */
  delete(key: string): Promise<void>;
  /**
   * [VI] Đọc nội dung một file ở máy chủ (G2-22 đọc lại file Excel đã tải lên, worker quét ảnh/file G5-01); không có thì
   *      null. Có `maxBytes` thì đọc quá giới hạn sẽ báo lỗi.
   * [EN] Reads a file on the server (G2-22 re-reads an uploaded Excel file, the G5-01 scanner); null when missing. With
   *      `maxBytes`, reading past the limit fails.
   */
  get(key: string, maxBytes?: number): Promise<Uint8Array | null>;
  /** [VI] Link tạm để xem file. / [EN] Temporary link for viewing the file. */
  signedUrl(key: string, options: { downloadName: string }): Promise<string>;
}

/** [VI] Cấu hình S3. / [EN] S3 configuration. */
export interface S3Config {
  endpoint: string;
  /**
   * [VI] Địa chỉ trình duyệt mở được, dùng để ký link tạm (chữ ký gồm cả tên máy). Trống thì dùng `endpoint`. Trên VPS
   *      `endpoint` là địa chỉ nội bộ của Docker nên phải đặt; Caddy chuyển link này vào kho.
   * [EN] The browser-reachable address used to sign links (the signature covers the host). Empty means `endpoint`. On
   *      the VPS `endpoint` is Docker-internal, so this must be set; Caddy forwards these links to the store.
   */
  publicEndpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/**
 * [VI] Kho file thật qua API S3. RustFS cần `forcePathStyle` (bucket nằm trong đường dẫn, không trong tên miền).
 * [EN] The real store over the S3 API. RustFS needs `forcePathStyle` (bucket in the path, not the hostname).
 * @req 9, 11
 */
export function createS3FileStore(config: S3Config): FileStore {
  const clientFor = (endpoint: string) =>
    new S3Client({
      endpoint,
      region: config.region,
      forcePathStyle: true,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    });
  const client = clientFor(config.endpoint);
  // [VI] Ký link không gọi mạng nên chỉ cần địa chỉ đúng. / [EN] Signing makes no network call; only the address matters.
  const signer = config.publicEndpoint ? clientFor(config.publicEndpoint) : client;
  const Bucket = config.bucket;
  return {
    async put(key, body, contentType) {
      await client.send(
        new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }),
      );
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },
    async get(key, maxBytes = Number.POSITIVE_INFINITY) {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket, Key: key }));
        if ((out.ContentLength ?? 0) > maxBytes) {
          await out.Body?.transformToByteArray().catch(() => undefined);
          throw new Error(`[files] file quá lớn / file too large: ${String(out.ContentLength)}`);
        }
        const bytes = (await out.Body?.transformToByteArray()) ?? null;
        if (bytes && bytes.byteLength > maxBytes) {
          throw new Error(`[files] file quá lớn / file too large: ${String(bytes.byteLength)}`);
        }
        return bytes;
      } catch (error) {
        if (error instanceof NoSuchKey) return null;
        throw error;
      }
    },
    signedUrl(key, { downloadName }) {
      return getSignedUrl(
        signer,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseContentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
        }),
        { expiresIn: SIGNED_URL_SECONDS },
      );
    },
  };
}

/** [VI] Kho file trong bộ nhớ cho test. / [EN] In-memory file store for tests. */
export interface MemoryFileStore extends FileStore {
  objects: Map<string, { body: Uint8Array; contentType: string }>;
}

/**
 * [VI] Kho file trong bộ nhớ, link tạm có dạng `memory://<khóa>`. / [EN] In-memory store; links look like `memory://<key>`.
 */
export function createMemoryFileStore(): MemoryFileStore {
  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  return {
    objects,
    put(key, body, contentType) {
      objects.set(key, { body, contentType });
      return Promise.resolve();
    },
    delete(key) {
      objects.delete(key);
      return Promise.resolve();
    },
    get(key, maxBytes = Number.POSITIVE_INFINITY) {
      const body = objects.get(key)?.body ?? null;
      if (body && body.byteLength > maxBytes) {
        return Promise.reject(new Error("[files] file quá lớn / file too large"));
      }
      return Promise.resolve(body);
    },
    signedUrl(key) {
      return Promise.resolve(`memory://${key}`);
    },
  };
}
