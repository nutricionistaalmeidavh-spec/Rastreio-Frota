ALTER TABLE ordens ADD COLUMN checklist TEXT NOT NULL DEFAULT '{}';
ALTER TABLE ordens ADD COLUMN check_in_precisao REAL;
ALTER TABLE ordens ADD COLUMN check_out_precisao REAL;
-- Quando o celular estava sem internet, "em" é a hora em que aconteceu e "recebido_em" a hora em que chegou.
ALTER TABLE ordem_eventos ADD COLUMN recebido_em TEXT;

CREATE TABLE comandos (id TEXT PRIMARY KEY, ordem_id TEXT NOT NULL, usuario_id TEXT NOT NULL, em TEXT NOT NULL);
CREATE INDEX idx_comandos_em ON comandos(em);
CREATE TABLE anexos (
  id TEXT PRIMARY KEY, ordem_id TEXT NOT NULL REFERENCES ordens(id), tipo TEXT NOT NULL CHECK (tipo IN ('foto','assinatura')),
  momento TEXT, legenda TEXT, formato TEXT NOT NULL, tamanho INTEGER NOT NULL, criado_por TEXT NOT NULL REFERENCES usuarios(id), criado_em TEXT NOT NULL
);
CREATE INDEX idx_anexos_ordem ON anexos(ordem_id, criado_em);

ALTER TABLE dispositivos ADD COLUMN ciente_em TEXT;
CREATE INDEX idx_dispositivos_usuario ON dispositivos(usuario_id, ativo);
ALTER TABLE jornadas ADD COLUMN tipo TEXT NOT NULL DEFAULT 'pausa' CHECK (tipo IN ('pausa','extra'));
CREATE INDEX idx_posicoes_em ON posicoes(em);
