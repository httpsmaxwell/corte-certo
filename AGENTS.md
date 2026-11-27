# Orientações — CorteCerto

- Trabalhe em português brasileiro.
- Este produto é independente da Barbearia Castellari; não reutilize as credenciais, o banco, as regras nem a publicação daquele projeto.
- Antes de iniciar, leia `C:/Users/Maxwell/Projetos/Memoria/AGENTS.MD` e as notas em `C:/Users/Maxwell/Projetos/Memoria/Projetos/corte-certo/`.
- O fluxo de agendamento definido pelo usuário é: cliente envia solicitação, dono recebe alerta no painel e aprova ou recusa; só depois da aprovação o cliente deve ver confirmação. No código atual, pedidos ainda são pendentes e os horários não têm disponibilidade real. Consulte a nota de plano antes de alterar agenda.
- Teste gratuito de 30 dias está confirmado; preço e cobrança ainda não foram definidos nem implementados.
- O usuário quer prospectar barbearias em Manaus usando canais comerciais públicos. Não envie mensagens sem pedido explícito; registre fontes e confira contatos antes de preparar a lista final.
- Não coloque dados reais de clientes, chaves administrativas ou credenciais no protótipo.
- Todo dado persistente futuro deve ter isolamento por tenant validado no servidor/regras. Não confie em `barbershopId`, slug ou papel fornecido pelo navegador.
- Não faça `git add`, commit, push ou publicação sem pedido explícito.
- Ao alterar o estado do projeto, atualize as notas pertinentes de memória e preserve os links do Obsidian.
