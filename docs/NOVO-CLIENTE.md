# Colocar um cliente novo no ar

Tudo pelo navegador, no painel de licenças: **artisys.dev**, área do proprietário, **Campo e Rastreio**, **Montar e publicar clientes**.

1. Toque em **Montar novo cliente** e defina o combinado: logo, cor, serviços, campos, checklist, assinatura, fotos, rastreio e nomes. A prévia mostra como o técnico vai ver. Salve.
2. Toque em **Publicar**. Em cerca de 2 minutos o sistema está no ar em `campo-<cliente>.artisys.dev`, na Cloudflare da ArtiSys. O cliente não cria conta em lugar nenhum.
3. Copie a mensagem pronta, com endereço e código, e envie. O cliente cria a conta dele e entra no sistema já com a marca.

A instalação aparece sozinha em **Campo e Rastreio**, com versão e saúde.

## Depois da entrega
- **Mudança combinada:** altere no montador, salve e toque em **Publicar de novo**. Campos e tipos retirados ficam inativos, e as ordens antigas continuam legíveis.
- **Versão nova do sistema:** o montador avisa quais clientes estão atrás. É o mesmo botão.
- **Expediente:** é do cliente. O horário que ele escolher continua valendo nas publicações seguintes.
- **Código de acesso:** a mensagem fica no montador até o cliente criar a conta. **Trocar código** cancela o anterior.

## Assinatura ou venda
Em **Como foi vendido**, **Assinatura** é o padrão: fica na Cloudflare da ArtiSys. Em **Venda**, o sistema e os dados ficam na Cloudflare do cliente. Aí ele cria a conta, convida você como **Administrador** e ativa o **R2** se quiser fotos. Na primeira vez o montador pede um acesso da Cloudflare, que fica cifrado e serve para todas essas contas.

## Como funciona por dentro
`central/` é o Worker `artisys-campo-central`, sem endereço público. O painel de licenças (repo OBRANAMAOCOMERCIAL) confirma que é o proprietário e repassa o pedido por ligação interna. Ele guarda os clientes no banco próprio e o pacote da versão mais nova, gerado a cada merge na `main` por `scripts/empacotar.mjs`.

- Este Worker e a demonstração têm publicações automáticas separadas na Cloudflare (`npm run publicar:central` e `npm run publicar`). Nunca junte as duas no mesmo comando: a Cloudflare força o nome do projeto, e uma grava por cima da outra.
- **Publicar na conta da ArtiSys** põe o cliente na fila e aciona a publicação automática deste Worker (`GATILHO_INSTALADOR`). No fim dela, `scripts/instalar.ts` cria ou atualiza só quem está na fila, com o acesso que a Cloudflare dá ao build. Nenhum acesso fica guardado.
- `CHAVE_COFRE`, segredo desse Worker, cifra o acesso às contas de clientes. Se for trocado, basta ligar o montador de novo.
- `SEGREDO_SENHAS` e o código de primeiro acesso nascem na conta do cliente e não são guardados aqui. Apagar o Worker do cliente apaga o `SEGREDO_SENHAS`, e todas as senhas precisariam ser refeitas.

## Nicho novo
Copie um arquivo de `nichos/`, ajuste rótulos, tipos e campos, inclua em `central/index.ts` e rode `npm test`, que valida todos os nichos.
