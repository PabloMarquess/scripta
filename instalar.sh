#!/bin/bash
# Compila o núcleo Rust e instala binário + extensão do GNOME Shell.
# Os dados (~/.local/share/scripta) nunca são tocados aqui.
set -euo pipefail
cd "$(dirname "$0")"

nice -n 10 cargo build --release -j4
install -Dm755 target/release/scripta "$HOME/.local/bin/scripta"

DEST="$HOME/.local/share/gnome-shell/extensions/scripta@marques.local"
mkdir -p "$DEST/src"
install -m644 extensao/metadata.json extensao/extension.js extensao/stylesheet.css "$DEST/"
install -m644 extensao/src/*.js "$DEST/src/"

# No Wayland o Shell em execução não enxerga extensão recém-copiada; nesse caso
# a extensão entra direto na lista de ativas e carrega no próximo login.
if ! gnome-extensions enable scripta@marques.local 2>/dev/null; then
    atual=$(gsettings get org.gnome.shell enabled-extensions)
    case "$atual" in
        *scripta@marques.local*) ;;
        "@as []"|"[]") gsettings set org.gnome.shell enabled-extensions "['scripta@marques.local']" ;;
        *) gsettings set org.gnome.shell enabled-extensions "${atual%]}, 'scripta@marques.local']" ;;
    esac
fi
echo "Instalado."
echo "- Mudanças no Rust (src/) já valem: o binário é chamado a cada ação."
echo "- Mudanças na extensão (extensao/) só entram na sua sessão depois de sair e entrar:"
echo "  o GNOME guarda o código JavaScript em cache e desativar/ativar não recarrega."
echo "  Para desenvolver sem isso, use ./dev.sh (GNOME de teste numa janela) e ./teste.sh."
