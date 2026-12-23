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
- [x] Relatórios por período, responsável e serviço; PDF da OS; importação e exportação CSV
- [x] Cópia dos dados sob demanda, com restauração testada em banco vazio. Sem rotina automática. Fotos e posições ficam fora
- [x] Termo de ciência da localização em PDF (modelo, precisa de revisão jurídica) e [manual](MANUAL.md)
- [ ] Treinamento com o cliente (roteiro no manual)

## P5: Painel central ArtiSys
Fica dentro da Central ArtiSys do Obra na Mão, na seção **Campo e Rastreio**, com o login que já existe lá.
- [x] Instalação envia sinal de hora em hora, só com números técnicos, ligada e desligada pelo administrador
- [x] Acesso de suporte só com autorização do cliente, com prazo e registro. Sem superadmin escondido
- [x] Central: cadastro das instalações, chave própria revogável, no ar ou sem sinal, versão, backup e uso (PR no repo do Obra na Mão)
- [ ] Publicar a Central e ligar a instalação de demonstração

## P6: vistoria de banco e de uso
- [x] Índices, listas por continuação, sincronização só do que mudou, contas da Central uma vez por dia
- [x] Voltar mantém filtro e rolagem; janela com texto pergunta antes de fechar; telas já vistas abrem na hora
- [x] Início clicável, ações da ordem em "Mais ações", Personalizar em abas
- [x] Explicações no ⓘ, movimento curto, confirmação ao concluir ações
- [x] Busca de clientes por índice de texto e meses fechados guardados no relatório, refeitos quando uma ordem muda
- [x] Acabamento: andamento da ordem como percurso, agenda por hora com a marca de agora, datas faladas, tela de entrada própria e troca de tela animada
- [x] Montador no painel de licenças: define e publica cada cliente na Cloudflare da ArtiSys (ou na do cliente), sem terminal
- [x] Primeira publicação real na conta da ArtiSys
- [ ] Primeira publicação real na conta de um cliente
- [x] Montador: a ArtiSys define cada cliente antes de publicar, com prévia. Personalizar saiu do sistema instalado, e o cliente ajusta apenas o expediente
- [x] Amarelo como cor padrão
- [x] Atrasada só vale para quem ainda não começou
- [ ] Conferir toque, animações e câmera em Android e iPhone reais

## P7: a loja no app do dono
O PDV (MarketPDV) é o dono dos dados. Aqui fica uma cópia, só para consulta.
- [x] Ligação por código de uso único, chave revogável e uma loja por instalação
- [x] Cópia por assunto: reenviar troca o conteúdo, versão antiga não passa por cima
- [x] Tela Loja: vendas e caixa do dia, contas, resultado por mês e estoque com reservas
- [x] Permissão separada para ver o dinheiro. Suporte e quem não tem a permissão não chegam nesses dados
- [x] Avisos com o app fechado: atendimento atrasado, conta que vence hoje, caixa com diferença e produto abaixo do mínimo
- [ ] Conferir os avisos em Android e iPhone reais
- [x] Bloquear um celular perdido sem trocar a senha da pessoa
- [x] Fila de pedidos para a loja, com confirmação do PDV. Primeiro uso: agendar uma OS da loja pelo celular
- [x] Vendas de hoje e dinheiro no caixa no Início
- [x] Receber do PDV as OS autorizadas, sem valores, e devolver a execução inteira, mesmo feita sem internet
- [x] Peças da loja no atendimento: usei menos, usei outra. Pagamento no cliente, se a loja permitir
- [x] Técnico pede uma OS nova à loja
- [x] Dono aprova descontos e exceções pelo celular, vê o lucro estimado e autoriza orçamentos. Acesso próprio, separado de ver o dinheiro
- [x] Modelos de informática, elétrica, ar-condicionado e energia solar
- [ ] Conferir um atendimento completo em Android e iPhone reais

Ideias para depois: cobrança e licença por instalação, aviso automático quando uma instalação ficar sem sinal.
