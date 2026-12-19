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

A implementação atual usa memória local e não possui autenticação, UI, armazenamento
persistente, conexão com impressão/fila real nem implantação. Não é adequada para evento.
