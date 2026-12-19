# HK Management — Gerenciamento de Produtos Religiosos

Sistema interno para gestão de **materiais**, **produtos**, **orçamentos**, **clientes** e **usuários** com controle de acesso por hierarquia (`ADMIN` / `OPERATOR`), baixa/estorno automático de estoque e compartilhamento de orçamentos (PDF/Impressão e WhatsApp).

Documentação completa de arquitetura, DER, casos de uso, diagramas de atividade, contratos da API, deploy e CI/CD: [docs/PLANEJAMENTO.md](./docs/PLANEJAMENTO.md).

## Stack
- **Backend:** NestJS + Prisma ORM + PostgreSQL + JWT + RBAC + Vitest
- **Frontend:** Angular (standalone) + Tailwind CSS + Vitest
- **E2E:** Playwright
- **Deploy:** Heroku Container (`https://hk.otav.com.br/api/v1`) + GitHub Pages (`https://hk.otav.com.br`) + Cloudflare Worker

## Executando Localmente

### 1. Subir PostgreSQL
```bash
docker compose up -d
```

### 2. Backend (NestJS)
```bash
cd backend
cp .env.example .env
npm ci
npx prisma migrate dev
npx prisma db seed
npm run start:dev
```
API disponível em `http://localhost:3000/api/v1`.

**Credenciais padrão (seed):**
- **E-mail:** `admin@hkmanagement.com`
- **Senha:** `Admin@123`

### 3. Frontend (Angular)
```bash
cd frontend
npm ci
npm start
```
Aplicação disponível em `http://localhost:4200`.

## Fluxo de Branches
- `feature/*` / `fix/*` → PR → `develop` (CI completo + Quality Gate, sem deploy)
- `develop` → PR → `main` (CI completo + Quality Gate + aprovação obrigatória → CD automático)
