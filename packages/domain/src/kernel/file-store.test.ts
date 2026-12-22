/**
 * [VI] Test link tạm của kho file: có địa chỉ công khai thì link ký theo địa chỉ đó, không thì theo địa chỉ nội bộ.
 * [EN] Signed link tests: links use the public address when set, the internal one otherwise.
 * @req 9
 */
import { describe, expect, it } from "vitest";
import { createS3FileStore } from "./file-store";

const base = {
  endpoint: "http://storage:9000",
  region: "us-east-1",
  bucket: "ttt-files",
  accessKeyId: "test",
  secretAccessKey: "test-only",
};

describe("signedUrl", () => {
  it("ký theo địa chỉ công khai khi có / signs for the public address", async () => {
    const store = createS3FileStore({ ...base, publicEndpoint: "https://app.example.vn" });
    const url = new URL(await store.signedUrl("avatars/a.png", { downloadName: "a.png" }));
    expect(url.origin).toBe("https://app.example.vn");
    expect(url.pathname).toBe("/ttt-files/avatars/a.png");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.has("X-Amz-Signature")).toBe(true);
  });

  it("không có thì dùng địa chỉ nội bộ / falls back to the endpoint", async () => {
    const url = await createS3FileStore(base).signedUrl("a.png", { downloadName: "a.png" });
    expect(new URL(url).origin).toBe("http://storage:9000");
  });
});
