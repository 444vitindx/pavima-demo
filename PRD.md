# PRD — Pavima

## 1. Visão

Um app pessoal (web/PWA) que transforma várias contas Google Drive grátis num
único "cofre" grande. O usuário joga qualquer arquivo e o Pavima escolhe a
conta com espaço, mantendo cada conta abaixo de 14 GB. Um painel mostra o
espaço total e a biblioteca junta tudo num só lugar.

## 2. Problema

O Drive dá ~15 GB por conta. Reunir várias contas multiplica o espaço, mas
espalhar arquivos à mão e controlar o limite de cada conta é chato e fácil de
errar — e passar do limite pode travar a conta. O Pavima automatiza isso.

## 3. Usuário

Dono do app (Yasu), uso pessoal. Hoje tem 2–10 contas; o plano é chegar a ~100
(a capacidade cresce automaticamente: contas × 14 GB).

## 4. Histórias de usuário

- Quero **conectar** minhas contas Google para o app poder enviar arquivos.
- Quero **enviar** qualquer arquivo e o app escolher sozinho a conta certa.
- Quero **ver** quanto espaço tenho no total e por conta, com alerta perto do limite.
- Quero **achar, baixar e apagar** arquivos numa biblioteca única.
- Quero que o app **nunca** deixe uma conta passar de 14 GB.

## 5. Funcionalidades (v1)

1. Conectar/remover contas via OAuth Google.
2. Upload por seleção ou arrastar-e-soltar, com barra de progresso e retomada.
3. Roteamento automático para a conta com mais espaço livre (respeitando 14 GB).
4. Biblioteca unificada: busca, download e apagar.
5. Painel: capacidade total, usado, livre e barras por conta.
6. Mapa persistente arquivo → conta, com exportação de backup (JSON).
7. PIN de acesso ao app.
8. Tema Glass claro/escuro.

## 6. Requisitos não-funcionais

- **Custo:** R$ 0, nenhum serviço pede cartão.
- **Mobile-first** e instalável (PWA).
- **Segurança:** refresh tokens criptografados no servidor; o navegador só
  recebe access tokens curtos (~1h).
- **Escala do upload:** arquivo não passa pelo servidor; vai direto do
  navegador para o Google (upload resumível), então aguenta vídeo grande em
  hospedagem grátis.

## 7. Fluxos

- **Conectar conta:** botão → login Google → volta → conta aparece na lista.
- **Enviar:** escolhe arquivo → app reserva a conta com espaço → inicia upload
  resumível no Drive → conclui → registra no mapa → atualiza barras.
- **Baixar:** seleciona arquivo → app identifica a conta → gera token curto →
  baixa direto do Google.
- **Apagar:** remove do Drive da conta certa → ajusta o espaço → remove do mapa.

## 8. Casos de borda

- Conta chega a 14 GB → não recebe mais; escolhe outra.
- Todas cheias → avisa "sem espaço, conecte mais uma conta".
- Upload cai → retoma de onde parou (resumível, sessão dura até 1 semana).
- Token expirado/revogado → marca a conta como "reconectar".
- Arquivo apagado fora do app → reconciliação marca como ausente.

## 9. Fora de escopo (agora)

Compartilhar com terceiros, pastas complexas, múltiplos usuários, app nativo
(APK) — ficam para fases futuras.

## 10. Métricas de sucesso

- Conectar 1 conta real e enviar/baixar 1 arquivo com sucesso.
- Painel mostrando números corretos.
- Nenhuma conta passando de 14 GB.

## 11. Técnico (resumo)

- **Frontend:** estático (HTML/CSS/JS) em Glass; GitHub Pages.
- **Backend:** Cloudflare Worker + D1 (free, sem cartão) — OAuth, cofre de
  tokens, mapa e contabilidade de espaço.
- **Google:** OAuth Web client, escopo `drive.file` (não-sensível → sem
  verificação paga), consent screen em produção.
- **Upload:** resumível iniciado pelo navegador (mesma origem → sem erro de CORS).
- **Estado atual:** demo com dados simulados (Fase 1).
