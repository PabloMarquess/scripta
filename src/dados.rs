//! Armazenamento em texto puro (~/.local/share/scripta/dados.tsv).
//!
//! Uma linha por registro, campos separados por TAB, com \t \n \\ escapados.
//! Cada gravação é atômica (arquivo temporário + rename) e guarda a versão
//! anterior em dados.tsv.bak, para uma nota nunca se perder por um erro.

use std::fs;
use std::io::{self, Write};
use std::path::PathBuf;
use std::thread::sleep;
use std::time::Duration;

#[derive(Clone)]
pub struct Tarefa {
    pub id: u64,
    pub titulo: String,
    pub estado: String, // afazer | fazendo | feito
    pub prio: u8,       // 0 nenhuma, 1 baixa, 2 média, 3 alta
    pub prazo: i64,     // 0 = sem prazo
    pub criado: i64,
    pub iniciado: i64,
    pub feito_em: i64,
    pub adiado: i64,       // aviso adiado até
    pub ultimo_aviso: i64, // 0 = ainda não avisou desde o último ajuste
    pub avisos: u32,
}

#[derive(Clone)]
pub struct Nota {
    pub id: u64,
    pub texto: String,
    pub criado: i64,
    pub atualizado: i64,
    pub arquivada: bool,
    pub fixada: bool,
}

pub struct Ui {
    pub x: i32,
    pub y: i32,
    pub fixado: bool,
    pub recolhido: bool,
    pub aba: String,
    pub w: i32, // 0 = tamanho automático
    pub h: i32,
    pub tema: String,
}

pub struct Banco {
    pub prox_id: u64,
    pub tarefas: Vec<Tarefa>,
    pub notas: Vec<Nota>,
    pub ui: Ui,
    dir: PathBuf,
    _trava: Trava,
}

struct Trava(PathBuf);

impl Drop for Trava {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

pub fn diretorio() -> PathBuf {
    if let Ok(d) = std::env::var("SCRIPTA_DIR") {
        return PathBuf::from(d);
    }
    let base = std::env::var("XDG_DATA_HOME")
        .ok()
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| ".".into())).join(".local/share")
        });
    let novo = base.join("scripta");
    // O projeto se chamava "painel": na primeira vez, os dados antigos são
    // copiados (a pasta antiga fica como estava).
    let antigo = base.join("painel").join("dados.tsv");
    if !novo.join("dados.tsv").exists() && antigo.exists() && fs::create_dir_all(&novo).is_ok() {
        let _ = fs::copy(&antigo, novo.join("dados.tsv"));
    }
    novo
}

fn travar(dir: &PathBuf) -> io::Result<Trava> {
    let caminho = dir.join("dados.lock");
    for _ in 0..150 {
        match fs::OpenOptions::new().write(true).create_new(true).open(&caminho) {
            Ok(mut f) => {
                let _ = write!(f, "{}", std::process::id());
                return Ok(Trava(caminho));
            }
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {
                // trava esquecida por um processo que morreu
                let velha = fs::metadata(&caminho)
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|t| t.elapsed().ok())
                    .map(|d| d.as_secs() > 10)
                    .unwrap_or(false);
                if velha {
                    let _ = fs::remove_file(&caminho);
                } else {
                    sleep(Duration::from_millis(20));
                }
            }
            Err(e) => return Err(e),
        }
    }
    Err(io::Error::other("dados.lock ocupado há mais de 3 s"))
}

fn esc(s: &str) -> String {
    let mut o = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '\\' => o.push_str("\\\\"),
            '\t' => o.push_str("\\t"),
            '\n' => o.push_str("\\n"),
            '\r' => {}
            c => o.push(c),
        }
    }
    o
}

fn desesc(s: &str) -> String {
    let mut o = String::with_capacity(s.len());
    let mut it = s.chars();
    while let Some(c) = it.next() {
        if c == '\\' {
            match it.next() {
                Some('t') => o.push('\t'),
                Some('n') => o.push('\n'),
                Some(x) => o.push(x),
                None => {}
            }
        } else {
            o.push(c);
        }
    }
    o
}

impl Banco {
    pub fn abrir() -> io::Result<Banco> {
        let dir = diretorio();
        fs::create_dir_all(&dir)?;
        let trava = travar(&dir)?;
        let mut b = Banco {
            prox_id: 1,
            tarefas: vec![],
            notas: vec![],
            ui: Ui { x: -1, y: -1, fixado: true, recolhido: false, aba: "tarefas".into(), w: 0, h: 0, tema: "grafite".into() },
            dir,
            _trava: trava,
        };
        let txt = match fs::read_to_string(b.dir.join("dados.tsv")) {
            Ok(t) => t,
            Err(e) if e.kind() == io::ErrorKind::NotFound => String::new(),
            Err(e) => return Err(e),
        };
        for linha in txt.lines() {
            let c: Vec<String> = linha.split('\t').map(desesc).collect();
            let n = |i: usize| c.get(i).and_then(|s| s.parse::<i64>().ok()).unwrap_or(0);
            let s = |i: usize| c.get(i).cloned().unwrap_or_default();
            match c.first().map(String::as_str) {
                Some("I") => b.prox_id = n(1).max(1) as u64,
                Some("T") => b.tarefas.push(Tarefa {
                    id: n(1) as u64,
                    titulo: s(2),
                    estado: s(3),
                    prio: n(4) as u8,
                    prazo: n(5),
                    criado: n(6),
                    iniciado: n(7),
                    feito_em: n(8),
                    adiado: n(9),
                    ultimo_aviso: n(10),
                    avisos: n(11) as u32,
                }),
                Some("N") => b.notas.push(Nota {
                    id: n(1) as u64,
                    texto: s(2),
                    criado: n(3),
                    atualizado: n(4),
                    arquivada: n(5) == 1,
                    fixada: n(6) == 1,
                }),
                Some("U") => {
                    b.ui = Ui {
                        x: n(1) as i32,
                        y: n(2) as i32,
                        fixado: n(3) == 1,
                        recolhido: n(4) == 1,
                        aba: s(5),
                        w: n(6) as i32,
                        h: n(7) as i32,
                        tema: if s(8).is_empty() { "grafite".into() } else { s(8) },
                    }
                }
                _ => {}
            }
        }
        let maior = b.tarefas.iter().map(|t| t.id).chain(b.notas.iter().map(|n| n.id)).max().unwrap_or(0);
        b.prox_id = b.prox_id.max(maior + 1);
        Ok(b)
    }

    pub fn novo_id(&mut self) -> u64 {
        let id = self.prox_id;
        self.prox_id += 1;
        id
    }

    pub fn salvar(&self) -> io::Result<()> {
        let mut o = format!("I\t{}\n", self.prox_id);
        let u = &self.ui;
        o += &format!(
            "U\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\n",
            u.x, u.y, u.fixado as u8, u.recolhido as u8, esc(&u.aba), u.w, u.h, esc(&u.tema)
        );
        for t in &self.tarefas {
            o += &format!(
                "T\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\n",
                t.id,
                esc(&t.titulo),
                esc(&t.estado),
                t.prio,
                t.prazo,
                t.criado,
                t.iniciado,
                t.feito_em,
                t.adiado,
                t.ultimo_aviso,
                t.avisos
            );
        }
        for n in &self.notas {
            o += &format!(
                "N\t{}\t{}\t{}\t{}\t{}\t{}\n",
                n.id,
                esc(&n.texto),
                n.criado,
                n.atualizado,
                n.arquivada as u8,
                n.fixada as u8
            );
        }
        let final_ = self.dir.join("dados.tsv");
        let tmp = self.dir.join("dados.tsv.tmp");
        {
            let mut f = fs::File::create(&tmp)?;
            f.write_all(o.as_bytes())?;
            f.sync_all()?;
        }
        if final_.exists() {
            let _ = fs::copy(&final_, self.dir.join("dados.tsv.bak"));
        }
        fs::rename(&tmp, &final_)
    }

    pub fn tarefa(&mut self, id: u64) -> Result<&mut Tarefa, String> {
        self.tarefas.iter_mut().find(|t| t.id == id).ok_or(format!("tarefa {id} não existe"))
    }

    pub fn nota(&mut self, id: u64) -> Result<&mut Nota, String> {
        self.notas.iter_mut().find(|n| n.id == id).ok_or(format!("nota {id} não existe"))
    }
}
