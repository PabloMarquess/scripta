<p align="center">
  🇺🇸 <b>English</b> · 🇧🇷 <a href="README.pt-BR.md">Português</a>
</p>

<p align="center">
  <img src="docs/banner.svg" alt="Scripta. Organized-ish. Write it down. You'll forget anyway." width="860">
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-0.1.1-7cb3f0">
  <img alt="GNOME Shell 50" src="https://img.shields.io/badge/GNOME_Shell-50-4a86cf?logo=gnome&logoColor=white">
  <img alt="Wayland" src="https://img.shields.io/badge/Wayland-ready-3a3b40">
  <img alt="Rust" src="https://img.shields.io/badge/core-Rust-b7410e?logo=rust&logoColor=white">
  <img alt="third-party dependencies: 0" src="https://img.shields.io/badge/third--party_dependencies-0-3ddc84">
  <img alt="license MIT" src="https://img.shields.io/badge/license-MIT-efb45a">
</p>

**Scripta** is a small floating panel for the GNOME desktop that keeps your tasks, reminders and
notes one glance away. It stays on top of every window, keeps nagging until you answer a reminder,
and points at the notes you wrote and forgot about.

It was born out of a bad habit: writing everything down in a text editor and never looking at it
again. Scripta won't make you organized. It makes you *organized-ish*.

<p align="center">
  <img src="docs/screenshots/overview.png" alt="Scripta showing the task list and a formatted HTML note" width="760">
</p>

> [!NOTE]
> The interface and the date phrases are in Brazilian Portuguese for now. English is planned for
> **0.2** (see the [roadmap](#roadmap)).

## Highlights

| | |
|---|---|
| 📌 **Always on top** | A layer of GNOME Shell, not a window: it floats over everything and can be pinned, moved, centered (double-click the header) and resized from any edge or corner. |
| ⏰ **Reminders that insist** | When a task is due you get a card in the panel, a GNOME notification and an alarm sound, repeated every 5 minutes until you mark it done or snooze it. |
| ✍️ **Plain-language dates** | Type the task the way you would say it, like `Ligar pro cliente em 30 min !alta`. The due date and the priority come out of the text. |
| ✅ **Doing, to do, done** | One task marked as *doing* at a time, priorities shown as colored stars, a filter for starred tasks only, and finished tasks folded away. |
| 🗒️ **Notes you won't lose** | Quick notes with Enter, long notes in an editor, search, pinning and archiving, plus a highlight on notes untouched for 7 days. A note becomes a task in one click. |
| 🧾 **HTML in notes** | Write or paste basic HTML and the note opens formatted: headings, bold, italics, lists, code, colors, highlights and clickable links. Scripts and styles are dropped. |
| 🎨 **Five themes** | Graphite, Ocean, Forest, Wine and Light, switched from the dots in the footer. |
| 🔒 **Local and plain** | Everything lives in one plain text file on your machine. No account, no network, no telemetry. |

## Themes

<p align="center">
  <img src="docs/screenshots/themes.png" alt="Ocean, Forest, Wine and Light themes" width="900">
</p>

## Requirements

- GNOME Shell **50** on Wayland (developed and tested on Ubuntu 26.04).
- Rust **1.85** or newer with `cargo` (the code uses the 2024 edition).

## Install

```bash
git clone https://github.com/PabloMarquess/scripta.git
cd scripta
./install.sh
```

Then **log out and back in**. On Wayland, GNOME only loads a new extension, or a new version of
its JavaScript, at login.

`install.sh` builds the core, copies the `scripta` binary to `~/.local/bin` and the extension to
`~/.local/share/gnome-shell/extensions/scripta@marques.local`, and enables it. It never touches
your data.

<details>
<summary><b>Uninstall</b></summary>

```bash
gnome-extensions disable scripta@marques.local
rm ~/.local/bin/scripta
rm -r ~/.local/share/gnome-shell/extensions/scripta@marques.local
```

Your tasks and notes stay in `~/.local/share/scripta/`. Delete that folder as well if you want
them gone.

</details>

## Using it

**Open and hide.** Click the alarm clock icon in the top bar. A green dot next to it means the
panel is on screen. The number is how many tasks are pending, in red when one is late.

**Add a task.** Type it and press Enter. Scripta reads the due date and the priority from the text:

| You type | Scripta understands |
|---|---|
| `em 30 min`, `daqui a 2 horas`, `em 1h30`, `meia hora` | in 30 minutes, in 2 hours, in 1h30, in half an hour |
| `hoje 17h`, `amanhã 9h`, `depois de amanhã` | today at 5 pm, tomorrow at 9 am, the day after tomorrow |
| `sexta às 14h`, `15/12 14:30`, `dia 5` | Friday at 2 pm, December 15 at 14:30, the 5th |
| `!alta`, `!media`, `!baixa` (or `!!!`, `!!`) | high, medium, low priority |

**Work through tasks.** The checkbox marks a task as done, the star cycles its priority and the
play button marks it as *doing*. Click a title to rename it, change the due date or delete it.
The star next to the input shows only starred tasks.

**Take notes.** In the *Notas* tab, type in *Nova nota* and press Enter: the field is ready for the
next one right away. The pencil opens the editor for longer notes (Enter adds a line, Ctrl+Enter or
Esc saves). Notes with HTML open formatted, and *Editar* shows the source.

**Arrange the panel.**

| Action | How |
|---|---|
| Move | Drag the header |
| Center on the current monitor | Double-click the header |
| Resize | Drag any edge or corner |
| Keep it open | Pin it. Unpinned, it collapses to one line when you switch windows |
| Collapse to one line | The arrow in the header |
| Hide | The ✕, or the icon in the top bar |
| Change theme | The dots in the footer |

> [!TIP]
> The panel is a layer of GNOME Shell, not a window, so window shortcuts (such as *center window*
> or tiling shortcuts) don't apply to it. Double-click the header to center it.

**Typing.** While you type in the panel, it holds the keyboard. It lets go when you press Esc,
click outside or switch windows, and, as a safety net, after 6 seconds with the pointer away and no
key pressed. Super and Alt+Tab keep working the whole time.

## Command line

Everything the panel does goes through the `scripta` binary, so you can use it from a terminal or
a script as well. `scripta ajuda` lists every command.

```bash
scripta tarefa Pagar a conta de luz amanhã 10h !alta   # add a task
scripta nota "Ideias para o fim de semana"             # add a note
scripta importar ~/notas/*.txt                          # each text file becomes a note
scripta lista                                           # readable summary
scripta estado                                          # everything, as JSON
```

## How it works

```mermaid
flowchart LR
    you([You]) --> ext["GNOME Shell extension<br/>extension/ · JavaScript"]
    ext -- "runs scripta &lt;command&gt;" --> core["Core<br/>src/ · Rust, std only"]
    core -- "one line of JSON" --> ext
    core <--> data[("~/.local/share/scripta/dados.tsv")]
    ext --> out["Card · notification · sound"]
```

- **The core** (`src/`) is Rust with the standard library only. It stores the data, parses the
  dates, turns HTML into something GNOME can draw and decides when a reminder is due.
- **The extension** (`extension/`) only draws and alerts. GNOME Shell extensions have to be
  JavaScript, so that part is kept small and has no third-party code.
- **The data** is a tab-separated text file. Every save is atomic, and the previous version is
  kept as `dados.tsv.bak`.

A change to the Rust core takes effect right away, since the binary runs on every action. A change
to the extension needs a new login.

## Development

```bash
tests/run.sh
```

Runs the Rust unit tests and then a full scenario in a separate, headless GNOME Shell that never
touches your session: a test extension (`tests/driver@local`) clicks, types, drags and resizes the
panel with a virtual mouse and keyboard, checks every step and saves screenshots. It takes a minute
or so and exits with code 1 if anything fails.

## Roadmap

- **0.2** · English interface and commands, with Portuguese as a translation; dates understood in
  both languages; code and comments in English; a round of polish on the panel.
- **Ideas** · Packaging for extensions.gnome.org and support for newer GNOME versions.

## License

[MIT](LICENSE) © 2026 Pablo Marques
