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
- A V1 associa apenas o dono à barbearia; convites e papéis individuais para barbeiros/equipe ainda não existem.
- A página de cliente permite enviar solicitação de horário depois do login. O pedido começa como `pending`; a barbearia pode marcar `contacted` ou `declined`.
- Não existe disponibilidade real nem confirmação/reserva automática de horário. Não anuncie esses pedidos como reservas confirmadas.
- O painel da plataforma tem acesso entre tenants e a dados pessoais de pedidos; mantenha o UID de administrador restrito e remova o documento `platformAdmins/{uid}` para revogar o acesso.
- Para reduzir leituras no começo, os painéis mostram os 50 pedidos mais recentes na plataforma e até 100 na barbearia. Paginação/histórico completo ainda não estão implementados.
- Ainda não há convites de equipe, registro de auditoria do painel global, App Check ou limitação de abuso.
- As regras deste arquivo ainda precisam ser publicadas e exercitadas no projeto. Não use dados reais até concluir essa etapa e validar os fluxos.
## Nova agenda com aprovação manual

A API roda como Netlify Function em Node.js 22. O Firebase continua responsável pela autenticação e pelo Firestore no plano Spark. A agenda deve ser configurada no painel da barbearia. Cada serviço precisa de duração e cada profissional precisa de expediente e dos serviços que atende. Os intervalos separados indicam pausas e as exceções substituem a jornada da data. A versão inicial usa horário de Manaus e mostra até 90 dias.

Solicitações pendentes não retêm a vaga. Na aprovação, a função autentica o dono, verifica a agenda e grava a confirmação e o intervalo ocupado em uma transação. Cancelar uma reserva aprovada libera o intervalo. Pedidos antigos podem ser recusados, mas precisam ser refeitos para aprovação pelo novo fluxo.

Antes de publicar, confirme o plano gratuito do site no Netlify e configure `CORTE_CERTO_FIREBASE_SERVICE_ACCOUNT` como variável secreta de produção no Netlify. O valor é o JSON da conta de serviço dedicada ao projeto `corte-certo-d9b2e`, com acesso aos dados do Firestore (papel Cloud Datastore User). Guarde a chave somente na configuração do Netlify. A função verifica os tokens de ID do Firebase e autoriza as ações do dono no servidor.

Instale as dependências com `npm ci`. Rode `firebase emulators:exec --project demo-cortecerto --only firestore,auth "node functions/booking.integration.mjs"` para validar a agenda com duas barbearias. O teste chama o handler da Netlify Function e usa Auth e Firestore emulados. Use `node netlify/build.mjs` para gerar o diretório público.

Coordene a publicação de índices, regras e frontend. As novas regras encerram a escrita pelo fluxo legado e a página nova precisa da função configurada. A área do cliente e a do administrador global usam índices de grupo de coleções incluídos em `firestore.indexes.json`. Após a publicação, configure a agenda de cada barbearia que for receber pedidos.
## Agenda única e pedidos sem conta

- A opção por barbearia é `publicSites/{slug}.config.recursos.escolherBarbeiro`. Sem esse booleano ou com `false`, a agenda é única. Para reativar a equipe, defina `true` no documento pelo Console do Firebase e revise os horários por profissional antes de anunciar o link.
- A agenda única salva em `barbershops/{shopId}/bookingSettings/agenda-unica`. A agenda de equipe permanece em `bookingSettings/agenda`. Enquanto não houver agenda única salva, usa-se a agenda do profissional `solo` ou a do primeiro profissional existente. Reservas dos profissionais anteriores continuam bloqueando a agenda única.
- A função Netlify recebe nome, WhatsApp e uma chave aleatória de reenvio para visitantes. A criação anônima acontece na função, sem permitir gravação direta no Firestore. A aprovação e as alterações continuam exigindo a autenticação do dono. Os avisos pelo WhatsApp são manuais.
