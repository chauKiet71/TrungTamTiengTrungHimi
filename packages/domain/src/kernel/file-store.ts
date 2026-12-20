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
   * [VI] Đọc nội dung một file ở máy chủ (G2-22 đọc lại file Excel đã tải lên); không có thì null.
   * [EN] Reads a file on the server (G2-22 re-reads an uploaded Excel file); null when missing.
   */
  get(key: string): Promise<Uint8Array | null>;
  /** [VI] Link tạm để xem file. / [EN] Temporary link for viewing the file. */
  signedUrl(key: string, options: { downloadName: string }): Promise<string>;
}

/** [VI] Cấu hình S3. / [EN] S3 configuration. */
export interface S3Config {
  endpoint: string;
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
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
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
    async get(key) {
      try {
        const result = await client.send(new GetObjectCommand({ Bucket, Key: key }));
        return result.Body ? await result.Body.transformToByteArray() : null;
      } catch (error) {
        if (error instanceof NoSuchKey) return null;
        throw error;
      }
    },
    signedUrl(key, { downloadName }) {
      return getSignedUrl(
        client,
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
    get(key) {
      return Promise.resolve(objects.get(key)?.body ?? null);
    },
    signedUrl(key) {
      return Promise.resolve(`memory://${key}`);
    },
  };
}
