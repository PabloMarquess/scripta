// Scripta: extensão mínima do GNOME Shell. Só desenha e avisa; os dados, os
// prazos e a regra de quando avisar ficam no binário Rust ~/.local/bin/scripta.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Nucleo} from './src/nucleo.js';
import {Painel} from './src/painel.js';

const Indicador = GObject.registerClass(
class Indicador extends PanelMenu.Button {
    _init(aoClicar) {
        super._init(0.0, 'Scripta', true);
        const caixa = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        caixa.add_child(new St.Icon({icon_name: 'alarm-symbolic', style_class: 'system-status-icon'}));
        this._contagem = new St.Label({text: '', y_align: Clutter.ActorAlign.CENTER, style_class: 'painel-indicador'});
        caixa.add_child(this._contagem);
        // ponto verde: o painel está na tela. Centralizado na barra e subido
        // um pouco, fica na altura do topo do ícone em barras de qualquer altura.
        this._ponto = new St.Widget({style_class: 'painel-indicador-ponto', y_align: Clutter.ActorAlign.CENTER,
            translation_y: -5, visible: false});
        caixa.add_child(this._ponto);
        this.add_child(caixa);
        this._aoClicar = aoClicar;
    }

    vfunc_event(ev) {
        if (ev.type() === Clutter.EventType.BUTTON_RELEASE || ev.type() === Clutter.EventType.TOUCH_END) {
            this._aoClicar();
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    aberto(sim) {
        this._ponto.visible = sim;
    }

    contar(pendentes, atrasadas) {
        this._contagem.text = pendentes ? String(pendentes) : '';
        if (atrasadas)
            this._contagem.add_style_class_name('painel-indicador-atrasada');
        else
            this._contagem.remove_style_class_name('painel-indicador-atrasada');
    }
});

export default class ScriptaExtension extends Extension {
    enable() {
        this._nucleo = new Nucleo();
        this._indicador = new Indicador(() => this._painel?.alternar());
        Main.panel.addToStatusArea(this.uuid, this._indicador);
        this._painel = new Painel(this._nucleo, (p, a) => this._indicador?.contar(p, a),
            () => !!this._indicador?.mapped);
        const p = this._painel.actor;
        p.connect('notify::visible', () => this._indicador?.aberto(p.visible));
        this._indicador.aberto(p.visible);
    }

    disable() {
        this._painel?.destroy();
        this._painel = null;
        this._indicador?.destroy();
        this._indicador = null;
        this._nucleo?.destroy();
        this._nucleo = null;
    }
}
