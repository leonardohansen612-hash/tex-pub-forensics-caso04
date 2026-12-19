# Novo especial — motor experimental sem conteúdo narrativo

Escopo: protótipo isolado de progressão por equipe, códigos textuais, fila de documentos,
entrega manual e acusação. Não altera o jogo anterior. Os testes usam dados sintéticos
sem correspondência com o caso real.

## Teste local
```bash
node --test progress.test.mjs
```

## Próximas etapas
- Adaptador autenticado no servidor, com persistência por sessão e validação de papéis.
- Carregar conteúdo confidencial exclusivamente no servidor; não colocar códigos, provas
  restritas ou gabarito em assets públicos, bundles, logs, commits ou PRs.
- Interface de investigação/forense, painel de impressão e integração com ambiente isolado.
- Teste ponta a ponta com dois dispositivos, impressora real, falha de rede e regressão.
- Publicação somente mediante aprovação específica.

O módulo inicial de progressão usa memória local; o servidor de laboratório abaixo
implementa uma interface e persistência independentes. Não é adequado para evento.

## Interface e servidor experimental
Execute em ambiente local Node.js 20+, com chaves de teste distintas e variáveis
`CASE_CONFIG` (JSON privado, fora da pasta pública) e `STATE_FILE` (arquivo local privado).
Sem configuração de conteúdo, usa o demonstrativo. Defina `ADMIN_KEY` e `JOIN_KEY`
antes de executar `node server.mjs`. Acesse http://127.0.0.1:8787 e /central.
O servidor só entrega documentos da fase atual; documentos impressos são liberados
após confirmação da organização. Estado persistido localmente, autenticação básica
com cookies de sessão, sem dependências externas.

```bash
node --test progress.test.mjs server.test.mjs
```

Limitações: versão de laboratório, sem HTTPS, limitação de tentativas, armazenamento
compartilhado entre instâncias, recuperação de sessão em outro navegador, integração
com o Firebase/host anterior, arte oficial, verificação visual ou impressora real.
Não hospedar publicamente este servidor nesta configuração. Não há publicação em main.
