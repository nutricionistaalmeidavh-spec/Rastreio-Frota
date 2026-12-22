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
- [x] PWA instalável, com ícone e nome da empresa
- [x] Fila offline: sobrevive a fechar o app, envia em ordem e não duplica
- [x] Check-in e check-out com GPS e hora em que aconteceram
- [x] Fotos (R2), checklist, assinatura, preenchimento salvo sozinho
- [ ] Homologar em aparelhos reais: Android e iPhone (câmera, assinatura, modo avião)

Limite conhecido: o envio acontece com o app aberto. O iPhone não permite envio em segundo plano para PWA.

## P3: rastreamento
- [x] Receptor do Traccar Client (parâmetros e JSON), sem VPS e sem Traccar Server
- [x] Conexão por botão, com aviso de uso da localização; um aparelho por pessoa, revogável
- [x] Expediente por dia e horário, pausa e hora extra; fora disso a posição é descartada sem gravar
- [x] Mapa ao vivo (atualiza a cada 20 s), estado "sem sinal", trajeto do dia e quilometragem aproximada
- [x] Limpeza diária conforme a retenção escolhida
- [ ] Homologar 2 a 3 dias de jornada em Android e iPhone: bateria, falhas e requisições por dia

## P4: entrega
- [ ] Relatórios, PDF da OS, importação e exportação CSV
- [ ] Backup diário com restauração testada
- [ ] Termo de ciência do rastreamento em PDF (LGPD), manual, treinamento

## P5: Painel central ArtiSys
Vinculado ao painel que já existe no Obra na Mão, em vez de criar outro. Fazer depois de P4.
- [ ] Levantar o que o painel do Obra na Mão já tem e reaproveitar login, clientes e licenças
- [ ] Cadastro das instalações: cliente, nicho, endereço, versão, plano
- [ ] Saúde de cada uma: no ar ou não, versão atual, uso perto do limite gratuito
- [ ] Integração por chave própria de cada instalação, revogável, só com dados técnicos: nunca OS, clientes, fotos ou posições
- [ ] Acesso de suporte só com autorização do cliente, com prazo e registro. Sem superadmin escondido
