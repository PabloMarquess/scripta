# Scripta

*Organized-ish.*

Painel flutuante de tarefas, lembretes e notas no GNOME (Wayland).

- `src/` é o núcleo em Rust, só com a biblioteca padrão. Ele guarda os dados, entende prazos
  escritos em português e decide quando avisar. Tudo pela CLI `scripta` (veja `scripta ajuda`).
- `extensao/` é a extensão do GNOME Shell (JavaScript é obrigatório nessa plataforma).
  Ela só desenha e avisa: o painel por cima das janelas, os cartões de aviso, a notificação
  do sistema e o som.

## Instalar

```bash
./instalar.sh
```

Na primeira vez, saia e entre de novo na sessão.

## Uso

- Ícone de despertador na barra de cima: mostra ou esconde o painel. O número ao lado é
  quantas tarefas estão pendentes e fica vermelho se alguma estiver atrasada.
- Arraste pelo cabeçalho para mover e pelo ◢ do canto de baixo para redimensionar. Posição
  e tamanho ficam salvos.
- Duplo clique no cabeçalho: centraliza o painel no monitor onde ele está. Atalhos de
  janela (como o Super+C do Tiling Assistant) não valem para ele: o painel é uma camada do
  GNOME Shell, não uma janela.
- Temas: as bolinhas no rodapé trocam entre Grafite, Oceano, Floresta, Vinho e Claro. A
  escolha fica salva.
- Alfinete: com ele ligado, o painel fica aberto sempre. Desligado, ele se recolhe numa
  linha quando você troca de janela (nunca some).
- Seta: recolhe o painel numa linha só ("4 a fazer · amanhã 09:00").
- X ou clique no despertador: oculta o painel; clicar no despertador de novo reabre. Se o
  despertador não estiver em nenhuma barra, o X só recolhe, para o painel não se perder.
- Digitar no painel captura o teclado enquanto o campo está em uso. Solta com Esc, clicando
  fora ou trocando de janela (Alt+Tab e Super continuam funcionando). Como rede de segurança,
  solta sozinha depois de 6 s com o ponteiro fora do painel e sem nenhuma tecla.
- Nova tarefa: escreva e tecle Enter. O prazo e a prioridade vêm do próprio texto:
  `em 30 min`, `daqui a 2 horas`, `em 1h30`, `hoje 17h`, `amanhã 9h`, `sexta às 14h`,
  `15/12 14:30`, `dia 5`, `!alta` / `!media` / `!baixa` (ou `!!!`, `!!`).
- Em cada tarefa: o quadrado marca como feita, a estrela troca a prioridade, o play marca
  "fazendo" (uma por vez). Clique no título para renomear, mudar o prazo ou apagar.
- Aviso: na hora marcada aparece um cartão no painel (Feito / Adiar 10 min / Adiar 1h), uma
  notificação do GNOME e o som de alarme. Enquanto você não responde, o aviso se repete a
  cada 5 minutos.
- Notas: escreva no campo "Nova nota" e tecle Enter; o campo já fica pronto para a próxima.
  O lápis abre o editor para nota longa (Enter pula linha; Ctrl+Enter ou Esc salva e volta).
  Clique numa nota para editar, virar tarefa, fixar, arquivar ou excluir (Excluir pede um
  segundo clique). Uma nota parada há 7 dias fica em destaque.

## Desenvolver sem sair da sessão

O GNOME carrega o JavaScript de uma extensão uma vez por login e guarda em cache:
desativar e ativar não recarrega o código. Por isso:

- Mudança em `src/` (Rust) vale na hora: o binário é chamado a cada ação do painel.
  Basta `cargo build --release` (e `./instalar.sh` para a sua sessão).
- Mudança em `extensao/` se testa num GNOME separado, sem sair da sessão:

```bash
./dev.sh
```

  Abre um GNOME de teste numa janela, com o Scripta lido direto do código e dados de exemplo
  em `~/.cache/scripta-dev/dados`. Ao salvar um arquivo de `extensao/`, ele reinicia sozinho em
  poucos segundos. `./dev.sh --dados-reais` usa os seus dados. Precisa do pacote oficial
  `mutter-dev-bin` (`sudo apt install mutter-dev-bin`).

```bash
./teste.sh
```

  Teste automático em cerca de 20 s, sem tela: testes do Rust e um roteiro que clica, digita
  e arrasta no painel com mouse e teclado virtuais (`dev/roteiro@local`), com capturas em
  `~/.cache/scripta-dev/teste/shots`.

- Só quando a mudança na extensão estiver pronta: `./instalar.sh`, depois sair e entrar.

## Importar notas que estão em arquivos

```bash
scripta importar ~/notas/*.txt
```

## Dados

`~/.local/share/scripta/dados.tsv` é texto puro. A versão anterior fica em `dados.tsv.bak`.
