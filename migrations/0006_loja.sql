-- Aditiva. Ligação com o PDV da loja: o PDV é o dono dos dados e aqui fica só uma cópia para o dono consultar.
-- Quem administra a equipe nem sempre pode ver o dinheiro da loja.
ALTER TABLE usuarios ADD COLUMN ve_dinheiro INTEGER NOT NULL DEFAULT 0;
UPDATE usuarios SET ve_dinheiro = 1 WHERE perfil = 'admin' AND senha_hash <> 'sem-senha';
CREATE TABLE loja_codigos (codigo_hash TEXT PRIMARY KEY, criado_por TEXT NOT NULL REFERENCES usuarios(id), expira_em TEXT NOT NULL);
CREATE TABLE loja_pdv (id TEXT PRIMARY KEY, nome TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, criado_em TEXT NOT NULL, ultimo_envio TEXT);
-- Um registro por assunto (vendas do mês, contas, página do estoque). Reenviar troca o conteúdo, nunca soma.
CREATE TABLE loja_copia (chave TEXT PRIMARY KEY, versao INTEGER NOT NULL, json TEXT NOT NULL, recebido_em TEXT NOT NULL) WITHOUT ROWID;
-- O id diz qual fato gerou o aviso: o mesmo fato nunca avisa duas vezes.
CREATE TABLE avisos (id TEXT PRIMARY KEY, dinheiro INTEGER NOT NULL, titulo TEXT NOT NULL, texto TEXT NOT NULL, rota TEXT NOT NULL, em TEXT NOT NULL);
CREATE INDEX idx_avisos_em ON avisos(em);
CREATE TABLE avisos_aparelhos (endpoint TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id), criado_em TEXT NOT NULL);
CREATE INDEX idx_avisos_aparelhos ON avisos_aparelhos(usuario_id);
