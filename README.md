# Rastreio-Frota (base ArtiSys Campo)

Base única para empresas com equipe na rua: clientes, ordens de serviço, agenda e, nas próximas fases, app offline e rastreamento.
Um código só atende vários nichos. Cada cliente recebe a própria instalação, com banco, marca e campos próprios.

**Pronto:** P0 e P1. **Ainda não existe:** app offline com check-in (P2) e rastreamento GPS (P3). Veja [docs/ROADMAP.md](docs/ROADMAP.md).

## Como se organiza
| Pasta | Conteúdo |
|---|---|
| `core/` | Regras puras: configuração, status, validação dos campos |
| `api/` | Worker (Hono) e banco D1 |
| `web/` | Painel em React, adaptado ao celular |
| `nichos/` | Modelos prontos (`cftv`, `frete`) |
| `clientes/` | Ajustes e destino de publicação de cada cliente |
| `migrations/` | Banco, sempre aditivo |

A configuração soma três camadas: **nicho**, **cliente** e o que o administrador muda em **Personalizar**. O que é salvo no painel passa a valer sobre os arquivos.
Nunca altere `core/`, `api/` ou `web/` para atender um cliente só: crie um campo ou uma opção de configuração.

## Rodar
```bash
npm ci
# .dev.vars: CODIGO_PRIMEIRO_ACESSO=teste  e  SEGREDO_SENHAS=<32 ou mais caracteres>
npm run dev          # CLIENTE=demo por padrão
npm test             # regras e API, com banco real local
npm run test:tela    # fluxo completo no Chrome
```

## Cliente novo
[docs/NOVO-CLIENTE.md](docs/NOVO-CLIENTE.md)

## Segurança
- Segredos ficam só no Cloudflare. **Não coloque dados de cliente aqui enquanto o repositório for público.**
- A senha passa por 600 mil rodadas de PBKDF2 no aparelho; o servidor guarda um HMAC com sal e segredo. Isso cabe nos 10 ms de CPU do plano gratuito. Trocar `SEGREDO_SENHAS` invalida todas as senhas.
- O técnico só acessa ordens dele ou da equipe dele, e a regra é conferida na API.
