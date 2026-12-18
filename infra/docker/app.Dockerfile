# syntax=docker/dockerfile:1.7
# [VI] Một Dockerfile cho cả 3 app và bước migrate (G1-13). Chọn bằng --target: web, realtime, worker, migrate.
#      Bước build cài toàn bộ phụ thuộc từ pnpm-lock.yaml rồi build bằng turbo; image chạy chỉ giữ phần cần thiết,
#      chạy bằng người dùng thường (không phải root). Không có bí mật nào trong image: mọi khóa lấy từ .env lúc chạy.
# [EN] One Dockerfile for the 3 apps and the migrate step (G1-13). Pick with --target: web, realtime, worker, migrate.
#      The build stage installs every dependency from pnpm-lock.yaml and builds with turbo; runtime images keep only
#      what they need and run as a non-root user. No secrets in the image: every key comes from .env at run time.
# @req 9, 10, 12 — ADR-0001

ARG NODE_IMAGE=node:24-alpine

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

# [VI] Cài và build. Cache store pnpm giữa các lần build. / [EN] Install and build, caching the pnpm store across builds.
FROM base AS build
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=@ttt/web --filter=@ttt/realtime --filter=@ttt/worker
# [VI] Chốt chặn: bản build không bao giờ được chứa file .env (bí mật). / [EN] Guard: a build must never contain a .env file.
RUN if find apps/web/.next apps/*/dist -name '.env*' 2>/dev/null | grep -q .; then \
      echo "LỖI / ERROR: .env lọt vào bản build / .env leaked into the build" >&2; exit 1; fi
# [VI] Gom app Node cùng phụ thuộc production vào một thư mục độc lập. / [EN] Bundle each Node app with prod deps only.
RUN pnpm --filter @ttt/worker --prod deploy --legacy /out/worker \
 && pnpm --filter @ttt/realtime --prod deploy --legacy /out/realtime

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 TZ=UTC
WORKDIR /app
USER node

# [VI] Web: bản standalone của Next (server.js + phụ thuộc đã lọc). / [EN] Web: Next standalone output (server.js + traced deps).
FROM runtime AS web
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
ENV PORT=3000 HOSTNAME=0.0.0.0
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO /dev/null http://127.0.0.1:3000/dang-nhap || exit 1
CMD ["node", "apps/web/server.js"]

FROM runtime AS realtime
COPY --from=build --chown=node:node /out/realtime ./
ENV PORT=3001
EXPOSE 3001
CMD ["node", "dist/index.js"]

FROM runtime AS worker
COPY --from=build --chown=node:node /out/worker ./
CMD ["node", "dist/index.js"]

# [VI] Chạy một lần mỗi lần triển khai: áp migration rồi đặt mật khẩu tài khoản DB (chạy lại không sao).
# [EN] Runs once per deploy: apply migrations, then set the DB role passwords (safe to re-run).
FROM build AS migrate
CMD ["sh", "-c", "pnpm --filter @ttt/db db:deploy && pnpm --filter @ttt/db db:roles"]
