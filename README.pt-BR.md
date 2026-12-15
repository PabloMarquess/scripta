<p align="center">
  🇺🇸 <a href="README.md">English</a> · 🇧🇷 <b>Português</b>
</p>

<p align="center">
  <img src="docs/banner.svg" alt="Scripta. Organized-ish. Write it down. You'll forget anyway." width="860">
</p>

<p align="center">
  <img alt="versão" src="https://img.shields.io/badge/vers%C3%A3o-0.1.1-7cb3f0">
  <img alt="GNOME Shell 50" src="https://img.shields.io/badge/GNOME_Shell-50-4a86cf?logo=gnome&logoColor=white">
  <img alt="Wayland" src="https://img.shields.io/badge/Wayland-pronto-3a3b40">
  <img alt="Rust" src="https://img.shields.io/badge/n%C3%BAcleo-Rust-b7410e?logo=rust&logoColor=white">
  <img alt="dependências de terceiros: 0" src="https://img.shields.io/badge/depend%C3%AAncias_de_terceiros-0-3ddc84">
  <img alt="licença MIT" src="https://img.shields.io/badge/licen%C3%A7a-MIT-efb45a">
</p>

O **Scripta** é um pequeno painel flutuante para o GNOME que deixa suas tarefas, lembretes e notas
sempre à vista. Ele fica por cima de todas as janelas, insiste até você responder um lembrete e
aponta as notas que você escreveu e esqueceu.

Nasceu de um mau hábito: anotar tudo no editor de texto e nunca mais olhar. O Scripta não vai te
deixar organizado. Vai te deixar *organized-ish*.

<p align="center">
  <img src="docs/screenshots/overview.png" alt="Scripta com a lista de tarefas e uma nota em HTML formatada" width="760">
</p>

## Destaques

| | |
|---|---|
| 📌 **Sempre por cima** | É uma camada do GNOME Shell, não uma janela: flutua sobre tudo e pode ser fixado, movido, centralizado (duplo clique no cabeçalho) e redimensionado por qualquer borda ou canto. |
| ⏰ **Lembretes que insistem** | Na hora marcada aparece um cartão no painel, uma notificação do GNOME e um som de alarme, repetidos a cada 5 minutos até você marcar como feito ou adiar. |
| ✍️ **Datas do jeito que se fala** | Escreva a tarefa como falaria, por exemplo `Ligar pro cliente em 30 min !alta`. O prazo e a prioridade saem do próprio texto. |
| ✅ **Fazendo, a fazer, feito** | Uma tarefa em andamento por vez, prioridades em estrelas coloridas, um filtro só com as estrelas e as feitas recolhidas. |
| 🗒️ **Notas que não se perdem** | Nota rápida com Enter, nota longa no editor, busca, fixar e arquivar, e destaque para notas paradas há 7 dias. Uma nota vira tarefa com um clique. |
| 🧾 **HTML nas notas** | Escreva ou cole HTML básico e a nota abre formatada: títulos, negrito, itálico, listas, código, cores, marca-texto e links clicáveis. Scripts e estilos são descartados. |
| 🎨 **Cinco temas** | Grafite, Oceano, Floresta, Vinho e Claro, trocados pelas bolinhas do rodapé. |
| 🔒 **Local e simples** | Tudo fica num único arquivo de texto na sua máquina. Sem conta, sem rede, sem telemetria. |

## Temas

<p align="center">
  <img src="docs/screenshots/themes.png" alt="Temas Oceano, Floresta, Vinho e Claro" width="900">
</p>

## Requisitos

- GNOME Shell **50** no Wayland (desenvolvido e testado no Ubuntu 26.04).
- Rust **1.85** ou mais novo, com `cargo` (o código usa a edição 2024).

## Instalar

```bash
git clone https://github.com/PabloMarquess/scripta.git
cd scripta
./install.sh
```

Depois **saia e entre de novo na sessão**. No Wayland, o GNOME só carrega uma extensão nova, ou uma
versão nova do JavaScript dela, no login.

O `install.sh` compila o núcleo, copia o binário `scripta` para `~/.local/bin` e a extensão para
`~/.local/share/gnome-shell/extensions/scripta@marques.local`, e a ativa. Ele nunca mexe nos seus
dados.

<details>
<summary><b>Desinstalar</b></summary>

```bash
gnome-extensions disable scripta@marques.local
rm ~/.local/bin/scripta
rm -r ~/.local/share/gnome-shell/extensions/scripta@marques.local
```

Suas tarefas e notas continuam em `~/.local/share/scripta/`. Apague essa pasta também se quiser
que elas sumam.

</details>

## Como usar

**Abrir e esconder.** Clique no despertador da barra de cima. Um ponto verde ao lado dele indica
que o painel está na tela. O número é quantas tarefas estão pendentes, em vermelho quando alguma
está atrasada.

**Criar uma tarefa.** Escreva e tecle Enter. O Scripta tira o prazo e a prioridade do texto:

| Você escreve | O Scripta entende |
|---|---|
| `em 30 min`, `daqui a 2 horas`, `em 1h30`, `meia hora` | daqui a 30 minutos, 2 horas, 1h30, meia hora |
| `hoje 17h`, `amanhã 9h`, `depois de amanhã` | hoje às 17h, amanhã às 9h, depois de amanhã |
| `sexta às 14h`, `15/12 14:30`, `dia 5` | sexta às 14h, 15 de dezembro às 14:30, dia 5 |
| `!alta`, `!media`, `!baixa` (ou `!!!`, `!!`) | prioridade alta, média, baixa |

**Tocar as tarefas.** O quadrado marca como feita, a estrela troca a prioridade e o play marca como
*fazendo*. Clique no título para renomear, mudar o prazo ou apagar. A estrela ao lado do campo
mostra só as tarefas com estrela.

**Anotar.** Na aba *Notas*, escreva em *Nova nota* e tecle Enter: o campo já fica pronto para a
próxima. O lápis abre o editor para notas longas (Enter pula linha, Ctrl+Enter ou Esc salva). Notas
com HTML abrem formatadas, e *Editar* mostra o código.

**Arrumar o painel.**

| Ação | Como |
|---|---|
| Mover | Arraste pelo cabeçalho |
| Centralizar no monitor atual | Duplo clique no cabeçalho |
| Redimensionar | Arraste qualquer borda ou canto |
| Deixar aberto | Alfinete. Sem ele, o painel se recolhe numa linha ao trocar de janela |
| Recolher numa linha | A seta do cabeçalho |
| Esconder | O ✕, ou o ícone na barra de cima |
| Trocar o tema | As bolinhas do rodapé |

> [!TIP]
> O painel é uma camada do GNOME Shell, não uma janela, então atalhos de janela (como
> *centralizar janela* ou os de lado a lado) não valem para ele. Use o duplo clique no cabeçalho
> para centralizar.

**Digitando.** Enquanto você digita no painel, ele segura o teclado. Solta com Esc, clicando fora
ou trocando de janela e, como rede de segurança, depois de 6 segundos com o ponteiro longe e
nenhuma tecla. Super e Alt+Tab continuam funcionando o tempo todo.

## Linha de comando

Tudo o que o painel faz passa pelo binário `scripta`, então dá para usar pelo terminal ou num script
também. `scripta ajuda` lista todos os comandos.

```bash
scripta tarefa Pagar a conta de luz amanhã 10h !alta   # cria uma tarefa
scripta nota "Ideias para o fim de semana"             # cria uma nota
scripta importar ~/notas/*.txt                          # cada arquivo de texto vira uma nota
scripta lista                                           # resumo legível
scripta estado                                          # tudo, em JSON
```

## Como funciona

```mermaid
flowchart LR
    voce([Você]) --> ext["Extensão do GNOME Shell<br/>extension/ · JavaScript"]
    ext -- "roda scripta &lt;comando&gt;" --> core["Núcleo<br/>src/ · Rust, só a biblioteca padrão"]
    core -- "uma linha de JSON" --> ext
    core <--> data[("~/.local/share/scripta/dados.tsv")]
    ext --> out["Cartão · notificação · som"]
```

- **O núcleo** (`src/`) é Rust só com a biblioteca padrão. Ele guarda os dados, entende as datas,
  converte o HTML para algo que o GNOME sabe desenhar e decide quando um lembrete vence.
- **A extensão** (`extension/`) só desenha e avisa. Extensões do GNOME Shell precisam ser em
  JavaScript, então essa parte é mantida pequena e sem código de terceiros.
- **Os dados** ficam num arquivo de texto separado por tabulações. Toda gravação é atômica, e a
  versão anterior fica em `dados.tsv.bak`.

Uma mudança no núcleo em Rust vale na hora, porque o binário roda a cada ação. Uma mudança na
extensão precisa de um novo login.

## Desenvolvimento

```bash
tests/run.sh
```

Roda os testes do Rust e depois um cenário completo num GNOME Shell separado e sem tela, que nunca
mexe na sua sessão: uma extensão de teste (`tests/driver@local`) clica, digita, arrasta e
redimensiona o painel com mouse e teclado virtuais, confere cada passo e salva capturas de tela.
Leva cerca de um minuto e sai com código 1 se algo falhar.

## Próximos passos

- **0.2** · Interface e comandos em inglês, com português como tradução; datas entendidas nas duas
  línguas; código e comentários em inglês; uma rodada de refinamento no painel.
- **Ideias** · Publicar no extensions.gnome.org e suportar versões mais novas do GNOME.

## Licença

[MIT](LICENSE) © 2026 Pablo Marques
