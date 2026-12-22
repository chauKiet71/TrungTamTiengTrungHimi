#!/bin/sh
# [VI] Gọi docker compose cho bản thử; tự thêm LiveKit Cloud khi .env đã có khóa.
# [EN] Runs docker compose for the demo; adds LiveKit Cloud once .env has its host.
cd "$(dirname "$0")/../.." || exit 1
if grep -q '^LIVEKIT_CLOUD_HOST=.' .env; then
  set -- -f infra/demo/compose.livekit-cloud.yaml "$@"
fi
exec docker compose -f compose.yaml -f compose.prod.yaml -f infra/demo/compose.instabox.yaml "$@"
