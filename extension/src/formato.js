// Texto de datas e horários para exibição.
import GLib from 'gi://GLib';

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function local(ts) {
    return GLib.DateTime.new_from_unix_local(ts);
}

function hhmm(dt) {
    return dt.format('%H:%M');
}

function diasEntre(a, b) {
    const da = GLib.DateTime.new_local(a.get_year(), a.get_month(), a.get_day_of_month(), 0, 0, 0);
    const db = GLib.DateTime.new_local(b.get_year(), b.get_month(), b.get_day_of_month(), 0, 0, 0);
    return Math.round(db.difference(da) / GLib.TIME_SPAN_DAY);
}

export function quando(ts, agora) {
    const a = local(agora);
    const d = local(ts);
    const dias = diasEntre(a, d);
    if (dias === 0)
        return `hoje ${hhmm(d)}`;
    if (dias === 1)
        return `amanhã ${hhmm(d)}`;
    if (dias === -1)
        return `ontem ${hhmm(d)}`;
    if (dias > 1 && dias < 7)
        return `${SEMANA[d.get_day_of_week() % 7]} ${hhmm(d)}`;
    return d.format('%d/%m %H:%M');
}

export function prazo(ts, agora) {
    const falta = ts - agora;
    if (falta <= 0) {
        const atraso = -falta;
        if (atraso < 3600)
            return `venceu há ${Math.max(1, Math.round(atraso / 60))} min`;
        return `venceu ${quando(ts, agora)}`;
    }
    if (falta < 3600)
        return `em ${Math.max(1, Math.round(falta / 60))} min · ${hhmm(local(ts))}`;
    return quando(ts, agora);
}

export function primeiraLinha(texto) {
    const l = (texto.split('\n').find(s => s.trim()) || '').trim();
    return l || '(vazia)';
}

export function dias(seg) {
    return Math.floor(seg / 86400);
}
