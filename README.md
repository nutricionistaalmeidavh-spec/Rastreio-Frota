# Rastreio-Frota (base ArtiSys Campo)

Base única para empresas com equipe na rua: clientes, ordens de serviço, agenda, app do técnico que funciona sem internet e rastreamento no expediente.
Um código só atende vários nichos. Cada cliente recebe a própria instalação, com banco, marca e campos próprios.

**Pronto:** P0 a P4 e o lado da instalação do painel central (P5), faltando homologar em celulares reais. Veja [docs/ROADMAP.md](docs/ROADMAP.md) e o [manual de uso](docs/MANUAL.md).

## Como se organiza
| Pasta | Conteúdo |
|---|---|
| `core/` | Regras puras: configuração, status, validação dos campos |
| `api/` | Worker (Hono) e banco D1 |
| `web/` | Painel em React, adaptado ao celular |
| `nichos/` | Modelos prontos (`cftv`, `informatica`, `eletrica`, `climatizacao`, `solar`, `frete`) |
| `central/` e `montador/` | Montador: define e publica cada cliente pelo painel de licenças |
| `clientes/demo` | Configuração da demonstração |
| `migrations/` | Banco, sempre aditivo |

A configuração soma **nicho** e **cliente**. O que foi combinado com cada cliente é definido e publicado pelo **montador**, no painel de licenças da ArtiSys ([passo a passo](docs/NOVO-CLIENTE.md)). Depois de instalado, só o **Expediente** muda, e pelo próprio cliente.
Nunca altere `core/`, `api/` ou `web/` para atender um cliente só: crie um campo ou uma opção de configuração.

## Rodar
```bash
npm ci
# .dev.vars: CODIGO_PRIMEIRO_ACESSO=teste  e  SEGREDO_SENHAS=<32 ou mais caracteres>
npm run dev
npm test             # regras e API, com banco real local
npm run test:tela    # fluxo completo no Chrome
npm run test:volume  # três anos de dados: teto de linhas lidas por tela
```

## App do técnico e rastreio
- `core/campo.ts` e `core/rastreio.ts` têm as regras, iguais no celular e no servidor.
- Cada ação em campo é um comando com identificador próprio; o servidor aplica cada um uma vez só (`api/rotas/campo.ts`).
- O Traccar Client oficial envia para `/api/gps`. Quem decide se grava é o horário da posição, no fuso da empresa.
- Volume: uma posição por minuto em 10 h dá cerca de 600 requisições por pessoa por dia.
- O fundo do mapa vem do OpenFreeMap. Se ele cair, pontos e trajeto continuam aparecendo.

## Banco e consultas
- O plano grátis do D1 conta linha lida, não consulta. Toda lista usa índice e continua de onde parou (`depois`), sem contar a tabela. `npm run test:volume` reprova quem voltar a percorrer tudo.
- O celular do técnico manda as marcas do que já tem em `/api/campo` e só recebe o que mudou.
- A busca de ordens usa `ordens_busca` (FTS5), mantida por gatilhos. Tabela virtual não entra em `wrangler d1 export`; use a cópia do painel ou o Time Travel.
- Clientes têm busca igual (`clientes_busca`), a partir de 3 letras. Termo comum demais percorre a lista em ordem alfabética, que sai mais barato.
- Relatório: meses fechados ficam em `relatorio_meses`. Gatilhos em `ordens` apagam o mês quando algo dele muda; coluna nova que entre na conta precisa entrar também no gatilho.
- Agenda e app do técnico têm limite e avisam quando ele corta algo.

## Cópia, suporte e Central
- A rotina roda de hora em hora: às 6h UTC limpa posições vencidas; em todas envia o sinal. Não há backup automático: o administrador faz a cópia pelo botão.
- Para erro recente, o próprio D1 volta no tempo (Time Travel: 7 dias no plano gratuito, 30 no pago). `api/backup.ts` grava em `backups/<dia>/` no R2, em partes, com o índice por último. `scripts/restaurar.mjs` restaura em banco vazio.
- `api/central.ts` envia o sinal para a Central ArtiSys. A lista do que vai está em `sinal()` e aparece para o administrador.

## Cliente novo
[docs/NOVO-CLIENTE.md](docs/NOVO-CLIENTE.md)

## Segurança
- Segredos ficam só no Cloudflare. **Não coloque dados de cliente aqui enquanto o repositório for público.**
- A senha passa por 600 mil rodadas de PBKDF2 no aparelho; o servidor guarda um HMAC com sal e segredo. Isso cabe nos 10 ms de CPU do plano gratuito. Trocar `SEGREDO_SENHAS` invalida todas as senhas.
- O técnico só acessa ordens dele ou da equipe dele, e a regra é conferida na API.
