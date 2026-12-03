# PROJECT_PLAN — Pavima

> App pessoal para enviar fotos, vídeos e qualquer arquivo para um "pool" de
> contas Google Drive, mantendo cada conta abaixo de **14 GB**. 100% grátis,
> sem cartão de crédito de nenhum tipo.
>
> **PRD completo:** `PRD.md` (nesta mesma pasta).

## Decisões travadas (2026-12-02)

- Nome: **Pavima**
- Ritmo: ADVANCE (polido, testado de verdade)
- Visual: **Glass** — 2 variações: claro e escuro (toggle no app)
- Ordem: demo visual primeiro, Google real depois
- Hospedagem: GitHub Pages (site) + Cloudflare Workers + D1 (free, sem cartão)
- Escopo Google: `openid email` + `https://www.googleapis.com/auth/drive.file`
- OAuth consent screen **publicado em produção** (senão token morre em 7 dias)
- Upload resumível **iniciado pelo navegador** (evita bloqueio CORS do Google)
- Teto rígido: 14 GB por conta; capacidade total = contas × 14 GB

## Fases

- [ ] **Fase 0 — Planejar:** PRD + decisões (esta etapa)
- [ ] **Fase 1 — Demo visual Glass** (dados fictícios) → link ao vivo
  - [ ] Login por PIN
  - [ ] Painel: capacidade total, usado, livre, barra por conta
  - [ ] Contas: lista, barras, conectar (esboço visual)
  - [ ] Enviar: dropzone + progresso simulado
  - [ ] Arquivos: busca, baixar/apagar (simulados)
  - [ ] Toggle Glass claro/escuro
  - [ ] Responsivo + PWA-ready
- [ ] **Fase 2 — Google real:** projeto Google Cloud + OAuth, 1 conta de teste.
      Permissões reais + backup em segundo plano (WorkManager/serviço em
      primeiro plano) só são possíveis em **app Android nativo** — decisão
      de caminho pendente com o Yasu.
- [ ] **Fase 3 — Upload/download real multi-conta** com teto 14 GB
- [ ] **Fase 4 — Painel completo, biblioteca, backup do mapa (JSON)**
- [ ] **Fase 5 — Deploy grátis sem cartão + PWA "adicionar à tela inicial"**
- [ ] **Fase 6 (futuro) — APK, pastas, links compartilháveis**

## Regras do projeto

- Nunca disparar build/deploy sem o Yasu dizer "Fazer build agora?".
- Nenhum serviço pago, nenhum cartão em nenhuma etapa.
- Tokens das contas só no servidor (criptografados); no navegador só access
  token de ~1h.
- Toda decisão nova entra neste arquivo.

## NOW

Demo visual com aba Backup + tela de permissões prontas (local). Falta
publicar a demo e o Yasu decidir o caminho da Fase 2 (app Android nativo,
PWA ou web agora + app depois).

## Arquivos maiores que uma conta (2026-12-02)
- Um arquivo de 17 GB não cabe em uma conta de 14 GB → o app divide em partes
  reais (ex.: 14 GB + 3 GB) e guarda um manifesto que as une; a biblioteca
  mostra um item só e o download baixa/junta as partes com verificação.
- Nada de "arquivo único no Drive": o Google não junta arquivos entre contas.
- Tamanho das partes: decidir entre 14 GB (menos partes) e 4–8 GB (mais
  resiliência). Pendente.

### Decisão 2026-12-02: divisão em partes de até 14 GB (opção 1)
- Yasu aprovou as ideias 1–10 (divisão, manifesto, margem, download que junta,
  hash/MD5, UI, paralelo, limite diário, honestidade sobre streaming, nada de
  rename falso). Tamanho escolhido: 14 GB por parte (modo seguro 4–8 GB fica
  para configuração futura).
- Demo implementada: simulador de 17 GB, badge "N partes", detalhes das partes,
  "Baixar e juntar" animado, bloqueio de remoção de conta com partes.
- Backlog futuro aprovado: manifesto espelhado, auto-reparo, dedupe por hash,
  verificação semanal, export/import, modo econômico/seguro, fila por conta,
  retomada por parte, mapa do cofre, arquivamento, alerta de conta cheia,
  criptografia, link próprio, streaming virtual, pasta padrão, "só completo",
  download em segundo plano, saúde do cofre, migração de conta.

## Features 17–36 na demo (2026-12-03)
- Yasu aprovou: 17,18,19,20,22,23,24,26,27,28,29,30,31,32,33,34,35,36.
- Implementado (demo local): aba Saúde (score, integridade+manifesto assinado,
  quarentena, duplicatas, limpeza, auditoria); álbuns/favoritos/tags/memórias;
  freio de emergência, multipart paralelo, aviso "já existe", compressão;
  ajustes de cache/buffer/outras nuvens/importar Photos/transferir PC/widget.
- Regra mantida: 100% grátis, sem cartão. Vários itens são simulação de UI
  (manifesto, médias, pareamento PC); a lógica real entra na Fase 2.
- Validação: node --check + jsdom 33 asserts.
