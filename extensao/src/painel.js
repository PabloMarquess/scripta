// A janela flutuante: tarefas, notas e cartões de aviso.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import * as F from './formato.js';

const VERT = Clutter.Orientation.VERTICAL;
const PRIO_NOME = ['nenhuma', 'baixa', 'media', 'alta'];
const PRIO_TXT = ['sem prioridade', 'baixa', 'média', 'alta'];
const INTERVALO_SEG = 20;
const SOM = 'alarm-clock-elapsed';
// Temas: cada um é uma classe `tema-<id>` no stylesheet.css; `cor` pinta a
// bolinha do seletor no rodapé.
export const TEMAS = [
    {id: 'grafite', nome: 'Grafite', cor: '#3a3b40'},
    {id: 'oceano', nome: 'Oceano', cor: '#1d4a6e'},
    {id: 'floresta', nome: 'Floresta', cor: '#24573f'},
    {id: 'vinho', nome: 'Vinho', cor: '#6b2147'},
    {id: 'claro', nome: 'Claro', cor: '#f2f2f4'},
];
const LARG_MIN = 280;
const BORDA = 6; // largura, em px, da faixa de cada borda
const BORDA_CIMA = 4; // a de cima é mais fina para não roubar o cabeçalho

// Cursor de cada borda (no GNOME 50 o cursor é uma propriedade do ator).
const CT = Clutter.CursorType ?? {};
function cursorDaBorda(b) {
    if ((b.l && b.t) || (b.r && b.b))
        return CT.NWSE_RESIZE;
    if ((b.r && b.t) || (b.l && b.b))
        return CT.NESW_RESIZE;
    return b.l || b.r ? CT.EW_RESIZE : CT.NS_RESIZE;
}
// Sem tecla e com o ponteiro fora do painel por este tempo, a captura do
// teclado é solta sozinha.
const OCIOSO_SEG = 6;
const ALT_MIN = 240;

function rotulo(text, cls = '', extra = {}) {
    return new St.Label({text, style_class: cls, y_align: Clutter.ActorAlign.CENTER, ...extra});
}

function botaoIcone(icon, cls, aoClicar, dica = '') {
    const b = new St.Button({
        style_class: `painel-icone ${cls}`,
        child: new St.Icon({icon_name: icon, style_class: 'painel-icone-img'}),
        can_focus: true,
        accessible_name: dica,
    });
    b.connect('clicked', aoClicar);
    return b;
}

function botaoTexto(text, cls, aoClicar) {
    const b = new St.Button({label: text, style_class: `painel-botao ${cls}`, can_focus: true});
    b.connect('clicked', aoClicar);
    return b;
}

function semAcento(s) {
    return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function rolavel(conteudo, cls, lista) {
    const r = new St.ScrollView({
        style_class: cls,
        child: conteudo,
        hscrollbar_policy: St.PolicyType.NEVER,
        vscrollbar_policy: St.PolicyType.AUTOMATIC,
        overlay_scrollbars: true,
        x_expand: true,
        y_expand: true,
    });
    lista.push(r);
    return r;
}

export class Painel {
    constructor(nucleo, aoContar, temIcone) {
        this._temIcone = temIcone ?? (() => false);
        this._nucleo = nucleo;
        this._aoContar = aoContar;
        this._estado = null;
        this._ui = {x: -1, y: -1, fixado: true, recolhido: false, aba: 'tarefas', w: 0, h: 0, tema: 'grafite'};
        this._rolagens = [];
        this._aberta = null; // tarefa expandida para edição
        this._mostrarFeitas = false;
        this._nota = undefined; // undefined = lista; null = nota nova; número = editando
        this._alertas = new Map();
        this._notifs = new Map();
        this._modal = null;
        this._arrasto = null;
        this._sinais = [];

        this._montar();
        Main.layoutManager.addTopChrome(this.actor);
        this.actor.hide();

        this._sinais.push([global.display, global.display.connect('notify::focus-window', () => {
            // alfinete desligado: ao trocar de janela o painel se recolhe numa
            // linha. Nunca some: escondido não haveria como reabrir sem a barra.
            if (this._pegando)
                return;
            // outra janela ganhou o foco: o teclado é dela
            if (this._modal) {
                if (this._nota !== undefined)
                    this._salvarNota();
                this._soltarTeclado();
                return;
            }
            if (!this._ui.fixado && this.actor.visible && !this._ui.recolhido &&
                !this._arrasto && this._nota === undefined && this._alertas.size === 0) {
                this._ui.recolhido = true;
                this._aplicarUi();
            }
        })]);
        // A captura de teclado e os arrastos só valem com o painel na tela.
        // Se ele sair da tela com a captura ativa, nada mais a solta e a
        // sessão inteira trava; por isso ela é solta aqui e vigiada abaixo.
        this.actor.connect('notify::mapped', () => {
            if (!this.actor.mapped)
                this._soltarTudo();
        });
        this._vigia = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            this._vigiar();
            return GLib.SOURCE_CONTINUE;
        });

        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, INTERVALO_SEG, () => {
            this._ciclo();
            return GLib.SOURCE_CONTINUE;
        });
        this._iniciar();
    }

    // ---------- montagem ----------

    _montar() {
        // A moldura empilha o conteúdo e, por cima dele, as faixas das bordas.
        this.actor = new St.Widget({style_class: 'painel', layout_manager: new Clutter.BinLayout(), reactive: true});
        this._conteudo = new St.BoxLayout({orientation: VERT, x_expand: true, y_expand: true});
        this.actor.add_child(this._conteudo);
        this.actor.connect('key-press-event', (_a, ev) => {
            if (ev.get_key_symbol() === Clutter.KEY_Escape) {
                if (this._nota !== undefined)
                    this._fecharEditor();
                else
                    this._soltarTeclado();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        // cabeçalho (arrasta por aqui)
        this._cabeca = new St.BoxLayout({style_class: 'painel-cabeca', reactive: true, track_hover: true});
        this._cabeca.add_child(new St.Icon({icon_name: 'alarm-symbolic', style_class: 'painel-cabeca-icone'}));
        this._titulo = rotulo('Scripta', 'painel-titulo');
        this._cabeca.add_child(this._titulo);
        this._resumo = rotulo('', 'painel-resumo', {x_expand: true});
        this._cabeca.add_child(this._resumo);
        this._selo = rotulo('', 'painel-selo');
        this._cabeca.add_child(this._selo);
        this._btFixar = botaoIcone('view-pin-symbolic', 'painel-fixar', () => this._alternarFixado(), 'Fixar');
        this._btRecolher = botaoIcone('pan-down-symbolic', '', () => this._alternarRecolhido(), 'Recolher');
        this._cabeca.add_child(this._btFixar);
        this._cabeca.add_child(this._btRecolher);
        this._cabeca.add_child(botaoIcone('window-close-symbolic', '', () => this.esconder(), 'Esconder'));
        this._cabeca.connect('button-press-event', (_a, ev) => this._iniciarArrasto(ev));
        this._cabeca.connect('motion-event', (_a, ev) => this._arrastar(ev));
        this._cabeca.connect('button-release-event', () => this._soltarArrasto());
        this._conteudo.add_child(this._cabeca);

        // cartões de aviso
        this._caixaAvisos = new St.BoxLayout({orientation: VERT, style_class: 'painel-avisos'});
        this._conteudo.add_child(this._caixaAvisos);

        // corpo
        this._corpo = new St.BoxLayout({orientation: VERT, style_class: 'painel-corpo', y_expand: true});
        this._conteudo.add_child(this._corpo);

        const abas = new St.BoxLayout({style_class: 'painel-abas'});
        this._abaTarefas = botaoTexto('Tarefas', 'painel-aba', () => this._trocarAba('tarefas'));
        this._abaNotas = botaoTexto('Notas', 'painel-aba', () => this._trocarAba('notas'));
        abas.add_child(this._abaTarefas);
        abas.add_child(this._abaNotas);
        this._corpo.add_child(abas);

        this._erro = rotulo('', 'painel-erro', {visible: false});
        this._erro.clutter_text.line_wrap = true;
        this._corpo.add_child(this._erro);

        // aba tarefas
        this._vTarefas = new St.BoxLayout({orientation: VERT, y_expand: true});
        this._novaTarefa = this._entrada('Nova tarefa: ligar pro cliente em 30 min');
        this._novaTarefa.clutter_text.connect('activate', () => {
            const t = this._novaTarefa.get_text().trim();
            if (!t)
                return;
            this._novaTarefa.set_text('');
            this._acao('tarefa', t);
        });
        const barraT = new St.BoxLayout({style_class: 'painel-barra'});
        barraT.add_child(this._novaTarefa);
        this._btEstrela = botaoIcone('starred-symbolic', 'painel-mais painel-filtro', () => {
            this._soEstrela = !this._soEstrela;
            if (this._soEstrela)
                this._btEstrela.add_style_pseudo_class('checked');
            else
                this._btEstrela.remove_style_pseudo_class('checked');
            this._desenharTarefas();
        }, 'Mostrar só as tarefas com estrela');
        barraT.add_child(this._btEstrela);
        this._vTarefas.add_child(barraT);
        this._vTarefas.add_child(rotulo('em 30 min · amanhã 9h · sexta 14h · 15/12 · !alta', 'painel-dica'));
        this._listaTarefas = new St.BoxLayout({orientation: VERT});
        this._vTarefas.add_child(rolavel(this._listaTarefas, 'painel-rolagem', this._rolagens));
        this._corpo.add_child(this._vTarefas);

        // aba notas
        this._vNotas = new St.BoxLayout({orientation: VERT, y_expand: true});
        // nota rápida: escreve, Enter, e o campo já fica pronto para a próxima
        const barra = new St.BoxLayout({style_class: 'painel-barra'});
        this._novaNota = this._entrada('Nova nota: escreva e tecle Enter');
        this._novaNota.clutter_text.connect('activate', () => {
            const t = this._novaNota.get_text().trim();
            if (!t)
                return;
            this._novaNota.set_text('');
            this._acao('nota', t);
        });
        barra.add_child(this._novaNota);
        barra.add_child(botaoIcone('document-edit-symbolic', 'painel-mais', () => this._abrirEditor(null), 'Nota longa, com várias linhas'));
        this._vNotas.add_child(barra);
        this._busca = this._entrada('Buscar nas notas');
        this._busca.add_style_class_name('painel-busca');
        this._busca.clutter_text.connect('text-changed', () => this._desenharNotas());
        this._vNotas.add_child(this._busca);
        this._listaNotas = new St.BoxLayout({orientation: VERT});
        this._vNotas.add_child(rolavel(this._listaNotas, 'painel-rolagem', this._rolagens));
        this._corpo.add_child(this._vNotas);

        // editor de nota
        this._vEditor = new St.BoxLayout({orientation: VERT, y_expand: true});
        this._editor = this._entrada('Escreva a nota. A primeira linha vira o título.');
        this._editor.add_style_class_name('painel-editor');
        const ct = this._editor.clutter_text;
        ct.single_line_mode = false;
        ct.activatable = false;
        ct.line_wrap = true;
        ct.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        ct.connect('key-press-event', (_a, ev) => {
            const k = ev.get_key_symbol();
            if ((k === Clutter.KEY_Return || k === Clutter.KEY_KP_Enter) &&
                (ev.get_state() & Clutter.ModifierType.CONTROL_MASK)) {
                this._fecharEditor();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        // o St.Entry centraliza o texto quando é mais alto que ele, então a
        // altura e o fundo ficam na caixa, que também leva o clique ao editor
        const caixaEditor = new St.BoxLayout({orientation: VERT, style_class: 'painel-editor-caixa', reactive: true});
        caixaEditor.add_child(this._editor);
        caixaEditor.connect('button-press-event', () => {
            this._editor.grab_key_focus();
            this._editor.clutter_text.set_cursor_position(-1);
            return Clutter.EVENT_STOP;
        });
        this._rolEditor = rolavel(caixaEditor, 'painel-rolagem-editor', this._rolagens);
        this._vEditor.add_child(this._rolEditor);
        // nota com HTML: visualização formatada (o núcleo converte para a
        // marcação do Pango) e um botão por link
        this._vista = new St.Label({style_class: 'painel-vista', x_expand: true});
        this._vista.clutter_text.line_wrap = true;
        this._vista.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        this._vistaLinks = new St.BoxLayout({orientation: VERT, style_class: 'painel-vista-links'});
        const caixaVista = new St.BoxLayout({orientation: VERT, style_class: 'painel-editor-caixa painel-vista-caixa'});
        caixaVista.add_child(this._vista);
        caixaVista.add_child(this._vistaLinks);
        this._rolVista = rolavel(caixaVista, 'painel-rolagem-editor', this._rolagens);
        this._vEditor.add_child(this._rolVista);
        this._dicaEditor = rotulo('Enter pula linha · Ctrl+Enter ou Esc salva e volta · aceita HTML básico', 'painel-dica');
        this._vEditor.add_child(this._dicaEditor);
        const acoes = new St.BoxLayout({style_class: 'painel-acoes'});
        acoes.add_child(botaoTexto('Salvar e voltar', 'painel-primario', () => this._fecharEditor()));
        this._btVista = botaoTexto('Visualizar', '', () => this._alternarVista());
        acoes.add_child(this._btVista);
        this._btVirar = botaoTexto('Virar tarefa', '', () => this._virarTarefa());
        acoes.add_child(this._btVirar);
        this._vEditor.add_child(acoes);
        this._acoesNota = new St.BoxLayout({style_class: 'painel-acoes'});
        this._btFixarNota = botaoTexto('Fixar', '', () => this._fixarNota());
        this._btArquivar = botaoTexto('Arquivar', '', () => this._arquivarNota());
        this._btExcluir = botaoTexto('Excluir', 'painel-perigo', () => this._excluirNota());
        this._acoesNota.add_child(this._btFixarNota);
        this._acoesNota.add_child(this._btArquivar);
        this._acoesNota.add_child(this._btExcluir);
        this._vEditor.add_child(this._acoesNota);
        this._corpo.add_child(this._vEditor);

        // alça de redimensionar, no canto de baixo
        const rodape = new St.BoxLayout({style_class: 'painel-rodape'});
        this._amostras = new Map();
        for (const t of TEMAS) {
            const b = new St.Button({style_class: 'painel-amostra', can_focus: true, accessible_name: `Tema ${t.nome}`,
                y_align: Clutter.ActorAlign.CENTER, style: `background-color: ${t.cor};`});
            b.connect('clicked', () => this._trocarTema(t.id));
            this._amostras.set(t.id, b);
            rodape.add_child(b);
        }
        rodape.add_child(new St.Widget({x_expand: true}));
        this._alca = new St.Label({text: '◢', style_class: 'painel-alca', reactive: true, track_hover: true,
            accessible_name: 'Arraste para redimensionar'});
        this._alca.connect('button-press-event', (_a, ev) => this._iniciarArrasto(ev, 'tamanho'));
        this._alca.connect('motion-event', (_a, ev) => this._arrastar(ev));
        this._alca.connect('button-release-event', () => this._soltarArrasto());
        rodape.add_child(this._alca);
        this._corpo.add_child(rodape);
        this._montarBordas();
    }

    _entrada(dica) {
        const e = new St.Entry({style_class: 'painel-entrada', hint_text: dica, can_focus: true, x_expand: true});
        e.clutter_text.connect('key-focus-in', () => {
            if (!this._soltando)
                this._pegarTeclado(e);
        });
        return e;
    }

    // ---------- teclado ----------
    // Uma camada do Shell só recebe teclado com uma captura modal: ela dura
    // enquanto se digita e solta ao clicar fora, com Esc ou ao esconder.

    _fora(x, y) {
        const [ax, ay] = this.actor.get_transformed_position();
        const [w, h] = this.actor.get_transformed_size();
        return x < ax || y < ay || x > ax + w || y > ay + h;
    }

    _pegarTeclado(entrada) {
        // _pegando: pedir a captura mexe no foco, o que chamaria isto de novo
        // antes de a primeira captura ficar registrada; a segunda ficaria sem
        // dono e nada mais a soltaria.
        if (this._modal || this._pegando || !this.actor.mapped || !this.actor.visible)
            return;
        // NORMAL mantém os atalhos do sistema (Super, Alt+Tab) funcionando
        // enquanto se digita: sempre há uma saída pelo teclado.
        let grab = null;
        this._pegando = true;
        try {
            grab = Main.pushModal(this.actor, {actionMode: Shell.ActionMode.NORMAL});
        } finally {
            this._pegando = false;
        }
        if (!grab)
            return;
        this._modal = grab;
        this._ultimaTecla = GLib.get_monotonic_time();
        this._foraDesde = 0;
        entrada.grab_key_focus();
        // Clique fora solta. O filtro vê todo evento antes de a captura decidir
        // para quem ele vai, então não depende de o clique chegar ao painel;
        // o captured-event fica como segunda via.
        const aoEvento = ev => {
            const tipo = ev.type();
            if (tipo === Clutter.EventType.KEY_PRESS) {
                this._ultimaTecla = GLib.get_monotonic_time();
            } else if (tipo === Clutter.EventType.BUTTON_PRESS || tipo === Clutter.EventType.TOUCH_BEGIN) {
                if (this._fora(...ev.get_coords())) {
                    if (this._nota !== undefined)
                        this._salvarNota();
                    this._soltarTeclado();
                }
            }
            return Clutter.EVENT_PROPAGATE;
        };
        try {
            this._filtroId = Clutter.Event.add_filter(global.stage, aoEvento);
        } catch (e) {
            console.error(`scripta: filtro de eventos indisponível: ${e.message}`);
        }
        this._capturaId = this.actor.connect('captured-event', (_a, ev) => aoEvento(ev));
    }

    _soltarTeclado() {
        if (!this._modal)
            return;
        if (this._filtroId) {
            Clutter.Event.remove_filter(this._filtroId);
            this._filtroId = 0;
        }
        if (this._capturaId) {
            this.actor.disconnect(this._capturaId);
            this._capturaId = 0;
        }
        const grab = this._modal;
        this._modal = null;
        // o foco sai do campo ANTES de soltar: assim o Shell não tem um campo
        // nosso para devolver o foco (o que recapturaria o teclado)
        this._soltando = true;
        try {
            global.stage.set_key_focus(null);
            try {
                Main.popModal(grab);
            } catch (e) {
                console.error(`scripta: popModal falhou: ${e.message}`);
                try {
                    grab.dismiss();
                } catch (_) {}
            }
            global.stage.set_key_focus(null);
        } finally {
            this._soltando = false;
        }
    }

    _soltarTudo() {
        this._soltarTeclado();
        if (this._arrasto) {
            try {
                this._arrasto.grab.dismiss();
            } catch (_) {}
            this._arrasto = null;
        }
    }

    // Rede de segurança a cada segundo: nenhuma captura sobrevive com o
    // painel fora da tela, com o foco fora dele, com um arrasto parado, nem
    // com o ponteiro longe e o teclado quieto por OCIOSO_SEG.
    _vigiar() {
        if (this._modal) {
            const agora = GLib.get_monotonic_time();
            const foco = global.stage.get_key_focus();
            const [x, y] = global.get_pointer();
            if (!this._fora(x, y))
                this._foraDesde = 0;
            else if (!this._foraDesde)
                this._foraDesde = agora;
            const limite = OCIOSO_SEG * 1000000;
            const ocioso = this._foraDesde && agora - this._foraDesde > limite && agora - this._ultimaTecla > limite;
            if (!this.actor.mapped || !this.actor.visible || !foco || !this.actor.contains(foco) || ocioso) {
                if (ocioso && this._nota !== undefined)
                    this._salvarNota();
                this._soltarTeclado();
            }
        }
        if (this._arrasto && GLib.get_monotonic_time() - this._arrasto.ultimo > 8 * 1000000)
            this._soltarArrasto();
    }

    // ---------- arrastar ----------

    _iniciarArrasto(ev, tipo = 'mover') {
        if (ev.get_button() !== 1)
            return Clutter.EVENT_PROPAGATE;
        const origem = tipo === 'mover' ? this._cabeca : this._alca;
        let a = global.stage.get_event_actor(ev);
        while (a && a !== origem) {
            if (a instanceof St.Button)
                return Clutter.EVENT_PROPAGATE;
            a = a.get_parent();
        }
        if (this._arrasto)
            this._soltarArrasto();
        const [x, y] = ev.get_coords();
        if (tipo === 'mover') {
            // duplo clique: dois apertos em até 400 ms quase no mesmo ponto
            const agora = GLib.get_monotonic_time();
            const u = this._ultimoClique;
            this._ultimoClique = {t: agora, x, y};
            if (u && agora - u.t < 400000 && Math.abs(x - u.x) < 6 && Math.abs(y - u.y) < 6) {
                this._ultimoClique = null;
                this.centralizar();
                return Clutter.EVENT_STOP;
            }
        }
        this._arrasto = {
            tipo,
            dx: x - this.actor.x, dy: y - this.actor.y,
            x0: x, y0: y, w0: this.actor.width, h0: this.actor.height,
            ultimo: GLib.get_monotonic_time(),
            grab: global.stage.grab(origem),
        };
        return Clutter.EVENT_STOP;
    }

    _arrastar(ev) {
        const g = this._arrasto;
        if (!g)
            return Clutter.EVENT_PROPAGATE;
        g.ultimo = GLib.get_monotonic_time();
        const [x, y] = ev.get_coords();
        if (g.tipo === 'mover') {
            this._posicionar(x - g.dx, y - g.dy);
        } else {
            const mon = Main.layoutManager.findMonitorForActor(this.actor) || Main.layoutManager.primaryMonitor;
            this._ui.w = Math.round(Math.max(LARG_MIN, Math.min(g.w0 + x - g.x0, mon.width)));
            this._ui.h = Math.round(Math.max(ALT_MIN, Math.min(g.h0 + y - g.y0, mon.height)));
            this._aplicarTamanho();
        }
        return Clutter.EVENT_STOP;
    }

    _soltarArrasto() {
        if (!this._arrasto)
            return Clutter.EVENT_PROPAGATE;
        try {
            this._arrasto.grab.dismiss();
        } catch (_) {}
        this._arrasto = null;
        this._ui.x = Math.round(this.actor.x);
        this._ui.y = Math.round(this.actor.y);
        this._salvarUi();
        return Clutter.EVENT_STOP;
    }

    // ---------- redimensionar pelas bordas ----------
    // Oito faixas finas (4 lados e 4 cantos) por cima do conteúdo. Cada uma
    // tem o seu cursor e puxa o lado em que está.

    _montarBordas() {
        const INI = Clutter.ActorAlign.START, FIM = Clutter.ActorAlign.END, TUDO = Clutter.ActorAlign.FILL;
        const CANTO = 12;
        this._bordas = [];
        const faixa = (b, x_align, y_align, w, h) => {
            const f = new St.Widget({reactive: true, x_expand: true, y_expand: true, x_align, y_align});
            if (w)
                f.set_width(w);
            if (h)
                f.set_height(h);
            const c = cursorDaBorda(b);
            if (c !== undefined && f.set_cursor_type)
                f.set_cursor_type(c);
            f.connect('button-press-event', (_a, ev) => this._iniciarBorda(ev, b, f));
            f.connect('motion-event', (_a, ev) => {
                if (this._arrasto?.tipo !== 'borda')
                    return Clutter.EVENT_PROPAGATE;
                this._redimensionarBorda(ev);
                return Clutter.EVENT_STOP;
            });
            f.connect('button-release-event', () =>
                this._arrasto?.tipo === 'borda' ? this._soltarArrasto() : Clutter.EVENT_PROPAGATE);
            f._vertical = !!(b.t || b.b);
            this._bordas.push(f);
            this.actor.add_child(f);
        };
        const n = {l: false, r: false, t: false, b: false};
        faixa({...n, l: true}, INI, TUDO, BORDA, 0);
        faixa({...n, r: true}, FIM, TUDO, BORDA, 0);
        faixa({...n, t: true}, TUDO, INI, 0, BORDA_CIMA);
        faixa({...n, b: true}, TUDO, FIM, 0, BORDA);
        // os cantos vêm por último para ficar por cima dos lados
        faixa({...n, l: true, t: true}, INI, INI, CANTO, CANTO);
        faixa({...n, r: true, t: true}, FIM, INI, CANTO, BORDA_CIMA);
        faixa({...n, l: true, b: true}, INI, FIM, CANTO, CANTO);
        faixa({...n, r: true, b: true}, FIM, FIM, CANTO, BORDA);
    }

    _iniciarBorda(ev, b, faixa) {
        if (ev.get_button() !== 1)
            return Clutter.EVENT_PROPAGATE;
        if (this._arrasto)
            this._soltarArrasto();
        const [x, y] = ev.get_coords();
        this._arrasto = {
            tipo: 'borda', b, x0: x, y0: y,
            ax: this.actor.x, ay: this.actor.y, w0: this.actor.width,
            h0: this._ui.recolhido ? (this._ui.h || 480) : this.actor.height,
            ultimo: GLib.get_monotonic_time(),
            grab: global.stage.grab(faixa),
        };
        return Clutter.EVENT_STOP;
    }

    _redimensionarBorda(ev) {
        const g = this._arrasto;
        g.ultimo = GLib.get_monotonic_time();
        const [x, y] = ev.get_coords();
        const mon = Main.layoutManager.findMonitorForActor(this.actor) || Main.layoutManager.primaryMonitor;
        const lim = (v, min, max) => Math.round(Math.max(min, Math.min(v, max)));
        const dx = x - g.x0, dy = y - g.y0;
        const w = lim(g.b.r ? g.w0 + dx : g.b.l ? g.w0 - dx : g.w0, LARG_MIN, mon.width);
        const h = lim(g.b.b ? g.h0 + dy : g.b.t ? g.h0 - dy : g.h0, ALT_MIN, mon.height);
        this._ui.w = w;
        this._ui.h = h;
        // pela esquerda ou por cima, a borda oposta fica parada
        this._aplicarTamanho();
        this.actor.set_position(g.b.l ? g.ax + g.w0 - w : g.ax, g.b.t ? g.ay + g.h0 - h : g.ay);
    }

    // Duplo clique no cabeçalho: centro do monitor onde o painel está.
    centralizar() {
        const mon = Main.layoutManager.findMonitorForActor(this.actor) || Main.layoutManager.primaryMonitor;
        this._posicionar(mon.x + (mon.width - this.actor.width) / 2, mon.y + (mon.height - this.actor.height) / 2);
        this._ui.x = Math.round(this.actor.x);
        this._ui.y = Math.round(this.actor.y);
        this._salvarUi();
    }

    _trocarTema(id) {
        this._ui.tema = id;
        this._aplicarUi();
        this._salvarUi();
    }

    _aplicarTamanho() {
        const u = this._ui;
        const proprio = u.w > 0 && u.h > 0;
        this.actor.set_width(proprio ? u.w : -1);
        this.actor.set_height(proprio && !u.recolhido ? u.h : -1);
        // com tamanho próprio as listas ocupam a altura toda, sem o teto do CSS
        const estilo = proprio ? 'max-height: 100000px;' : '';
        for (const r of this._rolagens)
            r.set_style(estilo);
        this.actor.set_style(proprio ? 'max-height: 100000px;' : '');
    }

    _posicionar(x, y) {
        const mon = Main.layoutManager.findMonitorForActor(this.actor) || Main.layoutManager.primaryMonitor;
        const area = Main.layoutManager.getWorkAreaForMonitor(mon.index);
        const telas = Main.layoutManager.monitors;
        const minX = Math.min(...telas.map(m => m.x));
        const maxX = Math.max(...telas.map(m => m.x + m.width));
        const minY = Math.min(...telas.map(m => m.y));
        const maxY = Math.max(...telas.map(m => m.y + m.height));
        const w = this.actor.width || 340;
        x = Math.max(minX, Math.min(x, maxX - w));
        y = Math.max(Math.max(minY, area.y - 40), Math.min(y, maxY - 40));
        this.actor.set_position(Math.round(x), Math.round(y));
    }

    // ---------- estado ----------

    async _iniciar() {
        if (!this._nucleo.existe()) {
            this._mostrarErro('Não achei o binário ~/.local/bin/scripta. Rode "cargo build --release" e copie para lá.');
            this.mostrar();
            return;
        }
        await this._atualizar();
        const u = this._estado?.ui;
        if (u) {
            this._ui = {w: 0, h: 0, tema: 'grafite', ...u};
            if (!TEMAS.some(t => t.id === this._ui.tema))
                this._ui.tema = 'grafite';
            if (!['tarefas', 'notas'].includes(this._ui.aba))
                this._ui.aba = 'tarefas';
        }
        if (this._ui.x < 0) {
            const m = Main.layoutManager.primaryMonitor;
            this._ui.x = m.x + m.width - 380;
            this._ui.y = m.y + 80;
        }
        this._aplicarUi();
        if (this._ui.fixado)
            this.mostrar();
        this._ciclo();
    }

    async _atualizar() {
        try {
            this._estado = await this._nucleo.chamar('estado');
            this._mostrarErro('');
        } catch (e) {
            this._mostrarErro(e.message);
            return;
        }
        this._desenhar();
    }

    async _acao(...args) {
        try {
            await this._nucleo.chamar(...args);
        } catch (e) {
            this._mostrarErro(e.message);
            return null;
        }
        await this._atualizar();
        return true;
    }

    async _ciclo() {
        if (!this._nucleo.existe())
            return;
        let r;
        try {
            r = await this._nucleo.chamar('avisos');
        } catch (e) {
            this._mostrarErro(e.message);
            return;
        }
        for (const t of r.avisos || []) {
            this._alertas.set(t.id, t);
            this._notificar(t);
        }
        if ((r.avisos || []).length) {
            this._tocar();
            this.mostrar();
        }
        await this._atualizar();
    }

    _mostrarErro(msg) {
        this._erro.text = msg;
        this._erro.visible = !!msg;
    }

    // ---------- desenho ----------

    _desenhar() {
        const e = this._estado;
        if (!e)
            return;
        // cartões que perderam o motivo (feita, adiada, prazo mudou) somem
        for (const [id] of this._alertas) {
            const t = e.tarefas.find(x => x.id === id);
            if (!t || t.estado === 'feito' || !t.prazo || t.prazo > e.agora || t.adiado > e.agora) {
                this._alertas.delete(id);
                this._notifs.get(id)?.destroy();
                this._notifs.delete(id);
            }
        }
        this._desenharAvisos();
        this._desenharTarefas();
        this._desenharNotas();
        this._desenharResumo();
        this._aplicarUi();
    }

    _desenharResumo() {
        const e = this._estado;
        const pend = e.tarefas.filter(t => t.estado !== 'feito');
        const atras = pend.filter(t => t.atrasada).length;
        const prox = pend.filter(t => t.prazo > e.agora).sort((a, b) => a.prazo - b.prazo)[0];
        const partes = [`${pend.length} a fazer`];
        if (prox)
            partes.push(F.prazo(prox.prazo, e.agora));
        this._resumo.text = partes.join(' · ');
        this._selo.text = atras ? `${atras} atrasada${atras > 1 ? 's' : ''}` : '';
        this._selo.visible = atras > 0;
        this._aoContar?.(pend.length, atras);
    }

    _desenharAvisos() {
        this._caixaAvisos.destroy_all_children();
        const agora = this._estado?.agora ?? 0;
        for (const t of this._alertas.values()) {
            const cartao = new St.BoxLayout({style_class: 'painel-aviso', orientation: VERT});
            const topo = new St.BoxLayout();
            topo.add_child(new St.Icon({icon_name: 'alarm-symbolic', style_class: 'painel-aviso-icone'}));
            const txt = new St.BoxLayout({orientation: VERT, x_expand: true});
            txt.add_child(rotulo(t.titulo, 'painel-aviso-titulo'));
            const atual = this._estado?.tarefas.find(x => x.id === t.id) || t;
            txt.add_child(rotulo(`${F.prazo(atual.prazo, agora)} · ${PRIO_TXT[atual.prio]}`, 'painel-meta'));
            topo.add_child(txt);
            cartao.add_child(topo);
            const bts = new St.BoxLayout({style_class: 'painel-acoes'});
            bts.add_child(botaoTexto('Feito', 'painel-primario', () => this._acao('estado-tarefa', t.id, 'feito')));
            bts.add_child(botaoTexto('Adiar 10 min', '', () => this._acao('adiar', t.id, 10)));
            bts.add_child(botaoTexto('Adiar 1h', '', () => this._acao('adiar', t.id, 60)));
            cartao.add_child(bts);
            this._caixaAvisos.add_child(cartao);
        }
        this._caixaAvisos.visible = this._alertas.size > 0;
    }

    _desenharTarefas() {
        const e = this._estado;
        this._listaTarefas.destroy_all_children();
        const fazendo = e.tarefas.filter(t => t.estado === 'fazendo');
        const afazer = e.tarefas.filter(t => t.estado === 'afazer').sort((a, b) =>
            (b.atrasada - a.atrasada) || (b.prio - a.prio) ||
            ((a.prazo || Infinity) - (b.prazo || Infinity)) || (a.criado - b.criado));
        const feitas = e.tarefas.filter(t => t.estado === 'feito').sort((a, b) => b.feito_em - a.feito_em);
        if (this._soEstrela) {
            // só as com estrela (qualquer prioridade); as listas já vêm por prioridade
            for (const l of [fazendo, afazer, feitas]) {
                const f = l.filter(t => t.prio > 0);
                l.length = 0;
                l.push(...f);
            }
        }

        const secao = (txt, aoClicar) => {
            const s = aoClicar
                ? botaoTexto(txt, 'painel-secao painel-secao-botao', aoClicar)
                : rotulo(txt, 'painel-secao');
            if (aoClicar)
                s.x_align = Clutter.ActorAlign.START;
            this._listaTarefas.add_child(s);
        };
        if (fazendo.length) {
            secao('Fazendo');
            fazendo.forEach(t => this._listaTarefas.add_child(this._linhaTarefa(t)));
        }
        secao(afazer.length ? 'A fazer' : this._soEstrela ? 'Nenhuma pendente com estrela' : 'Nada pendente');
        afazer.forEach(t => this._listaTarefas.add_child(this._linhaTarefa(t)));
        if (feitas.length) {
            secao(`Feito ${this._mostrarFeitas ? '▾' : '▸'} ${feitas.length}`, () => {
                this._mostrarFeitas = !this._mostrarFeitas;
                this._desenharTarefas();
            });
            if (this._mostrarFeitas)
                feitas.forEach(t => this._listaTarefas.add_child(this._linhaTarefa(t)));
        }
    }

    _linhaTarefa(t) {
        const e = this._estado;
        const linha = new St.BoxLayout({style_class: `painel-linha painel-${t.estado}`, orientation: VERT});
        const topo = new St.BoxLayout();

        const feito = t.estado === 'feito';
        topo.add_child(botaoIcone(feito ? 'checkbox-checked-symbolic' : 'checkbox-symbolic', 'painel-check',
            () => this._acao('estado-tarefa', t.id, feito ? 'afazer' : 'feito'), feito ? 'Reabrir' : 'Marcar como feita'));

        const texto = new St.BoxLayout({orientation: VERT, x_expand: true});
        const titulo = rotulo(t.titulo, 'painel-tarefa-titulo');
        titulo.clutter_text.line_wrap = true;
        texto.add_child(titulo);
        let meta = '';
        if (feito)
            meta = `feita ${F.quando(t.feito_em, e.agora)}`;
        else if (t.estado === 'fazendo')
            meta = `começou ${F.quando(t.iniciado, e.agora)}`;
        if (!feito && t.prazo) {
            const p = F.prazo(t.prazo, e.agora);
            meta = meta ? `${meta} · ${p}` : p;
            if (t.adiado > e.agora)
                meta += ` · adiada até ${F.quando(t.adiado, e.agora).replace(/^hoje /, '')}`;
        }
        if (meta)
            texto.add_child(rotulo(meta, t.atrasada ? 'painel-meta painel-atrasada' : 'painel-meta'));
        const area = new St.Button({child: texto, x_expand: true, style_class: 'painel-area', can_focus: true});
        area.connect('clicked', () => {
            this._aberta = this._aberta === t.id ? null : t.id;
            this._desenharTarefas();
        });
        topo.add_child(area);

        if (!feito) {
            topo.add_child(botaoIcone('starred-symbolic', `painel-prio painel-prio-${t.prio}`,
                () => this._acao('prioridade', t.id, PRIO_NOME[(t.prio + 1) % 4]), `Prioridade: ${PRIO_TXT[t.prio]}`));
            const fazendo = t.estado === 'fazendo';
            topo.add_child(botaoIcone(fazendo ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic',
                fazendo ? 'painel-play-ativo' : '',
                () => this._acao('estado-tarefa', t.id, fazendo ? 'afazer' : 'fazendo'),
                fazendo ? 'Pausar' : 'Estou fazendo'));
        }
        linha.add_child(topo);

        if (this._aberta === t.id)
            linha.add_child(this._detalhe(t));
        return linha;
    }

    _detalhe(t) {
        const caixa = new St.BoxLayout({orientation: VERT, style_class: 'painel-detalhe'});
        const nome = this._entrada('Título');
        nome.set_text(t.titulo);
        nome.clutter_text.connect('activate', () => {
            const v = nome.get_text().trim();
            if (v && v !== t.titulo)
                this._acao('renomear', t.id, v);
        });
        caixa.add_child(nome);
        const prazo = this._entrada(t.prazo ? 'Novo prazo (em 1h, amanhã 9h, nenhum)' : 'Prazo: em 1h, amanhã 9h, sexta 14h');
        prazo.clutter_text.connect('activate', () => {
            const v = prazo.get_text().trim();
            if (v)
                this._acao('prazo', t.id, v);
        });
        caixa.add_child(prazo);
        const bts = new St.BoxLayout({style_class: 'painel-acoes'});
        if (t.prazo && t.estado !== 'feito')
            bts.add_child(botaoTexto('Sem prazo', '', () => this._acao('prazo', t.id, 'nenhum')));
        bts.add_child(botaoTexto('Apagar', 'painel-perigo', () => {
            this._aberta = null;
            this._acao('apagar-tarefa', t.id);
        }));
        caixa.add_child(bts);
        return caixa;
    }

    _desenharNotas() {
        const e = this._estado;
        if (!e)
            return;
        this._listaNotas.destroy_all_children();
        const busca = semAcento(this._busca.get_text().trim());
        const notas = e.notas.filter(n => !busca || semAcento(n.plano ?? n.texto).includes(busca));
        if (!notas.length) {
            this._listaNotas.add_child(rotulo(busca ? 'Nenhuma nota com esse texto' : 'Anote aqui em vez do editor de texto: + para começar',
                'painel-secao'));
            return;
        }
        for (const n of notas) {
            const caixa = new St.BoxLayout({orientation: VERT, x_expand: true});
            const txt = n.plano ?? n.texto;
            const tit = rotulo(`${n.fixada ? '★ ' : ''}${F.primeiraLinha(txt)}`, 'painel-tarefa-titulo');
            caixa.add_child(tit);
            const resto = txt.split('\n').filter(s => s.trim()).slice(1, 3).join(' · ');
            if (resto) {
                const r = rotulo(resto, 'painel-meta');
                r.clutter_text.ellipsize = Pango.EllipsizeMode.END;
                caixa.add_child(r);
            }
            if (n.parada)
                caixa.add_child(rotulo(`parada há ${F.dias(e.agora - n.atualizado)} dias: virar tarefa, fixar ou arquivar`, 'painel-meta painel-parada'));
            else
                caixa.add_child(rotulo(F.quando(n.atualizado, e.agora), 'painel-meta'));
            const b = new St.Button({child: caixa, style_class: `painel-linha painel-nota${n.parada ? ' painel-nota-parada' : ''}`,
                x_expand: true, can_focus: true});
            b.connect('clicked', () => this._abrirEditor(n.id));
            this._listaNotas.add_child(b);
        }
    }

    // ---------- notas ----------

    _abrirEditor(id) {
        this._nota = id;
        const n = id === null ? null : this._estado.notas.find(x => x.id === id);
        this._editor.set_text(n ? n.texto : '');
        this._btVirar.visible = this._acoesNota.visible = !!n;
        this._confirmarExclusao(false);
        this._btFixarNota.label = n?.fixada ? 'Desafixar' : 'Fixar';
        // nota com HTML abre já formatada; "Editar" mostra o código
        this._vendo = !!n?.html;
        this._aplicarVista(n);
        this._aplicarUi();
        if (!this._vendo)
            this._editor.grab_key_focus();
    }

    _aplicarVista(n) {
        const vendo = this._vendo;
        this._rolEditor.visible = this._dicaEditor.visible = !vendo;
        this._rolVista.visible = vendo;
        this._btVista.label = vendo ? 'Editar' : 'Visualizar';
        this._vistaLinks.destroy_all_children();
        if (!vendo)
            return;
        const marcacao = n?.marcacao ?? GLib.markup_escape_text(n?.texto ?? '', -1);
        let ok = false;
        try {
            [ok] = Pango.parse_markup(marcacao, -1, '');
        } catch (_) {}
        if (ok)
            this._vista.clutter_text.set_markup(marcacao);
        else
            this._vista.clutter_text.set_text(n?.plano ?? n?.texto ?? '');
        for (const l of n?.links ?? []) {
            const b = botaoTexto(`↗ ${l.t.length > 40 ? `${l.t.slice(0, 39)}…` : l.t}`, 'painel-link', () => {
                try {
                    Gio.AppInfo.launch_default_for_uri(l.u, global.create_app_launch_context(0, -1));
                } catch (e) {
                    this._mostrarErro(`Não consegui abrir o link: ${e.message}`);
                }
            });
            b.accessible_name = l.u;
            b.x_align = Clutter.ActorAlign.START;
            this._vistaLinks.add_child(b);
        }
    }

    async _alternarVista() {
        if (this._vendo) {
            this._vendo = false;
            this._aplicarVista(null);
            this._editor.grab_key_focus();
            return;
        }
        await this._salvarNota();
        await this._atualizar();
        const n = this._estado?.notas.find(x => x.id === this._nota);
        if (!n)
            return;
        this._soltarTeclado();
        this._vendo = true;
        this._aplicarVista(n);
    }

    async _salvarNota() {
        const id = this._nota;
        if (id === undefined)
            return;
        const txt = this._editor.get_text();
        if (id === null) {
            if (!txt.trim())
                return;
            try {
                const n = await this._nucleo.chamar('nota', txt);
                this._nota = n.id;
            } catch (e) {
                this._mostrarErro(e.message);
            }
        } else {
            const n = this._estado?.notas.find(x => x.id === id);
            if (n && n.texto !== txt && txt.trim())
                await this._nucleo.chamar('editar-nota', id, txt).catch(e => this._mostrarErro(e.message));
        }
    }

    async _fecharEditor() {
        await this._salvarNota();
        this._nota = undefined;
        this._soltarTeclado();
        await this._atualizar();
    }

    async _virarTarefa() {
        await this._salvarNota();
        if (typeof this._nota !== 'number')
            return;
        if (await this._acao('nota-para-tarefa', this._nota)) {
            this._nota = undefined;
            this._soltarTeclado();
            this._trocarAba('tarefas');
        }
    }

    async _fixarNota() {
        await this._salvarNota();
        const n = this._estado?.notas.find(x => x.id === this._nota);
        if (!n)
            return;
        await this._acao('fixar-nota', n.id, n.fixada ? 'nao' : 'sim');
        this._btFixarNota.label = n.fixada ? 'Fixar' : 'Desafixar';
    }

    async _arquivarNota() {
        if (typeof this._nota !== 'number')
            return;
        await this._salvarNota();
        const id = this._nota;
        this._nota = undefined;
        this._soltarTeclado();
        await this._acao('arquivar-nota', id);
    }

    _confirmarExclusao(pedindo) {
        if (this._excluirTimer) {
            GLib.source_remove(this._excluirTimer);
            this._excluirTimer = 0;
        }
        this._excluindo = pedindo;
        this._btExcluir.label = pedindo ? 'Excluir mesmo?' : 'Excluir';
        if (pedindo) {
            this._excluirTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 4, () => {
                this._excluirTimer = 0;
                this._confirmarExclusao(false);
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    // Excluir pede um segundo clique em até 4 s; a nota sai de vez
    // (a versão anterior dos dados fica em dados.tsv.bak).
    async _excluirNota() {
        if (typeof this._nota !== 'number')
            return;
        if (!this._excluindo) {
            this._confirmarExclusao(true);
            return;
        }
        this._confirmarExclusao(false);
        const id = this._nota;
        this._nota = undefined;
        this._soltarTeclado();
        await this._acao('apagar-nota', id);
    }

    // ---------- visibilidade e ui ----------

    _trocarAba(aba) {
        if (this._nota !== undefined)
            this._fecharEditor();
        this._ui.aba = aba;
        this._aplicarUi();
        this._salvarUi();
    }

    _aplicarUi() {
        const u = this._ui;
        const editando = this._nota !== undefined;
        this._corpo.visible = !u.recolhido;
        this._vTarefas.visible = u.aba === 'tarefas' && !editando;
        this._vNotas.visible = u.aba === 'notas' && !editando;
        this._vEditor.visible = editando;
        this._abaTarefas.checked = u.aba === 'tarefas';
        this._abaNotas.checked = u.aba === 'notas';
        this._titulo.visible = !u.recolhido;
        this._resumo.visible = u.recolhido;
        this._btRecolher.child.icon_name = u.recolhido ? 'pan-end-symbolic' : 'pan-down-symbolic';
        if (u.fixado)
            this._btFixar.add_style_pseudo_class('checked');
        else
            this._btFixar.remove_style_pseudo_class('checked');
        this.actor.set_style_class_name(`painel tema-${u.tema}${u.recolhido ? ' painel-recolhido' : ''}`);
        for (const [id, b] of this._amostras) {
            if (id === u.tema)
                b.add_style_pseudo_class('checked');
            else
                b.remove_style_pseudo_class('checked');
        }
        for (const f of this._bordas)
            f.visible = !(u.recolhido && f._vertical); // recolhido só muda a largura
        this._aplicarTamanho();
        if (u.x >= 0 && !this._arrasto)
            this._posicionar(u.x, u.y);
    }

    _salvarUi() {
        const u = this._ui;
        this._nucleo.chamar('ui', u.x, u.y, u.fixado ? 1 : 0, u.recolhido ? 1 : 0, u.aba, u.w || 0, u.h || 0, u.tema)
            .catch(e => this._mostrarErro(e.message));
    }

    _alternarFixado() {
        this._ui.fixado = !this._ui.fixado;
        this._aplicarUi();
        this._salvarUi();
    }

    _alternarRecolhido() {
        if (this._nota !== undefined)
            this._fecharEditor();
        this._soltarTeclado();
        this._ui.recolhido = !this._ui.recolhido;
        this._aplicarUi();
        this._salvarUi();
    }

    mostrar() {
        this.actor.show();
        this._aplicarUi();
    }

    // Esconde de vez enquanto o ícone do despertador estiver na tela, em
    // qualquer barra, para reabrir. Sem ícone à vista, o X apenas recolhe.
    esconder() {
        if (this._nota !== undefined)
            this._fecharEditor();
        this._soltarTudo();
        if (!this._temIcone()) {
            if (!this._ui.recolhido) {
                this._ui.recolhido = true;
                this._aplicarUi();
                this._salvarUi();
            }
            return;
        }
        this.actor.hide();
    }

    alternar() {
        if (this.actor.visible)
            this.esconder();
        else
            this.mostrar();
    }

    // ---------- avisos do sistema ----------

    _fonte() {
        if (!this._fonteMsg) {
            this._fonteMsg = new MessageTray.Source({title: 'Scripta', iconName: 'alarm-symbolic'});
            this._fonteMsg.connect('destroy', () => {
                this._fonteMsg = null;
            });
            Main.messageTray.add(this._fonteMsg);
        }
        return this._fonteMsg;
    }

    _notificar(t) {
        try {
            this._notifs.get(t.id)?.destroy();
            const agora = this._estado?.agora ?? Math.floor(Date.now() / 1000);
            const n = new MessageTray.Notification({
                source: this._fonte(),
                title: t.titulo,
                body: `${F.prazo(t.prazo, agora)}${t.avisos > 1 ? ` · aviso ${t.avisos}` : ''}`,
                urgency: MessageTray.Urgency.HIGH,
            });
            n.addAction('Feito', () => this._acao('estado-tarefa', t.id, 'feito'));
            n.addAction('Adiar 10 min', () => this._acao('adiar', t.id, 10));
            n.connect('destroy', () => {
                if (this._notifs.get(t.id) === n)
                    this._notifs.delete(t.id);
            });
            this._notifs.set(t.id, n);
            this._fonte().addNotification(n);
        } catch (e) {
            console.error(`scripta: notificação falhou: ${e.message}`);
        }
    }

    _tocar() {
        try {
            global.display.get_sound_player().play_from_theme(SOM, 'Lembrete do Scripta', null);
        } catch (e) {
            console.error(`scripta: som falhou: ${e.message}`);
        }
    }

    destroy() {
        if (this._nota !== undefined)
            this._salvarNota();
        this._soltarTudo();
        for (const t of ['_vigia', '_excluirTimer']) {
            if (this[t]) {
                GLib.source_remove(this[t]);
                this[t] = 0;
            }
        }
        if (this._timer) {
            GLib.source_remove(this._timer);
            this._timer = 0;
        }
        for (const [obj, id] of this._sinais)
            obj.disconnect(id);
        this._sinais = [];
        this._fonteMsg?.destroy();
        this._fonteMsg = null;
        this.actor.destroy();
    }
}
