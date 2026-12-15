//! Relógio local e leitura de prazos escritos em português.
//!
//! A biblioteca padrão não conhece fuso horário, então o deslocamento local
//! vem do `date +%z` da distribuição, uma vez por execução.

use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

pub struct Relogio {
    pub agora: i64,
    pub desloc: i64,
}

impl Relogio {
    pub fn novo() -> Relogio {
        let agora = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        Relogio { agora, desloc: deslocamento_local() }
    }

    /// (ano, mês, dia, hora, minuto, dia da semana 0=domingo)
    pub fn partes(&self, ts: i64) -> (i64, u32, u32, u32, u32, u32) {
        let local = ts + self.desloc;
        let dias = local.div_euclid(86400);
        let seg = local.rem_euclid(86400);
        let (a, m, d) = civil_de_dias(dias);
        let ds = (dias + 4).rem_euclid(7) as u32;
        (a, m, d, (seg / 3600) as u32, ((seg % 3600) / 60) as u32, ds)
    }

    pub fn instante(&self, a: i64, m: u32, d: u32, h: u32, mi: u32) -> i64 {
        dias_de_civil(a, m, d) * 86400 + h as i64 * 3600 + mi as i64 * 60 - self.desloc
    }

    pub fn inicio_hoje(&self) -> i64 {
        let (a, m, d, ..) = self.partes(self.agora);
        self.instante(a, m, d, 0, 0)
    }
}

fn deslocamento_local() -> i64 {
    let saida = Command::new("date").arg("+%z").output();
    let txt = match saida {
        Ok(o) => String::from_utf8_lossy(&o.stdout).trim().to_string(),
        Err(_) => return 0,
    };
    // formato +HHMM / -HHMM
    if txt.len() != 5 {
        return 0;
    }
    let sinal = if txt.starts_with('-') { -1 } else { 1 };
    let h: i64 = txt[1..3].parse().unwrap_or(0);
    let m: i64 = txt[3..5].parse().unwrap_or(0);
    sinal * (h * 3600 + m * 60)
}

// Algoritmos de Howard Hinnant para datas civis.
fn dias_de_civil(a: i64, m: u32, d: u32) -> i64 {
    let a = if m <= 2 { a - 1 } else { a };
    let era = a.div_euclid(400);
    let ade = a - era * 400;
    let mp = (m as i64 + 9) % 12;
    let ddy = (153 * mp + 2) / 5 + d as i64 - 1;
    let dde = ade * 365 + ade / 4 - ade / 100 + ddy;
    era * 146097 + dde - 719468
}

fn civil_de_dias(z: i64) -> (i64, u32, u32) {
    let z = z + 719468;
    let era = z.div_euclid(146097);
    let dde = z - era * 146097;
    let ade = (dde - dde / 1460 + dde / 36524 - dde / 146096) / 365;
    let a = ade + era * 400;
    let dda = dde - (365 * ade + ade / 4 - ade / 100);
    let mp = (5 * dda + 2) / 153;
    let d = (dda - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { a + 1 } else { a }, m, d)
}

fn dias_no_mes(a: i64, m: u32) -> u32 {
    match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        _ if (a % 4 == 0 && a % 100 != 0) || a % 400 == 0 => 29,
        _ => 28,
    }
}

fn normalizar(t: &str) -> String {
    let t = t.to_lowercase();
    let t = t.trim_matches(|c: char| matches!(c, ',' | '.' | ';' | '!' | '?' | '(' | ')'));
    t.chars()
        .map(|c| match c {
            'á' | 'à' | 'ã' | 'â' => 'a',
            'é' | 'ê' => 'e',
            'í' => 'i',
            'ó' | 'ô' | 'õ' => 'o',
            'ú' | 'ü' => 'u',
            'ç' => 'c',
            o => o,
        })
        .collect()
}

fn separa_numero(t: &str) -> (Option<i64>, &str) {
    let fim = t.find(|c: char| !c.is_ascii_digit()).unwrap_or(t.len());
    if fim == 0 {
        return (None, t);
    }
    (t[..fim].parse().ok(), &t[fim..])
}

fn unidade_min(u: &str) -> Option<i64> {
    match u {
        "m" | "min" | "mins" | "minuto" | "minutos" => Some(1),
        "h" | "hr" | "hrs" | "hora" | "horas" => Some(60),
        "d" | "dia" | "dias" => Some(1440),
        "sem" | "semana" | "semanas" => Some(10080),
        _ => None,
    }
}

/// Lê uma duração a partir de `j`: "30 min", "2h", "1h30", "1 hora e 15 min", "meia hora".
/// Devolve (minutos, índice seguinte).
fn duracao(n: &[String], mut j: usize) -> Option<(i64, usize)> {
    let mut total = 0;
    let mut achou = false;
    while j < n.len() {
        if n[j] == "meia" && n.get(j + 1).map(|s| s == "hora").unwrap_or(false) {
            total += 30;
            j += 2;
            achou = true;
        } else {
            let (num, resto) = separa_numero(&n[j]);
            let Some(num) = num else { break };
            if resto.is_empty() {
                let Some(u) = n.get(j + 1).and_then(|u| unidade_min(u)) else { break };
                total += num * u;
                j += 2;
            } else if let Some(u) = unidade_min(resto) {
                total += num * u;
                j += 1;
            } else if let Some(m) = resto.strip_prefix('h') {
                // "1h30"
                let extra: i64 = m.trim_end_matches("min").parse().ok()?;
                total += num * 60 + extra;
                j += 1;
            } else {
                break;
            }
            achou = true;
        }
        if j < n.len() && n[j] == "e" && j + 1 < n.len() && separa_numero(&n[j + 1]).0.is_some() {
            j += 1;
            continue;
        }
        if !(j < n.len() && separa_numero(&n[j]).0.is_some()) {
            break;
        }
    }
    if achou && total > 0 { Some((total, j)) } else { None }
}

/// "14:30", "14h", "14h30", "9hs", "9hrs". Número solto só se `solto` for verdadeiro.
fn hora(t: &str, solto: bool) -> Option<(u32, u32)> {
    if t == "meio-dia" || t == "meiodia" {
        return Some((12, 0));
    }
    let (num, resto) = separa_numero(t);
    let h = num? as u32;
    let m = if resto.is_empty() {
        if !solto {
            return None;
        }
        0
    } else if let Some(r) = resto.strip_prefix(':') {
        r.parse().ok()?
    } else if let Some(r) = resto.strip_prefix('h') {
        match r {
            "" | "s" | "rs" => 0,
            r => r.parse().ok()?,
        }
    } else {
        return None;
    };
    if h < 24 && m < 60 { Some((h, m)) } else { None }
}

fn dia_semana(t: &str) -> Option<u32> {
    let t = t.trim_end_matches("-feira");
    Some(match t {
        "domingo" | "dom" => 0,
        "segunda" | "seg" => 1,
        "terca" | "ter" => 2,
        "quarta" | "qua" => 3,
        "quinta" | "qui" => 4,
        "sexta" | "sex" => 5,
        "sabado" | "sab" => 6,
        _ => return None,
    })
}

fn data_barra(t: &str) -> Option<(u32, u32, Option<i64>)> {
    let p: Vec<&str> = t.split('/').collect();
    if p.len() < 2 || p.len() > 3 {
        return None;
    }
    let d: u32 = p[0].parse().ok()?;
    let m: u32 = p[1].parse().ok()?;
    let a = match p.get(2) {
        Some(a) => {
            let a: i64 = a.parse().ok()?;
            Some(if a < 100 { 2000 + a } else { a })
        }
        None => None,
    };
    if (1..=12).contains(&m) && d >= 1 && d <= 31 { Some((d, m, a)) } else { None }
}

const LIGACOES: &[&str] = &["as", "a", "ao", "pelas", "na", "no", "dia", "em", "para", "pra", "ate", "de"];

fn consome_ligacao(n: &[String], usado: &mut [bool], i: usize) {
    if i > 0 && !usado[i - 1] && LIGACOES.contains(&n[i - 1].as_str()) {
        usado[i - 1] = true;
    }
}

pub struct Extraido {
    pub titulo: String,
    pub prazo: Option<i64>,
    pub prio: Option<u8>,
}

pub fn prioridade(t: &str) -> Option<u8> {
    match normalizar(t).as_str() {
        "alta" | "a" | "3" => Some(3),
        "media" | "m" | "2" => Some(2),
        "baixa" | "b" | "1" => Some(1),
        "nenhuma" | "0" | "-" => Some(0),
        _ => None,
    }
}

/// Separa do texto o prazo e a prioridade, devolvendo o título limpo.
pub fn extrair(texto: &str, r: &Relogio) -> Extraido {
    let orig: Vec<&str> = texto.split_whitespace().collect();
    let n: Vec<String> = orig.iter().map(|t| normalizar(t)).collect();
    let mut usado = vec![false; n.len()];
    let mut prio = None;

    for (i, t) in orig.iter().enumerate() {
        let p = match *t {
            "!!!" => Some(3),
            "!!" => Some(2),
            _ => t.strip_prefix('!').and_then(prioridade),
        };
        if p.is_some() {
            prio = p;
            usado[i] = true;
        }
    }

    let mut prazo = None;

    // 1) duração relativa: "em 30 min", "daqui a 2 horas", "daqui 1h30"
    let mut i = 0;
    while i < n.len() && prazo.is_none() {
        let inicio = match n[i].as_str() {
            "em" => Some(i + 1),
            "daqui" => Some(if n.get(i + 1).map(|s| s == "a").unwrap_or(false) { i + 2 } else { i + 1 }),
            _ => None,
        };
        if let Some(j) = inicio {
            if let Some((min, fim)) = duracao(&n, j) {
                for u in usado.iter_mut().take(fim).skip(i) {
                    *u = true;
                }
                prazo = Some(r.agora + min * 60);
            }
        }
        i += 1;
    }

    // 2) data e hora absolutas
    if prazo.is_none() {
        let (ha, hm, hd, h_agora, m_agora, ds_hoje) = r.partes(r.agora);
        let mut dia: Option<(i64, u32, u32)> = None;
        let mut semana: Option<u32> = None;
        let mut hm_alvo: Option<(u32, u32)> = None;

        let soma_dias = |k: i64| {
            let (a, m, d, ..) = r.partes(r.instante(ha, hm, hd, 12, 0) + k * 86400);
            (a, m, d)
        };

        let mut i = 0;
        while i < n.len() {
            if usado[i] {
                i += 1;
                continue;
            }
            let t = n[i].as_str();
            if dia.is_none() && semana.is_none() {
                if t == "depois" && n.get(i + 1).map(|s| s == "de").unwrap_or(false)
                    && n.get(i + 2).map(|s| s == "amanha").unwrap_or(false)
                {
                    usado[i] = true;
                    usado[i + 1] = true;
                    usado[i + 2] = true;
                    dia = Some(soma_dias(2));
                    i += 3;
                    continue;
                }
                if t == "hoje" || t == "amanha" {
                    usado[i] = true;
                    dia = Some(soma_dias(if t == "hoje" { 0 } else { 1 }));
                    i += 1;
                    continue;
                }
                if let Some(ds) = dia_semana(t) {
                    usado[i] = true;
                    consome_ligacao(&n, &mut usado, i);
                    if n.get(i + 1).map(|s| s == "feira").unwrap_or(false) {
                        usado[i + 1] = true;
                    }
                    semana = Some(ds);
                    i += 1;
                    continue;
                }
                if let Some((d, m, a)) = data_barra(t) {
                    let explicito = a.is_some();
                    let mut a = a.unwrap_or(ha);
                    if d > dias_no_mes(a, m) {
                        i += 1;
                        continue;
                    }
                    if !explicito && r.instante(a, m, d, 23, 59) < r.agora {
                        a += 1;
                    }
                    usado[i] = true;
                    consome_ligacao(&n, &mut usado, i);
                    dia = Some((a, m, d));
                    i += 1;
                    continue;
                }
                if t == "dia" {
                    if let Some(d) = n.get(i + 1).and_then(|s| s.parse::<u32>().ok()) {
                        let (mut a, mut m) = (ha, hm);
                        if d < hd {
                            m += 1;
                            if m > 12 {
                                m = 1;
                                a += 1;
                            }
                        }
                        if d >= 1 && d <= dias_no_mes(a, m) {
                            usado[i] = true;
                            usado[i + 1] = true;
                            dia = Some((a, m, d));
                            i += 2;
                            continue;
                        }
                    }
                }
            }
            if hm_alvo.is_none() {
                let antes_as = i > 0
                    && !usado[i - 1]
                    && matches!(n[i - 1].as_str(), "as" | "a" | "pelas" | "umas" | "ao");
                if let Some(h) = hora(t, antes_as) {
                    usado[i] = true;
                    consome_ligacao(&n, &mut usado, i);
                    hm_alvo = Some(h);
                }
            }
            i += 1;
        }

        if let Some(ds) = semana {
            let mut delta = (ds as i64 - ds_hoje as i64).rem_euclid(7);
            let passou = match hm_alvo {
                Some((h, m)) => (h, m) <= (h_agora, m_agora),
                None => true,
            };
            if delta == 0 && passou {
                delta = 7;
            }
            dia = Some(soma_dias(delta));
        }

        match (dia, hm_alvo) {
            (Some((a, m, d)), Some((h, mi))) => prazo = Some(r.instante(a, m, d, h, mi)),
            (Some((a, m, d)), None) => prazo = Some(r.instante(a, m, d, 9, 0)),
            (None, Some((h, mi))) => {
                let mut ts = r.instante(ha, hm, hd, h, mi);
                if ts <= r.agora {
                    let (a, m, d) = soma_dias(1);
                    ts = r.instante(a, m, d, h, mi);
                }
                prazo = Some(ts);
            }
            (None, None) => {}
        }
    }

    let titulo: Vec<&str> = orig
        .iter()
        .zip(usado.iter())
        .filter(|(_, u)| !**u)
        .map(|(t, _)| *t)
        .collect();
    let mut titulo = titulo.join(" ");
    if titulo.is_empty() {
        titulo = texto.trim().to_string();
    }
    Extraido { titulo, prazo, prio }
}

#[cfg(test)]
mod testes {
    use super::*;

    // 2026-12-10 (quinta) 15:00 em -03:00
    fn relogio() -> Relogio {
        let mut r = Relogio { agora: 0, desloc: -3 * 3600 };
        r.agora = r.instante(2026, 12, 10, 15, 0);
        r
    }

    fn quando(t: &str) -> (String, Option<(i64, u32, u32, u32, u32)>) {
        let r = relogio();
        let e = extrair(t, &r);
        (
            e.titulo,
            e.prazo.map(|p| {
                let (a, m, d, h, mi, _) = r.partes(p);
                (a, m, d, h, mi)
            }),
        )
    }

    #[test]
    fn relativos() {
        assert_eq!(quando("Ligar pro cliente em 30 min"), ("Ligar pro cliente".into(), Some((2026, 12, 10, 15, 30))));
        assert_eq!(quando("tomar água daqui a 2 horas").1, Some((2026, 12, 10, 17, 0)));
        assert_eq!(quando("deploy em 1h30").1, Some((2026, 12, 10, 16, 30)));
        assert_eq!(quando("pausa em meia hora").1, Some((2026, 12, 10, 15, 30)));
        assert_eq!(quando("revisar em 1 hora e 15 min").1, Some((2026, 12, 10, 16, 15)));
        assert_eq!(quando("backup em 3 dias").1, Some((2026, 12, 13, 15, 0)));
    }

    #[test]
    fn absolutos() {
        assert_eq!(quando("reunião amanhã 9h"), ("reunião".into(), Some((2026, 12, 11, 9, 0))));
        assert_eq!(quando("pagar conta 15/12 14:30"), ("pagar conta".into(), Some((2026, 12, 15, 14, 30))));
        assert_eq!(quando("relatório às 14").1, Some((2026, 12, 11, 14, 0)));
        assert_eq!(quando("relatório às 17h").1, Some((2026, 12, 10, 17, 0)));
        assert_eq!(quando("daily na sexta às 10h").1, Some((2026, 12, 11, 10, 0)));
        assert_eq!(quando("daily quinta-feira").1, Some((2026, 12, 17, 9, 0)));
        assert_eq!(quando("aniversário dia 5").1, Some((2027, 1, 5, 9, 0)));
        assert_eq!(quando("renovar 02/01").1, Some((2027, 1, 2, 9, 0)));
        assert_eq!(quando("ver isso depois de amanhã 8:15").1, Some((2026, 12, 12, 8, 15)));
        assert_eq!(quando("atualizar currículo"), ("atualizar currículo".into(), None));
    }

    #[test]
    fn prioridades() {
        let r = relogio();
        assert_eq!(extrair("enviar custos !alta", &r).prio, Some(3));
        assert_eq!(extrair("!! enviar custos", &r).titulo, "enviar custos");
        assert_eq!(extrair("x !b", &r).prio, Some(1));
    }
}
