#!/bin/bash
# Teste automático do Scripta num GNOME Shell sem tela, isolado da sua sessão:
# testes do Rust, depois o roteiro em dev/roteiro@local (cliques e teclas
# virtuais), com capturas de tela. Sai com código 1 se algo falhar.
set -euo pipefail
source "$(dirname "$0")/dev/comum.sh"

if [ "${1:-}" = --interno ]; then
    shift
    subir_shell "$@"
    exit 0
fi

echo "== Rust"
(cd "$RAIZ" && nice -n 10 cargo test --release -j4 --quiet 2>&1 | grep -E "test result|FAILED|panicked|error" )
compilar

DIR="$BASE/teste"
mkdir -p "$DIR/shots"
preparar_extensoes "$DIR/xdg" roteiro@local
semear_dados "$DIR/dados"
export GSETTINGS_BACKEND=memory XDG_DATA_HOME="$DIR/xdg" SCRIPTA_BIN="$RAIZ/target/release/scripta" \
       SCRIPTA_DIR="$DIR/dados" SCRIPTA_SHOTS="$DIR/shots" SHELL_LOG="$DIR/shell.log"

echo "== GNOME Shell sem tela"
trap parar_sessao EXIT
: > "$BASE/shell.pid"
SESSAO_LOG="$DIR/sessao.log"
: > "$SESSAO_LOG"
: > "$SHELL_LOG"   # sem isso o "FIM" da rodada anterior encerra esta cedo demais
iniciar_sessao "$0" headless scripta@marques.local roteiro@local
for _ in $(seq 1 110); do
    grep -q "TESTE: FIM" "$SHELL_LOG" 2>/dev/null && break
    kill -0 "$SESSAO_PID" 2>/dev/null || break
    sleep 1
done
parar_sessao

grep -oE "TESTE: .*" "$SHELL_LOG" | grep -v "TESTE: passo" | sed 's/^TESTE: /  /'
grep -q "TESTE: FIM" "$SHELL_LOG" || echo "  ERRO o roteiro parou em: $(grep -oE "TESTE: passo: .*" "$SHELL_LOG" | tail -1 | cut -d: -f3-)"
grep -E "JS ERROR" "$SHELL_LOG" | sed 's/^/  /' || true
echo "Capturas: $DIR/shots"
if ! grep -q "TESTE: FIM" "$SHELL_LOG" || grep -qE "TESTE: ERRO|JS ERROR" "$SHELL_LOG"; then
    echo "FALHOU (log completo: $SHELL_LOG)"
    exit 1
fi
echo "Tudo certo."
