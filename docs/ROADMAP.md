# Roadmap
`[x]` só com código e teste.

## P0: base
- [x] Núcleo genérico: nicho + cliente + personalização
- [x] Banco D1 (inclui as tabelas do rastreamento, ainda sem rotas)
- [x] Primeiro acesso com código, login, perfis, limite de tentativas, senha provisória
- [x] Auditoria de cadastros e configuração

## P1: OS e agenda
- [x] Clientes e locais
- [x] OS com campos configuráveis, prioridade, histórico e controle de edição simultânea
- [x] Agenda por pessoa e equipe, com aviso de conflito
- [x] Personalizar: marca, campos, tipos de serviço e nomes
- [ ] Conferir os campos de CFTV com um modelo real de OS

## P2: app do técnico
- [ ] PWA instalável, fila offline sem duplicar
- [ ] Check-in e check-out com GPS, fotos (R2), checklist, assinatura

## P3: rastreamento
- [ ] Receptor do Traccar Client (JSON e formulário), pareamento revogável
- [ ] Jornada pelo horário da posição, descarte fora do expediente
- [ ] Mapa, histórico, alerta sem sinal, retenção de 90 dias
- [ ] Homologação em Android e iPhone

## P4: entrega
- [ ] Relatórios, PDF da OS, importação e exportação CSV
- [ ] Backup diário com restauração testada
- [ ] Termo de ciência do rastreamento (LGPD), manual, treinamento
