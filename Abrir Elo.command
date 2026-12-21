#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! node -e 'require("node:sqlite")' >/dev/null 2>&1; then
  echo 'O Elo precisa do Node.js 22.13 ou superior. Instale o Node.js e abra novamente.'
  read -r '?Pressione Enter para fechar.'
  exit 1
fi

port=${PORT:-4173}
[[ "$port" == <1-65535> ]] || { print -u2 'PORT deve ser um número entre 1 e 65535.'; exit 1; }
public_page_ready() {
  curl -fsSI --noproxy '*' --max-time 1 "$url/app" 2>/dev/null | grep -iq '^X-Elo-Features:.*attachment-corrections' &&
    curl -fsSI --noproxy '*' --max-time 1 "$url/" 2>/dev/null | grep -iq "^Content-Security-Policy:.*script-src .*'sha256-" &&
    curl -fsS --noproxy '*' --max-time 1 "$url/" 2>/dev/null | grep -q 'id="titulo-assistente"' &&
    curl -fsS --noproxy '*' --max-time 1 "$url/app" 2>/dev/null | grep -q 'id="record-dialog"'
}
while (( port <= 65535 )); do
  url="http://127.0.0.1:$port"
  if public_page_ready; then
    open "$url/"
    exit $?
  fi
  if ! lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    break
  fi
  (( port++ ))
done
(( port <= 65535 )) || { print -u2 'Nenhuma porta local disponível.'; exit 1; }

PORT="$port" node server.cjs &
elo_pid=$!
trap 'kill "$elo_pid" 2>/dev/null' EXIT
for attempt in {1..80}; do
  if public_page_ready; then
    open "$url/"
    break
  fi
  kill -0 "$elo_pid" 2>/dev/null || break
  sleep 0.15
done
wait "$elo_pid"
