# Orquestra o ambiente de desenvolvimento Docker local (db + api + web) e o ciclo
# de testes/qualidade do HK Management. `make` (ou `make help`) lista os alvos.
.DEFAULT_GOAL := help
.NOTPARALLEL:
.PHONY: help up down logs reset seed seed-prd install-api install-web tdd-api tdd-web test test-integration check-api check-web refactor-api refactor-web build-pages

COMPOSE := docker compose

# Arquivos gerados nos bind mounts ficam com o dono do usuário do host.
export HOST_UID := $(shell id -u)
export HOST_GID := $(shell id -g)

# Sem terminal (CI, scripts), desliga a alocação de TTY do docker compose.
TTY := $(shell [ -t 0 ] || echo -T)

# Roda no container em execução; se parado, num container efêmero sem banco.
api_exec = $(if $(shell $(COMPOSE) ps -q --status running api 2>/dev/null),$(COMPOSE) exec $(TTY) api,$(COMPOSE) run --rm --no-deps -e DB_SETUP=false $(TTY) api)
web_exec = $(if $(shell $(COMPOSE) ps -q --status running web 2>/dev/null),$(COMPOSE) exec $(TTY) web,$(COMPOSE) run --rm --no-deps $(TTY) web)

help: ## Lista os alvos disponíveis
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "}; {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}'

up: ## Sobe db, api e web (build se preciso) com migrations e seed automáticas
	@$(COMPOSE) up -d --build --renew-anon-volumes --wait --wait-timeout 300 \
		|| { echo "Falha ao subir o ambiente. Veja: make logs"; exit 1; }
	@echo ""
	@echo "  Web:     http://$$($(COMPOSE) port web 4200 | sed 's/0.0.0.0/localhost/')"
	@echo "  API:     http://$$($(COMPOSE) port api 3000 | sed 's/0.0.0.0/localhost/')/api/v1"
	@echo "  Swagger: http://$$($(COMPOSE) port api 3000 | sed 's/0.0.0.0/localhost/')/api/docs"
	@echo "  Admin:   admin@hkmanagement.com / Admin@123"

down: ## Para e remove os containers (mantém o volume do banco)
	$(COMPOSE) down --remove-orphans

logs: ## Acompanha os logs da api e do web em tempo real
	$(COMPOSE) logs -f --tail=100 api web

reset: ## Remove containers e volumes e recria o banco do zero (migrations + seed)
	$(COMPOSE) down -v --remove-orphans
	@$(MAKE) --no-print-directory up

seed: ## Executa a seed do administrador inicial manualmente (idempotente)
	$(COMPOSE) exec $(TTY) api npm run prisma:seed

seed-prd: ## Executa a seed inicial em produção (DATABASE_URL deve ser fornecida)
	@test -n "$(DATABASE_URL)" || { echo 'Uso: make seed-prd DATABASE_URL="..."'; exit 1; }
	@DATABASE_URL="$(DATABASE_URL)" $(COMPOSE) run --rm --no-deps -e DB_SETUP=false -e DATABASE_URL $(TTY) api npm run prisma:seed

install-api: ## Instala pacotes no container api: make install-api PKG="zod" [DEV=1]
	@test -n "$(PKG)" || { echo 'Uso: make install-api PKG="<pacote> [...]" [DEV=1 para devDependency]'; exit 1; }
	$(api_exec) npm install $(if $(DEV),--save-dev) $(PKG)

install-web: ## Instala pacotes no container web: make install-web PKG="lucide-angular" [DEV=1]
	@test -n "$(PKG)" || { echo 'Uso: make install-web PKG="<pacote> [...]" [DEV=1 para devDependency]'; exit 1; }
	$(web_exec) npm install $(if $(DEV),--save-dev) $(PKG)

tdd-api: ## Vitest da API em modo watch (ciclo Red/Green)
	$(api_exec) npm run test:watch

tdd-web: ## Vitest do Angular (ng test) em modo watch (ciclo Red/Green)
	$(web_exec) npm run test:watch

test: ## Executa testes unitários da API e do Web nos containers Docker
	$(api_exec) npm run test:cov
	$(web_exec) npm run test:cov

test-integration: ## Executa testes de integração da API contra o container db
	$(COMPOSE) up -d --wait db
	$(COMPOSE) run --rm -e DB_SETUP=true $(TTY) api npm run test:integration

check-api: ## Executa um comando npm na API isolada (ex.: make check-api CMD="run lint")
	@test -n "$(CMD)" || { echo 'Uso: make check-api CMD="run lint"'; exit 1; }
	$(COMPOSE) run --rm --no-deps -e DB_SETUP=false $(TTY) api npm $(CMD)

check-web: ## Executa um comando npm no Web isolado (ex.: make check-web CMD="run lint")
	@test -n "$(CMD)" || { echo 'Uso: make check-web CMD="run lint"'; exit 1; }
	$(COMPOSE) run --rm --no-deps $(TTY) web npm $(CMD)

refactor-api: ## Prettier + ESLint --fix + Vitest com cobertura na API
	$(api_exec) sh -c 'npm run format && npm run lint:fix && npm run test:cov'

refactor-web: ## Prettier + ESLint --fix + Vitest com cobertura no Web
	$(web_exec) sh -c 'npm run format && npm run lint:fix && npm run test:cov'

build-pages: ## Gera o artefato de produção do GitHub Pages (com 404.html, .nojekyll e CNAME)
	$(web_exec) sh -c 'npm run build && cp dist/hk-management-frontend/browser/index.html dist/hk-management-frontend/browser/404.html && touch dist/hk-management-frontend/browser/.nojekyll && echo "hk.otav.com.br" > dist/hk-management-frontend/browser/CNAME'
