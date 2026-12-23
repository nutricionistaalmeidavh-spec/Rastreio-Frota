-- Aditiva. A OS da loja vira um atendimento do Campo. O PDV manda; daqui volta só a execução.
ALTER TABLE ordens ADD COLUMN loja_os TEXT;
ALTER TABLE ordens ADD COLUMN loja_numero INTEGER;
-- O que o técnico precisa saber da loja: peças e, se a loja permitir, quanto receber. Nunca custo.
ALTER TABLE ordens ADD COLUMN loja TEXT;
ALTER TABLE ordens ADD COLUMN loja_marca TEXT;
ALTER TABLE ordens ADD COLUMN loja_rodada INTEGER NOT NULL DEFAULT 0;
-- O que o técnico informou das peças.
ALTER TABLE ordens ADD COLUMN loja_uso TEXT;
-- Cada mudança na execução soma 1; o PDV confirma até onde já recebeu.
ALTER TABLE ordens ADD COLUMN loja_seq INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ordens ADD COLUMN loja_vista INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX idx_ordens_loja_os ON ordens(loja_os) WHERE loja_os IS NOT NULL;
CREATE INDEX idx_ordens_loja_numero ON ordens(loja_numero) WHERE loja_numero IS NOT NULL;
CREATE INDEX idx_ordens_loja_pendente ON ordens(atualizado_em) WHERE loja_os IS NOT NULL AND loja_seq > loja_vista;
-- Dinheiro recebido na rua. O id vem do celular: repetir não duplica. Só entra no caixa quando a loja confirma.
CREATE TABLE loja_recebimentos (
  id TEXT PRIMARY KEY, ordem_id TEXT NOT NULL REFERENCES ordens(id), usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  valor INTEGER NOT NULL CHECK (valor > 0), forma TEXT NOT NULL CHECK (forma IN ('dinheiro','pix','credito','debito')), em TEXT NOT NULL
);
CREATE INDEX idx_loja_recebimentos_ordem ON loja_recebimentos(ordem_id);
CREATE TRIGGER loja_ordem_muda AFTER UPDATE OF status, dados, checklist, loja_uso, tecnico_id, equipe_id, check_in_em, check_out_em ON ordens WHEN new.loja_os IS NOT NULL BEGIN
  UPDATE ordens SET loja_seq = loja_seq + 1 WHERE id = new.id;
END;
CREATE TRIGGER loja_anexo_novo AFTER INSERT ON anexos BEGIN
  UPDATE ordens SET loja_seq = loja_seq + 1 WHERE id = new.ordem_id AND loja_os IS NOT NULL;
END;
CREATE TRIGGER loja_anexo_sai AFTER DELETE ON anexos BEGIN
  UPDATE ordens SET loja_seq = loja_seq + 1 WHERE id = old.ordem_id AND loja_os IS NOT NULL;
END;
CREATE TRIGGER loja_recebimento_novo AFTER INSERT ON loja_recebimentos BEGIN
  UPDATE ordens SET loja_seq = loja_seq + 1 WHERE id = new.ordem_id;
END;
