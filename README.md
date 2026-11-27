# CorteCerto — sites para barbearias

Produto independente para cada barbearia criar uma página própria, configurar sua presença online e receber pedidos de agendamento. CorteCerto não tem relação com a Barbearia Castellari.

**Site:** https://corte-certo-manaus.netlify.app/

## Estado atual

A agenda permite configurar serviços, duração, expediente, pausas e exceções. O cliente envia uma solicitação e a barbearia aprova ou recusa no painel. A disponibilidade considera a duração e a capacidade simultânea configurada.

O teste é de **30 dias grátis**, sem cartão. O preço depois do teste está **a definir**. O projeto usa a arquitetura Netlify Free com Firebase Spark. Em 27/11/2026, a versão ativa das regras do Firestore padrão coincidiu byte a byte com `firestore.rules`.

## Áreas do sistema

O produto tem quatro interfaces principais:

1. **CorteCerto público e cadastro:** `index.html` apresenta o serviço e direciona donos de barbearia para cadastro/configuração.
2. **Administração da plataforma:** `admin-cortecerto.html` mostra tenants e pedidos para uma conta autorizada em `platformAdmins/{uid}`.
3. **Painel da barbearia:** `admin-login.html` é a entrada do dono; `admin.html` mostra apenas dados do tenant permitido. Convites e papéis separados para funcionários ainda não estão implementados.
4. **Site e pedidos do cliente:** `/b/:slug` abre a vitrine da barbearia no Netlify. `site.html?slug=...` continua funcionando. Visitantes enviam pedidos sem cadastro. A área autenticada mostra os pedidos vinculados à conta do cliente.

Os logins usam Firebase Authentication. As regras do Firestore limitam os dados por papel e barbearia. Consulte `FIREBASE.md` para conferir a versão ativa antes de uma nova publicação.

Abra `index.html` por um servidor HTTP local, por exemplo:

```powershell
python -m http.server 8000
```

Depois acesse `http://localhost:8000/`.

Na landing, use **Testar a demonstração** para percorrer o agendamento com dados fictícios e abrir o painel da barbearia com o pedido em mãos. A demonstração usa a mesma aba e não consulta o Firebase. A rota `/b/:slug` depende do redirecionamento configurado no Netlify.

## Escopo inicial recomendado

- Cadastro e configuração guiada de uma barbearia.
- Página pública com serviços, horário, link de WhatsApp e pedido de horário.
- Link público baseado em slug.
- Pedido de horário sujeito à confirmação manual pela barbearia.
- Teste de 30 dias grátis. Preço posterior a definir.

## Próximos passos técnicos

1. Conferir a versão ativa das regras e dos índices do Firestore conforme `FIREBASE.md`.
2. Cadastrar seu UID em `platformAdmins` pelo Console do Firebase para liberar o painel da plataforma.
3. Fazer o primeiro cadastro de barbearia, publicar a vitrine e validar o acesso do dono.
4. Exercitar pedidos pendentes e acesso a dados por cliente/barbearia antes de usar dados reais.
5. Testar disponibilidade, concorrência e aprovação no emulador antes de publicar alterações na agenda.
6. Definir termos, privacidade, retenção e exclusão de dados antes de abrir cadastros reais.

## Estrutura

- `index.html`: entrada do produto e criação/configuração local.
- `configurar-negocio.html`: dados e contato da barbearia.
- `configurar-servicos.html`: mantém a etapa de cadastro legado e redireciona a edição de uma barbearia existente para Serviços no painel.
- `configurar-aparencia.html`: cor de destaque e mensagem de boas-vindas.
- `site.html`: prévia pública do site da barbearia.
- `cliente-login.html` e `cliente-area.html`: autenticação e área do cliente (agendamentos pendentes).
- `admin-login.html` e `admin.html`: acesso e painel da barbearia.
- `css/styles.css`: estilos responsivos.
- `js/booking-tour.js`: dados fictícios e passagem do pedido demonstrativo entre a vitrine e o painel na mesma aba.
- `js/setup.js`: etapas do configurador e salvamento do rascunho no navegador.
- `js/site.js`: renderização da prévia pública.
- `js/firebase.js`, `js/cliente-login.js` e `js/cliente-area.js`: Firebase Authentication e sessão de cliente.
- `admin-cortecerto.html`: painel privado de administração do CorteCerto.
- `js/platform-admin.js` e `js/barbershop-admin.js`: leitura segregada da plataforma e da barbearia.
- `js/barbershop-login.js`: login/cadastro de dono e acesso ao painel do tenant.
- `firestore.rules`, `firebase.json`, `.firebaserc` e `FIREBASE.md`: isolamento inicial, alvo Firebase e instruções de ativação.

A consulta global por `collectionGroup('appointments')` no painel da plataforma é permitida apenas para contas presentes em `platformAdmins/{uid}` com `active: true`.
