# [VI] Image sao lưu (G1-13): pg_dump cùng bản với Postgres 18, restic (mã hóa AES-256, chống trùng, xoay vòng),
#      aws-cli để chép kho file. crond chạy backup.sh theo lịch BACKUP_SCHEDULE (giờ Việt Nam).
# [EN] Backup image (G1-13): pg_dump matching Postgres 18, restic (AES-256 encryption, dedup, rotation), aws-cli to
#      copy the file store. crond runs backup.sh on BACKUP_SCHEDULE (Vietnam time).
# @req 9, 12
FROM postgres:18.7-alpine
RUN apk add --no-cache restic aws-cli tzdata
COPY backup.sh restore.sh entrypoint.sh /usr/local/bin/
RUN chmod 0755 /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/entrypoint.sh \
 && mkdir -p /var/lib/ttt-backup
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["cron"]
