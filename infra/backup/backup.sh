#!/bin/sh
# [VI] Sao lưu hằng đêm (mục 9, G1-13):
#      1. pg_dump toàn bộ DB (định dạng custom) + danh sách role không kèm mật khẩu.
#      2. Chép toàn bộ bucket file (ảnh đại diện, phiếu đồng ý...) ra thư mục tạm.
#      3. restic đẩy lên kho S3 ở nhà cung cấp khác: mã hóa AES-256 phía máy chủ này trước khi gửi, chỉ gửi phần đổi.
#      4. Giữ BACKUP_KEEP_DAILY bản hằng ngày (mặc định 30), xóa bản cũ, kiểm tra tính toàn vẹn kho.
#      5. Ghi kết quả vào /var/lib/ttt-backup/last-run.json để ô "Tình trạng hệ thống" (G1-15) đọc.
#      KHÔNG sao lưu khóa 2FA (TWO_FACTOR_ENCRYPTION_KEY), khóa chat (CHAT_ENCRYPTION_KEY, G3-04) và mật khẩu kho
#      sao lưu: chủ TT giữ bản offline.
# [EN] Nightly backup (section 9, G1-13): dump the whole DB plus the role list (no passwords), copy the whole file
#      bucket, push with restic to an S3 store at another provider (AES-256 encrypted on this server before sending,
#      only changes are sent), keep BACKUP_KEEP_DAILY daily snapshots (default 30), prune and check the repository,
#      then record the outcome in /var/lib/ttt-backup/last-run.json for the system status tile (G1-15).
#      The 2FA key, the chat key (G3-04) and the backup password are NOT backed up: the owner keeps offline copies.
# @req 9, 12
set -eu

STATE_DIR=/var/lib/ttt-backup
STATUS_FILE="$STATE_DIR/last-run.json"
STARTED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
WORK=$(mktemp -d /tmp/ttt-backup.XXXXXX)
STEP="start"

# [VI] restic đọc kho và khóa S3 của nhà cung cấp sao lưu. / [EN] restic uses the backup provider's repo and keys.
export RESTIC_REPOSITORY="$BACKUP_REPOSITORY"
export RESTIC_PASSWORD="$BACKUP_PASSWORD"
export RESTIC_CACHE_DIR="$STATE_DIR/cache"
offsite() {
  AWS_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_KEY" \
    AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-auto}" restic "$@"
}
# [VI] aws-cli đọc kho file nội bộ. / [EN] aws-cli reads the internal file store.
local_s3() {
  AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$S3_SECRET_KEY" \
    AWS_DEFAULT_REGION="${S3_REGION:-us-east-1}" aws --endpoint-url "$S3_ENDPOINT" "$@"
}

# [VI] Ghi trạng thái ra file tạm rồi đổi tên (không ai đọc phải file viết dở). Không ghi chuỗi kết nối hay khóa.
# [EN] Write the status to a temp file then rename (readers never see a half-written file). No URLs or keys logged.
write_status() {
  mkdir -p "$STATE_DIR"
  printf '{"status":"%s","step":"%s","startedAt":"%s","finishedAt":"%s","snapshot":"%s","bytes":%s}\n' \
    "$1" "$STEP" "$STARTED_AT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${SNAPSHOT:-}" "${BYTES:-0}" \
    >"$STATUS_FILE.tmp"
  mv "$STATUS_FILE.tmp" "$STATUS_FILE"
}

on_exit() {
  code=$?
  rm -rf "$WORK"
  if [ "$code" -ne 0 ]; then
    write_status failed
    echo "[backup] THẤT BẠI ở bước / FAILED at step: $STEP" >&2
  fi
}
trap on_exit EXIT

STEP="init"
# [VI] Lần đầu: tạo kho nếu chưa có. / [EN] First run: create the repository if missing.
offsite cat config >/dev/null 2>&1 || offsite init

STEP="dump-db"
pg_dump --format=custom --compress=0 --file="$WORK/db.dump" "$BACKUP_DATABASE_URL"
pg_dumpall --roles-only --no-role-passwords --dbname="$BACKUP_DATABASE_URL" >"$WORK/roles.sql"

STEP="copy-files"
mkdir -p "$WORK/files"
local_s3 s3 sync --only-show-errors "s3://$S3_BUCKET" "$WORK/files"

STEP="upload"
offsite backup --quiet --host ttt --tag nightly --json "$WORK" >"$WORK/result.json"
SNAPSHOT=$(sed -n 's/.*"snapshot_id":"\([0-9a-f]*\)".*/\1/p' "$WORK/result.json" | tail -n 1)
BYTES=$(sed -n 's/.*"total_bytes_processed":\([0-9]*\).*/\1/p' "$WORK/result.json" | tail -n 1)

STEP="rotate"
offsite forget --quiet --host ttt --tag nightly --keep-daily "${BACKUP_KEEP_DAILY:-30}" --prune

STEP="check"
offsite check --quiet

STEP="done"
write_status ok
echo "[backup] xong / done: snapshot ${SNAPSHOT:-?}, ${BYTES:-0} bytes"
