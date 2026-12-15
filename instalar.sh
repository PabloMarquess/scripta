#!/bin/bash
# Compila o núcleo Rust e instala binário + extensão do GNOME Shell.
# Os dados (~/.local/share/painel) nunca são tocados aqui.
set -euo pipefail
cd "$(dirname "$0")"

nice -n 10 cargo build --release -j4
install -Dm755 target/release/painel "$HOME/.local/bin/painel"

DEST="$HOME/.local/share/gnome-shell/extensions/painel@marques.local"
mkdir -p "$DEST/src"
install -m644 extensao/metadata.json extensao/extension.js extensao/stylesheet.css "$DEST/"
install -m644 extensao/src/*.js "$DEST/src/"

# No Wayland o Shell em execução não enxerga extensão recém-copiada; nesse caso
# a extensão entra direto na lista de ativas e carrega no próximo login.
if ! gnome-extensions enable painel@marques.local 2>/dev/null; then
    atual=$(gsettings get org.gnome.shell enabled-extensions)
    case "$atual" in
        *painel@marques.local*) ;;
        "@as []"|"[]") gsettings set org.gnome.shell enabled-extensions "['painel@marques.local']" ;;
        *) gsettings set org.gnome.shell enabled-extensions "${atual%]}, 'painel@marques.local']" ;;
    esac
fi
echo "Instalado."
echo "- Mudanças no Rust (src/) já valem: o binário é chamado a cada ação."
echo "- Mudanças na extensão (extensao/) só entram na sua sessão depois de sair e entrar:"
echo "  o GNOME guarda o código JavaScript em cache e desativar/ativar não recarrega."
echo "  Para desenvolver sem isso, use ./dev.sh (GNOME de teste numa janela) e ./teste.sh."
