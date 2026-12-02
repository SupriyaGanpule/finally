#!/usr/bin/env bash
# Start FinAlly in Docker (macOS/Linux). Idempotent.
# Usage: scripts/start_mac.sh [--build] [--no-open]
set -euo pipefail

IMAGE="finally"
CONTAINER="finally"
VOLUME="finally-data"
PORT="${PORT:-8000}"
URL="http://localhost:${PORT}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BUILD=0
OPEN=1
for arg in "$@"; do
  case "$arg" in
    --build) BUILD=1 ;;
    --no-open) OPEN=0 ;;
    -h|--help) echo "Usage: $0 [--build] [--no-open]"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 1 ;;
  esac
done

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running. Start Docker and try again." >&2
  exit 1
fi

if [ ! -f .env ]; then
  echo "No .env found; copying .env.example (add your OPENROUTER_API_KEY to .env for AI chat)."
  cp .env.example .env
fi

if [ "$BUILD" -eq 1 ] || ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "Building image '$IMAGE'..."
  docker build -t "$IMAGE" .
fi

# Replace any existing container (running or stopped) so the latest image is used.
if docker container inspect "$CONTAINER" >/dev/null 2>&1; then
  if [ "$BUILD" -eq 0 ] && [ "$(docker container inspect -f '{{.State.Running}}' "$CONTAINER")" = "true" ]; then
    echo "FinAlly is already running at $URL"
    exit 0
  fi
  docker rm -f "$CONTAINER" >/dev/null
fi

docker volume create "$VOLUME" >/dev/null
docker run -d \
  --name "$CONTAINER" \
  -p "${PORT}:8000" \
  -v "${VOLUME}:/app/db" \
  --env-file .env \
  --restart unless-stopped \
  "$IMAGE" >/dev/null

echo -n "Waiting for FinAlly to become healthy"
for _ in $(seq 1 60); do
  if curl -fsS "$URL/api/health" >/dev/null 2>&1; then
    echo
    echo "FinAlly is running at $URL"
    if [ "$OPEN" -eq 1 ]; then
      if command -v open >/dev/null 2>&1; then open "$URL"
      elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true
      fi
    fi
    exit 0
  fi
  echo -n "."
  sleep 1
done
echo
echo "FinAlly started but did not answer $URL/api/health within 60s. Check: docker logs $CONTAINER" >&2
exit 1
