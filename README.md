# CorteCerto — sites para barbearias

Produto independente para cada barbearia criar uma página própria, configurar sua presença online e receber pedidos de agendamento. CorteCerto não tem relação com a Barbearia Castellari.

**Site:** https://corte-certo-manaus.netlify.app/

## Estado atual

A configuração da barbearia ainda é um rascunho local (`localStorage`). O Firebase independente do CorteCerto foi iniciado: o login de cliente usa Firebase Authentication por e-mail/senha ou Google, e a área de cliente exige uma sessão válida. O Firestore foi criado em `southamerica-east1`, mas está vazio e ainda não é usado pelo site.

Os pedidos, horários, barbeiros, painel administrativo e onboarding continuam demonstrativos. Não usar para agendamentos reais nem tratar horários como confirmados. A autorização de proprietários/equipe, isolamento entre barbearias, regras do Firestore e criação de pedidos ainda precisam ser implementados antes de armazenar dados reais.

## Áreas do sistema

O produto separa quatro jornadas para não misturar quem cria o site, quem agenda e quem administra:

1. **Onboarding do proprietário:** `index.html` e páginas `configurar-*.html` para montar a presença digital da barbearia.
2. **Site público da barbearia:** `site.html` mostra informações, serviços, profissionais e opções demonstrativas de pedido de horário. É a página que o cliente final acessa pelo link da barbearia.
3. **Área do cliente:** `cliente-login.html` oferece login/criação de conta com e-mail/senha ou Google; `cliente-area.html` exige sessão Firebase, mas ainda não consulta agendamentos.
4. **Área administrativa:** `admin-login.html` representa entrada do proprietário/equipe; `admin.html` é o painel demonstrativo para agenda e operação da barbearia.

O login de cliente já usa Firebase Authentication. A separação visual não substitui autorização: os papéis da equipe e o acesso por barbearia ainda precisam ser validados no backend.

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

1. Confirmar o domínio Netlify em Authentication → Configurações → Domínios autorizados; incluir `localhost` para desenvolvimento se necessário.
2. Definir e revisar regras do Firestore antes de habilitar qualquer leitura/escrita no cliente.
3. Implementar criação confiável do tenant e associação do proprietário no servidor, com isolamento multi-tenant.
4. Conectar conteúdo público e separar perfil público dos dados pessoais de pedidos.
5. Implementar pedidos de horário e fluxo de resposta antes de apresentar agendamentos como funcionais.
6. Definir termos, privacidade, retenção e exclusão de dados antes de abrir cadastros reais.

## Estrutura

- `index.html`: entrada do produto e criação/configuração local.
- `configurar-negocio.html`: dados e contato da barbearia.
- `configurar-servicos.html`: edição de serviços e preços.
- `configurar-aparencia.html`: cor de destaque e mensagem de boas-vindas.
- `site.html`: prévia pública do site da barbearia.
- `cliente-login.html` e `cliente-area.html`: autenticação e área do cliente (agendamentos pendentes).
- `admin-login.html` e `admin.html`: jornada demonstrativa do proprietário/equipe.
- `css/styles.css`: estilos responsivos.
- `js/app.js`: navegação do protótipo e persistência local demonstrativa.
- `js/setup.js`: etapas do configurador e salvamento do rascunho no navegador.
- `js/site.js`: renderização da prévia pública.
- `js/firebase.js`, `js/cliente-login.js` e `js/cliente-area.js`: Firebase Authentication e sessão de cliente.
