#!/bin/zsh -l
set -eu
cd -- "${0:A:h}"
if ! command -v node >/dev/null && [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
if ! command -v node >/dev/null || ! node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>24||a===24&&b>=12?0:1)"; then
  print '需要 Node.js 24.12 或更高版本。安装后再次双击此文件。'
  exit 1
fi
env_args=()
if [[ -f .env ]]; then env_args=(--env-file=.env); fi
start_script=start
if [[ "${1:-}" == --ollama ]]; then
  port="$(node "${env_args[@]}" -p 'Number(process.env.OLLAMA_PORT || 4319)')"
  url="http://localhost:${port}"
  start_script=start:ollama
else
  port="$(node "${env_args[@]}" -p 'Number(process.env.PORT || 4317)')"
  url="http://127.0.0.1:${port}"
fi
is_ready() {
  curl --noproxy '*' -fsS --max-time 2 "$url/api/status" 2>/dev/null | node -e "let s='';process.stdin.on('data',b=>s+=b).on('end',()=>{try{const r=JSON.parse(s);process.exit(typeof r.adult==='boolean'&&['demo','live','unavailable'].includes(r.mode)?0:1)}catch{process.exit(1)}})"
}
if is_ready; then
  open "$url/"
  exit 0
fi
if [[ "$start_script" == start:ollama ]] && ! curl --noproxy '*' -fsS --max-time 2 http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  if open -g -a Ollama 2>/dev/null; then
    for attempt in {1..15}; do
      if curl --noproxy '*' -fsS --max-time 1 http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then break; fi
      sleep 1
    done
  fi
fi
if [[ ! -d node_modules ]]; then npm ci; fi
npm run build
(
  for attempt in {1..30}; do
    if is_ready; then open "$url/"; break; fi
    sleep 1
  done
) &
print '保持这个窗口打开即可使用。按 Control-C 可以停止服务。'
exec npm run "$start_script"
