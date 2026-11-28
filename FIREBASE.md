# Firebase do CorteCerto

O projeto `corte-certo-d9b2e` usa Firebase Auth e Firestore. As funções são executadas no Netlify com a variável secreta `CORTE_CERTO_FIREBASE_SERVICE_ACCOUNT`. O projeto não depende de Cloud Functions nem de Blaze. As credenciais ficam no ambiente do servidor.

## Acesso e dados

- O painel oferece login pelo Google e por e-mail e senha. O UID autenticado precisa ter um documento `platformAdmins/{uid}` com `active: true`.
- As fichas em `briefings` só podem ser consultadas no Firestore por administradores ativos. A criação e as atualizações passam pelas funções da Netlify.
- O link privado mostra a etapa, a data de atualização e os campos enviados no cadastro. Quem tiver o link pode ver esses dados. O endereço publicado aparece na etapa **Site pronto**.
- Um administrador ativo pode excluir uma solicitação pelo painel. A exclusão apaga a ficha e invalida o link de acompanhamento.
- O projeto de cada barbearia tem sua própria infraestrutura.

## Validação local

Suba os emuladores com `firebase emulators:start --project demo-cortecerto --only firestore,auth`. Mantenha os dois hosts de emulador definidos ao executar os handlers localmente. Use apenas dados fictícios e teste cadastro, leitura administrativa, mudança de etapa, botão do site e envio manual pelo WhatsApp.

As regras desta limpeza ainda estão locais. Quando houver autorização para publicar, use `firebase deploy --only firestore:rules --project corte-certo-d9b2e`. Dados e índices existentes no projeto em produção são gerenciados separadamente.
