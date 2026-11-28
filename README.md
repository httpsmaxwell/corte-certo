# CorteCerto

O dono da barbearia envia os dados pelo formulário. Maxwell abre a ficha no painel geral, copia os dados para o prompt e monta o site em um repositório, Firebase e Netlify próprios daquela barbearia.

| Endereço | Uso |
| --- | --- |
| `/` | Formulário público |
| `/acompanhar.html#código` | Acompanhamento privado, sem login |
| `/admin-cortecerto.html` | Painel geral com acesso pelo Firebase |

O painel permite atualizar a etapa, salvar o endereço publicado e abrir o WhatsApp com a mensagem preenchida. O site aparece para o dono quando o cadastro está em **Site pronto**. O WhatsApp depende de envio manual. O teste é de 30 dias. O preço ainda está a definir.

## Desenvolvimento

Use Node.js 22 e `npm ci`. O comando `node netlify/build.mjs` gera os arquivos estáticos em `public/`. As funções da Netlify recebem cadastros e consultam ou atualizam o acompanhamento. Veja [Firebase](FIREBASE.md) para configuração e permissões.
