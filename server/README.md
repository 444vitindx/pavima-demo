# Pavima API — login e registro

Backend do Pavima: **Cloudflare Worker + D1** (SQLite), 100% plano grátis, sem
cartão. Faz login/registro próprio do app (separado do OAuth do Google, que vai
conectar as contas de armazenamento).

## O que já funciona

| Rota | Método | Para quê |
|------|--------|----------|
| `/api/health` | GET | teste de vida |
| `/api/auth/register` | POST | cria conta + envia código por email |
| `/api/auth/verify` | POST | confirma o código → devolve token |
| `/api/auth/resend` | POST | reenvia o código (com cooldown) |
| `/api/auth/login` | POST | email **ou** usuário + senha → token |
| `/api/auth/me` | GET | dados do usuário logado (Bearer) |
| `/api/auth/logout` | POST | encerra a sessão (Bearer) |
| `/api/auth/forgot` | POST | envia código de recuperação |
| `/api/auth/reset` | POST | troca a senha com o código |

Regras de segurança já implementadas: senha com **PBKDF2-SHA256** (nunca em
texto puro), token de sessão **salvo em hash**, código OTP de 6 dígitos com
**expiração de 15 min**, **limite de 5 tentativas**, **rate-limit** de
login/registro/reenvio, mensagens genéricas no login (não revela se o email
existe) e invalidação de todas as sessões ao trocar a senha.

## Testar agora (sem Cloudflare, sem instalar nada)

```bash
cd server
node test/run.mjs
```

Roda a API inteira em Node usando `node:sqlite` como se fosse o D1. Prova o
fluxo completo (registro → código → verificação → login → sessão → recuperação
→ rate limit). Deve terminar com `39 ok, 0 falhas`.

## Publicar (precisa de conta Cloudflare grátis)

Você só faz isso **uma vez**. Não precisa rodar nada no celular — dá pra fazer
por GitHub Actions (ver `deploy-api.yml`) ou no PC.

1. Crie a conta grátis em <https://dash.cloudflare.com/sign-up> (não pede cartão).
2. Instale o CLI e faça login (no PC):
   ```bash
   npm install
   npx wrangler login
   ```
3. Crie o banco D1 e copie o `database_id` para o `wrangler.toml`:
   ```bash
   npx wrangler d1 create pavima
   ```
4. Crie as tabelas no banco remoto:
   ```bash
   npx wrangler d1 execute pavima --remote --file=./schema.sql
   ```
5. Configure o **pool de provedores de email** (grátis, sem cartão). O ideal é
   cadastrar 2 ou 3 — quando o limite diário de um acaba, o próximo assume
   sozinho. Cada um exige verificar o **email remetente** (`EMAIL_FROM`).
   - **Brevo** (<https://brevo.com> — 300/dia): `npx wrangler secret put BREVO_API_KEY`
   - **Mailjet** (<https://mailjet.com> — 200/dia): `npx wrangler secret put MAILJET_API_KEY`
     e `npx wrangler secret put MAILJET_SECRET_KEY`
   - **SendGrid** (<https://sendgrid.com> — 100/dia): `npx wrangler secret put SENDGRID_API_KEY`
   - Em `wrangler.toml`, ajuste `EMAIL_FROM` (remetente verificado) e
     `EMAIL_PROVIDERS="brevo,mailjet,sendgrid"` na ordem que preferir.
   - Em resumo: cadastra os gratuitos, verifica o mesmo email remetente em cada
     um e o pool junta os limites (300+200+100 = **600 emails/dia**).
6. (Opcional, recomendado) um "pepper" extra para o hash:
   `npx wrangler secret put PEPPER`
7. Publique:
   ```bash
   npx wrangler deploy
   ```
   Vai sair uma URL tipo `https://pavima-api.SEU-SUBDOMINIO.workers.dev`.
8. Em `wrangler.toml`, coloque a origem do app em `ALLOWED_ORIGINS` (ex.:
   `https://444vitindx.github.io`) e rode `npx wrangler deploy` de novo.

### Deploy automático pelo GitHub (sem PC)

O workflow `.github/workflows/deploy-api.yml` publica o Worker sozinho **e já
configura os secrets de email** (puxa dos GitHub Secrets). Para ativar,
cadastre em **Settings → Secrets and variables → Actions**:
- `CLOUDFLARE_API_TOKEN` (token com permissão *Edit Workers* + *D1*)
- `CLOUDFLARE_ACCOUNT_ID`
- `EMAIL_FROM` — remetente verificado, ex.: `Pavima <voce@gmail.com>`
- `EMAIL_PROVIDERS` — ex.: `brevo,mailjet,sendgrid` (só os que você configurou)
- `BREVO_API_KEY`, `MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, `SENDGRID_API_KEY`
- `PEPPER` (opcional)

O workflow roda os testes, cria/atualiza esses secrets no Worker e publica tudo
de uma vez. Se faltar a chave de um provedor, ele é simplesmente pulado (os
outros assumem). Deixe `EMAIL_PROVIDERS` só com os provedores que você ativou.

Depois é só rodar o workflow manualmente (aba **Actions → Deploy Pavima API →
Run workflow**). Ele não roda sozinho, para não falhar antes da conta existir.

### Publicar pelo celular (Termux) sem `wrangler`

`wrangler` **não roda no Termux/Android** (o `workerd` responde
`Unsupported platform: android arm64 LE`). Alternativa já pronta:
`server/scripts/cfdeploy.mjs` publica tudo pela **REST API** da Cloudflare.

```bash
# 1x) conta + banco já criados; token em ~/.config/zyvo/.cf-token
node scripts/cfdeploy.mjs schema    # aplica schema.sql no D1 remoto
node scripts/cfdeploy.mjs deploy    # envia src/*.js + bindings + secrets
```

O script lê as chaves de `~/.config/zyvo/.mailjet` (e `.mailjet-alt` para a
segunda conta Mailjet) e gera/persiste o `PEPPER` em `~/.config/zyvo/.pepper`.
Ele registra os secrets (`MAILJET_*`, `PEPPER`) e as vars (`EMAIL_FROM`,
`EMAIL_PROVIDERS`, `ALLOWED_ORIGINS`) no Worker de uma vez.

> **Contas Mailjet:** dá para ligar **duas** contas grátis (200/dia cada) em
> paralelo — `EMAIL_PROVIDERS="mailjet,mailjet2"` e as chaves da segunda em
> `MAILJET2_API_KEY` / `MAILJET2_SECRET_KEY` / `MAILJET2_FROM`.

## Limite grátis e CPU

- Workers Free: **100.000 requisições/dia**, **10 ms de CPU** por requisição.
- O hash de senha (PBKDF2) é a parte mais pesada. Para um app pessoal (poucos
  logins/dia) fica bem dentro do limite. Se algum dia aparecer o erro
  **1102 "Worker exceeded resource limits"** ao fazer login, duas saídas:
  baixar as iterações em `src/crypto.js` (`PBKDF2_ITER`) ou usar o plano pago.
- D1 Free: 5 GB de armazenamento e 5 milhões de leituras/dia — sobra muito.

## Segredos — nunca no código

`RESEND_API_KEY`, `BREVO_API_KEY` e `PEPPER` vão por `wrangler secret put`
(ficam cifrados na Cloudflare) ou pelos Secrets do GitHub. Nunca no `wrangler.toml`
nem em arquivo do repositório.
