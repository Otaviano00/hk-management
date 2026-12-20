# HK Management — Gerenciamento de Produtos Religiosos

Sistema interno para gestão de **materiais**, **produtos**, **orçamentos**, **clientes** e **usuários** com controle de acesso por hierarquia (`ADMIN` / `OPERATOR`), baixa/estorno automático de estoque e compartilhamento de orçamentos (PDF/Impressão e WhatsApp).

Documentação completa de arquitetura, DER, casos de uso, diagramas de atividade, contratos da API, deploy e CI/CD: [docs/PLANEJAMENTO.md](./docs/PLANEJAMENTO.md).

## Stack
- **Backend:** NestJS + Prisma ORM + PostgreSQL + JWT + RBAC + Vitest
- **Frontend:** Angular (standalone) + Tailwind CSS + Vitest
- **E2E:** Playwright
- **Deploy:** Heroku Container (`https://hk.otav.com.br/api/v1`) + GitHub Pages (`https://hk.otav.com.br`) + Cloudflare Worker

## Executando Localmente com Docker + Makefile (Recomendado)

```bash
make up        # Sobe db + api + web com hot-reload, migrations e seed automáticas
make logs      # Acompanha os logs da API e do Web
make test      # Executa testes unitários (Vitest) na API e no Web
make down      # Para e remove os containers (mantém o banco)
make reset     # Recria containers e volume do banco do zero
make help      # Lista todos os alvos disponíveis
```

- **Web:** `http://localhost:4200`
- **API:** `http://localhost:3000/api/v1`
- **Swagger:** `http://localhost:3000/api/docs`

**Credenciais padrão (seed):**
- **E-mail:** `admin@hkmanagement.com`
- **Senha:** `Admin@123`

### Executando sem Docker (apenas banco no container)
```bash
docker compose up -d db
cd backend && cp .env.example .env && npm ci && npx prisma migrate dev && npm run prisma:seed && npm run start:dev
cd frontend && npm ci && npm start
```

## Fluxo de Branches
- `feature/*` / `fix/*` → PR → `develop` (CI completo + Quality Gate, sem deploy)
- `develop` → PR → `main` (CI completo + Quality Gate + aprovação obrigatória → CD automático)
