-- Aditiva. 1) Busca de clientes por pedaço de texto. A tabela não tinha número fixo por cadastro, e a busca precisa de um.
ALTER TABLE clientes ADD COLUMN numero INTEGER;
UPDATE clientes SET numero = rowid;
CREATE UNIQUE INDEX idx_clientes_numero ON clientes(numero);
CREATE VIRTUAL TABLE clientes_busca USING fts5(busca, content='clientes', content_rowid='numero', tokenize='trigram');
INSERT INTO clientes_busca(clientes_busca) VALUES ('rebuild');
CREATE TRIGGER clientes_busca_nova AFTER INSERT ON clientes BEGIN
  UPDATE clientes SET numero = (SELECT COALESCE(MAX(numero), 0) + 1 FROM clientes) WHERE id = new.id AND numero IS NULL;
  INSERT INTO clientes_busca(rowid, busca) SELECT numero, busca FROM clientes WHERE id = new.id;
END;
CREATE TRIGGER clientes_busca_muda AFTER UPDATE OF busca ON clientes WHEN old.busca IS NOT new.busca BEGIN
  INSERT INTO clientes_busca(clientes_busca, rowid, busca) VALUES ('delete', old.numero, old.busca);
  INSERT INTO clientes_busca(rowid, busca) VALUES (new.numero, new.busca);
END;
CREATE TRIGGER clientes_busca_sai AFTER DELETE ON clientes BEGIN
  INSERT INTO clientes_busca(clientes_busca, rowid, busca) VALUES ('delete', old.numero, old.busca);
END;

-- 2) Totais dos meses fechados. Qualquer mudança em ordem daquele mês apaga o total guardado, na mesma gravação: ele é refeito na próxima consulta.
CREATE TABLE relatorio_meses (
  de TEXT NOT NULL, ate TEXT NOT NULL, criadas INTEGER NOT NULL, grupos TEXT NOT NULL, clientes TEXT NOT NULL, PRIMARY KEY (de, ate)
) WITHOUT ROWID;
CREATE TRIGGER relatorio_ordem_muda AFTER UPDATE OF status, concluida_em, iniciada_em, inicio_previsto, tecnico_id, equipe_id, tipo, cliente_id ON ordens
WHEN old.status = 'concluida' OR new.status = 'concluida' BEGIN
  DELETE FROM relatorio_meses WHERE (de <= old.concluida_em AND ate > old.concluida_em) OR (de <= new.concluida_em AND ate > new.concluida_em);
END;
CREATE TRIGGER relatorio_ordem_nova AFTER INSERT ON ordens BEGIN
  DELETE FROM relatorio_meses WHERE (de <= new.criado_em AND ate > new.criado_em) OR (de <= new.concluida_em AND ate > new.concluida_em);
END;
CREATE TRIGGER relatorio_ordem_sai AFTER DELETE ON ordens BEGIN
  DELETE FROM relatorio_meses WHERE (de <= old.criado_em AND ate > old.criado_em) OR (de <= old.concluida_em AND ate > old.concluida_em);
END;
