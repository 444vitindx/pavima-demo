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

## Fase 2 — Backend de login/registro (início 2026-12-03)
- Yasu escolheu começar a Fase 2 pelo **login/registro** (opção 1).
- Stack confirmada: **Cloudflare Worker + D1** (grátis, sem cartão).
- Arquitetura: API faz o trabalho; app só chama a API; arquivos vão direto ao
  Google (não passam pela API).
- Implementado em `server/`: registro, verificação por código (email OTP),
  login (email/usuário + senha), sessão por token, logout, "esqueci a senha".
  Segurança: PBKDF2-SHA256 (100k) — escolhido porque bcrypt estoura o limite
  de 10ms de CPU do Workers Free; token salvo em hash; OTP 15min + 5 tentativas;
  rate-limit; mensagens genéricas no login/reset.
- Email grátis: Resend (100/dia) ou Brevo (300/dia); em dev o código sai no log.
- Testes: `cd server && node test/run.mjs` → 31 ok (fluxo completo, sem
  Cloudflare, usando node:sqlite como D1).
- Deploy: `server/README.md` + workflow manual `.github/workflows/deploy-api.yml`.
- Pendente: conta Cloudflare + escolher provedor de email + publicar o Worker;
  depois conectar o app (substituir o PIN da demo pelo login real).

## Pool de provedores de email (2026-12-03)
- Yasu: usar VÁRIOS provedores grátis e, quando o limite de um acaba, cair para
  o próximo — mesma ideia do pool de contas do Drive. Escolhida essa abordagem
  em vez de Gmail próprio (Gmail pessoal = 500/dia, arrisca suspensão; Workers
  não abre SMTP).
- Implementado: `server/src/email_pool.js` (rotação por ordem, contador por
  provedor/dia em D1 `email_usage`, cooldown até meia-noite UTC em 429/quota,
  nunca "finge que enviou" — se todos falham, devolve erro e o handler avisa).
- Adaptadores: brevo (300/dia), mailjet (200/dia), sendgrid (100/dia) e dev.
  Soma dá ~600/dia grátis com 3 contas. Config `EMAIL_PROVIDERS` + secrets.
- Testes: 37 ok (inclui rotação, limite, quota e cooldown).
