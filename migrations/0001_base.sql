CREATE TABLE equipes (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, ativo INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL
);
CREATE TABLE usuarios (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, email TEXT NOT NULL UNIQUE, telefone TEXT,
  perfil TEXT NOT NULL CHECK (perfil IN ('admin','tecnico')),
  equipe_id TEXT REFERENCES equipes(id),
  senha_sal TEXT NOT NULL, senha_hash TEXT NOT NULL,
  trocar_senha INTEGER NOT NULL DEFAULT 0, ativo INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL
);
CREATE INDEX idx_usuarios_equipe ON usuarios(equipe_id);
CREATE TABLE sessoes (
  id_hash TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id), expira_em TEXT NOT NULL
);
CREATE INDEX idx_sessoes_usuario ON sessoes(usuario_id);
CREATE INDEX idx_sessoes_expira ON sessoes(expira_em);
CREATE TABLE tentativas (chave TEXT NOT NULL, em TEXT NOT NULL);
CREATE INDEX idx_tentativas ON tentativas(chave, em);

CREATE TABLE clientes (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, busca TEXT NOT NULL, documento TEXT, telefone TEXT, email TEXT, observacao TEXT,
  ativo INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL
);
CREATE INDEX idx_clientes_nome ON clientes(ativo, nome);
CREATE TABLE locais (
  id TEXT PRIMARY KEY, cliente_id TEXT NOT NULL REFERENCES clientes(id), apelido TEXT NOT NULL, endereco TEXT NOT NULL,
  cidade TEXT, referencia TEXT, lat REAL, lng REAL, ativo INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX idx_locais_cliente ON locais(cliente_id);

-- A agenda é a própria ordem (inicio/fim previstos): uma só fonte de verdade.
CREATE TABLE ordens (
  id TEXT PRIMARY KEY, numero INTEGER NOT NULL UNIQUE,
  cliente_id TEXT NOT NULL REFERENCES clientes(id), local_id TEXT REFERENCES locais(id),
  tipo TEXT NOT NULL, prioridade TEXT NOT NULL DEFAULT 'normal' CHECK (prioridade IN ('normal','alta','urgente')),
  status TEXT NOT NULL CHECK (status IN ('aberta','agendada','em_deslocamento','em_atendimento','concluida','cancelada')),
  descricao TEXT, dados TEXT NOT NULL DEFAULT '{}', busca TEXT NOT NULL,
  tecnico_id TEXT REFERENCES usuarios(id), equipe_id TEXT REFERENCES equipes(id),
  inicio_previsto TEXT, fim_previsto TEXT, iniciada_em TEXT, concluida_em TEXT,
  check_in_em TEXT, check_in_lat REAL, check_in_lng REAL, check_out_em TEXT, check_out_lat REAL, check_out_lng REAL,
  revisao INTEGER NOT NULL DEFAULT 1, criado_por TEXT NOT NULL REFERENCES usuarios(id), criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL,
  CHECK (tecnico_id IS NULL OR equipe_id IS NULL)
);
CREATE INDEX idx_ordens_status ON ordens(status, numero);
CREATE INDEX idx_ordens_tecnico ON ordens(tecnico_id, inicio_previsto);
CREATE INDEX idx_ordens_equipe ON ordens(equipe_id, inicio_previsto);
CREATE INDEX idx_ordens_inicio ON ordens(inicio_previsto);
CREATE INDEX idx_ordens_cliente ON ordens(cliente_id);
CREATE TABLE ordem_eventos (
  id INTEGER PRIMARY KEY, ordem_id TEXT NOT NULL REFERENCES ordens(id), usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL, de TEXT, para TEXT, observacao TEXT, em TEXT NOT NULL
);
CREATE INDEX idx_eventos_ordem ON ordem_eventos(ordem_id, id);

CREATE TABLE personalizacao (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, revisao INTEGER NOT NULL);
CREATE TABLE auditoria (id INTEGER PRIMARY KEY, usuario_id TEXT, acao TEXT NOT NULL, alvo TEXT, em TEXT NOT NULL);

-- Estrutura do rastreamento (as rotas entram no P3).
CREATE TABLE dispositivos (
  id TEXT PRIMARY KEY, credencial_hash TEXT NOT NULL UNIQUE, usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  ativo INTEGER NOT NULL DEFAULT 1, ultimo_sinal_em TEXT, criado_em TEXT NOT NULL
);
CREATE TABLE jornadas (
  id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id), inicio TEXT NOT NULL, fim TEXT
);
CREATE INDEX idx_jornadas ON jornadas(usuario_id, inicio);
CREATE TABLE posicoes (
  usuario_id TEXT NOT NULL REFERENCES usuarios(id), em TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL,
  velocidade REAL, precisao REAL, bateria REAL, PRIMARY KEY (usuario_id, em)
) WITHOUT ROWID;
