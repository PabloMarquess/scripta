// Fala com o binário Rust. Uma chamada por vez, em ordem, sem travar o Shell.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

export function caminhoBinario() {
    return GLib.getenv('SCRIPTA_BIN') || GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'scripta']);
}

export class Nucleo {
    constructor() {
        this._fila = Promise.resolve();
        this._cancel = new Gio.Cancellable();
    }

    existe() {
        return GLib.file_test(caminhoBinario(), GLib.FileTest.IS_EXECUTABLE);
    }

    chamar(...args) {
        const p = this._fila.then(() => this._rodar(args));
        this._fila = p.catch(() => {});
        return p;
    }

    _rodar(args) {
        return new Promise((resolve, reject) => {
            let proc;
            try {
                proc = Gio.Subprocess.new([caminhoBinario(), ...args.map(String)],
                    Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
            } catch (e) {
                reject(new Error(`não executou ${caminhoBinario()}: ${e.message}`));
                return;
            }
            proc.communicate_utf8_async(null, this._cancel, (pr, res) => {
                try {
                    const [, out] = pr.communicate_utf8_finish(res);
                    const dados = JSON.parse(out.trim() || '{}');
                    if (dados.erro)
                        reject(new Error(dados.erro));
                    else
                        resolve(dados);
                } catch (e) {
                    reject(e);
                }
            });
        });
    }

    destroy() {
        this._cancel.cancel();
    }
}
