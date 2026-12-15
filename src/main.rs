//! scripta: núcleo do painel flutuante de tarefas, lembretes e notas.
//!
//! Toda resposta sai em JSON numa linha, para a extensão do GNOME Shell ler.
//! Uso pela linha de comando: `scripta ajuda`.

mod dados;
mod html;
mod tempo;

use dados::{Banco, Nota, Tarefa};
use std::fs;
use tempo::Relogio;

/// Intervalo para repetir o aviso enquanto a tarefa não for respondida.
const INSISTIR_SEG: i64 = 5 * 60;
/// Nota sem mexer há este tempo aparece como "parada".
const NOTA_PARADA_SEG: i64 = 7 * 86400;
/// Tarefas feitas continuam listadas por este tempo.
const FEITAS_SEG: i64 = 86400;

fn js(s: &str) -> String {
    let mut o = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            '\n' => o.push_str("\\n"),
            '\t' => o.push_str("\\t"),
            '\r' => o.push_str("\\r"),
            c if (c as u32) < 0x20 => o.push_str(&format!("\\u{:04x}", c as u32)),
            c => o.push(c),
        }
    }
    o.push('"');
    o
}

fn tarefa_js(t: &Tarefa, r: &Relogio) -> String {
    let atrasada = t.estado != "feito" && t.prazo > 0 && t.prazo <= r.agora;
    format!(
        "{{\"id\":{},\"titulo\":{},\"estado\":{},\"prio\":{},\"prazo\":{},\"criado\":{},\"iniciado\":{},\"feito_em\":{},\"adiado\":{},\"avisos\":{},\"atrasada\":{}}}",
        t.id,
        js(&t.titulo),
        js(&t.estado),
        t.prio,
        t.prazo,
        t.criado,
        t.iniciado,
        t.feito_em,
        t.adiado,
        t.avisos,
        atrasada
    )
}

fn nota_js(n: &Nota, r: &Relogio) -> String {
    let parada = !n.fixada && r.agora - n.atualizado > NOTA_PARADA_SEG;
    // Nota com HTML leva também a marcação pronta para desenhar, o texto sem
    // as tags (título, prévia e busca) e os links encontrados.
    let extra = if html::tem_html(&n.texto) {
        let c = html::converter(&n.texto);
        format!(
            ",\"html\":true,\"marcacao\":{},\"plano\":{},\"links\":{}",
            js(&c.marcacao),
            js(&c.plano),
            lista(&c.links, |l| format!("{{\"t\":{},\"u\":{}}}", js(&l.0), js(&l.1)))
        )
    } else {
        String::new()
    };
    format!(
        "{{\"id\":{},\"texto\":{},\"criado\":{},\"atualizado\":{},\"fixada\":{},\"parada\":{}{}}}",
        n.id,
        js(&n.texto),
        n.criado,
        n.atualizado,
        n.fixada,
        parada,
        extra
    )
}

fn lista<T>(itens: &[T], f: impl Fn(&T) -> String) -> String {
    format!("[{}]", itens.iter().map(f).collect::<Vec<_>>().join(","))
}

fn estado_js(b: &Banco, r: &Relogio) -> String {
    let corte = r.inicio_hoje().min(r.agora - FEITAS_SEG);
    let tarefas: Vec<&Tarefa> = b
        .tarefas
        .iter()
        .filter(|t| t.estado != "feito" || t.feito_em >= corte)
        .collect();
    let mut notas: Vec<&Nota> = b.notas.iter().filter(|n| !n.arquivada).collect();
    notas.sort_by_key(|n| (!n.fixada, -n.atualizado));
    let u = &b.ui;
    format!(
        "{{\"agora\":{},\"inicio_hoje\":{},\"ui\":{{\"x\":{},\"y\":{},\"fixado\":{},\"recolhido\":{},\"aba\":{},\"w\":{},\"h\":{},\"tema\":{}}},\"tarefas\":{},\"notas\":{}}}",
        r.agora,
        r.inicio_hoje(),
        u.x,
        u.y,
        u.fixado,
        u.recolhido,
        js(&u.aba),
        u.w,
        u.h,
        js(&u.tema),
        lista(&tarefas, |t| tarefa_js(t, r)),
        lista(&notas, |n| nota_js(n, r))
    )
}

fn id(args: &[String], i: usize) -> Result<u64, String> {
    args.get(i)
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| "faltou o id".to_string())
}

fn texto(args: &[String], i: usize) -> Result<String, String> {
    let t = args.get(i..).map(|a| a.join(" ")).unwrap_or_default();
    if t.trim().is_empty() { Err("faltou o texto".into()) } else { Ok(t) }
}

fn nova_tarefa(b: &mut Banco, r: &Relogio, txt: &str) -> Tarefa {
    let e = tempo::extrair(txt, r);
    let t = Tarefa {
        id: b.novo_id(),
        titulo: e.titulo,
        estado: "afazer".into(),
        prio: e.prio.unwrap_or(0),
        prazo: e.prazo.unwrap_or(0),
        criado: r.agora,
        iniciado: 0,
        feito_em: 0,
        adiado: 0,
        ultimo_aviso: 0,
        avisos: 0,
    };
    b.tarefas.push(t.clone());
    t
}

const AJUDA: &str = "scripta - tarefas, lembretes e notas. Organized-ish.

  scripta estado                        tudo em JSON (o que a extensão lê)
  scripta tarefa <texto>                cria; entende prazo e prioridade no texto
        ex.: scripta tarefa Ligar pro cliente em 30 min !alta
             scripta tarefa Reunião amanhã 9h        (hoje, amanhã, sexta, 15/12, dia 5, às 14h)
  scripta estado-tarefa <id> afazer|fazendo|feito
  scripta prioridade <id> alta|media|baixa|nenhuma
  scripta prazo <id> <texto|nenhum>     ex.: scripta prazo 3 em 2 horas
  scripta renomear <id> <texto>
  scripta adiar <id> <minutos>
  scripta apagar-tarefa <id>
  scripta avisos                        tarefas que devem avisar agora (marca o aviso)
  scripta nota <texto>                  cria nota
  scripta editar-nota <id> <texto>
  scripta fixar-nota <id> sim|nao
  scripta arquivar-nota <id>
  scripta apagar-nota <id>              exclui de vez
  scripta nota-para-tarefa <id>         cria tarefa com a 1a linha da nota
  scripta importar <arquivo>...         cada arquivo de texto vira uma nota
  scripta ui <x> <y> <fixado 0|1> <recolhido 0|1> <aba> [largura altura [tema]]
  scripta lista                         resumo legível no terminal

Dados em ~/.local/share/scripta/dados.tsv (backup em dados.tsv.bak).";

fn executar(args: &[String]) -> Result<String, String> {
    let cmd = args.first().map(String::as_str).unwrap_or("ajuda");
    if matches!(cmd, "ajuda" | "-h" | "--help") {
        return Ok(AJUDA.to_string());
    }
    let r = Relogio::novo();
    let mut b = Banco::abrir().map_err(|e| format!("não abriu os dados: {e}"))?;
    let mut mudou = true;

    let saida = match cmd {
        "estado" => {
            mudou = false;
            estado_js(&b, &r)
        }
        "tarefa" => {
            let t = nova_tarefa(&mut b, &r, &texto(args, 1)?);
            tarefa_js(&t, &r)
        }
        "estado-tarefa" => {
            let novo = args.get(2).cloned().unwrap_or_default();
            if !matches!(novo.as_str(), "afazer" | "fazendo" | "feito") {
                return Err("estado deve ser afazer, fazendo ou feito".into());
            }
            if novo == "fazendo" {
                // uma coisa de cada vez: a anterior volta para "a fazer"
                for o in b.tarefas.iter_mut().filter(|t| t.estado == "fazendo") {
                    o.estado = "afazer".into();
                }
            }
            let t = b.tarefa(id(args, 1)?)?;
            match novo.as_str() {
                "fazendo" => t.iniciado = r.agora,
                "feito" => t.feito_em = r.agora,
                _ => t.feito_em = 0,
            }
            t.estado = novo;
            tarefa_js(t, &r)
        }
        "prioridade" => {
            let p = args
                .get(2)
                .and_then(|s| tempo::prioridade(s))
                .ok_or("prioridade deve ser alta, media, baixa ou nenhuma")?;
            let t = b.tarefa(id(args, 1)?)?;
            t.prio = p;
            tarefa_js(t, &r)
        }
        "prazo" => {
            let txt = texto(args, 2)?;
            let novo = if matches!(txt.trim(), "nenhum" | "-" | "0") {
                0
            } else {
                tempo::extrair(&txt, &r).prazo.ok_or(format!("não entendi o prazo \"{txt}\""))?
            };
            let t = b.tarefa(id(args, 1)?)?;
            t.prazo = novo;
            t.adiado = 0;
            t.ultimo_aviso = 0;
            t.avisos = 0;
            tarefa_js(t, &r)
        }
        "renomear" => {
            let txt = texto(args, 2)?;
            let t = b.tarefa(id(args, 1)?)?;
            t.titulo = txt.trim().to_string();
            tarefa_js(t, &r)
        }
        "adiar" => {
            let min: i64 = args.get(2).and_then(|s| s.parse().ok()).ok_or("faltaram os minutos")?;
            let t = b.tarefa(id(args, 1)?)?;
            t.adiado = r.agora + min * 60;
            t.ultimo_aviso = 0;
            tarefa_js(t, &r)
        }
        "apagar-tarefa" => {
            let i = id(args, 1)?;
            let antes = b.tarefas.len();
            b.tarefas.retain(|t| t.id != i);
            if b.tarefas.len() == antes {
                return Err(format!("tarefa {i} não existe"));
            }
            format!("{{\"apagada\":{i}}}")
        }
        "avisos" => {
            let mut sair = vec![];
            for t in b.tarefas.iter_mut() {
                if t.estado == "feito" || t.prazo == 0 {
                    continue;
                }
                let alvo = t.prazo.max(t.adiado);
                let insistir = t.ultimo_aviso == 0 || r.agora - t.ultimo_aviso >= INSISTIR_SEG;
                if r.agora >= alvo && insistir {
                    t.ultimo_aviso = r.agora;
                    t.avisos += 1;
                    sair.push(tarefa_js(t, &r));
                }
            }
            mudou = !sair.is_empty();
            format!("{{\"avisos\":[{}]}}", sair.join(","))
        }
        "nota" => {
            let txt = texto(args, 1)?;
            let n = Nota {
                id: b.novo_id(),
                texto: txt,
                criado: r.agora,
                atualizado: r.agora,
                arquivada: false,
                fixada: false,
            };
            let s = nota_js(&n, &r);
            b.notas.push(n);
            s
        }
        "editar-nota" => {
            let txt = texto(args, 2)?;
            let n = b.nota(id(args, 1)?)?;
            if n.texto != txt {
                n.texto = txt;
                n.atualizado = r.agora;
            }
            nota_js(n, &r)
        }
        "fixar-nota" => {
            let sim = matches!(args.get(2).map(String::as_str), Some("sim" | "1"));
            let n = b.nota(id(args, 1)?)?;
            n.fixada = sim;
            n.atualizado = r.agora;
            nota_js(n, &r)
        }
        "arquivar-nota" => {
            let n = b.nota(id(args, 1)?)?;
            n.arquivada = true;
            nota_js(n, &r)
        }
        "apagar-nota" => {
            let i = id(args, 1)?;
            let antes = b.notas.len();
            b.notas.retain(|n| n.id != i);
            if b.notas.len() == antes {
                return Err(format!("nota {i} não existe"));
            }
            format!("{{\"apagada\":{i}}}")
        }
        "nota-para-tarefa" => {
            let n = b.nota(id(args, 1)?)?;
            let plano = if html::tem_html(&n.texto) { html::converter(&n.texto).plano } else { n.texto.clone() };
            let linha = plano.lines().find(|l| !l.trim().is_empty()).unwrap_or("").to_string();
            n.atualizado = r.agora;
            if linha.is_empty() {
                return Err("nota vazia".into());
            }
            let t = nova_tarefa(&mut b, &r, &linha);
            tarefa_js(&t, &r)
        }
        "importar" => {
            let mut feitas = vec![];
            for caminho in args.iter().skip(1) {
                let meta = fs::metadata(caminho).map_err(|e| format!("{caminho}: {e}"))?;
                if meta.len() > 1_000_000 {
                    return Err(format!("{caminho}: maior que 1 MB, não importei"));
                }
                let txt = fs::read_to_string(caminho).map_err(|e| format!("{caminho}: {e}"))?;
                if txt.trim().is_empty() {
                    continue;
                }
                let quando = meta
                    .modified()
                    .ok()
                    .and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_secs() as i64)
                    .unwrap_or(r.agora);
                let n = Nota {
                    id: b.novo_id(),
                    texto: txt.trim_end().to_string(),
                    criado: quando,
                    atualizado: quando,
                    arquivada: false,
                    fixada: false,
                };
                feitas.push(nota_js(&n, &r));
                b.notas.push(n);
            }
            format!("{{\"importadas\":[{}]}}", feitas.join(","))
        }
        "ui" => {
            let n = |i: usize| args.get(i).and_then(|s| s.parse::<i32>().ok());
            b.ui.x = n(1).ok_or("faltou x")?;
            b.ui.y = n(2).ok_or("faltou y")?;
            b.ui.fixado = n(3).unwrap_or(1) == 1;
            b.ui.recolhido = n(4).unwrap_or(0) == 1;
            if let Some(a) = args.get(5) {
                b.ui.aba = a.clone();
            }
            if let (Some(w), Some(h)) = (n(6), n(7)) {
                b.ui.w = w.max(0);
                b.ui.h = h.max(0);
            }
            if let Some(t) = args.get(8) {
                if t.is_empty() || t.len() > 24 || !t.chars().all(|c| c.is_ascii_lowercase() || c == '-') {
                    return Err(format!("tema inválido: {t}"));
                }
                b.ui.tema = t.clone();
            }
            "{\"ok\":true}".into()
        }
        "lista" => {
            mudou = false;
            let mut o = String::new();
            for est in ["fazendo", "afazer", "feito"] {
                for t in b.tarefas.iter().filter(|t| t.estado == est) {
                    let quando = if t.prazo > 0 {
                        let (a, m, d, h, mi, _) = r.partes(t.prazo);
                        format!("  ({d:02}/{m:02}/{a} {h:02}:{mi:02})")
                    } else {
                        String::new()
                    };
                    let p = ["", " [baixa]", " [média]", " [alta]"][t.prio.min(3) as usize];
                    o += &format!("#{:<4} {:<8} {}{}{}\n", t.id, est, t.titulo, p, quando);
                }
            }
            let notas = b.notas.iter().filter(|n| !n.arquivada).count();
            o += &format!("{notas} nota(s) ativa(s)");
            o
        }
        outro => return Err(format!("comando desconhecido: {outro} (veja: scripta ajuda)")),
    };

    if mudou {
        b.salvar().map_err(|e| format!("não salvou: {e}"))?;
    }
    Ok(saida)
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match executar(&args) {
        Ok(s) => println!("{s}"),
        Err(e) => {
            println!("{{\"erro\":{}}}", js(&e));
            eprintln!("scripta: {e}");
            std::process::exit(1);
        }
    }
}
