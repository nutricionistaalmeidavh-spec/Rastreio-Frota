CREATE TABLE clientes (
  id TEXT PRIMARY KEY, nicho TEXT NOT NULL, nome TEXT NOT NULL, plano TEXT NOT NULL, contato TEXT NOT NULL DEFAULT '', ajustes TEXT NOT NULL,
  conta_id TEXT, conta_nome TEXT, d1_id TEXT, com_fotos INTEGER NOT NULL DEFAULT 0, envio TEXT,
  url TEXT, versao TEXT, publicado_em TEXT, instalacao_id TEXT,
  revisao INTEGER NOT NULL DEFAULT 0, publicada_revisao INTEGER, criado_em TEXT NOT NULL
);
-- Acesso à Cloudflare, sempre cifrado com uma chave que só existe como segredo do Worker.
CREATE TABLE cofre (chave TEXT PRIMARY KEY, valor TEXT NOT NULL, em TEXT NOT NULL);
