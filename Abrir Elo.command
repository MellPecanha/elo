#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! node -e 'require("node:sqlite")' >/dev/null 2>&1; then
  echo 'O Elo precisa do Node.js 22.13 ou superior. Instale o Node.js e abra novamente.'
  read -r '?Pressione Enter para fechar.'
  exit 1
fi
node server.cjs &
elo_pid=$!
trap 'kill "$elo_pid" 2>/dev/null' EXIT
for attempt in {1..80}; do
  if curl --silent --max-time 1 "http://127.0.0.1:${PORT:-4173}/app" | /usr/bin/grep -q 'id="record-dialog"'; then
    open "http://127.0.0.1:${PORT:-4173}/"
    break
  fi
  kill -0 "$elo_pid" 2>/dev/null || break
  sleep 0.15
done
wait "$elo_pid"
