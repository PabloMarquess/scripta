// Roteiro de teste: nunca é instalado na sessão real, só sobe pelo tests/run.sh.
// Cada verificação vira uma linha "TESTE: OK ..." ou "TESTE: ERRO ..." no log.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const dorme = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    r();
    return GLib.SOURCE_REMOVE;
}));
const log = m => console.log(`TESTE: ${m}`);
const T = () => GLib.get_monotonic_time();
const confere = (nome, ok, detalhe = '') => log(`${ok ? 'OK' : 'ERRO'} ${nome}${detalhe ? ` (${detalhe})` : ''}`);

export default class Roteiro extends Extension {
    enable() {
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2500, () => {
            this._rodar().catch(e => log(`ERRO exceção ${e}\n${e.stack}`)).finally(() => log('FIM'));
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {}

    // A captura espera o próximo quadro desenhado; com a máquina apertada isso
    // pode não vir, então ela tem prazo e a falha não trava o roteiro.
    async _foto(nome) {
        const dir = GLib.getenv('SCRIPTA_SHOTS');
        if (!dir)
            return;
        log(`passo: captura ${nome}`);
        const s = Gio.File.new_for_path(`${dir}/${nome}.png`).replace(null, false, 0, null);
        const ok = await Promise.race([
            new Shell.Screenshot().screenshot(false, s).then(() => true),
            dorme(5000).then(() => false),
        ]);
        s.close(null);
        if (!ok)
            log(`AVISO captura ${nome} não respondeu em 5 s`);
    }

    async _rodar() {
        // fundo liso: as capturas viram imagens do README sem o papel de parede
        try {
            const fundo = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
            fundo.set_string('picture-options', 'none');
            fundo.set_string('color-shading-type', 'vertical');
            fundo.set_string('primary-color', '#2a2f3a');
            fundo.set_string('secondary-color', '#151820');
        } catch (e) {
            log(`AVISO fundo liso: ${e.message}`);
        }
        const ext = Main.extensionManager.lookup('scripta@marques.local');
        confere('extensão carregou', ext?.state === 1, ext?.error || `estado ${ext?.state}`);
        const p = ext.stateObj._painel;
        const seat = Clutter.get_default_backend().get_default_seat();
        const kb = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const ptr = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const tecla = k => {
            kb.notify_keyval(T(), k, Clutter.KeyState.PRESSED);
            kb.notify_keyval(T(), k, Clutter.KeyState.RELEASED);
        };
        // o teclado virtual só tem as teclas do mapa US: o texto vai sem acento
        const digita = async txt => {
            for (const ch of txt) {
                tecla(Clutter.unicode_to_keysym(ch.codePointAt(0)));
                await dorme(15);
            }
        };
        const clica = async (x, y) => {
            ptr.notify_absolute_motion(T(), x, y);
            await dorme(120);
            ptr.notify_button(T(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            await dorme(30);
            ptr.notify_button(T(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
            await dorme(400);
        };
        const centro = a => {
            const [x, y] = a.get_transformed_position();
            const [w, h] = a.get_transformed_size();
            return [x + w / 2, y + h / 2];
        };

        Main.overview.hide();
        await dorme(2500);
        confere('painel visível', p.actor.visible);
        confere('aviso da tarefa vencida', p._alertas.size === 1, `${p._alertas.size} cartão(ões)`);
        confere('sem mensagem de erro', !p._erro.visible, p._erro.text);
        await this._foto('1-inicio');

        log('passo: digitar tarefa');
        await clica(...centro(p._novaTarefa));
        confere('clicar na entrada pega o teclado', !!p._modal);
        await digita('Reuniao amanha 9h !media');
        tecla(Clutter.KEY_Return);
        await dorme(1200);
        const nova = p._estado.tarefas.find(t => t.titulo === 'Reuniao');
        confere('tarefa digitada com prazo e prioridade', nova && nova.prio === 2 && nova.prazo > 0,
            JSON.stringify(nova?.titulo ?? p._estado.tarefas.map(t => t.titulo)));

        log('passo: clicar fora');
        await clica(300, 700);
        confere('clicar fora solta o teclado', !p._modal);

        log('passo: arrastar');
        const [cx, cy] = p._cabeca.get_transformed_position();
        const x0 = p.actor.x;
        ptr.notify_absolute_motion(T(), cx + 70, cy + 12);
        await dorme(120);
        ptr.notify_button(T(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        for (let i = 1; i <= 10; i++) {
            ptr.notify_absolute_motion(T(), cx + 70 - i * 40, cy + 12 + i * 20);
            await dorme(30);
        }
        ptr.notify_button(T(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await dorme(600);
        confere('arrastar move o painel', p.actor.x === x0 - 400, `x ${x0} -> ${p.actor.x}`);

        await clica(...centro(p._novaTarefa));
        tecla(Clutter.KEY_Escape);
        await dorme(300);
        confere('Esc solta o teclado', !p._modal);

        log('passo: adiar no cartão');
        const cartao = p._caixaAvisos.get_first_child();
        if (cartao)
            await clica(...centro(cartao.get_last_child().get_child_at_index(1)));
        await dorme(800);
        const t2 = p._estado.tarefas.find(t => t.id === 2);
        confere('Adiar 10 min no cartão', p._alertas.size === 0 && t2.adiado > p._estado.agora);
        await this._foto('2-tarefas');

        log('passo: nota nova');
        p._trocarAba('notas');
        await dorme(300);
        p._abrirEditor(null);
        await dorme(300);
        await digita('Ideias para o fim de semana');
        tecla(Clutter.KEY_Return);
        await digita('- trilha no sabado de manha');
        await dorme(200);
        await this._foto('3-editor');
        tecla(Clutter.KEY_Escape);
        await dorme(1200);
        confere('nota nova salva com duas linhas',
            p._estado.notas.some(n => n.texto === 'Ideias para o fim de semana\n- trilha no sabado de manha'));
        confere('editor fechado e teclado solto', p._nota === undefined && !p._modal);
        await this._foto('4-notas');

        log('passo: recolher');
        p._alternarRecolhido();
        await dorme(400);
        confere('recolher', !p._corpo.visible && p._resumo.visible, p._resumo.text);
        await this._foto('5-recolhido');

        // ---- o que travou a sessão em 11/12: captura de teclado com o painel fora da tela
        log('passo: travamento');
        p._alternarRecolhido();
        p._trocarAba('tarefas');
        await dorme(400);
        await clica(...centro(p._novaTarefa));
        confere('captura ativa antes de esconder', !!p._modal);
        p.actor.hide();
        await dorme(300);
        confere('esconder o painel solta a captura', !p._modal);
        p._novaTarefa.grab_key_focus();
        await dorme(300);
        confere('campo escondido não captura o teclado', !p._modal);
        p.actor.show();
        await dorme(300);
        await clica(...centro(p._novaTarefa));
        global.stage.set_key_focus(null);
        await dorme(2600);
        confere('vigia solta a captura quando o foco sai do painel', !p._modal);

        // ---- saídas independentes do clique: nada pode prender a sessão
        log('passo: saídas da captura');
        await clica(...centro(p._novaTarefa));
        confere('captura ativa antes de trocar de janela', !!p._modal);
        global.display.notify('focus-window');
        await dorme(300);
        confere('outra janela em foco solta o teclado', !p._modal);
        await clica(...centro(p._novaTarefa));
        const filtro = p._filtroId;
        p.actor.disconnect(p._capturaId);
        p._capturaId = 0;
        await clica(300, 700);
        confere('clique fora solta mesmo sem chegar ao painel', !!filtro && !p._modal);
        await clica(...centro(p._novaTarefa));
        ptr.notify_absolute_motion(T(), 300, 700);
        for (let i = 0; i < 4; i++) {
            await dorme(1500);
            tecla(Clutter.KEY_a);
        }
        await dorme(400);
        confere('digitando com o ponteiro longe a captura continua', !!p._modal && p._novaTarefa.get_text() === 'aaaa',
            `captura ${!!p._modal}, texto "${p._novaTarefa.get_text()}"`);
        await dorme(8500);
        confere('ponteiro longe e teclado parado soltam a captura', !p._modal);
        p._novaTarefa.set_text('');

        log('passo: alfinete');
        p._alternarFixado();
        global.display.notify('focus-window');
        await dorme(300);
        confere('alfinete desligado: recolhe em vez de sumir', p.actor.visible && p._ui.recolhido && !p._ui.fixado);
        p._alternarFixado();
        p._alternarRecolhido();
        await dorme(300);
        p.esconder();
        await dorme(300);
        confere('X com o ícone à vista esconde de verdade', !p.actor.visible && !p._modal);
        const ind = Main.panel.statusArea['scripta@marques.local'];
        await clica(...centro(ind));
        confere('clicar no ícone reabre', p.actor.visible && !p._ui.recolhido);
        confere('ponto verde no ícone com o painel visível', ind._ponto.visible);
        await clica(...centro(ind));
        confere('clicar no ícone de novo oculta', !p.actor.visible);
        confere('sem ponto no ícone com o painel oculto', !ind._ponto.visible);
        await clica(...centro(ind));
        ind.hide();
        await dorme(200);
        p.esconder();
        await dorme(300);
        confere('sem ícone à vista o X só recolhe', p.actor.visible && p._ui.recolhido);
        ind.show();
        p._alternarRecolhido();
        await dorme(300);

        log('passo: redimensionar');
        const [ax, ay] = centro(p._alca);
        const [w0, h0] = [p.actor.width, p.actor.height];
        ptr.notify_absolute_motion(T(), ax, ay);
        await dorme(120);
        ptr.notify_button(T(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await dorme(60);
        for (let i = 1; i <= 10; i++) {
            ptr.notify_absolute_motion(T(), ax + i * 12, ay + i * 15);
            await dorme(30);
        }
        ptr.notify_button(T(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await dorme(900);
        confere('alça redimensiona', p.actor.width === w0 + 120 && p.actor.height === h0 + 150,
            `${w0}x${h0} -> ${p.actor.width}x${p.actor.height}`);
        await p._atualizar();
        confere('tamanho salvo', p._estado.ui.w === w0 + 120 && p._estado.ui.h === h0 + 150 && !p._arrasto,
            `${p._estado.ui.w}x${p._estado.ui.h}`);
        await this._foto('6-redimensionado');

        log('passo: centralizar');
        {
            const [cx, cy] = centro(p._titulo);
            ptr.notify_absolute_motion(T(), cx, cy);
            await dorme(120);
            for (let i = 0; i < 2; i++) {
                ptr.notify_button(T(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
                await dorme(30);
                ptr.notify_button(T(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
                await dorme(60);
            }
            await dorme(700);
            const mon = Main.layoutManager.primaryMonitor;
            const ex = Math.round(mon.x + (mon.width - p.actor.width) / 2);
            const ey = Math.round(mon.y + (mon.height - p.actor.height) / 2);
            confere('duplo clique no cabeçalho centraliza', Math.abs(p.actor.x - ex) <= 1 && Math.abs(p.actor.y - ey) <= 1 && !p._arrasto,
                `${p.actor.x},${p.actor.y} esperado ${ex},${ey}`);
        }

        log('passo: bordas');
        {
            // A pausa depois de apertar importa: apertar e mover no mesmo instante
            // faz o Shell tratar o movimento antes do clique, e o clique cai no
            // que estiver sob o ponteiro depois do movimento.
            const arrasta = async (x, y, dx, dy) => {
                ptr.notify_absolute_motion(T(), x, y);
                await dorme(150);
                ptr.notify_button(T(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
                await dorme(80);
                for (let i = 1; i <= 8; i++) {
                    ptr.notify_absolute_motion(T(), x + dx * i / 8, y + dy * i / 8);
                    await dorme(30);
                }
                ptr.notify_button(T(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
                await dorme(500);
            };
            let a = p.actor;
            let [x0, y0, w0, h0] = [a.x, a.y, a.width, a.height];
            await arrasta(x0 + 3, y0 + h0 / 2, -80, 0);
            confere('borda esquerda redimensiona e a direita fica parada',
                a.width === w0 + 80 && a.x === x0 - 80 && a.height === h0 && !p._arrasto, `${w0}@${x0} -> ${a.width}@${a.x}`);
            [x0, y0, w0, h0] = [a.x, a.y, a.width, a.height];
            await arrasta(x0 + w0 / 2, y0 + 2, 0, -40);
            confere('borda de cima redimensiona e a de baixo fica parada',
                a.height === h0 + 40 && a.y === y0 - 40 && a.width === w0, `${h0}@${y0} -> ${a.height}@${a.y}`);
            [x0, y0, w0, h0] = [a.x, a.y, a.width, a.height];
            await arrasta(x0 + w0 - 3, y0 + h0 / 2, -60, 0);
            confere('borda direita redimensiona', a.width === w0 - 60 && a.x === x0, `${w0} -> ${a.width}`);
            [x0, y0, w0, h0] = [a.x, a.y, a.width, a.height];
            await arrasta(x0 + 4, y0 + h0 - 4, 30, -30);
            await p._atualizar();
            confere('canto de baixo à esquerda muda largura e altura, e salva',
                a.width === w0 - 30 && a.height === h0 - 30 && a.x === x0 + 30 && a.y === y0 &&
                p._estado.ui.w === a.width && p._estado.ui.h === a.height, `${w0}x${h0} -> ${a.width}x${a.height}`);
        }

        log('passo: estrela');
        p._trocarAba('tarefas');
        await dorme(400);
        {
            const todas = p._listaTarefas.get_n_children();
            await clica(...centro(p._btEstrela));
            const so = p._listaTarefas.get_n_children();
            confere('filtro mostra só tarefas com estrela', p._soEstrela && so < todas && so > 1, `${todas} -> ${so} linhas`);
            await this._foto('9-so-estrela');
            await clica(...centro(p._btEstrela));
            confere('filtro desligado volta a lista toda', !p._soEstrela && p._listaTarefas.get_n_children() === todas);
        }

        log('passo: html');
        {
            await p._nucleo.chamar('nota', '<h1>Plano da semana</h1>\n<p>Texto <b>forte</b>, <i>inclinado</i>, <mark>marcado</mark> e ' +
                '<a href="https://example.org/doc">a documentação</a>.</p>\n<ul><li>primeiro item</li><li>segundo <code>item</code></li></ul>' +
                '<p><span style="color:#e24b4a">vermelho</span> <s>riscado</s></p><script>alert(1)</script>');
            await p._atualizar();
            const n = p._estado.notas.find(x => x.html);
            p._trocarAba('notas');
            await dorme(300);
            p._abrirEditor(n.id);
            await dorme(500);
            const visto = p._vista.clutter_text.get_text();
            confere('nota com HTML abre formatada', p._vendo && p._rolVista.visible && !p._rolEditor.visible &&
                visto.includes('Plano da semana') && visto.includes('• primeiro item') && !visto.includes('<') && !visto.includes('alert'),
                JSON.stringify(visto.slice(0, 60)));
            confere('link vira botão', p._vistaLinks.get_n_children() === 1);
            await this._foto('10-html');
            await clica(...centro(p._btVista));
            confere('Editar mostra o código', !p._vendo && p._rolEditor.visible && p._editor.get_text().includes('<h1>'));
            await clica(...centro(p._btVista));
            await dorme(600);
            confere('Visualizar volta ao formatado', p._vendo && p._rolVista.visible);
            await p._fecharEditor();
            await p._nucleo.chamar('apagar-nota', n.id);
            await p._atualizar();
            p._trocarAba('tarefas');
            await dorme(300);
        }

        log('passo: temas');
        for (const id of ['oceano', 'floresta', 'vinho', 'claro']) {
            await clica(...centro(p._amostras.get(id)));
            await dorme(500);
            await p._atualizar();
            confere(`tema ${id} aplicado e salvo`, p.actor.has_style_class_name(`tema-${id}`) && p._estado.ui.tema === id);
            await this._foto(`tema-${id}`);
        }
        p._trocarAba('notas');
        await dorme(400);
        await this._foto('tema-claro-notas');
        await clica(...centro(p._amostras.get('grafite')));
        await dorme(400);

        log('passo: nota rápida');
        p._trocarAba('notas');
        await dorme(300);
        await clica(...centro(p._novaNota));
        await digita('primeira rapida');
        tecla(Clutter.KEY_Return);
        await dorme(900);
        await digita('segunda rapida');
        tecla(Clutter.KEY_Return);
        await dorme(900);
        const textos = p._estado.notas.map(n => n.texto);
        confere('duas notas seguidas só com Enter', textos.includes('primeira rapida') && textos.includes('segunda rapida') &&
            global.stage.get_key_focus() === p._novaNota.clutter_text);
        log('passo: clicar fora depois do Enter');
        await clica(300, 700);
        confere('clicar fora depois da nota rápida solta o teclado', !p._modal,
            `foco ${global.stage.get_key_focus()}, modais ${Main.modalCount}`);
        tecla(Clutter.KEY_Escape);
        await dorme(300);

        log('passo: editor');
        const alvo = p._estado.notas.find(n => n.texto === 'primeira rapida');
        p._abrirEditor(alvo.id);
        await dorme(300);
        await digita(' editada');
        kb.notify_keyval(T(), Clutter.KEY_Control_L, Clutter.KeyState.PRESSED);
        tecla(Clutter.KEY_Return);
        kb.notify_keyval(T(), Clutter.KEY_Control_L, Clutter.KeyState.RELEASED);
        await dorme(1000);
        confere('Ctrl+Enter salva e volta para a lista', p._nota === undefined &&
            p._estado.notas.some(n => n.id === alvo.id && n.texto === 'primeira rapida editada'));

        log('passo: excluir nota');
        const total = p._estado.notas.length;
        p._abrirEditor(alvo.id);
        await dorme(300);
        await clica(...centro(p._btExcluir));
        confere('primeiro clique em Excluir só pede confirmação',
            p._btExcluir.label === 'Excluir mesmo?' && p._estado.notas.length === total);
        await this._foto('7-excluir');
        await clica(...centro(p._btExcluir));
        await dorme(900);
        confere('segundo clique exclui a nota', p._estado.notas.length === total - 1 &&
            !p._estado.notas.some(n => n.id === alvo.id) && p._nota === undefined && !p._modal);
        await this._foto('8-notas-final');
    }
}
