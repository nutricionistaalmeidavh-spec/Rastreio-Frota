-- Responder a pedidos da loja (desconto, orçamento) é um acesso à parte de ver o dinheiro.
ALTER TABLE usuarios ADD COLUMN aprova INTEGER NOT NULL DEFAULT 0;
-- Quem abriu o sistema começa podendo; os outros, só quando essa pessoa liberar.
UPDATE usuarios SET aprova = 1 WHERE id = (SELECT id FROM usuarios WHERE perfil = 'admin' AND ve_dinheiro = 1 AND ativo = 1 AND senha_hash <> 'sem-senha' ORDER BY criado_em LIMIT 1);
