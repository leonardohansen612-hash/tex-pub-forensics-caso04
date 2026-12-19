# Motor de investigação — edição de laboratório 0.2
O repositório público contém apenas código e um caso demonstrativo fictício.
Não incluir conteúdo real, códigos, evidências, gabarito, chaves ou estado em commits.

## Executar localmente
Node.js 20 ou superior. Use `CASE_CONFIG` apontando para arquivo JSON privado fora da
pasta pública. Defina `ADMIN_KEY` (12+ caracteres) e `JOIN_KEY` (8+ caracteres), distintos.
`STATE_FILE` indica o arquivo de estado privado. `BRAND_FILE` é opcional (logo oficial
original). `HOST` é 127.0.0.1 por padrão; usar 0.0.0.0 apenas em LAN controlada.
`COOKIE_SECURE=1` exige HTTPS. Execute `node server.mjs` e abra
http://127.0.0.1:8787 e http://127.0.0.1:8787/central.
Sem config definida, usa dados sintéticos do demo.

## Testes
```bash
node --test progress.test.mjs server.test.mjs
```
- Progresso isolado por equipe, códigos textuais e fila sem duplicatas.
- Serviço HTTP: papéis, retomada em outro aparelho, histórico, impressão,
  acusação, nota manual, desligamento de sessão.
- Teste visual da demonstração executado em ambiente de QA temporário, incluindo
  desbloqueio, solicitação, central, retomada e acusação.

## Limitações de implantação
Servidor Node de instância única com estado em arquivo local. Não usar como uma
função serverless Vercel sem adaptador persistente e revisão da autenticação.
Faltam integração com o Firebase/host legado, ensaio da impressão real e teste
em rede do pub. Não expor diretamente na internet; produção requer HTTPS,
segredos de servidor, armazenamento persistente e autorização específica.
Nenhum arquivo do Caso 07 foi alterado. A estrutura nova é independente.

## v0.3 — desbloqueios separados
Configuração privada pode definir `device` e `lab` com fase, código textual
de quatro caracteres e documento impresso obrigatório. O servidor não envia
o código, conteúdo bloqueado ou registros de capítulos futuros. O GrayKey é
uma simulação original de jogo: aplicativos agrupados por categoria, sem acesso
a dispositivos reais. O laudo tem protocolo de consulta independente.
Os dados demonstrativos públicos não correspondem ao caso real.
Teste adicional: `node --test gates.test.mjs` (fixture sintético).
