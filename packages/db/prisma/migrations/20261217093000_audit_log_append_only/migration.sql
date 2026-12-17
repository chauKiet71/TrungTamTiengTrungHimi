-- ─────────────────────────────────────────────────────────────
-- [VI] G1-05: audit log chỉ ghi thêm, xóa sau 12 tháng bằng cách bỏ nguyên partition theo ngày.
--      1. "AuditLog" thành bảng partition theo ngày (UTC) trên "occurredAt". Tạo sẵn 60 ngày tới.
--      2. Trigger chặn UPDATE/DELETE/TRUNCATE, áp cả cho tài khoản có quyền.
--      3. Tài khoản DB:
--         - chủ schema (người chạy migration): chỉ dùng để migrate;
--         - ttt_app: tài khoản của app, với "AuditLog" chỉ có INSERT và SELECT;
--         - retention_owner: không có quyền trên bảng nào, chỉ gọi được audit_drop_expired_partitions().
--      Mật khẩu và quyền LOGIN đặt bằng `pnpm db:roles`, không nằm trong migration.
-- [EN] G1-05: append-only audit log, purged after 12 months by dropping whole daily partitions.
--      1. "AuditLog" becomes range-partitioned by UTC day on "occurredAt". 60 days are pre-created.
--      2. A trigger blocks UPDATE/DELETE/TRUNCATE, even for privileged roles.
--      3. DB roles:
--         - schema owner (runs migrations): migrations only;
--         - ttt_app: the application role, INSERT and SELECT only on "AuditLog";
--         - retention_owner: no table privileges, may only call audit_drop_expired_partitions().
--      Passwords and LOGIN are set by `pnpm db:roles`, never in a migration.
-- @req 3M, 8.1
-- ─────────────────────────────────────────────────────────────

-- [VI] Vai trò là đối tượng của cả cụm Postgres nên tạo có điều kiện (shadow DB của Prisma chạy lại migration).
-- [EN] Roles are cluster-wide, so create them conditionally (Prisma's shadow DB replays migrations).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ttt_app') THEN
    CREATE ROLE ttt_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retention_owner') THEN
    CREATE ROLE retention_owner NOLOGIN;
  END IF;
END
$$;

-- [VI] Bảng còn rỗng (chưa có chức năng nào ghi audit), nên tạo lại dạng partition. Tên khóa và index giữ nguyên như Prisma sinh.
-- [EN] The table is still empty (nothing writes audit yet), so recreate it partitioned. Key and index names match Prisma's.
DROP TABLE "AuditLog";

CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorKind" "ActorKind" NOT NULL,
    "actorId" UUID,
    "actorRole" "Role",
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT,
    "branchId" UUID,
    "ip" TEXT,
    "correlationId" TEXT,
    "metadata" JSONB,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id","occurredAt")
) PARTITION BY RANGE ("occurredAt");

CREATE INDEX "AuditLog_actorId_occurredAt_idx" ON "AuditLog"("actorId", "occurredAt");
CREATE INDEX "AuditLog_resourceType_resourceId_occurredAt_idx" ON "AuditLog"("resourceType", "resourceId", "occurredAt");

-- ───── Chặn sửa và xóa / Block edits and deletes ─────

CREATE FUNCTION "audit_log_block_change"() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog chỉ được ghi thêm / AuditLog is append-only (% blocked)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

-- [VI] Trigger cấp dòng đặt trên bảng cha được tự chép sang mọi partition, kể cả partition tạo sau.
-- [EN] Row-level triggers on the parent are cloned onto every partition, including future ones.
CREATE TRIGGER "AuditLog_block_update_delete"
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION "audit_log_block_change"();

CREATE TRIGGER "AuditLog_block_truncate"
  BEFORE TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION "audit_log_block_change"();

-- ───── Quản lý partition / Partition management ─────

-- [VI] Tạo partition theo ngày UTC, từ hôm qua tới `days_ahead` ngày sau. Gọi lại nhiều lần không sao.
--      ttt_app không có quyền gì trên partition: app chỉ ghi qua bảng cha.
-- [EN] Creates UTC-day partitions from yesterday to `days_ahead` days ahead. Safe to call repeatedly.
--      ttt_app gets no privileges on partitions: the app only writes through the parent.
CREATE FUNCTION "audit_ensure_partitions"(days_ahead integer DEFAULT 60) RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
DECLARE
  today date := (now() AT TIME ZONE 'UTC')::date;
  d date;
  part text;
  created integer := 0;
BEGIN
  IF days_ahead < 0 OR days_ahead > 366 THEN
    RAISE EXCEPTION 'days_ahead phải từ 0 đến 366 / days_ahead must be 0..366';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('ttt.audit_partitions'));
  FOR d IN SELECT generate_series(today - 1, today + days_ahead, interval '1 day')::date LOOP
    part := 'AuditLog_p' || to_char(d, 'YYYYMMDD');
    IF to_regclass(format('public.%I', part)) IS NULL THEN
      EXECUTE format(
        'CREATE TABLE public.%I PARTITION OF public."AuditLog" FOR VALUES FROM (%L) TO (%L)',
        part,
        (d::timestamp AT TIME ZONE 'UTC'),
        ((d + 1)::timestamp AT TIME ZONE 'UTC')
      );
      EXECUTE format('REVOKE ALL ON public.%I FROM ttt_app, retention_owner, PUBLIC', part);
      created := created + 1;
    END IF;
  END LOOP;
  RETURN created;
END;
$$;

-- [VI] Bỏ mọi partition có mốc cuối ≤ now() − 12 tháng (mục 8.1), rồi tự ghi một dòng audit về lần dọn này.
--      Không nhận tham số: không ai rút ngắn được thời hạn lưu khi gọi hàm.
-- [EN] Drops every partition whose upper bound ≤ now() − 12 months (section 8.1), then audits the purge itself.
--      Takes no arguments: no caller can shorten the retention period.
CREATE FUNCTION "audit_drop_expired_partitions"() RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
DECLARE
  cutoff timestamptz := now() - interval '12 months';
  r record;
  upper_bound timestamptz;
  dropped text[] := '{}';
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ttt.audit_partitions'));
  FOR r IN
    SELECT c.relname, pg_get_expr(c.relpartbound, c.oid) AS bound
    FROM pg_inherits i
    JOIN pg_class c ON c.oid = i.inhrelid
    WHERE i.inhparent = 'public."AuditLog"'::regclass
  LOOP
    upper_bound := substring(r.bound FROM 'TO \(''([^'']+)''\)')::timestamptz;
    IF upper_bound IS NOT NULL AND upper_bound <= cutoff THEN
      EXECUTE format('DROP TABLE public.%I', r.relname);
      dropped := array_append(dropped, r.relname::text);
    END IF;
  END LOOP;

  INSERT INTO "AuditLog" ("id", "actorKind", "action", "resourceType", "metadata")
  VALUES (
    uuidv7(),
    'system',
    'audit.partitions.purged',
    'AuditLog',
    jsonb_build_object('cutoff', cutoff, 'dropped', to_jsonb(dropped))
  );
  RETURN coalesce(array_length(dropped, 1), 0);
END;
$$;

-- ───── Quyền / Privileges ─────

-- [VI] Mặc định Postgres cho PUBLIC gọi mọi hàm: thu lại hết. / [EN] Postgres lets PUBLIC execute functions by default: revoke.
REVOKE ALL ON FUNCTION "audit_log_block_change"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "outbox_notify"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "audit_ensure_partitions"(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "audit_drop_expired_partitions"() FROM PUBLIC;

GRANT USAGE ON SCHEMA public TO ttt_app, retention_owner;

-- [VI] App: đọc ghi mọi bảng nghiệp vụ. / [EN] App: read and write every business table.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ttt_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ttt_app;
-- [VI] Bảng sau này do chủ schema tạo cũng tự cấp quyền cho app. / [EN] Future tables created by the schema owner get the same grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ttt_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ttt_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- [VI] Audit log: app chỉ thêm và đọc. Bảng lịch sử migration: app không đụng. / [EN] Audit log: insert and read only. Migration history: off limits.
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON "AuditLog" FROM ttt_app;
-- [VI] Shadow DB của Prisma không có bảng này, nên chỉ thu quyền khi bảng tồn tại. / [EN] Prisma's shadow DB lacks this table, so revoke only when present.
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public._prisma_migrations FROM ttt_app';
  END IF;
END
$$;

GRANT EXECUTE ON FUNCTION "audit_ensure_partitions"(integer) TO ttt_app;
GRANT EXECUTE ON FUNCTION "audit_drop_expired_partitions"() TO retention_owner;

-- [VI] Tạo sẵn partition cho 60 ngày tới. Worker gọi lại hằng ngày (G1-15). / [EN] Pre-create 60 days. The worker tops up daily (G1-15).
SELECT "audit_ensure_partitions"(60);
