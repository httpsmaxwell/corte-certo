# Firebase do CorteCerto

Projeto Firebase independente: `corte-certo-d9b2e`. A configuração do app Web está em `js/firebase.js`; ela não contém chave de conta de serviço.

## Estrutura de dados

- `barbershops/{shopId}`: metadados privados do tenant, dono, slug e estado de publicação.
- `barbershops/{shopId}/members/{uid}`: associação e papel do dono/equipe dentro daquela barbearia.
- `barbershops/{shopId}/appointments/{appointmentId}`: solicitações privadas, visíveis ao cliente que pediu, à equipe daquele tenant e à administração da plataforma.
- `publicSites/{slug}`: vitrine pública separada, com nome, endereço, serviços, profissionais e estado de publicação.
- `platformAdmins/{uid}`: lista de administradores do CorteCerto. O app web não pode criar nem alterar estes documentos.

## Publicar as regras

No terminal, na pasta do projeto, autentique o Firebase CLI e publique apenas as regras:

```powershell
firebase login
firebase deploy --only firestore:rules --project corte-certo-d9b2e
```

O arquivo `firebase.json` aponta para `firestore.rules` e `.firebaserc` seleciona o projeto CorteCerto. Confira o projeto selecionado antes de publicar.

## Dar acesso ao painel da plataforma

1. Se ainda não tem conta, crie uma em `cliente-login.html`; depois, use a mesma conta em `admin-cortecerto.html`.
2. Se a conta ainda não tiver permissão, a página mostra o UID dela.
3. No Console do Firebase, abra Firestore e crie a coleção `platformAdmins`.
4. Crie um documento cujo ID seja exatamente o UID exibido, com o campo booleano `active` definido como `true`.
5. Volte ao painel e entre novamente. A aplicação web não consegue conceder a si própria esse acesso.

## Estado e limites da primeira versão

- O cadastro cria a barbearia, a associação do dono e a vitrine como rascunho numa escrita atômica. O dono publica o site a partir da prévia.
- A V1 associa o dono à barbearia. A escolha de profissional é um recurso adicional desligado por padrão em `config.recursos.escolherBarbeiro`.
- A página de cliente permite enviar pedido sem criar conta. O pedido começa como `pending`; o dono aprova ou recusa no painel.
- A disponibilidade considera duração do serviço, expediente, exceções e capacidade simultânea. Pedido pendente mantém a vaga por até 15 minutos, ainda sem ser uma reserva confirmada.
- O painel da plataforma tem acesso entre tenants e a dados pessoais de pedidos; mantenha o UID de administrador restrito e remova o documento `platformAdmins/{uid}` para revogar o acesso.
- O painel da barbearia usa consultas separadas para pendentes e histórico. O histórico carrega 20 resultados por página.
- Ainda não há convites de equipe, registro de auditoria do painel global, App Check ou limitação de abuso.
- Em 27/11/2026, a versão ativa das regras no banco padrão de `corte-certo-d9b2e` coincidiu byte a byte com `firestore.rules` na leitura pela API de regras do Firebase. Confira novamente se houver alterações no arquivo ou no ambiente.

## Nova agenda com aprovação manual

A API roda como Netlify Function em Node.js 22. O Firebase continua responsável pela autenticação e pelo Firestore no plano Spark. No painel da barbearia, configure o catálogo em Serviços e o expediente em Agenda, na seção Horários. Cada serviço precisa de duração. Com a equipe habilitada, configure o expediente e os serviços de cada profissional. Períodos separados indicam pausas e exceções substituem o expediente da data. O calendário usa o horário de Manaus e tem alcance de até 90 dias a partir de hoje.

Pedidos do fluxo atual retêm a vaga por até 15 minutos ou até o horário solicitado, o que chegar primeiro. Na aprovação, a função autentica o dono, revalida a vaga e grava a confirmação em uma transação. A recusa e o cancelamento liberam a vaga conforme o estado do pedido. Pedidos incompatíveis com a versão atual precisam ser refeitos para aprovação.

Antes de publicar, confirme o plano gratuito do site no Netlify e configure `CORTE_CERTO_FIREBASE_SERVICE_ACCOUNT` como variável secreta de produção no Netlify. O valor é o JSON da conta de serviço dedicada ao projeto `corte-certo-d9b2e`, com acesso aos dados do Firestore (papel Cloud Datastore User). Guarde a chave somente na configuração do Netlify. A função verifica os tokens de ID do Firebase e autoriza as ações do dono no servidor.

Instale as dependências com `npm ci`. Rode `firebase emulators:exec --project demo-cortecerto --only firestore,auth "node functions/booking.integration.mjs"` para validar a agenda com duas barbearias. O teste chama o handler da Netlify Function e usa Auth e Firestore emulados. Use `node netlify/build.mjs` para gerar o diretório público.

Coordene a publicação de índices, regras e frontend. As novas regras encerram a escrita pelo fluxo legado e a página nova precisa da função configurada. A área do cliente e a do administrador global usam índices de grupo de coleções incluídos em `firestore.indexes.json`. Após a publicação, configure a agenda de cada barbearia que for receber pedidos.
## Agenda única e pedidos sem conta

- A opção por barbearia é `publicSites/{slug}.config.recursos.escolherBarbeiro`. Sem esse booleano ou com `false`, a agenda é única. Para reativar a equipe, defina `true` no documento pelo Console do Firebase e revise os horários por profissional antes de anunciar o link.
- A agenda única salva em `barbershops/{shopId}/bookingSettings/agenda-unica`. A agenda de equipe permanece em `bookingSettings/agenda`. Enquanto não houver agenda única salva, usa-se a agenda do profissional `solo` ou a do primeiro profissional existente. Reservas dos profissionais anteriores continuam bloqueando a agenda única.
- A função Netlify recebe nome, WhatsApp e uma chave aleatória de reenvio para visitantes. A criação anônima acontece na função, sem permitir gravação direta no Firestore. A aprovação e as alterações continuam exigindo a autenticação do dono. Os avisos pelo WhatsApp são manuais.

## Teste comercial

O CorteCerto oferece 30 dias grátis, sem cartão. O preço posterior está a definir e não existe cobrança automática implementada.
