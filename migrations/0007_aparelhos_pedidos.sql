-- Aditiva. 1) Cada celular ou computador tem identidade própria: dá para bloquear um sem mexer na pessoa.
CREATE TABLE aparelhos (
  id TEXT PRIMARY KEY, chave_hash TEXT NOT NULL UNIQUE, usuario_id TEXT NOT NULL REFERENCES usuarios(id), nome TEXT NOT NULL,
  criado_em TEXT NOT NULL, visto_em TEXT NOT NULL, bloqueado_em TEXT
);
CREATE INDEX idx_aparelhos_usuario ON aparelhos(usuario_id, visto_em);
ALTER TABLE sessoes ADD COLUMN aparelho_id TEXT REFERENCES aparelhos(id);
CREATE INDEX idx_sessoes_aparelho ON sessoes(aparelho_id);
ALTER TABLE avisos_aparelhos ADD COLUMN aparelho_id TEXT REFERENCES aparelhos(id);
-- 2) O que o dono pede pelo celular espera aqui até o PDV buscar e responder. O id vem do celular: repetir não duplica.
CREATE TABLE loja_pedidos (
  id TEXT PRIMARY KEY, tipo TEXT NOT NULL, json TEXT NOT NULL, usuario_id TEXT NOT NULL REFERENCES usuarios(id), criado_em TEXT NOT NULL,
  respondido_em TEXT, aceito INTEGER, resposta TEXT
);
CREATE INDEX idx_loja_pedidos_espera ON loja_pedidos(criado_em) WHERE respondido_em IS NULL;
CREATE INDEX idx_loja_pedidos_criado ON loja_pedidos(criado_em);
