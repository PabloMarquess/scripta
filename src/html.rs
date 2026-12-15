//! HTML básico das notas convertido para a marcação do Pango, que é o que o
//! GNOME Shell sabe desenhar. Não há navegador aqui: entram formatação de
//! texto, títulos, listas, tabelas simples, cores e links. Scripts, estilos,
//! imagens e formulários são descartados.

const INLINE: &[(&str, &str, &str)] = &[
    ("b", "<b>", "</b>"),
    ("strong", "<b>", "</b>"),
    ("th", "<b>", "</b>"),
    ("i", "<i>", "</i>"),
    ("em", "<i>", "</i>"),
    ("cite", "<i>", "</i>"),
    ("var", "<i>", "</i>"),
    ("blockquote", "<i>", "</i>"),
    ("u", "<u>", "</u>"),
    ("ins", "<u>", "</u>"),
    ("s", "<s>", "</s>"),
    ("strike", "<s>", "</s>"),
    ("del", "<s>", "</s>"),
    ("code", "<tt>", "</tt>"),
    ("kbd", "<tt>", "</tt>"),
    ("samp", "<tt>", "</tt>"),
    ("tt", "<tt>", "</tt>"),
    ("pre", "<tt>", "</tt>"),
    ("sub", "<sub>", "</sub>"),
    ("sup", "<sup>", "</sup>"),
    ("small", "<small>", "</small>"),
    ("big", "<big>", "</big>"),
    ("mark", "<span background=\"#fff3a3\" foreground=\"#000000\">", "</span>"),
    ("h1", "<span size=\"x-large\" weight=\"bold\">", "</span>"),
    ("h2", "<span size=\"large\" weight=\"bold\">", "</span>"),
    ("h3", "<b>", "</b>"),
    ("h4", "<b>", "</b>"),
    ("h5", "<b>", "</b>"),
    ("h6", "<b>", "</b>"),
];

/// Abrem e fecham uma linha própria. O número é quantas quebras garantem.
const BLOCO: &[(&str, usize)] = &[
    ("p", 2), ("h1", 2), ("h2", 2), ("h3", 2), ("h4", 2), ("h5", 2), ("h6", 2),
    ("ul", 1), ("ol", 1), ("div", 1), ("blockquote", 1), ("pre", 1), ("table", 1),
    ("tr", 1), ("section", 1), ("article", 1), ("header", 1), ("footer", 1),
];

/// O conteúdo destas é jogado fora.
const DESCARTA: &[&str] = &["script", "style", "head", "title", "noscript", "template", "svg", "iframe", "object"];

const CONHECIDAS: &[&str] = &[
    "a", "br", "hr", "li", "td", "span", "font", "html", "body", "img", "tbody", "thead",
];

const CORES: &[&str] = &[
    "black", "white", "red", "green", "blue", "yellow", "orange", "purple", "pink", "brown",
    "gray", "grey", "cyan", "magenta", "navy", "teal", "olive", "maroon", "lime", "aqua",
    "silver", "gold",
];

const ENTIDADES: &[(&str, &str)] = &[
    ("amp", "&"), ("lt", "<"), ("gt", ">"), ("quot", "\""), ("apos", "'"), ("nbsp", "\u{a0}"),
    ("copy", "©"), ("reg", "®"), ("trade", "™"), ("mdash", "—"), ("ndash", "–"), ("hellip", "…"),
    ("laquo", "«"), ("raquo", "»"), ("euro", "€"), ("deg", "°"), ("middot", "·"), ("bull", "•"),
    ("aacute", "á"), ("eacute", "é"), ("iacute", "í"), ("oacute", "ó"), ("uacute", "ú"),
    ("Aacute", "Á"), ("Eacute", "É"), ("Iacute", "Í"), ("Oacute", "Ó"), ("Uacute", "Ú"),
    ("atilde", "ã"), ("otilde", "õ"), ("Atilde", "Ã"), ("Otilde", "Õ"), ("ntilde", "ñ"),
    ("acirc", "â"), ("ecirc", "ê"), ("ocirc", "ô"), ("Acirc", "Â"), ("Ecirc", "Ê"), ("Ocirc", "Ô"),
    ("agrave", "à"), ("Agrave", "À"), ("ccedil", "ç"), ("Ccedil", "Ç"), ("uuml", "ü"),
];

const MAX_LINKS: usize = 8;

pub struct Convertido {
    pub marcacao: String,
    pub plano: String,
    pub links: Vec<(String, String)>, // (rótulo, endereço)
}

struct Tag {
    nome: String,
    fecha: bool,
    atributos: String,
}

/// Lê `<nome ...>` ou `</nome>` a partir de `<`. Devolve a tag e onde ela acaba.
fn ler_tag(s: &str) -> Option<(Tag, usize)> {
    let resto = &s[1..];
    let fecha = resto.starts_with('/');
    let corpo = if fecha { &resto[1..] } else { resto };
    let fim_nome = corpo.find(|c: char| !c.is_ascii_alphanumeric()).unwrap_or(corpo.len());
    let nome = &corpo[..fim_nome];
    if nome.is_empty() || !nome.as_bytes()[0].is_ascii_alphabetic() || nome.len() > 12 {
        return None;
    }
    let fim = corpo.find('>')?;
    if fim > 600 {
        return None;
    }
    let desloc = s.len() - corpo.len();
    Some((
        Tag { nome: nome.to_ascii_lowercase(), fecha, atributos: corpo[fim_nome..fim].to_string() },
        desloc + fim + 1,
    ))
}

fn tag_conhecida(nome: &str) -> bool {
    INLINE.iter().any(|t| t.0 == nome)
        || BLOCO.iter().any(|t| t.0 == nome)
        || DESCARTA.contains(&nome)
        || CONHECIDAS.contains(&nome)
}

/// A nota tem HTML se houver ao menos uma tag que este módulo conhece.
pub fn tem_html(s: &str) -> bool {
    let mut resto = s;
    while let Some(i) = resto.find('<') {
        resto = &resto[i..];
        if let Some((t, _)) = ler_tag(resto) {
            if tag_conhecida(&t.nome) {
                return true;
            }
        }
        resto = &resto[1..];
    }
    false
}

fn atributo(attrs: &str, nome: &str) -> Option<String> {
    let baixo = attrs.to_ascii_lowercase();
    let mut de = 0;
    while let Some(i) = baixo[de..].find(nome) {
        let ini = de + i;
        let depois = ini + nome.len();
        let antes_ok = ini == 0 || baixo.as_bytes()[ini - 1].is_ascii_whitespace();
        let resto = attrs[depois..].trim_start();
        if antes_ok && resto.starts_with('=') {
            let v = resto[1..].trim_start();
            let valor = match v.chars().next() {
                Some(q) if q == '"' || q == '\'' => v[1..].split(q).next().unwrap_or(""),
                _ => v.split(|c: char| c.is_whitespace()).next().unwrap_or(""),
            };
            return Some(valor.to_string());
        }
        de = depois;
    }
    None
}

/// Só passa cor que o Pango entende com certeza; cor inválida quebraria a nota toda.
fn cor(v: &str) -> Option<String> {
    let v = v.trim().to_ascii_lowercase();
    if let Some(h) = v.strip_prefix('#') {
        if (h.len() == 3 || h.len() == 6) && h.chars().all(|c| c.is_ascii_hexdigit()) {
            return Some(v);
        }
        return None;
    }
    if let Some(d) = v.strip_prefix("rgb(").and_then(|r| r.strip_suffix(')')) {
        let n: Vec<u8> = d.split(',').filter_map(|p| p.trim().parse().ok()).collect();
        if n.len() == 3 {
            return Some(format!("#{:02x}{:02x}{:02x}", n[0], n[1], n[2]));
        }
        return None;
    }
    CORES.contains(&v.as_str()).then_some(v)
}

fn estilo(attrs: &str, prop: &str) -> Option<String> {
    let st = atributo(attrs, "style")?;
    st.split(';').find_map(|d| {
        let (k, v) = d.split_once(':')?;
        (k.trim().eq_ignore_ascii_case(prop)).then(|| v.trim().to_string())
    })
}

fn entidade(s: &str) -> Option<(String, usize)> {
    let fim = s[1..].find(';').filter(|f| *f <= 10)? + 1;
    let nome = &s[1..fim];
    let txt = if let Some(n) = nome.strip_prefix("#x").or_else(|| nome.strip_prefix("#X")) {
        char::from_u32(u32::from_str_radix(n, 16).ok()?)?.to_string()
    } else if let Some(n) = nome.strip_prefix('#') {
        char::from_u32(n.parse().ok()?)?.to_string()
    } else {
        ENTIDADES.iter().find(|e| e.0 == nome)?.1.to_string()
    };
    Some((txt, fim + 1))
}

struct Saida {
    m: String,           // marcação Pango
    p: String,           // texto puro
    abertas: Vec<(String, &'static str)>,
    quebras: usize,      // quebras de linha no fim do que já saiu
    vazio: bool,
    branco: bool,        // o último caractere foi espaço
    link: Option<(String, String)>,
    links: Vec<(String, String)>,
}

impl Saida {
    fn texto(&mut self, c: char) {
        if (c as u32) < 0x20 && c != '\n' && c != '\t' {
            return;
        }
        match c {
            '&' => self.m.push_str("&amp;"),
            '<' => self.m.push_str("&lt;"),
            '>' => self.m.push_str("&gt;"),
            c => self.m.push(c),
        }
        self.p.push(c);
        if let Some((_, rot)) = self.link.as_mut() {
            rot.push(c);
        }
        if c == '\n' {
            self.quebras += 1;
            self.branco = true;
        } else {
            self.quebras = 0;
            self.vazio = false;
            self.branco = c == ' ';
        }
    }

    fn str(&mut self, s: &str) {
        s.chars().for_each(|c| self.texto(c));
    }

    fn garante_quebras(&mut self, n: usize) {
        if self.quebras < n && self.p.ends_with(' ') && self.m.ends_with(' ') {
            self.p.pop();
            self.m.pop();
        }
        while !self.vazio && self.quebras < n {
            self.texto('\n');
        }
        self.branco = true;
    }

    fn abre(&mut self, nome: &str, abre: &str, fecha: &'static str) {
        self.m.push_str(abre);
        self.abertas.push((nome.to_string(), fecha));
    }

    /// Fecha até a tag `nome`, inclusive. Se ela não estiver aberta, não faz nada.
    fn fecha(&mut self, nome: &str) {
        if !self.abertas.iter().any(|a| a.0 == nome) {
            return;
        }
        while let Some((n, f)) = self.abertas.pop() {
            self.m.push_str(f);
            if n == nome {
                break;
            }
        }
    }
}

pub fn converter(html: &str) -> Convertido {
    // Com tags de bloco, os espaços e quebras do texto seguem a regra do HTML
    // (viram um espaço só). Sem elas, as quebras digitadas na nota valem.
    let juntar = {
        let mut achou = false;
        let mut resto = html;
        while let Some(i) = resto.find('<') {
            resto = &resto[i..];
            if let Some((t, _)) = ler_tag(resto) {
                if BLOCO.iter().any(|b| b.0 == t.nome) || ["br", "li", "td"].contains(&t.nome.as_str()) {
                    achou = true;
                    break;
                }
            }
            resto = &resto[1..];
        }
        achou
    };

    let mut o = Saida {
        m: String::new(), p: String::new(), abertas: vec![], quebras: 0,
        vazio: true, branco: true, link: None, links: vec![],
    };
    let mut listas: Vec<Option<u32>> = vec![]; // None = marcadores, Some(n) = numerada
    let mut pre = 0usize;
    let mut i = 0;
    while i < html.len() {
        let resto = &html[i..];
        let c = resto.chars().next().unwrap();
        if c == '<' {
            if resto.starts_with("<!--") {
                i += resto.find("-->").map(|f| f + 3).unwrap_or(resto.len());
                continue;
            }
            if resto.starts_with("<!") || resto.starts_with("<?") {
                i += resto.find('>').map(|f| f + 1).unwrap_or(resto.len());
                continue;
            }
            if let Some((t, tam)) = ler_tag(resto) {
                i += tam;
                let nome = t.nome.as_str();
                if DESCARTA.contains(&nome) {
                    if !t.fecha {
                        let alvo = format!("</{nome}");
                        let baixo = html[i..].to_ascii_lowercase();
                        i = match baixo.find(&alvo) {
                            Some(f) => i + f + html[i + f..].find('>').map(|g| g + 1).unwrap_or(0),
                            None => html.len(),
                        };
                    }
                    continue;
                }
                let bloco = BLOCO.iter().find(|b| b.0 == nome).map(|b| b.1);
                if t.fecha {
                    match nome {
                        "a" => {
                            o.fecha("a");
                            if let Some((url, rot)) = o.link.take() {
                                let rot = rot.split_whitespace().collect::<Vec<_>>().join(" ");
                                if o.links.len() < MAX_LINKS && !o.links.iter().any(|l| l.1 == url) {
                                    o.links.push((if rot.is_empty() { url.clone() } else { rot }, url));
                                }
                            }
                        }
                        "ul" | "ol" => {
                            listas.pop();
                        }
                        "pre" => pre = pre.saturating_sub(1),
                        "td" | "th" => {
                            o.fecha(nome);
                            o.str("   ");
                        }
                        _ => {}
                    }
                    if nome != "a" && nome != "td" && nome != "th" {
                        o.fecha(nome);
                    }
                    if let Some(n) = bloco {
                        o.garante_quebras(n);
                    }
                    continue;
                }
                if let Some(n) = bloco {
                    o.garante_quebras(n);
                }
                match nome {
                    "br" => {
                        o.texto('\n');
                    }
                    "hr" => {
                        o.garante_quebras(1);
                        o.str("────────────────");
                        o.garante_quebras(1);
                    }
                    "ul" => listas.push(None),
                    "ol" => listas.push(Some(0)),
                    "li" => {
                        o.garante_quebras(1);
                        let recuo = "    ".repeat(listas.len().saturating_sub(1));
                        let marca = match listas.last_mut() {
                            Some(Some(n)) => {
                                *n += 1;
                                format!("{n}. ")
                            }
                            _ => "• ".to_string(),
                        };
                        o.str(&format!("{recuo}{marca}"));
                        o.branco = true;
                    }
                    "pre" => pre += 1,
                    "img" => {
                        if let Some(alt) = atributo(&t.atributos, "alt").filter(|a| !a.trim().is_empty()) {
                            o.str(&format!("[imagem: {}]", alt.trim()));
                        }
                    }
                    "a" => {
                        let url = atributo(&t.atributos, "href").unwrap_or_default().replace("&amp;", "&");
                        let ok = ["http://", "https://", "mailto:"].iter().any(|p| url.starts_with(p))
                            && url.len() <= 500
                            && !url.chars().any(|c| c.is_control() || c.is_whitespace());
                        o.abre("a", "<span underline=\"single\" foreground=\"#4a9be8\">", "</span>");
                        o.link = ok.then(|| (url, String::new()));
                    }
                    "span" | "font" => {
                        let frente = estilo(&t.atributos, "color")
                            .or_else(|| atributo(&t.atributos, "color"))
                            .and_then(|v| cor(&v));
                        let fundo = estilo(&t.atributos, "background-color")
                            .or_else(|| estilo(&t.atributos, "background"))
                            .and_then(|v| cor(&v));
                        let mut abre = String::from("<span");
                        if let Some(f) = frente {
                            abre += &format!(" foreground=\"{f}\"");
                        }
                        if let Some(f) = fundo {
                            abre += &format!(" background=\"{f}\"");
                        }
                        abre.push('>');
                        o.abre(nome, &abre, "</span>");
                    }
                    _ => {}
                }
                if let Some(inl) = INLINE.iter().find(|t| t.0 == nome) {
                    o.abre(nome, inl.1, inl.2);
                }
                continue;
            }
            // um "<" que não abre tag é texto
            o.texto('<');
            i += 1;
            continue;
        }
        if c == '&' {
            if let Some((txt, tam)) = entidade(resto) {
                o.str(&txt);
                i += tam;
                continue;
            }
        }
        i += c.len_utf8();
        if juntar && pre == 0 && c.is_whitespace() && c != '\u{a0}' {
            if !o.branco {
                o.texto(' ');
            }
            continue;
        }
        if c != '\r' {
            o.texto(c);
        }
    }
    while let Some((_, f)) = o.abertas.pop() {
        o.m.push_str(f);
    }
    Convertido {
        marcacao: o.m.trim_end().to_string(),
        plano: o.p.trim().to_string(),
        links: o.links,
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn detecta() {
        assert!(tem_html("a <b>b</b>"));
        assert!(tem_html("linha<br>outra"));
        assert!(!tem_html("se a < b e c > d"));
        assert!(!tem_html("vec<u8> e <minha-tag>"));
        assert!(!tem_html("nota comum\ncom duas linhas"));
    }

    #[test]
    fn formatacao() {
        let c = converter("Oi <b>mundo</b> &amp; <i>cia</i> 1 < 2");
        assert_eq!(c.marcacao, "Oi <b>mundo</b> &amp; <i>cia</i> 1 &lt; 2");
        assert_eq!(c.plano, "Oi mundo & cia 1 < 2");
        // sem tag de bloco, a quebra digitada fica
        assert_eq!(converter("um <u>dois</u>\ntres").plano, "um dois\ntres");
    }

    #[test]
    fn blocos_e_listas() {
        let c = converter("<h1>Título</h1>\n<p>Um\n   parágrafo.</p>\n<ul>\n <li>a</li>\n <li>b</li>\n</ul><ol><li>x<li>y</ol>");
        assert_eq!(c.plano, "Título\n\nUm parágrafo.\n\n• a\n• b\n1. x\n2. y");
        assert!(c.marcacao.starts_with("<span size=\"x-large\" weight=\"bold\">Título</span>"));
    }

    #[test]
    fn mal_formado_fecha_tudo() {
        let c = converter("<b>negrito <i>os dois</b> resto");
        assert_eq!(c.marcacao, "<b>negrito <i>os dois</i></b> resto");
        assert_eq!(converter("</b>solto</i> <span style='color: banana'>x").marcacao, "solto <span>x</span>");
    }

    #[test]
    fn descarta_perigo() {
        let c = converter("antes<script>alert('x')</script><style>p{}</style> depois<!-- nada -->");
        assert_eq!(c.plano, "antes depois");
        assert_eq!(c.marcacao, "antes depois");
    }

    #[test]
    fn links_e_cores() {
        let c = converter("<a href=\"https://exemplo.org/a?b=1&amp;c=2\">Site</a> <a href='javascript:alert(1)'>ruim</a> <font color=\"#F00\">v</font> <span style=\"color: rgb(0, 128, 255); background-color: yellow\">z</span>");
        assert_eq!(c.links, vec![("Site".to_string(), "https://exemplo.org/a?b=1&c=2".to_string())]);
        assert!(c.marcacao.contains("<span foreground=\"#f00\">v</span>"));
        assert!(c.marcacao.contains("<span foreground=\"#0080ff\" background=\"yellow\">z</span>"));
    }

    #[test]
    fn entidades() {
        assert_eq!(converter("a&nbsp;b &#233; &#xE7; &copy; &desconhecida; &").plano, "a\u{a0}b é ç © &desconhecida; &");
    }
}
