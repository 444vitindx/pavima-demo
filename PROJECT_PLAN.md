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
- [ ] **Fase 2 — Google real:** projeto Google Cloud + OAuth, 1 conta de teste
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

Fase 1 — montando a demo visual Glass em `index.html`.
