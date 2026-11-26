# CorteCerto — sites para barbearias

Produto independente para cada barbearia criar uma página própria, configurar sua presença online e receber pedidos de agendamento. CorteCerto não tem relação com a Barbearia Castellari.

**Site:** https://corte-certo-manaus.netlify.app/

## Protótipo atual

O MVP navegável é um protótipo front-end local. A configuração acontece em telas separadas (dados da barbearia, serviços, aparência e prévia), e os dados ficam no navegador (`localStorage`) apenas para demonstração; não existe autenticação, backend, isolamento real entre contas ou envio de pedidos. Não usar com dados reais nem apresentar horários como confirmados.

Abra `index.html` por um servidor HTTP local, por exemplo:

```powershell
python -m http.server 8000
```

Depois acesse `http://localhost:8000/`.

## Escopo inicial recomendado

- Cadastro e configuração guiada de uma barbearia.
- Página pública com marca, descrição, serviços, equipe, horário e WhatsApp.
- Link público baseado em slug.
- Pedido de horário sujeito à confirmação manual pela barbearia.
- Proposta comercial em teste: 14 dias e depois R$ 39,90/mês, sem comissão por pedido. Preço ainda precisa ser validado com barbearias locais.

## Próximos passos técnicos

1. Criar projeto Firebase exclusivo do CorteCerto, com Authentication, Firestore e ambientes separados.
2. Implementar criação atômica do tenant e associação confiável do proprietário.
3. Aplicar regras multi-tenant e separar perfil público de dados privados dos pedidos.
4. Definir termos, privacidade, retenção e exclusão de dados antes de abrir cadastros reais.
5. Só depois avaliar agenda com confirmação automática, pagamentos, WhatsApp e plano pago.

## Estrutura

- `index.html`: entrada do produto e criação/configuração local.
- `configurar-negocio.html`: dados e contato da barbearia.
- `configurar-servicos.html`: edição de serviços e preços.
- `configurar-aparencia.html`: cor de destaque e mensagem de boas-vindas.
- `site.html`: prévia pública do site da barbearia.
- `css/styles.css`: estilos responsivos.
- `js/app.js`: navegação do protótipo e persistência local demonstrativa.
- `js/setup.js`: etapas do configurador e salvamento do rascunho no navegador.
- `js/site.js`: renderização da prévia pública.
