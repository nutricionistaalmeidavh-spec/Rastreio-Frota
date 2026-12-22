# Colocar um cliente novo no ar

1. `npm run novo-cliente -- minha-empresa cftv "Minha Empresa" "#0b6cff"`
2. Entre na conta Cloudflare do cliente: `npx wrangler login`
3. Crie o banco com o nome que está em `implantacao.d1Nome`: `npx wrangler d1 create campo-minha-empresa`. Copie o `database_id` para `implantacao.d1Id`.
   Ative o R2 na conta e crie o bucket de fotos: `npx wrangler r2 bucket create campo-minha-empresa-fotos`. Sem R2, apague `r2Bucket`: o sistema funciona sem fotos, assinatura nem backup.
4. Publique: `export CLIENTE=minha-empresa && npm run build && npm run publicar`
5. Grave os segredos (gere valores aleatórios, um para cada cliente):
   - `npx wrangler secret put SEGREDO_SENHAS --config wrangler.gerado.json` (32 ou mais caracteres; guarde cópia segura)
   - `npx wrangler secret put CODIGO_PRIMEIRO_ACESSO --config wrangler.gerado.json`
6. Confira `/api/saude`: deve responder `"configurado": true`.
7. Envie ao cliente o endereço e o código. O código deixa de funcionar quando o administrador cria a conta.
8. Na Central ArtiSys, em **Campo e Rastreio**, cadastre a instalação. Peça ao administrador para colar a chave em **Dados e suporte**.

Logo, cores, campos, tipos de serviço e nomes são ajustados pelo próprio administrador em **Personalizar**.

## Atualizar um cliente
`export CLIENTE=<id> && npm run build && npm run publicar`. Campos e tipos retirados ficam inativos, e as ordens antigas continuam legíveis.

## Nicho novo
Copie um arquivo de `nichos/`, ajuste rótulos, tipos e campos e rode `npm test`, que valida todos os nichos.
