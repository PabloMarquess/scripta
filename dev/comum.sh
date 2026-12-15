# Partes comuns de dev.sh e teste.sh: um GNOME Shell isolado da sua sessão.
# Configurações só em memória, dados em pasta própria, extensão lida direto
# do código-fonte (link simbólico), sem instalar nada.

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BASE="${XDG_CACHE_HOME:-$HOME/.cache}/scripta-dev"
DEVKIT=/usr/libexec/mutter-devkit

compilar() {
    (cd "$RAIZ" && nice -n 10 cargo build --release -j4 --quiet)
}

# $1 = pasta do XDG_DATA_HOME isolado; demais = extensões extras (pastas em dev/)
preparar_extensoes() {
    local xdg="$1"; shift
    mkdir -p "$xdg/gnome-shell/extensions"
    ln -sfn "$RAIZ/extensao" "$xdg/gnome-shell/extensions/scripta@marques.local"
    for extra in "$@"; do
        ln -sfn "$RAIZ/dev/$extra" "$xdg/gnome-shell/extensions/$extra"
    done
}

# Dados de exemplo com horários relativos a agora: uma tarefa vencida há 2 min
# (dispara aviso), uma em andamento, uma sem prazo, uma feita e duas notas,
# uma delas parada há 10 dias.
semear_dados() {
    local dir="$1" agora
    agora=$(date +%s)
    mkdir -p "$dir"
    printf 'I\t20\nU\t-1\t-1\t1\t0\ttarefas\n' > "$dir/dados.tsv"
    printf 'T\t1\tRevisar alerta do Grafana\tfazendo\t3\t0\t%s\t%s\t0\t0\t0\t0\n' $((agora-3000)) $((agora-3000)) >> "$dir/dados.tsv"
    printf 'T\t2\tEnviar relatório de custos\tafazer\t3\t%s\t%s\t0\t0\t0\t0\t0\n' $((agora-120)) $((agora-9000)) >> "$dir/dados.tsv"
    printf 'T\t3\tAtualizar currículo\tafazer\t0\t0\t%s\t0\t0\t0\t0\t0\n' $((agora-9000)) >> "$dir/dados.tsv"
    printf 'T\t4\tPagar boleto\tfeito\t0\t0\t%s\t0\t%s\t0\t0\t0\n' $((agora-9000)) $((agora-600)) >> "$dir/dados.tsv"
    printf 'N\t5\tComando do port-forward\\nkubectl port-forward svc/db 5432\t%s\t%s\t0\t0\n' $((agora-7200)) $((agora-7200)) >> "$dir/dados.tsv"
    printf 'N\t6\tSenha do wifi do escritório novo\\nrede: Escritorio-5G\t%s\t%s\t0\t0\n' $((agora-864000)) $((agora-864000)) >> "$dir/dados.tsv"
}

# Sobe a sessão de teste (barramento D-Bus próprio + Shell) num grupo de
# processos só dela, para encerrar tudo de uma vez. Isso importa: o chaveiro
# ativado na sessão de teste acha o seu chaveiro real pelo socket padrão em
# $XDG_RUNTIME_DIR/keyring, não assume o serviço de segredos, e o D-Bus de
# teste fica até 120 s esperando por ele; esperar a sessão terminar sozinha
# travava os scripts. As variáveis do chaveiro e do agente SSH não são
# repassadas, mas o socket padrão continua visível (trocar o XDG_RUNTIME_DIR
# quebraria o modo janela).
# $1 = script que trata --interno; $2 = janela|headless; demais = uuids.
iniciar_sessao() {
    local script="$1"; shift
    env -u GNOME_KEYRING_CONTROL -u SSH_AUTH_SOCK -u DBUS_SESSION_BUS_ADDRESS \
        setsid dbus-run-session -- "$script" --interno "$@" >>"${SESSAO_LOG:-$BASE/sessao.log}" 2>&1 &
    SESSAO_PID=$!
}

parar_sessao() {
    parar_shell
    [ -n "${SESSAO_PID:-}" ] || return 0
    for _ in $(seq 1 6); do
        kill -0 "$SESSAO_PID" 2>/dev/null || break
        sleep 0.5
    done
    kill -TERM -- "-$SESSAO_PID" 2>/dev/null || true
    sleep 0.5
    kill -KILL -- "-$SESSAO_PID" 2>/dev/null || true
    wait "$SESSAO_PID" 2>/dev/null || true
    SESSAO_PID=""
}

# Encerra o Shell de teste; se ele não sair em 5 s (às vezes fica esperando um
# serviço da sessão de teste, como o chaveiro), força.
parar_shell() {
    local sp
    sp=$(cat "$BASE/shell.pid" 2>/dev/null) || return 0
    [ -n "$sp" ] || return 0
    kill "$sp" 2>/dev/null || return 0
    for _ in $(seq 1 10); do
        kill -0 "$sp" 2>/dev/null || return 0
        sleep 0.5
    done
    kill -9 "$sp" 2>/dev/null || true
}

# Roda DENTRO de dbus-run-session. $1 = janela|headless; demais = uuids a ativar.
# Grava o pid do Shell em $BASE/shell.pid para quem quiser reiniciá-lo.
subir_shell() {
    local modo="$1"; shift
    local flags=(--wayland --no-x11)
    if [ "$modo" = janela ]; then
        flags+=(--devkit)
    else
        unset WAYLAND_DISPLAY DISPLAY
        flags+=(--headless --virtual-monitor 1600x1000)
    fi
    gnome-shell "${flags[@]}" > "${SHELL_LOG:-$BASE/shell.log}" 2>&1 &
    local sp=$!
    echo "$sp" > "$BASE/shell.pid"
    for _ in $(seq 1 60); do
        gdbus introspect --session --dest org.gnome.Shell --object-path /org/gnome/Shell >/dev/null 2>&1 && break
        kill -0 "$sp" 2>/dev/null || break
        sleep 0.5
    done
    sleep 1
    for uuid in "$@"; do
        gnome-extensions enable "$uuid" || echo "não ativou $uuid (veja ${SHELL_LOG:-$BASE/shell.log})"
        sleep 0.5
    done
    wait "$sp"
}
