#!/bin/sh
# [VI] Khôi phục từ bản sao lưu (mục 9: khôi phục trong 4 giờ, thử mỗi quý). Chạy trên máy MỚI hoặc DB trống:
#        restore.sh <snapshot|latest> --confirm
#      Cần RESTORE_DATABASE_URL trỏ tới một DB TRỐNG (tài khoản chủ schema) và biến S3_* của kho file đích.
#      Các bước: tải bản sao lưu về, tạo role, pg_restore, chép lại file vào bucket. Sau đó chạy `db:roles` (bước
#      migrate của compose) để đặt lại mật khẩu role. Không bao giờ chạy đè lên DB đang dùng: DB có bảng là dừng.
# [EN] Restore from a backup (section 9: restore within 4 hours, test quarterly). Run on a NEW machine or empty DB:
#        restore.sh <snapshot|latest> --confirm
#      Needs RESTORE_DATABASE_URL pointing at an EMPTY database (schema owner) and the target file store's S3_* vars.
#      Steps: download, create roles, pg_restore, copy files back into the bucket. Then run `db:roles` (the compose
#      migrate step) to set the role passwords again. Never overwrites a live DB: it stops if any table exists.
# @req 9, 12
set -eu

SNAPSHOT="${1:-}"
if [ -z "$SNAPSHOT" ] || [ "${2:-}" != "--confirm" ]; then
  echo "Dùng / usage: restore.sh <snapshot|latest> --confirm" >&2
  exit 2
fi
: "${RESTORE_DATABASE_URL:?cần / need RESTORE_DATABASE_URL (DB trống / empty DB)}"

export RESTIC_REPOSITORY="$BACKUP_REPOSITORY"
export RESTIC_PASSWORD="$BACKUP_PASSWORD"
WORK=$(mktemp -d /tmp/ttt-restore.XXXXXX)
trap 'rm -rf "$WORK"' EXIT

TABLES=$(psql "$RESTORE_DATABASE_URL" -tAc "select count(*) from pg_tables where schemaname = 'public'")
if [ "$TABLES" != "0" ]; then
  echo "[restore] DB đích đã có $TABLES bảng, dừng để không ghi đè / target DB has $TABLES tables, stopping" >&2
  exit 3
fi

echo "[restore] tải bản sao lưu / downloading snapshot $SNAPSHOT"
AWS_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_KEY" \
  AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-auto}" restic restore "$SNAPSHOT" --target "$WORK"
SRC=$(dirname "$(find "$WORK" -name db.dump | head -n 1)")

echo "[restore] tạo role (bỏ qua role đã có) / creating roles (existing ones are skipped)"
grep -E '^CREATE ROLE ' "$SRC/roles.sql" | while read -r line; do
  psql "$RESTORE_DATABASE_URL" -qc "$line" 2>/dev/null || true
done
grep -E '^ALTER ROLE ' "$SRC/roles.sql" | grep -v ' LOGIN' | while read -r line; do
  psql "$RESTORE_DATABASE_URL" -qc "$line" 2>/dev/null || true
done

echo "[restore] khôi phục DB / restoring the database"
pg_restore --exit-on-error --dbname="$RESTORE_DATABASE_URL" "$SRC/db.dump"

echo "[restore] chép lại file / copying files back"
AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$S3_SECRET_KEY" AWS_DEFAULT_REGION="${S3_REGION:-us-east-1}" \
  aws --endpoint-url "$S3_ENDPOINT" s3 sync --only-show-errors "$SRC/files" "s3://$S3_BUCKET"

echo "[restore] xong. Tiếp theo: chạy bước migrate (db:roles) để đặt mật khẩu role, rồi khởi động app."
echo "[restore] done. Next: run the migrate step (db:roles) to set role passwords, then start the apps."
