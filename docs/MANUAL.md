# Manual de uso

## Para o administrador

**Primeiro dia**
1. Abra o endereço enviado pela ArtiSys, informe o código de primeiro acesso e crie sua conta. O código serve uma vez só. A marca, os serviços e os campos combinados já vêm prontos.
2. Em **Expediente**, confira os dias e o horário em que a equipe é acompanhada.
3. Em **Equipe**, adicione cada pessoa e passe a senha provisória. Ela troca no primeiro acesso.
4. Em **Dados e suporte**, importe seus clientes por planilha CSV. Há um modelo para baixar, e você confere tudo antes de gravar.

**No dia a dia**
- O ícone **ⓘ** ao lado de um título explica aquela parte.
- No **Início**, toque nos números ou no aviso de atraso para abrir a lista já filtrada.
- **Ordens**: crie a ordem, escolha o cliente, o responsável, a data e a hora. A ordem aparece no celular do técnico.
- **Agenda**: veja quem está com o quê. O sistema avisa quando dois horários da mesma pessoa se cruzam.
- **Mapa**: última posição de quem está no expediente e trajeto do dia. "Sem sinal" quer dizer que o celular parou de enviar, não que a pessoa parou de trabalhar.
- **Ordem concluída**: abra e toque em **Gerar PDF** para enviar ao cliente. Reabrir e cancelar ficam no botão de três pontos (**Mais ações**).
- **Relatórios**: totais do período, por responsável e por serviço, com planilha para baixar.

**Localização da equipe**
- O horário e os dias de rastreio ficam em **Expediente**. Fora deles nada é gravado, salvo hora extra iniciada pela própria pessoa.
- Em **Equipe**, baixe o **Termo de localização em PDF** de cada pessoa, recolha a assinatura e guarde. O texto é um modelo: peça para seu advogado ou contador revisar.

**Loja no celular** (para quem usa o PDV)
- Em **Dados e suporte**, **PDV da loja**, gere o código. No PC da loja, abra **Gestão > Configurações > App do dono** e informe o endereço e o código.
- A tela **Loja** mostra vendas, caixa, contas, resultado e estoque, com a hora do último envio. Com o PC desligado, ficam os últimos números. O que você pede por aqui só vale quando o PDV confirma.
- Em **Equipe**, marque quem pode ver vendas, contas e estoque. Outros administradores continuam cuidando só da equipe.
- Em **Avisos**, toque em **Ligar avisos** em cada celular. No iPhone, instale o app na Tela de Início antes.
- Em **Loja**, toque em uma OS da loja para agendar técnico, data e hora. Aparece **Aguardando a loja** até o PDV confirmar. Se alguém já tiver mudado a OS, o pedido é recusado e o motivo aparece.
- **Aprovar pela loja:** quando alguém precisa de aprovação, chega um aviso e o pedido aparece no topo de **Loja**, com o valor. Toque em **Aprovar** ou **Recusar** (dá para escrever o motivo). O pedido vale 30 minutos.
- **Orçamentos:** toque em uma OS em orçamento para ver os itens, o total e o lucro estimado. Dá para agendar, dar desconto e autorizar.
- Em **Equipe**, marque quem pode aprovar. É um acesso à parte de ver os números, e só quem já aprova pode liberar.
- **OS da loja no celular do técnico:** a OS autorizada no PDV aparece em **Meu dia** de quem tem o mesmo nome no PDV. Ela não pode ser mudada pelo escritório aqui: quem manda é a loja.
- O técnico marca as peças que usou, o que sobrou e o que usou além. Se a loja permitir, registra o que recebeu do cliente. Funciona sem internet; o envio segue depois.
- **Pedir OS à loja:** o técnico manda o cliente e o serviço, e a loja recebe como orçamento. Precisa de internet.
- Perdeu o celular? Em outro aparelho, abra **Equipe**, toque na pessoa e em **Bloquear** no aparelho perdido. Ele sai do sistema e não entra mais, nem com a senha certa. Se a senha pode ter sido vista, gere uma nova também.

**Cópia dos dados**
- Não é automática. Em **Dados e suporte**, use **Fazer cópia agora** e depois baixe.
- Uma vez por mês é um bom ritmo. O arquivo tem dados de clientes: guarde em lugar seguro.
- Fotos e histórico de posições não entram no arquivo.

**Suporte**: a ArtiSys só entra se você criar um link em **Acesso de suporte**. Ele tem prazo e pode ser encerrado a qualquer momento.

## Para o técnico

1. Abra o endereço no celular e entre com seu e-mail e a senha provisória. Toque no seu nome e em **Instalar no celular**.
2. Em **Rastreio**, leia o aviso, toque em **Conectar este celular** e siga os 3 passos: instalar o Traccar Client, tocar em **Configurar o app** e ligar o rastreamento, permitindo a localização o tempo todo. No Android, deixe a bateria do app sem restrição.
3. Em **Meu dia**, abra o atendimento: **Estou a caminho**, **Check-in** ao chegar, preencha, tire as fotos, colha a assinatura, **Check-out** e **Concluir atendimento**.

**Sem internet?** Continue normalmente. Tudo fica no celular e sobe quando a conexão voltar, com o app aberto. Não saia da conta nem limpe os dados do navegador enquanto houver itens esperando envio.

**Almoço ou assunto pessoal?** Em **Rastreio**, toque em **Pausar rastreio**. Nada é gravado até você retomar.

## Roteiro do treinamento (cerca de 1 hora)
1. Administrador: marca, equipe, importação e primeira ordem.
2. Um técnico com Android e um com iPhone: instalar, conectar o rastreio e ver o primeiro sinal chegar.
3. Atendimento completo em modo avião; religar a internet e conferir no painel.
4. Pausar o rastreio e conferir no mapa que parou.
5. PDF da ordem, relatório, cópia do backup e termos assinados.

## Restaurar (ArtiSys)
Para desfazer um erro dos últimos 7 dias, use o Time Travel do D1: `npx wrangler d1 time-travel restore <banco> --timestamp=<hora>`. Ele volta o banco **inteiro** para aquela hora.

Para usar uma cópia baixada:
O backup só entra em banco **vazio**, para nunca passar por cima de dados.
1. Baixe a cópia em **Dados e suporte**.
2. Crie um banco vazio na conta do cliente, com as tabelas de `migrations/`, e aponte `wrangler.gerado.json` para ele neste computador.
3. Troque o `d1_id` do cliente no banco `artisys-campo-central` e, no montador, toque em **Publicar de novo**.
4. `node scripts/restaurar.mjs backup-AAAA-MM-DD.json --remote`. O script confere a quantidade de registros de cada tabela.
5. Mantenha o mesmo `SEGREDO_SENHAS`; com outro, ninguém entra. As fotos continuam no bucket e voltam a aparecer.
