# CorteCerto — sites para barbearias

Produto independente para cada barbearia criar uma página própria, configurar sua presença online e receber pedidos de agendamento. CorteCerto não tem relação com a Barbearia Castellari.

**Site:** https://corte-certo-manaus.netlify.app/

## Estado atual

A integração inicial está preparada no código local: os donos podem criar tenants/vitrines, clientes podem pedir horários e os dois painéis leem dados com permissões diferentes. O Firestore foi criado em `southamerica-east1`, mas as regras em `firestore.rules` ainda não foram publicadas no Firebase.

Depois de publicar as regras e validar os fluxos, o cadastro de barbearia e os pedidos podem gravar dados reais. Os pedidos continuam solicitações pendentes; não existe disponibilidade de horários nem confirmação/reserva automática. Não use dados reais antes de implantar e validar as regras.

## Áreas do sistema

O produto tem quatro interfaces principais:

1. **CorteCerto público e cadastro:** `index.html` apresenta o serviço e direciona donos de barbearia para cadastro/configuração.
2. **Administração da plataforma:** `admin-cortecerto.html` mostra tenants e pedidos para uma conta autorizada em `platformAdmins/{uid}`.
3. **Painel da barbearia:** `admin-login.html` é a entrada do dono; `admin.html` mostra apenas dados do tenant permitido. Convites e papéis separados para funcionários ainda não estão implementados.
4. **Site e pedidos do cliente:** `site.html?slug=...` mostra a vitrine de uma barbearia. `cliente-login.html` e `cliente-area.html` dão acesso aos pedidos do cliente.

Os logins usam Firebase Authentication. As regras do Firestore limitam os dados por papel/tenant; publique-as conforme `FIREBASE.md` antes de usar dados reais.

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

1. Publicar e conferir as regras do Firestore conforme `FIREBASE.md`.
2. Cadastrar seu UID em `platformAdmins` pelo Console do Firebase para liberar o painel da plataforma.
3. Fazer o primeiro cadastro de barbearia, publicar a vitrine e validar o acesso do dono.
4. Exercitar pedidos pendentes e acesso a dados por cliente/barbearia antes de usar dados reais.
5. Implementar convites/permissões da equipe e disponibilidade/confirmação segura antes de tratar pedidos como reservas.
6. Definir termos, privacidade, retenção e exclusão de dados antes de abrir cadastros reais.

## Estrutura

- `index.html`: entrada do produto e criação/configuração local.
- `configurar-negocio.html`: dados e contato da barbearia.
- `configurar-servicos.html`: edição de serviços e preços.
- `configurar-aparencia.html`: cor de destaque e mensagem de boas-vindas.
- `site.html`: prévia pública do site da barbearia.
- `cliente-login.html` e `cliente-area.html`: autenticação e área do cliente (agendamentos pendentes).
- `admin-login.html` e `admin.html`: acesso e painel da barbearia.
- `css/styles.css`: estilos responsivos.
- `js/app.js`: navegação do protótipo e persistência local demonstrativa.
- `js/setup.js`: etapas do configurador e salvamento do rascunho no navegador.
- `js/site.js`: renderização da prévia pública.
- `js/firebase.js`, `js/cliente-login.js` e `js/cliente-area.js`: Firebase Authentication e sessão de cliente.
- `admin-cortecerto.html`: painel privado de administração do CorteCerto.
- `js/platform-admin.js` e `js/barbershop-admin.js`: leitura segregada da plataforma e da barbearia.
- `js/barbershop-login.js`: login/cadastro de dono e acesso ao painel do tenant.
- `firestore.rules`, `firebase.json`, `.firebaserc` e `FIREBASE.md`: isolamento inicial, alvo Firebase e instruções de ativação.

A consulta global por `collectionGroup('appointments')` no painel da plataforma é permitida apenas para contas presentes em `platformAdmins/{uid}` com `active: true`.
