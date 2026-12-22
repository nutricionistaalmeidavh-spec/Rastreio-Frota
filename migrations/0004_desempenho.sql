-- Aditiva: só índices, gatilhos e a tabela de busca. Nenhum dado é alterado.
-- Relatórios por período.
DROP INDEX idx_ordens_concluida;
CREATE INDEX idx_ordens_concluida ON ordens(concluida_em) WHERE status = 'concluida';
-- Sincronização do técnico: só as ordens abertas e as concluídas há pouco.
CREATE INDEX idx_ordens_tecnico_status ON ordens(tecnico_id, status, concluida_em);
CREATE INDEX idx_ordens_equipe_status ON ordens(equipe_id, status, concluida_em);
-- Pontos de entrada e saída no trajeto do dia, e cancelamentos do relatório.
CREATE INDEX idx_eventos_ponto ON ordem_eventos(usuario_id, em) WHERE tipo IN ('check_in','check_out');
CREATE INDEX idx_eventos_cancelada ON ordem_eventos(em) WHERE para = 'cancelada';
-- A chave (pessoa, hora) já atende tudo; este índice só dobrava o custo de gravar cada posição.
DROP INDEX idx_posicoes_em;
-- Paginação por continuação, com desempate.
DROP INDEX idx_clientes_nome;
CREATE INDEX idx_clientes_nome ON clientes(ativo, nome, id);
-- Busca por pedaço de texto sem percorrer todas as ordens.
CREATE VIRTUAL TABLE ordens_busca USING fts5(busca, content='ordens', content_rowid='numero', tokenize='trigram', detail='full');
INSERT INTO ordens_busca(ordens_busca) VALUES ('rebuild');
CREATE TRIGGER ordens_busca_nova AFTER INSERT ON ordens BEGIN
  INSERT INTO ordens_busca(rowid, busca) VALUES (new.numero, new.busca);
END;
CREATE TRIGGER ordens_busca_muda AFTER UPDATE OF busca ON ordens WHEN old.busca IS NOT new.busca BEGIN
  INSERT INTO ordens_busca(ordens_busca, rowid, busca) VALUES ('delete', old.numero, old.busca);
  INSERT INTO ordens_busca(rowid, busca) VALUES (new.numero, new.busca);
END;
CREATE TRIGGER ordens_busca_sai AFTER DELETE ON ordens BEGIN
  INSERT INTO ordens_busca(ordens_busca, rowid, busca) VALUES ('delete', old.numero, old.busca);
END;
