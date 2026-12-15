#!/bin/bash
# Abre um GNOME Shell de teste numa janela com o Scripta lido do código-fonte.
# Ao salvar um arquivo de extensao/, o Shell de teste reinicia sozinho; ao
# salvar src/*.rs, só recompila (o binário é chamado a cada ação, não precisa
# reiniciar nada). Fechar a janela encerra.
#
#   ./dev.sh               dados de exemplo em ~/.cache/scripta-dev/dados
#   ./dev.sh --dados-reais usa os seus dados de ~/.local/share/scripta
#   ./dev.sh --sem-janela  Shell sem tela (para checar o próprio script)
set -euo pipefail
source "$(dirname "$0")/dev/comum.sh"

if [ "${1:-}" = --interno ]; then
    shift
    subir_shell "$@"
    exit 0
fi

modo=janela
reais=0
for a in "$@"; do
    case "$a" in
        --dados-reais) reais=1 ;;
        --sem-janela) modo=headless ;;
        *) echo "opção desconhecida: $a"; exit 2 ;;
    esac
done

if [ "$modo" = janela ] && [ ! -x "$DEVKIT" ]; then
    echo "Falta o modo janela do GNOME (pacote oficial do Ubuntu mutter-dev-bin, ~300 KB):"
    echo "    sudo apt install mutter-dev-bin"
    exit 1
fi

compilar
mkdir -p "$BASE/dev"
preparar_extensoes "$BASE/dev/xdg"
export GSETTINGS_BACKEND=memory XDG_DATA_HOME="$BASE/dev/xdg" SCRIPTA_BIN="$RAIZ/target/release/scripta"
if [ "$reais" = 1 ]; then
    unset SCRIPTA_DIR
    echo "Usando os seus dados reais."
else
    export SCRIPTA_DIR="$BASE/dados"
    [ -f "$SCRIPTA_DIR/dados.tsv" ] || semear_dados "$SCRIPTA_DIR"
    echo "Dados de exemplo em $SCRIPTA_DIR (apague a pasta para recomeçar)."
fi
export SHELL_LOG="$BASE/dev/shell.log"

marca="$BASE/dev/.marca"
SESSAO_LOG="$BASE/dev/sessao.log"
trap 'parar_sessao; exit 0' INT TERM

while true; do
    touch "$marca"
    : > "$BASE/shell.pid"
    : > "$SHELL_LOG"
    echo "Subindo o GNOME de teste ($modo). Erros do Scripta: grep -i scripta $SHELL_LOG"
    iniciar_sessao "$0" "$modo" scripta@marques.local
    reiniciar=0
    while kill -0 "$SESSAO_PID" 2>/dev/null; do
        sleep 1
        # janela fechada: o Shell saiu, encerra a sessão sem esperar o resto
        sp=$(cat "$BASE/shell.pid" 2>/dev/null || true)
        if [ -n "$sp" ] && ! kill -0 "$sp" 2>/dev/null; then
            break
        fi
        if [ -n "$(find "$RAIZ/src" -newer "$marca" -name '*.rs' -print -quit)" ]; then
            touch "$marca"
            echo "Rust mudou: recompilando (sem reiniciar o Shell)."
            compilar || echo "Erro de compilação; o binário anterior continua em uso."
        fi
        if [ -n "$(find "$RAIZ/extensao" -newer "$marca" -type f -print -quit)" ]; then
            echo "Extensão mudou: reiniciando o GNOME de teste."
            reiniciar=1
            break
        fi
    done
    parar_sessao
    [ "$reiniciar" = 1 ] || break
done
grep -E "JS ERROR|scripta" "$SHELL_LOG" | grep -v dbus-daemon | tail -5 || true
