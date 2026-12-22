# Colocar um cliente novo no ar

Tudo pelo navegador, no painel de licenças: **artisys.dev**, área do proprietário, **Campo e Rastreio**, **Montar e publicar clientes**.

## Só na primeira vez
Ligue o montador à Cloudflare: abra o link que a tela mostra (as permissões já vêm marcadas), crie o acesso, copie e cole. Ele fica cifrado e serve para todos os clientes, inclusive os que vierem depois.

## Cada cliente
1. O cliente cria uma conta na Cloudflare e convida você como **Administrador** (Manage account, Members, Invite). Aceite o convite por e-mail.
   Para guardar fotos e assinaturas, ele também ativa o **R2** na conta. Sem R2 o sistema funciona, sem fotos.
2. No montador, toque em **Montar novo cliente** e defina o combinado: logo, cor, serviços, campos, checklist, assinatura, fotos, rastreio e nomes. A prévia mostra como o técnico vai ver. Salve.
3. Escolha a conta do cliente e toque em **Publicar**.
4. Copie a mensagem pronta, com endereço e código, e envie. O cliente cria a conta dele e entra no sistema já com a marca.

A instalação aparece sozinha em **Campo e Rastreio**, com versão e saúde.

## Depois da entrega
- **Mudança combinada:** altere no montador, salve e toque em **Publicar de novo**. Campos e tipos retirados ficam inativos, e as ordens antigas continuam legíveis.
- **Versão nova do sistema:** o montador avisa quais clientes estão atrás. É o mesmo botão.
- **Expediente:** é do cliente. O horário que ele escolher continua valendo nas publicações seguintes.
- **Perdeu o código antes do primeiro acesso:** use **Novo código de acesso**.

## Como funciona por dentro
`central/` é o Worker `artisys-campo-central`, sem endereço público. O painel de licenças (repo OBRANAMAOCOMERCIAL) confirma que é o proprietário e repassa o pedido por ligação interna. Ele guarda os clientes no banco próprio e o pacote da versão mais nova, gerado a cada merge na `main` por `scripts/empacotar.mjs`.

- Este Worker e a demonstração têm publicações automáticas separadas na Cloudflare (`npm run publicar:central` e `npm run publicar`). Nunca junte as duas no mesmo comando: a Cloudflare força o nome do projeto, e uma grava por cima da outra.
- `CHAVE_COFRE`, segredo desse Worker, cifra o acesso à Cloudflare. Se for trocado, basta ligar o montador de novo.
- `SEGREDO_SENHAS` e o código de primeiro acesso nascem na conta do cliente e não são guardados aqui. Apagar o Worker do cliente apaga o `SEGREDO_SENHAS`, e todas as senhas precisariam ser refeitas.

## Nicho novo
Copie um arquivo de `nichos/`, ajuste rótulos, tipos e campos, inclua em `central/index.ts` e rode `npm test`, que valida todos os nichos.
