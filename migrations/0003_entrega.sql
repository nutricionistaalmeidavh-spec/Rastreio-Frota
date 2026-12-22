-- Acesso de suporte: só existe quando o administrador autoriza, com prazo e registro.
CREATE TABLE suporte (
  id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, criado_por TEXT NOT NULL REFERENCES usuarios(id), criado_em TEXT NOT NULL,
  expira_em TEXT NOT NULL, usado_em TEXT, encerrado_em TEXT
);
ALTER TABLE sessoes ADD COLUMN suporte_id TEXT REFERENCES suporte(id);
-- Estado interno: andamento do backup e ligação com a Central ArtiSys.
CREATE TABLE manutencao (chave TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE INDEX idx_ordens_criado ON ordens(criado_em);
CREATE INDEX idx_ordens_concluida ON ordens(concluida_em);
-- Procura de repetidos na importação.
CREATE INDEX idx_clientes_nome_minusculo ON clientes(lower(nome));
CREATE INDEX idx_clientes_documento ON clientes(replace(replace(replace(replace(replace(documento, ' ', ''), '-', ''), '.', ''), '/', ''), '+', ''));
