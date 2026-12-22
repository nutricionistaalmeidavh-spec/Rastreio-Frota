-- Instalação na conta da ArtiSys: o painel põe na fila e a publicação automática da Cloudflare instala.
ALTER TABLE clientes ADD COLUMN modo TEXT NOT NULL DEFAULT 'artisys';
ALTER TABLE clientes ADD COLUMN fila TEXT;
ALTER TABLE clientes ADD COLUMN pedido_em TEXT;
ALTER TABLE clientes ADD COLUMN pedido_revisao INTEGER;
ALTER TABLE clientes ADD COLUMN etapa INTEGER NOT NULL DEFAULT 0;
ALTER TABLE clientes ADD COLUMN falha TEXT;
-- Só até o primeiro acesso do cliente; depois disso o código não abre nada e é apagado.
ALTER TABLE clientes ADD COLUMN codigo TEXT;
ALTER TABLE clientes ADD COLUMN chave TEXT;
