#!/bin/bash
# Claude Code 클라우드 세션 시작 시 의존성을 설치한다 (.claude/settings.json의 SessionStart hook).
# 로컬 PC에서는 아무 일도 하지 않는다.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

# node_modules가 없거나 package-lock.json(또는 이 스크립트)이 마지막 설치 뒤 바뀌었을 때만 npm ci.
# 해시 파일은 node_modules 안에 둬서 패키지와 함께 사라지게 한다 (node_modules는 .gitignore 대상).
hashes=node_modules/.install_pkgs.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  npm ci --no-audit --no-fund
  sha256sum scripts/install_pkgs.sh package.json package-lock.json > "$hashes"
fi
