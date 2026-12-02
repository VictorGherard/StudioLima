# Guia de Publicação — Netlify (frontend) + Backend separado

O projeto tem duas partes:

- **Frontend** (React/Vite) → hospedado na **Netlify** (somente arquivos estáticos).
- **Backend** (Express + SQLite via `node:sqlite`) → precisa rodar em um servidor Node com **disco persistente** (Render, Railway, Fly.io ou VPS).

> A Netlify **não executa** o backend. Por isso o erro 404 em `/api/*`. A solução é subir o backend em outro lugar e apontar o frontend para ele.

---

## Visão geral do fluxo

```
Navegador → Netlify (frontend estático) → chama API → Backend (Render/Railway/VPS) → SQLite em disco persistente
```

---

## Parte 1 — Publicar o Backend (Render, recomendado)

1. Crie uma conta em https://render.com e conecte seu repositório Git.
2. Clique em **New → Web Service** e selecione o repositório.
3. Configure:
   - **Runtime**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: Free (ou pago, se precisar de disco persistente — ver abaixo)
4. **Disco persistente** (essencial para o SQLite não sumir a cada deploy):
   - Em **Disks**, adicione um disco (ex.: 1 GB) montado em `/opt/render/project/data`.
   - Defina a variável `DB_PATH=/opt/render/project/data/fisio.db`.
5. **Variáveis de ambiente** (Environment → Environment Variables):
   ```
   NODE_ENV=production
   CORS_ORIGIN=https://SEU-SITE.netlify.app
   DB_PATH=/opt/render/project/data/fisio.db
   APP_DATA_KEY=(opcional; se vazio, o servidor gera data/.lgpd-key no disco persistente)
   PORT=3001
   ```
   > `CORS_ORIGIN` deve ser exatamente a URL do seu site na Netlify (sem barra no fim).
6. Faça o deploy. Ao final, o Render fornece uma URL, ex.: `https://fisio-api.onrender.com`.
7. Teste: abra `https://fisio-api.onrender.com/api/health` — deve retornar `{"ok":true,...}`.

> Alternativas ao Render: Railway, Fly.io, ou uma VPS (DigitalOcean/Hetzner) com `npm start` e um volume/disk persistente para `data/`.

---

## Parte 2 — Publicar o Frontend na Netlify

1. Crie uma conta em https://netlify.com e conecte o mesmo repositório.
2. **Site settings → Build & deploy**:
   - **Build command**: `npm run build`
   - **Publish directory**: `dist`
3. **Environment variables** (Site settings → Environment variables):
   ```
   VITE_API_URL=https://fisio-api.onrender.com
   ```
   > Use a URL do backend da Parte 1, sem barra no fim.
4. O arquivo `netlify.toml` já define o build, a pasta `dist` e o redirect de SPA (`/* → /index.html`), necessário para rotas como `/cadastro` e `/clientes-pendentes`.
5. Faça o deploy. A Netlify fornecerá a URL do site (ex.: `https://fisio.netlify.app`).

---

## Parte 3 — Ajustar o CORS

- No backend, `CORS_ORIGIN` deve ser **exatamente** a origem do frontend (ex.: `https://fisio.netlify.app`).
- Se usar domínio próprio, use `https://seudominio.com.br`.
- Após alterar, faça **redeploy** do backend.

---

## Parte 4 — Domínio e HTTPS

- Backend: o Render já entrega HTTPS. Se usar VPS, configure Nginx + Let's Encrypt.
- Frontend: a Netlify já entrega HTTPS. Em domínio próprio, adicione em **Domain settings**.
- Cookies de sessão em produção usam `SameSite=None; Secure`, exigindo HTTPS no backend (já atendido).

---

## Checklist de variáveis

**Backend**
- `NODE_ENV=production`
- `CORS_ORIGIN=https://SEU-SITE.netlify.app`
- `DB_PATH=/caminho/persistente/fisio.db`
- `APP_DATA_KEY=` (opcional)
- `PORT=3001`

**Frontend (Netlify)**
- `VITE_API_URL=https://seu-backend.onrender.com`

---

## Problemas comuns

- **404 em `/api/*`**: o `VITE_API_URL` não está setado ou aponta para a Netlify. Ajuste e faça redeploy do frontend.
- **Login não persiste / desloga**: cookies cross-site exigem `CORS_ORIGIN` correto + backend em HTTPS. Confira as duas coisas.
- **CORS bloqueado**: `CORS_ORIGIN` diferente da URL real do site (com/sem `www`, barra final, etc.).
- **Dados somem a cada deploy**: falta disco persistente no backend; `DB_PATH` deve apontar para o disco montado.
- **`.lgpd-key` muda e dados não abrem**: mantenha o disco persistente (a chave fica em `data/.lgpd-key`) ou fixe `APP_DATA_KEY`.

---

## Teste local (opcional)

```
npm install
npm run dev
```

- API em `http://localhost:3001`
- Web em `http://localhost:5173` (usa `VITE_API_URL` vazio = mesma origem via dev).

Build de produção local:

```
npm run build
npm start
```