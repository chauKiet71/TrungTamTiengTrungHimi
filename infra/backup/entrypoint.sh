#!/bin/sh
# [VI] Điểm vào container sao lưu. "cron" (mặc định): chạy crond theo BACKUP_SCHEDULE. "now": sao lưu ngay một lần.
#      Lệnh khác (vd. restore.sh) thì chạy thẳng. crond không truyền biến môi trường cho tác vụ, nên ghi chúng ra một
#      file chỉ root đọc được trong /run (bộ nhớ tạm, không nằm trong bản sao lưu).
# [EN] Backup container entry point. "cron" (default): run crond on BACKUP_SCHEDULE. "now": back up once right away.
#      Anything else (e.g. restore.sh) runs as given. crond does not pass the environment to jobs, so it is written to
#      a root-only file under /run (in-memory, never part of a backup).
# @req 9, 12
set -eu

case "${1:-cron}" in
  cron)
    umask 077
    export -p >/run/backup.env
    echo "${BACKUP_SCHEDULE:-30 2 * * *} . /run/backup.env && /usr/local/bin/backup.sh >>/proc/1/fd/1 2>&1" \
      >/etc/crontabs/root
    echo "[backup] lịch / schedule: ${BACKUP_SCHEDULE:-30 2 * * *} (${TZ:-UTC})"
    exec crond -f -l 8
    ;;
  now)
    exec /usr/local/bin/backup.sh
    ;;
  *)
    exec "$@"
    ;;
esac
