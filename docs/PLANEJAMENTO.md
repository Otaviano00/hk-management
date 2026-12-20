# Planejamento do Sistema — Gerenciamento de Produtos Religiosos (HK Management)

Documento de arquitetura, modelagem de dados, fluxos operacionais e contratos de API para o sistema interno de gestão de materiais, produtos, clientes, usuários e orçamentos.

- **Frontend:** Angular (standalone components) + Tailwind CSS (PT-BR, moeda `R$`) — Deploy via **GitHub Pages** (`https://hk.otav.com.br`)
- **Backend:** NestJS + Prisma ORM + JWT + RBAC (`ADMIN` / `OPERATOR`) — Deploy via **Heroku Container** (`https://hk.otav.com.br/api/v1`)
- **Banco de Dados:** PostgreSQL (Docker Compose em dev / Heroku Postgres em produção)
- **DNS e Roteamento:** Cloudflare (DNS Proxied + Worker para roteamento `/api/v1*`)
- **CI/CD e Qualidade:** GitHub Actions (Verificação Estática, Testes Unitários, Testes de Integração, Verificação Dinâmica/E2E/DAST, Quality Gate e CD automático)

---

## Sumário

1. [Visão Geral e Regras de Negócio](#1-visão-geral-e-regras-de-negócio)
2. [Diagrama Entidade-Relacionamento (DER)](#2-diagrama-entidade-relacionamento-der)
3. [Dicionário de Dados e Restrições](#3-dicionário-de-dados-e-restrições)
4. [Diagrama de Casos de Uso](#4-diagrama-de-casos-de-uso)
5. [Diagramas de Atividade](#5-diagramas-de-atividade)
6. [Contratos da API REST](#6-contratos-da-api-rest)
7. [Resumo da Estrutura Planejada do Repositório](#7-resumo-da-estrutura-planejada-do-repositório)
8. [Arquitetura e Passo a Passo de Deploy (Heroku Container + GitHub Pages + Cloudflare)](#8-arquitetura-e-passo-a-passo-de-deploy-heroku-container--github-pages--cloudflare)
9. [Pipeline de CI/CD, Quality Gate e Estratégia de Verificações](#9-pipeline-de-cicd-quality-gate-e-estratégia-de-verificações)

---

## 1. Visão Geral e Regras de Negócio

### 1.1 Perfis de Acesso (Hierarquia)
| Papel (`role`) | Permissões |
|---|---|
| **Administrador (`ADMIN`)** | Acesso total às 5 abas. Gerencia usuários, cria/edita/exclui materiais (incluindo `unitCost`, `expenseValue` e `profitValue`), gerencia produtos, clientes, orçamentos e visualiza custos/margens internos. |
| **Vendedor / Operador (`OPERATOR`)** | Sem acesso à aba de Usuários. Na aba de Materiais visualiza apenas nome, unidade, estoque, estoque mínimo e **valor total** (pode ajustar estoque manualmente e usar materiais em produtos/orçamentos), **sem visualizar ou editar** `unitCost`, `expenseValue` ou `profitValue`. Gerencia produtos, clientes e orçamentos. |

> **Regra de Segurança:** A ocultação de custos, despesas e lucros para `OPERATOR` é aplicada na camada de serialização do backend (API), nunca apenas no frontend.

### 1.2 Regras Centrais de Precificação e Estoque
1. **Materiais:** `totalValue = unitCost + expenseValue + profitValue` (valores fixos em `R$` por unidade de medida; quantidades com até 3 casas decimais, ex.: `1,500 m`).
2. **Produtos:** `materialsTotalValue` é calculado dinamicamente pela soma de `(quantidade_na_receita * material.totalValue)`. O `salePrice` é sugerido inicialmente igual ao `materialsTotalValue`, podendo ser editado manualmente.
3. **Snapshot em Orçamentos:** Produtos e materiais avulsos adicionados a um orçamento têm seus nomes e preços congelados no orçamento. Alterações futuras no catálogo atualizam o custo dos produtos, mas não alteram orçamentos já salvos.
4. **Baixa de Estoque na Aprovação (`APPROVED`):**
   - Para cada produto do orçamento, consome primeiro do estoque pronto (`products.stock_quantity`).
   - Se a quantidade do orçamento exceder o estoque pronto, o excedente (produção sob encomenda) desconta os respectivos materiais da receita em `materials.stock_quantity`.
   - Materiais avulsos adicionados diretamente ao orçamento (ex.: `+2 pérolas`) são descontados de `materials.stock_quantity`.
   - A aprovação **não é bloqueada** por falta de estoque; saldos abaixo do mínimo ou negativos retornam em `stockAlerts[]`.
5. **Estorno no Cancelamento (`CANCELLED`):** Ao cancelar um orçamento previamente aprovado, o sistema lê as movimentações geradas em `stock_movements` daquela aprovação e gera movimentações espelho de estorno exato.

---

## 2. Diagrama Entidade-Relacionamento (DER)

```mermaid
erDiagram
    USERS {
        uuid id PK
        varchar name
        varchar email UK
        varchar phone
        varchar password_hash
        enum role "ADMIN | OPERATOR"
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    CUSTOMERS {
        uuid id PK
        varchar name
        varchar phone
        timestamptz created_at
        timestamptz updated_at
    }

    MATERIALS {
        uuid id PK
        varchar name UK
        varchar unit_measure "un, m, cm, g, pacote"
        decimal stock_quantity
        decimal min_stock
        decimal unit_cost "Apenas ADMIN"
        decimal expense_value "Apenas ADMIN"
        decimal profit_value "Apenas ADMIN"
        decimal total_value "unit_cost + expense + profit"
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    PRODUCTS {
        uuid id PK
        varchar name UK
        int stock_quantity
        int min_stock
        decimal sale_price
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    PRODUCT_MATERIALS {
        uuid id PK
        uuid product_id FK
        uuid material_id FK
        decimal quantity
    }

    QUOTES {
        uuid id PK
        int code UK
        varchar name
        uuid customer_id FK
        uuid created_by_user_id FK
        enum status "DRAFT | SENT | APPROVED | CANCELLED"
        date valid_until
        text notes
        decimal products_subtotal
        decimal materials_subtotal
        enum discount_type "FIXED | PERCENT"
        decimal discount_value
        decimal discount_amount
        decimal total_amount
        timestamptz approved_at
        timestamptz cancelled_at
        timestamptz created_at
        timestamptz updated_at
    }

    QUOTE_PRODUCTS {
        uuid id PK
        uuid quote_id FK
        uuid product_id FK
        varchar product_name_snapshot
        int quantity
        decimal unit_price
        decimal materials_cost_snapshot "Apenas ADMIN"
        decimal total_price
    }

    QUOTE_MATERIALS {
        uuid id PK
        uuid quote_id FK
        uuid material_id FK
        varchar material_name_snapshot
        varchar unit_measure_snapshot
        decimal quantity
        decimal unit_price
        decimal unit_cost_snapshot "Apenas ADMIN"
        decimal expense_snapshot "Apenas ADMIN"
        decimal profit_snapshot "Apenas ADMIN"
        decimal total_price
    }

    STOCK_MOVEMENTS {
        uuid id PK
        enum target_type "MATERIAL | PRODUCT"
        uuid material_id FK
        uuid product_id FK
        uuid quote_id FK
        uuid user_id FK
        enum movement_type "MANUAL_ADJUSTMENT | QUOTE_APPROVAL | QUOTE_CANCELLATION_REVERSAL"
        decimal quantity_delta
        decimal previous_quantity
        decimal new_quantity
        varchar reason
        timestamptz created_at
    }

    CUSTOMERS ||--o{ QUOTES : "solicita"
    USERS ||--o{ QUOTES : "cria"
    USERS ||--o{ STOCK_MOVEMENTS : "registra"

    PRODUCTS ||--o{ PRODUCT_MATERIALS : "composto_por"
    MATERIALS ||--o{ PRODUCT_MATERIALS : "usado_em"

    QUOTES ||--o{ QUOTE_PRODUCTS : "contem_produtos"
    PRODUCTS ||--o{ QUOTE_PRODUCTS : "referenciado_em"

    QUOTES ||--o{ QUOTE_MATERIALS : "contem_materiais_avulsos"
    MATERIALS ||--o{ QUOTE_MATERIALS : "referenciado_em"

    QUOTES ||--o{ STOCK_MOVEMENTS : "gera_baixa_ou_estorno"
    MATERIALS ||--o{ STOCK_MOVEMENTS : "movimenta"
    PRODUCTS ||--o{ STOCK_MOVEMENTS : "movimenta"
```

---

## 3. Dicionário de Dados e Restrições

### 3.1 `users`
- **PK:** `id` (`UUID`)
- **Unique:** `email`
- **Enums:** `role` ∈ `{ ADMIN, OPERATOR }`
- **Regras:** Seed inicial cria o primeiro usuário `ADMIN`. Um administrador não pode excluir/desativar a si mesmo se for o único `ADMIN` ativo.

### 3.2 `customers`
- **PK:** `id` (`UUID`)
- **Campos obrigatórios:** `name` (`VARCHAR(150)`), `phone` (`VARCHAR(30)`)
- **Integridade:** Exclusão bloqueada (`ON DELETE RESTRICT` -> HTTP `409`) se houver orçamentos vinculados.

### 3.3 `materials`
- **PK:** `id` (`UUID`)
- **Unique:** `name`
- **Tipos numéricos:** `stock_quantity` e `min_stock` em `DECIMAL(12,3)`; `unit_cost`, `expense_value`, `profit_value`, `total_value` em `DECIMAL(12,2)`.
- **Regra:** `total_value` é sempre recalculado no servidor (`unit_cost + expense_value + profit_value`) ao criar ou editar.
- **Integridade:** Exclusão bloqueada (`409`) se o material estiver em uso em `product_materials` ou `quote_materials` (opção de inativar via `is_active = false`).

### 3.4 `products` e `product_materials`
- **PK:** `id` (`UUID`)
- **Unique em `products`:** `name`
- **Unique em `product_materials`:** `(product_id, material_id)`
- **Tipos numéricos:** `products.stock_quantity` e `min_stock` em `INT`; `products.sale_price` em `DECIMAL(12,2)`; `product_materials.quantity` em `DECIMAL(12,3)` (`CHECK > 0`).
- **Campo derivado (não persistido):** `materials_total_value = SUM(product_materials.quantity * materials.total_value)`, sempre atualizado dinamicamente quando qualquer material muda de preço.

### 3.5 `quotes`, `quote_products` e `quote_materials`
- **PK:** `id` (`UUID`); `quotes.code` (`SERIAL UNIQUE`) para exibição amigável (`#0001`).
- **Enums:**
  - `status` ∈ `{ DRAFT, SENT, APPROVED, CANCELLED }`
  - `discount_type` ∈ `{ FIXED, PERCENT }`
- **Fórmulas (calculadas no servidor):**
  - `products_subtotal = SUM(quote_products.total_price)`
  - `materials_subtotal = SUM(quote_materials.total_price)`
  - `gross_total = products_subtotal + materials_subtotal`
  - `discount_amount = discount_type === 'PERCENT' ? round(gross_total * (discount_value / 100), 2) : min(discount_value, gross_total)`
  - `total_amount = max(0, gross_total - discount_amount)`
- **Edição:** Somente orçamentos em `DRAFT` ou `SENT` podem ter itens/descontos editados. Orçamentos `APPROVED` ou `CANCELLED` são imutáveis quanto aos itens (somente transição permitida: `APPROVED -> CANCELLED`).

### 3.6 `stock_movements`
- **Constraint `CHECK`:** Exatamente um entre `material_id` (quando `target_type = MATERIAL`) ou `product_id` (quando `target_type = PRODUCT`) deve estar preenchido.
- **Índices recomendados:** `(quote_id, movement_type)`, `(material_id, created_at DESC)`, `(product_id, created_at DESC)`.

---

## 4. Diagrama de Casos de Uso

```mermaid
flowchart LR
    Admin(["Administrador (ADMIN)"])
    Operador(["Vendedor / Operador (OPERATOR)"])

    subgraph Sistema["Sistema HK Management (Acesso Interno)"]
        UC_Login["UC01 - Autenticar no Sistema (Login JWT)"]

        subgraph ModUsuarios["Aba: Usuários"]
            UC_Users["UC02 - Gerenciar Usuários e Hierarquia"]
        end

        subgraph ModMateriais["Aba: Materiais"]
            UC_MatFull["UC03 - Cadastrar, Editar Preços/Custos e Excluir Materiais"]
            UC_MatView["UC04 - Consultar Materiais (Valor Total e Estoque)"]
            UC_MatStock["UC05 - Ajustar Estoque de Materiais"]
        end

        subgraph ModProdutos["Aba: Produtos"]
            UC_ProdCRUD["UC06 - Gerenciar Produtos e Composição (Receita)"]
            UC_ProdStock["UC07 - Ajustar Estoque de Produtos"]
        end

        subgraph ModClientes["Aba: Clientes"]
            UC_CustCRUD["UC08 - Cadastrar, Editar e Consultar Clientes"]
            UC_CustHist["UC09 - Visualizar Histórico de Orçamentos do Cliente"]
        end

        subgraph ModOrcamentos["Aba: Orçamentos"]
            UC_QuoteCRUD["UC10 - Criar e Editar Orçamentos (Produtos + Materiais Avulsos)"]
            UC_QuoteApprove["UC11 - Aprovar Orçamento (Baixa Automática de Estoque)"]
            UC_QuoteCancel["UC12 - Cancelar Orçamento (Estorno de Estoque se Aprovado)"]
            UC_QuotePrint["UC13 - Imprimir / Exportar PDF do Orçamento"]
            UC_QuoteWA["UC14 - Compartilhar Resumo via WhatsApp"]
            UC_StockAlert["UC15 - Receber Alertas de Estoque Baixo/Negativo"]
        end
    end

    %% Associações Administrador
    Admin --> UC_Login
    Admin --> UC_Users
    Admin --> UC_MatFull
    Admin --> UC_MatView
    Admin --> UC_MatStock
    Admin --> UC_ProdCRUD
    Admin --> UC_ProdStock
    Admin --> UC_CustCRUD
    Admin --> UC_CustHist
    Admin --> UC_QuoteCRUD
    Admin --> UC_QuoteApprove
    Admin --> UC_QuoteCancel
    Admin --> UC_QuotePrint
    Admin --> UC_QuoteWA

    %% Associações Operador
    Operador --> UC_Login
    Operador --> UC_MatView
    Operador --> UC_MatStock
    Operador --> UC_ProdCRUD
    Operador --> UC_ProdStock
    Operador --> UC_CustCRUD
    Operador --> UC_CustHist
    Operador --> UC_QuoteCRUD
    Operador --> UC_QuoteApprove
    Operador --> UC_QuoteCancel
    Operador --> UC_QuotePrint
    Operador --> UC_QuoteWA

    %% Include / Extend
    UC_ProdCRUD -. "<<include>>" .-> UC_MatView
    UC_QuoteCRUD -. "<<include>>" .-> UC_CustCRUD
    UC_QuoteApprove -. "<<extend>>" .-> UC_StockAlert
```

### Matriz Resumida de Casos de Uso

| Código | Caso de Uso | Atores | Pré-condição / Observação |
|---|---|---|---|
| **UC01** | Autenticar no Sistema | Admin, Operador | Usuário cadastrado e ativo; retorna JWT. |
| **UC02** | Gerenciar Usuários | Admin | Exclusivo de `ADMIN`. Define nome, e-mail, telefone, senha e papel. |
| **UC03** | CRUD Completo de Materiais | Admin | Define `unitCost`, `expenseValue` e `profitValue`; calcula `totalValue`. |
| **UC04** | Consultar Materiais | Admin, Operador | Operador não recebe campos de custo, despesa ou lucro. |
| **UC05** | Ajustar Estoque de Materiais | Admin, Operador | Registra entrada/saída manual em `stock_movements`. |
| **UC06** | Gerenciar Produtos e Receita | Admin, Operador | Associa materiais e quantidades; sugere `salePrice = materialsTotalValue`. |
| **UC07** | Ajustar Estoque de Produtos | Admin, Operador | Atualiza estoque de produtos prontos e audita em `stock_movements`. |
| **UC08** | Gerenciar Clientes | Admin, Operador | Obrigatório cadastrar cliente (nome e telefone) antes do orçamento. |
| **UC09** | Histórico do Cliente | Admin, Operador | Lista todos os orçamentos vinculados ao cliente. |
| **UC10** | Criar/Editar Orçamentos | Admin, Operador | Combina produtos e materiais avulsos, desconto (`R$`/`%`), validade e notas. |
| **UC11** | Aprovar Orçamento | Admin, Operador | Transição para `APPROVED` com baixa automática em transação e alertas. |
| **UC12** | Cancelar Orçamento | Admin, Operador | Se estava `APPROVED`, estorna exatamente as movimentações da aprovação. |
| **UC13** | Imprimir / PDF | Admin, Operador | Layout limpo para cliente, sem custos/lucros internos. |
| **UC14** | Compartilhar via WhatsApp | Admin, Operador | Gera mensagem formatada e link `https://wa.me/<telefone>?text=...`. |

---

## 5. Diagramas de Atividade

### 5.1 Fluxo Principal: Criação, Aprovação e Cancelamento de Orçamento (com Baixa e Estorno de Estoque)

```mermaid
flowchart TD
    Start(["Início"]) --> CheckAuth{"Usuário autenticado?"}
    CheckAuth -- Não --> Login["Tela de Login (E-mail + Senha)"]
    Login --> CheckAuth
    CheckAuth -- Sim --> SelectCust["Selecionar cliente já cadastrado"]

    SelectCust --> FillMeta["Informar nome do orçamento, validade e observações"]
    FillMeta --> AddItems["Adicionar Produtos (ex.: 1 Terço) e/ou Materiais Avulsos (ex.: +2 Pérolas)"]
    AddItems --> ApplyDiscount["Definir desconto (R$ fixo ou %) e ajustar preços unitários se necessário"]
    ApplyDiscount --> SaveQuote["Salvar Orçamento (Snapshot de preços e nomes, status DRAFT)"]

    SaveQuote --> Action{"Próxima ação no orçamento"}
    Action -- "Enviar ao cliente" --> MarkSent["Alterar status para SENT"]
    MarkSent --> Share{"Compartilhar?"}
    Share -- "PDF / Imprimir" --> PrintView["Abrir visualização limpa de impressão/PDF"]
    Share -- "WhatsApp" --> OpenWA["Copiar texto ou abrir wa.me com telefone do cliente"]
    Share -- "Não agora" --> Action
    PrintView --> Action
    OpenWA --> Action

    Action -- "Aprovar Orçamento" --> BeginTx["Iniciar Transação no Banco de Dados"]
    BeginTx --> LoopProd["Para cada produto do orçamento (qtd Q)"]
    LoopProd --> CheckReady{"Estoque pronto P >= Q?"}
    CheckReady -- Sim --> DeductReadyOnly["Deduzir Q de products.stock_quantity e registrar STOCK_MOVEMENT"]
    CheckReady -- Não --> DeductPartial["Deduzir P (>0) do estoque pronto; calcular restante sob encomenda R = Q - P"]
    DeductPartial --> DeductRecipe["Para cada material da receita do produto: deduzir (R * qtd_receita) de materials.stock_quantity"]
    DeductReadyOnly --> DeductLoose["Para cada material avulso do orçamento: deduzir qtd de materials.stock_quantity"]
    DeductRecipe --> DeductLoose

    DeductLoose --> UpdateApproved["Atualizar status para APPROVED e approved_at = NOW()"]
    UpdateApproved --> CheckAlerts{"Algum produto ou material ficou <= min_stock ou < 0?"}
    CheckAlerts -- Sim --> BuildAlerts["Montar lista stockAlerts[] (sem bloquear aprovação)"]
    CheckAlerts -- Não --> CommitApprove["Commit da transação"]
    BuildAlerts --> CommitApprove
    CommitApprove --> ShowResult["Exibir confirmação e alertas de estoque (se houver)"]

    ShowResult --> PostApprove{"Cancelar orçamento aprovado posteriormente?"}
    PostApprove -- Não --> End(["Fim"])
    PostApprove -- Sim --> CancelTx["Iniciar Transação de Cancelamento"]
    CancelTx --> FetchMov["Buscar STOCK_MOVEMENTS de QUOTE_APPROVAL deste orçamento"]
    FetchMov --> ReverseMov["Reverter cada quantidade (+abs(delta)) e registrar QUOTE_CANCELLATION_REVERSAL"]
    ReverseMov --> UpdateCancel["Atualizar status para CANCELLED e cancelled_at = NOW()"]
    UpdateCancel --> End

    Action -- "Cancelar (DRAFT ou SENT)" --> CancelSimple["Atualizar status para CANCELLED (sem mexer em estoque)"]
    CancelSimple --> End
```

### 5.2 Fluxo de Precificação de Materiais e Composição de Produtos (RBAC)

```mermaid
flowchart TD
    Start2(["Início"]) --> RoleCheck{"Papel do usuário"}

    RoleCheck -- "ADMIN" --> CreateMat["Criar/Editar Material: nome, unidade, estoque, min_stock, unitCost, expenseValue, profitValue"]
    CreateMat --> CalcTotal["Backend calcula totalValue = unitCost + expenseValue + profitValue"]
    CalcTotal --> SaveMat["Salvar Material"]
    SaveMat --> RecalcNote["Produtos que usam este material passam a exibir o novo materialsTotalValue automaticamente"]
    RecalcNote --> ProdFlow

    RoleCheck -- "OPERATOR" --> ViewMat["Visualizar Materiais (somente nome, unidade, estoque, min_stock e totalValue)"]
    ViewMat --> AdjustMat{"Precisa ajustar estoque?"}
    AdjustMat -- Sim --> PatchStock["Executar ajuste de estoque (registra STOCK_MOVEMENT)"]
    AdjustMat -- Não --> ProdFlow
    PatchStock --> ProdFlow

    ProdFlow["Criar ou Editar Produto"] --> SelectRecipe["Selecionar materiais e quantidades (ex.: 2m fio, 40 bolinhas, 2 imagens, 5 pérolas)"]
    SelectRecipe --> CalcProdCost["Sistema calcula materialsTotalValue em tempo real"]
    CalcProdCost --> SuggestSale["Sugerir salePrice = materialsTotalValue (usuário pode editar manualmente)"]
    SuggestSale --> SaveProd["Salvar Produto e sua receita (product_materials)"]
    SaveProd --> End2(["Fim"])
```

### 5.3 Máquina de Estados do Orçamento

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Criação do orçamento
    DRAFT --> SENT : Marcar como enviado
    DRAFT --> APPROVED : Aprovar direto (baixa estoque)
    DRAFT --> CANCELLED : Cancelar (sem baixa)
    SENT --> DRAFT : Voltar para rascunho
    SENT --> APPROVED : Aprovar (baixa estoque)
    SENT --> CANCELLED : Cancelar (sem baixa)
    APPROVED --> CANCELLED : Cancelar (estorna estoque)
    CANCELLED --> [*]
```

---

## 6. Contratos da API REST

### 6.1 Convenções Gerais
- **Prefixo base:** `/api/v1`
- **Formato:** `application/json` (UTF-8)
- **Autenticação:** Header `Authorization: Bearer <accessToken>` obrigatório em todas as rotas, exceto `POST /api/v1/auth/login`.
- **Autorização:** Retorno `401 Unauthorized` (token ausente/inválido) e `403 Forbidden` (papel sem permissão).
- **Paginação padrão (listagens):** Query params `page` (padrão `1`), `limit` (padrão `20`, máx. `100`), `search` (busca textual case-insensitive).
  ```json
  {
    "data": [],
    "meta": {
      "total": 42,
      "page": 1,
      "limit": 20,
      "totalPages": 3
    }
  }
  ```
- **Formato padrão de erro (NestJS):**
  ```json
  {
    "statusCode": 400,
    "error": "Bad Request",
    "message": ["salePrice must not be less than 0"],
    "timestamp": "2026-12-13T22:55:00.000Z",
    "path": "/api/v1/products"
  }
  ```
- **Precisão numérica:** Valores monetários (`DECIMAL(12,2)`) e quantidades (`DECIMAL(12,3)`) trafegam como `number` arredondado corretamente na serialização JSON (validação de casas decimais no DTO).

---

### 6.2 Módulo de Autenticação (`/auth`)

#### `POST /api/v1/auth/login` (Público)
Autentica o usuário e retorna o JWT + dados do perfil logado.
- **Request:**
  ```json
  {
    "email": "admin@hkmanagement.com",
    "password": "SenhaForte@123"
  }
  ```
- **Response `200 OK`:**
  ```json
  {
    "accessToken": "eyJhbGciOiJIUzI1NiIs...",
    "user": {
      "id": "b1a7c2d0-1234-4f1a-9a0b-111111111111",
      "name": "Administrador",
      "email": "admin@hkmanagement.com",
      "phone": "(11) 99999-0000",
      "role": "ADMIN"
    }
  }
  ```
- **Erros:** `401 Unauthorized` (credenciais inválidas ou usuário inativo).

#### `GET /api/v1/auth/me` (`ADMIN`, `OPERATOR`)
Retorna os dados do usuário autenticado a partir do token.
- **Response `200 OK`:** Mesmo objeto `user` do login.

---

### 6.3 Módulo de Usuários (`/users`) — **Exclusivo `ADMIN`**

| Método | Rota | Descrição | Roles |
|---|---|---|---|
| `GET` | `/api/v1/users` | Lista usuários (`?search=&role=&isActive=&page=&limit=`) | `ADMIN` |
| `GET` | `/api/v1/users/:id` | Detalhe de um usuário | `ADMIN` |
| `POST` | `/api/v1/users` | Cadastra novo usuário | `ADMIN` |
| `PATCH` | `/api/v1/users/:id` | Atualiza dados, papel, status ou senha | `ADMIN` |
| `DELETE` | `/api/v1/users/:id` | Remove (se sem vínculos) ou desativa usuário | `ADMIN` |

#### Exemplo `POST /api/v1/users`
- **Request:**
  ```json
  {
    "name": "Maria Silva",
    "email": "maria@hkmanagement.com",
    "phone": "(11) 98888-1234",
    "password": "SenhaSegura@123",
    "role": "OPERATOR"
  }
  ```
- **Response `201 Created`:**
  ```json
  {
    "id": "e9c1a400-2222-4f1a-9a0b-222222222222",
    "name": "Maria Silva",
    "email": "maria@hkmanagement.com",
    "phone": "(11) 98888-1234",
    "role": "OPERATOR",
    "isActive": true,
    "createdAt": "2026-12-13T23:00:00.000Z"
  }
  ```
- **Erros:** `403 Forbidden` (se `OPERATOR`), `409 Conflict` (e-mail já cadastrado).

---

### 6.4 Módulo de Materiais (`/materials`)

| Método | Rota | Descrição | Roles |
|---|---|---|---|
| `GET` | `/api/v1/materials` | Lista materiais (`?search=&lowStockOnly=&includeInactive=&page=&limit=`) | `ADMIN`, `OPERATOR` |
| `GET` | `/api/v1/materials/:id` | Detalhe do material | `ADMIN`, `OPERATOR` |
| `POST` | `/api/v1/materials` | Cria material (calcula `totalValue`) | `ADMIN` |
| `PATCH` | `/api/v1/materials/:id` | Atualiza dados/custos/lucro (recalcula `totalValue`) | `ADMIN` |
| `PATCH` | `/api/v1/materials/:id/stock` | Ajusta estoque manualmente (`delta` ou `newQuantity` + motivo) | `ADMIN`, `OPERATOR` |
| `DELETE` | `/api/v1/materials/:id` | Exclui material sem vínculos (`409` se em uso) | `ADMIN` |

#### Exemplo `POST /api/v1/materials` (`ADMIN`)
- **Request:**
  ```json
  {
    "name": "Pérola 6mm",
    "unitMeasure": "un",
    "stockQuantity": 200,
    "minStock": 30,
    "unitCost": 0.50,
    "expenseValue": 0.15,
    "profitValue": 0.35
  }
  ```
- **Response `201 Created` (visão `ADMIN`):**
  ```json
  {
    "id": "m1a00000-0000-4000-8000-000000000004",
    "name": "Pérola 6mm",
    "unitMeasure": "un",
    "stockQuantity": 200,
    "minStock": 30,
    "isLowStock": false,
    "unitCost": 0.50,
    "expenseValue": 0.15,
    "profitValue": 0.35,
    "totalValue": 1.00,
    "isActive": true,
    "createdAt": "2026-12-13T23:05:00.000Z",
    "updatedAt": "2026-12-13T23:05:00.000Z"
  }
  ```
- **Response `GET /api/v1/materials/:id` (visão `OPERATOR` — sem custos/despesas/lucro):**
  ```json
  {
    "id": "m1a00000-0000-4000-8000-000000000004",
    "name": "Pérola 6mm",
    "unitMeasure": "un",
    "stockQuantity": 200,
    "minStock": 30,
    "isLowStock": false,
    "totalValue": 1.00,
    "isActive": true,
    "updatedAt": "2026-12-13T23:05:00.000Z"
  }
  ```

#### Exemplo `PATCH /api/v1/materials/:id/stock` (`ADMIN`, `OPERATOR`)
- **Request:**
  ```json
  {
    "operation": "ADD",
    "quantity": 50,
    "reason": "Reposição de compra fornecedor"
  }
  ```
  > `operation` ∈ `{ ADD, SUBTRACT, SET }`
- **Response `200 OK`:** Retorna o material atualizado (respeitando o filtro de campos do papel) + resumo da movimentação registrada.

---

### 6.5 Módulo de Produtos (`/products`)

| Método | Rota | Descrição | Roles |
|---|---|---|---|
| `GET` | `/api/v1/products` | Lista produtos com `materialsTotalValue` calculado (`?search=&lowStockOnly=&page=&limit=`) | `ADMIN`, `OPERATOR` |
| `GET` | `/api/v1/products/:id` | Detalhe do produto + lista completa da receita (`materials[]`) | `ADMIN`, `OPERATOR` |
| `POST` | `/api/v1/products` | Cadastra produto e sua composição de materiais | `ADMIN`, `OPERATOR` |
| `PATCH` | `/api/v1/products/:id` | Atualiza produto, preço de venda e/ou composição | `ADMIN`, `OPERATOR` |
| `PATCH` | `/api/v1/products/:id/stock` | Ajusta estoque de produto pronto (`ADD`/`SUBTRACT`/`SET`) | `ADMIN`, `OPERATOR` |
| `DELETE` | `/api/v1/products/:id` | Exclui produto sem vínculos em orçamentos (`409` se em uso) | `ADMIN`, `OPERATOR` |

#### Exemplo `POST /api/v1/products` (Caso de Uso do Terço)
- **Request:**
  ```json
  {
    "name": "Terço Tradicional com Pérolas",
    "stockQuantity": 3,
    "minStock": 2,
    "salePrice": 45.00,
    "materials": [
      { "materialId": "m1a00000-0000-4000-8000-000000000001", "quantity": 2 },
      { "materialId": "m1a00000-0000-4000-8000-000000000002", "quantity": 40 },
      { "materialId": "m1a00000-0000-4000-8000-000000000003", "quantity": 2 },
      { "materialId": "m1a00000-0000-4000-8000-000000000004", "quantity": 5 }
    ]
  }
  ```
- **Response `201 Created`:**
  ```json
  {
    "id": "p1a00000-0000-4000-8000-000000000001",
    "name": "Terço Tradicional com Pérolas",
    "stockQuantity": 3,
    "minStock": 2,
    "isLowStock": false,
    "materialsTotalValue": 37.00,
    "salePrice": 45.00,
    "isActive": true,
    "materials": [
      {
        "materialId": "m1a00000-0000-4000-8000-000000000001",
        "materialName": "Fio encerado",
        "unitMeasure": "m",
        "quantity": 2,
        "materialTotalValue": 2.00,
        "subtotal": 4.00
      },
      {
        "materialId": "m1a00000-0000-4000-8000-000000000002",
        "materialName": "Bolinha 8mm",
        "unitMeasure": "un",
        "quantity": 40,
        "materialTotalValue": 0.30,
        "subtotal": 12.00
      },
      {
        "materialId": "m1a00000-0000-4000-8000-000000000003",
        "materialName": "Imagem de Jesus",
        "unitMeasure": "un",
        "quantity": 2,
        "materialTotalValue": 8.00,
        "subtotal": 16.00
      },
      {
        "materialId": "m1a00000-0000-4000-8000-000000000004",
        "materialName": "Pérola 6mm",
        "unitMeasure": "un",
        "quantity": 5,
        "materialTotalValue": 1.00,
        "subtotal": 5.00
      }
    ],
    "createdAt": "2026-12-13T23:10:00.000Z"
  }
  ```

---

### 6.6 Módulo de Clientes (`/customers`)

| Método | Rota | Descrição | Roles |
|---|---|---|---|
| `GET` | `/api/v1/customers` | Lista clientes (`?search=&page=&limit=`) com contagem de orçamentos | `ADMIN`, `OPERATOR` |
| `GET` | `/api/v1/customers/:id` | Detalhe do cliente | `ADMIN`, `OPERATOR` |
| `GET` | `/api/v1/customers/:id/quotes` | Histórico de orçamentos do cliente (`?status=&page=&limit=`) | `ADMIN`, `OPERATOR` |
| `POST` | `/api/v1/customers` | Cadastra cliente (`name` e `phone` obrigatórios) | `ADMIN`, `OPERATOR` |
| `PATCH` | `/api/v1/customers/:id` | Atualiza nome e/ou telefone | `ADMIN`, `OPERATOR` |
| `DELETE` | `/api/v1/customers/:id` | Exclui cliente (`409 Conflict` se possuir orçamentos) | `ADMIN`, `OPERATOR` |

#### Exemplo `POST /api/v1/customers`
- **Request:**
  ```json
  {
    "name": "João Pereira",
    "phone": "(11) 97777-4321"
  }
  ```
- **Response `201 Created`:**
  ```json
  {
    "id": "c1a00000-0000-4000-8000-000000000001",
    "name": "João Pereira",
    "phone": "(11) 97777-4321",
    "quotesCount": 0,
    "createdAt": "2026-12-13T23:12:00.000Z",
    "updatedAt": "2026-12-13T23:12:00.000Z"
  }
  ```

---

### 6.7 Módulo de Orçamentos (`/quotes`)

| Método | Rota | Descrição | Roles |
|---|---|---|---|
| `GET` | `/api/v1/quotes` | Lista orçamentos (`?search=&status=&customerId=&fromDate=&toDate=&page=&limit=`) | `ADMIN`, `OPERATOR` |
| `GET` | `/api/v1/quotes/:id` | Detalhe completo do orçamento (produtos + materiais avulsos + cliente) | `ADMIN`, `OPERATOR` |
| `POST` | `/api/v1/quotes` | Cria orçamento (`DRAFT`) com snapshot de preços | `ADMIN`, `OPERATOR` |
| `PATCH` | `/api/v1/quotes/:id` | Edita orçamento (permitido somente em `DRAFT` ou `SENT`) | `ADMIN`, `OPERATOR` |
| `PATCH` | `/api/v1/quotes/:id/status` | Altera status (`DRAFT`, `SENT`, `APPROVED`, `CANCELLED`) com baixa/estorno | `ADMIN`, `OPERATOR` |
| `GET` | `/api/v1/quotes/:id/share` | Retorna dados sanitizados para impressão/PDF + mensagem e URL do WhatsApp | `ADMIN`, `OPERATOR` |
| `DELETE` | `/api/v1/quotes/:id` | Exclui orçamento (permitido apenas se `DRAFT`) | `ADMIN`, `OPERATOR` |

#### Exemplo `POST /api/v1/quotes` (Caso de Uso: 1 Terço + 2 Pérolas Extras)
- **Request:**
  ```json
  {
    "name": "Terço personalizado - João (7 pérolas)",
    "customerId": "c1a00000-0000-4000-8000-000000000001",
    "validUntil": "2026-12-20",
    "notes": "Cliente solicitou 2 pérolas adicionais além das 5 padrão do terço.",
    "discountType": "FIXED",
    "discountValue": 2.00,
    "products": [
      {
        "productId": "p1a00000-0000-4000-8000-000000000001",
        "quantity": 1,
        "unitPrice": 45.00
      }
    ],
    "materials": [
      {
        "materialId": "m1a00000-0000-4000-8000-000000000004",
        "quantity": 2,
        "unitPrice": 1.00
      }
    ]
  }
  ```
  > Se `unitPrice` for omitido em algum item, o backend preenche automaticamente com `product.salePrice` ou `material.totalValue`. Ao menos 1 produto ou 1 material avulso é obrigatório.
- **Response `201 Created`:**
  ```json
  {
    "id": "q1a00000-0000-4000-8000-000000000001",
    "code": 1,
    "name": "Terço personalizado - João (7 pérolas)",
    "status": "DRAFT",
    "validUntil": "2026-12-20",
    "notes": "Cliente solicitou 2 pérolas adicionais além das 5 padrão do terço.",
    "customer": {
      "id": "c1a00000-0000-4000-8000-000000000001",
      "name": "João Pereira",
      "phone": "(11) 97777-4321"
    },
    "createdBy": {
      "id": "e9c1a400-2222-4f1a-9a0b-222222222222",
      "name": "Maria Silva"
    },
    "products": [
      {
        "id": "qp-001",
        "productId": "p1a00000-0000-4000-8000-000000000001",
        "productName": "Terço Tradicional com Pérolas",
        "quantity": 1,
        "unitPrice": 45.00,
        "totalPrice": 45.00
      }
    ],
    "materials": [
      {
        "id": "qm-001",
        "materialId": "m1a00000-0000-4000-8000-000000000004",
        "materialName": "Pérola 6mm",
        "unitMeasure": "un",
        "quantity": 2,
        "unitPrice": 1.00,
        "totalPrice": 2.00
      }
    ],
    "productsSubtotal": 45.00,
    "materialsSubtotal": 2.00,
    "discountType": "FIXED",
    "discountValue": 2.00,
    "discountAmount": 2.00,
    "totalAmount": 45.00,
    "createdAt": "2026-12-13T23:15:00.000Z",
    "updatedAt": "2026-12-13T23:15:00.000Z"
  }
  ```

#### Exemplo `PATCH /api/v1/quotes/:id/status` (Aprovação com Alertas de Estoque)
- **Request:**
  ```json
  {
    "status": "APPROVED"
  }
  ```
- **Response `200 OK`:**
  ```json
  {
    "quote": {
      "id": "q1a00000-0000-4000-8000-000000000001",
      "code": 1,
      "status": "APPROVED",
      "approvedAt": "2026-12-13T23:20:00.000Z"
    },
    "stockAlerts": [
      {
        "targetType": "PRODUCT",
        "targetId": "p1a00000-0000-4000-8000-000000000001",
        "name": "Terço Tradicional com Pérolas",
        "currentStock": 2,
        "minStock": 2,
        "severity": "LOW_STOCK",
        "message": "Estoque de \"Terço Tradicional com Pérolas\" atingiu o mínimo (2 un)."
      }
    ]
  }
  ```
  > `severity` ∈ `{ LOW_STOCK, NEGATIVE_STOCK }`.
- **Erros:** `400 Bad Request` para transição inválida (ex.: tentar aprovar orçamento já `CANCELLED` ou `APPROVED`).

#### Exemplo `GET /api/v1/quotes/:id/share` (PDF / WhatsApp sem dados sensíveis)
- **Response `200 OK`:**
  ```json
  {
    "quoteCode": "#0001",
    "quoteName": "Terço personalizado - João (7 pérolas)",
    "createdAt": "2026-12-13T23:15:00.000Z",
    "validUntil": "2026-12-20",
    "customer": {
      "name": "João Pereira",
      "phone": "(11) 97777-4321"
    },
    "products": [
      { "name": "Terço Tradicional com Pérolas", "quantity": 1, "unitPrice": 45.00, "totalPrice": 45.00 }
    ],
    "materials": [
      { "name": "Pérola 6mm", "unitMeasure": "un", "quantity": 2, "unitPrice": 1.00, "totalPrice": 2.00 }
    ],
    "productsSubtotal": 45.00,
    "materialsSubtotal": 2.00,
    "discountAmount": 2.00,
    "totalAmount": 45.00,
    "notes": "Cliente solicitou 2 pérolas adicionais além das 5 padrão do terço.",
    "whatsappText": "Olá João Pereira! Segue o orçamento #0001 - Terço personalizado - João (7 pérolas):\n\nProdutos:\n- 1x Terço Tradicional com Pérolas: R$ 45,00\n\nItens adicionais:\n- 2 un Pérola 6mm: R$ 2,00\n\nDesconto: -R$ 2,00\nTotal: R$ 45,00\nValidade: 20/12/2026",
    "whatsappUrl": "https://wa.me/5511977774321?text=Ol%C3%A1%20Jo%C3%A3o%20Pereira..."
  }
  ```

---

## 7. Resumo da Estrutura Planejada do Repositório

```text
hk-management/
├── docker-compose.yml              # PostgreSQL pronto para desenvolvimento local
├── heroku.yml                      # Definição de build Docker + release (migrations) no Heroku
├── .github/
│   └── workflows/
│       ├── ci.yml                  # CI: Estática, Unitários, Integração, Dinâmica e Quality Gate
│       └── cd.yml                  # CD: Deploy Heroku Container + GitHub Pages + Smoke Tests
├── e2e/                            # Testes E2E (Playwright) contra stack completa no CI
├── sonar-project.properties        # Configuração de Quality Gate e cobertura (SonarCloud)
├── docs/
│   └── PLANEJAMENTO.md             # Este documento
├── backend/                        # NestJS + Prisma ORM
│   ├── Dockerfile                  # Multi-stage build para Heroku Container
│   ├── prisma/
│   │   ├── schema.prisma           # Modelos derivados do DER
│   │   └── seed.ts                 # Seed do Administrador inicial
│   └── src/
│       ├── auth/                   # Login JWT, Guards e Decorator @Roles()
│       ├── users/                  # Gestão de usuários (ADMIN)
│       ├── materials/              # Materiais + RBAC de custos + ajuste de estoque
│       ├── products/               # Produtos + composição (receita) + estoque
│       ├── customers/              # Clientes + histórico de orçamentos
│       ├── quotes/                 # Orçamentos + baixa/estorno transacional + share
│       ├── health/                 # Endpoint público GET /api/v1/health
│       └── prisma/                 # PrismaService global
└── frontend/                       # Angular (standalone) + Tailwind CSS
    └── src/app/
        ├── core/                   # AuthService, JwtInterceptor, RoleGuard, API services
        ├── layout/                 # Shell autenticado com sidebar das 5 abas
        └── features/
            ├── login/              # Tela inicial de login
            ├── materials/          # Aba: Materiais
            ├── products/           # Aba: Produtos
            ├── quotes/             # Aba: Orçamentos + tela de impressão/PDF + WhatsApp
            ├── customers/          # Aba: Clientes + histórico
            └── users/              # Aba: Usuários (somente ADMIN)
```

---

## 8. Arquitetura e Passo a Passo de Deploy (Heroku Container + GitHub Pages + Cloudflare)

Esta seção detalha como publicar o **frontend** em `https://hk.otav.com.br` (GitHub Pages) e o **backend** em `https://hk.otav.com.br/api/v1` (container no Heroku), roteados sob o mesmo domínio via Cloudflare.

### 8.1 Arquitetura de Roteamento no Mesmo Subdomínio (`hk.otav.com.br`)

```mermaid
flowchart LR
    User(["Usuário (Navegador)"]) -->|"HTTPS hk.otav.com.br"| CF["Cloudflare (DNS Proxied + SSL)"]

    CF -->|"/* (Frontend SPA)"| GHP["GitHub Pages (usuario.github.io)"]
    CF -->|"/api/v1* (Worker Route)"| Worker["Cloudflare Worker (hk-api-proxy)"]
    Worker -->|"HTTPS Proxy (Host: *.herokuapp.com)"| Heroku["Heroku Container (NestJS API)"]
    Heroku -->|"SSL (DATABASE_URL)"| PG[("Heroku Postgres (essential-0)")]
```

> **Por que usar um Cloudflare Worker para `/api/v1`?**
> Um registro DNS (`CNAME hk`) só pode apontar para uma única origem (neste caso, o GitHub Pages). No plano gratuito da Cloudflare, *Origin Rules* não permitem sobrescrever o host de destino (recurso exclusivo de planos Enterprise). Um **Cloudflare Worker** (gratuito até 100.000 requisições/dia) associado apenas à rota `hk.otav.com.br/api/v1*` redireciona as chamadas de API para o container da Heroku de forma transparente, mantendo frontend e backend na **mesma origem** (sem problemas de CORS em produção) e dispensando domínio customizado na Heroku.

---

### 8.2 Passo 1 — Criar e Configurar o Backend (Heroku Container + PostgreSQL)

1. Autentique-se no Heroku CLI, crie a nova aplicação e defina o stack para **container**:
   ```bash
   heroku login
   heroku create hk-management-api --region us
   heroku stack:set container -a hk-management-api
   ```
   *(Se o nome `hk-management-api` já existir globalmente na Heroku, escolha outro nome único, ex.: `hk-otav-api`.)*
2. Anote a URL gerada pela Heroku (ex.: `https://hk-management-api-xxxxxxxxxxxx.herokuapp.com`):
   ```bash
   heroku info -a hk-management-api
   ```
3. Adicione o banco de dados PostgreSQL no plano mais econômico (`essential-0`):
   ```bash
   heroku addons:create heroku-postgresql:essential-0 -a hk-management-api
   ```
   A variável `DATABASE_URL` será injetada automaticamente pela Heroku.
4. Gere um segredo JWT forte e configure as variáveis de ambiente:
   ```bash
   openssl rand -hex 32
   ```
   ```bash
   heroku config:set \
     NODE_ENV=production \
     JWT_SECRET="<CHAVE_GERADA_ACIMA>" \
     JWT_EXPIRES_IN=8h \
     CORS_ORIGIN="https://hk.otav.com.br" \
     ADMIN_NAME="Administrador" \
     ADMIN_EMAIL="admin@otav.com.br" \
     ADMIN_PHONE="(00) 00000-0000" \
     ADMIN_PASSWORD="<SENHA_FORTE_ADMIN>" \
     -a hk-management-api
   ```
5. **Requisitos obrigatórios no código do backend para Heroku Container:**
   - **Porta e host (`backend/src/main.ts`):** a Heroku injeta a porta dinamicamente em `process.env.PORT`; o NestJS deve escutar em `0.0.0.0`, usar prefixo global `api/v1` e habilitar `trust proxy`:
     ```ts
     app.set('trust proxy', 1);
     app.setGlobalPrefix('api/v1');
     await app.listen(process.env.PORT || 3000, '0.0.0.0');
     ```
   - **SSL no Heroku Postgres:** a conexão com o Heroku Postgres exige TLS com certificado autoassinado pela AWS/Heroku. Ao configurar Prisma/PostgreSQL em produção, assegure compatibilidade SSL (ex.: `ssl: { rejectUnauthorized: false }` no adapter `pg` ou parâmetro `?sslmode=no-verify` / `sslmode=require` conforme a versão do Prisma).
   - **Cache HTTP:** incluir `Cache-Control: no-store` nas respostas autenticadas para evitar qualquer cache indevido em proxies intermediários.
   - **Endpoint de saúde:** expor `GET /api/v1/health` (público) retornando `{ "status": "ok" }` para validar deploy e proxy.
6. **Arquivos de container no repositório:**
   - `heroku.yml` (na raiz do repositório) — realiza o build do `backend/Dockerfile` e executa as migrations automaticamente na fase `release` antes de promover o container:
     ```yaml
     build:
       docker:
         web: backend/Dockerfile
     release:
       image: web
       command:
         - npx prisma migrate deploy
     ```
   - `backend/Dockerfile` (multi-stage build com Node 22/24 Alpine, `prisma generate`, `npm run build` e execução de `node dist/main.js` respeitando `$PORT`).
7. **Fazer o deploy e rodar o seed inicial:**
   - Conecte o remote da Heroku (ou configure **Deploy -> GitHub** no painel da Heroku apontando para a branch `main`) e envie:
     ```bash
     heroku git:remote -a hk-management-api
     git push heroku main
     ```
   - *(Alternativa manual via Container Registry, caso não use `git push heroku`:)*
     ```bash
     heroku container:login
     cd backend
     heroku container:push web -a hk-management-api
     heroku container:release web -a hk-management-api
     heroku run npx prisma migrate deploy -a hk-management-api
     ```
   - Execute o seed do administrador inicial (apenas no primeiro deploy):
     ```bash
     heroku run npx prisma db seed -a hk-management-api
     ```
   - Valide diretamente na URL da Heroku:
     ```bash
     curl -i https://<SEU_APP_HEROKU>.herokuapp.com/api/v1/health
     ```

---

### 8.3 Passo 2 — Configurar o Frontend (Angular) e Deploy no GitHub Pages

1. **Configuração de ambiente do Angular (`frontend/src/environments/environment.prod.ts`):**
   - Defina `apiUrl: '/api/v1'` (caminho relativo na mesma origem `https://hk.otav.com.br/api/v1`).
   - Em desenvolvimento (`environment.ts`), mantenha `apiUrl: 'http://localhost:3000/api/v1'`.
2. **Arquivos exigidos pelo GitHub Pages para Angular SPA + domínio customizado:**
   - Build com `--base-href /` (pois o sistema roda na raiz de `hk.otav.com.br/`).
   - Copiar `index.html` para `404.html` na pasta publicada (`dist/.../browser/`), garantindo que atualizar a página em rotas como `/orcamentos` ou `/materiais` recarregue o Angular sem erro 404.
   - Criar o arquivo `CNAME` contendo exatamente `hk.otav.com.br` e o arquivo vazio `.nojekyll` na pasta publicada.
3. **Job de deploy automático do frontend (integrado em `.github/workflows/cd.yml` após CI + Quality Gate + deploy do backend, conforme [Seção 9.5](#95-detalhamento-das-etapas-do-cd-githubworkflowscdyml)):**
   ```yaml
   name: Deploy Frontend to GitHub Pages

   on:
     push:
       branches: [main]
       paths:
         - 'frontend/**'
         - '.github/workflows/deploy-frontend.yml'
     workflow_dispatch:

   permissions:
     contents: read
     pages: write
     id-token: write

   concurrency:
     group: pages
     cancel-in-progress: true

   jobs:
     build:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v4
         - uses: actions/setup-node@v4
           with:
             node-version: 22
             cache: npm
             cache-dependency-path: frontend/package-lock.json
         - name: Install dependencies
           working-directory: frontend
           run: npm ci
         - name: Build Angular (production)
           working-directory: frontend
           run: npx ng build --configuration production --base-href /
         - name: Prepare GitHub Pages files (SPA fallback + CNAME)
           run: |
             OUT_DIR="frontend/dist/hk-management-frontend/browser"
             cp "$OUT_DIR/index.html" "$OUT_DIR/404.html"
             touch "$OUT_DIR/.nojekyll"
             echo "hk.otav.com.br" > "$OUT_DIR/CNAME"
         - uses: actions/upload-pages-artifact@v3
           with:
             path: frontend/dist/hk-management-frontend/browser

     deploy:
       needs: build
       runs-on: ubuntu-latest
       environment:
         name: github-pages
         url: ${{ steps.deployment.outputs.page_url }}
       steps:
         - id: deployment
           uses: actions/deploy-pages@v4
   ```
4. **Ativar GitHub Pages no repositório:**
   - Acesse **GitHub -> Repositório -> Settings -> Pages**.
   - Em **Build and deployment -> Source**, selecione **GitHub Actions**.
   - Faça push na `main` (ou rode o workflow manualmente na aba **Actions**) para gerar a primeira publicação.

---

### 8.4 Passo 3 — Configurar DNS na Cloudflare e Domínio Customizado no GitHub Pages

> **Ordem crítica para o SSL funcionar sem erros:** comece com o registro DNS em **DNS only (nuvem cinza)** para o GitHub Pages emitir o certificado TLS do domínio `hk.otav.com.br`, e só depois ative **Proxied (nuvem laranja)** na Cloudflare.

1. **Confirmar a zona na Cloudflare:**
   - Acesse `https://dash.cloudflare.com` e verifique se `otav.com.br` está com status **Active** (nameservers da Cloudflare já configurados no registrador do domínio, ex.: Registro.br).
2. **Criar o registro DNS apontando para o GitHub Pages (Nuvem Cinza inicialmente):**
   - Em **Cloudflare -> otav.com.br -> DNS -> Records -> Add record**:
     - **Type:** `CNAME`
     - **Name:** `hk`
     - **Target:** `<SEU_USUARIO_GITHUB>.github.io` *(substitua pelo usuário/organização dono do repositório)*
     - **Proxy status:** **DNS only (nuvem cinza)**
     - Clique em **Save**.
3. **Vincular o domínio customizado no GitHub Pages:**
   - Em **GitHub -> Repositório -> Settings -> Pages -> Custom domain**, informe:
     `hk.otav.com.br`
   - Clique em **Save** e aguarde a verificação de DNS ficar concluída (verde).
   - Assim que o certificado Let's Encrypt for provisionado pelo GitHub (pode levar alguns minutos), marque **Enforce HTTPS**.
   - Teste no navegador se `https://hk.otav.com.br` já abre normalmente com cadeado HTTPS.
4. **Ativar o Proxy da Cloudflare e configurar SSL/TLS:**
   - Em **Cloudflare -> otav.com.br -> SSL/TLS -> Overview**, selecione o modo **Full (strict)** *(ou **Full** caso queira evitar qualquer falha na renovação automática do certificado do GitHub)*.
   - Em **Cloudflare -> otav.com.br -> SSL/TLS -> Edge Certificates**, ative **Always Use HTTPS**.
   - Em **Cloudflare -> otav.com.br -> DNS -> Records**, edite o registro `CNAME hk` e mude **Proxy status** para **Proxied (nuvem laranja)**.
   - *(Este passo é obrigatório: o Cloudflare Worker do Passo 4 só intercepta requisições quando o registro está com a nuvem laranja ativada.)*

---

### 8.5 Passo 4 — Configurar o Cloudflare Worker para Rotear `/api/v1` ao Heroku

1. Em **Cloudflare Dashboard**, acesse **Compute (Workers) -> Workers & Pages -> Create -> Create Worker**.
2. Dê o nome `hk-api-proxy`, clique em **Deploy** e depois em **Edit code**.
3. Substitua o código do Worker pelo script abaixo e clique em **Deploy**:
   ```javascript
   export default {
     async fetch(request, env) {
       const incomingUrl = new URL(request.url);
       const targetUrl = new URL(
         incomingUrl.pathname + incomingUrl.search,
         env.HEROKU_ORIGIN
       );

       const headers = new Headers(request.headers);
       headers.set('Host', targetUrl.host);
       headers.set('X-Forwarded-Host', incomingUrl.host);
       headers.set('X-Forwarded-Proto', 'https');

       const proxyRequest = new Request(targetUrl.toString(), {
         method: request.method,
         headers,
         body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
         redirect: 'manual',
       });

       return fetch(proxyRequest);
     },
   };
   ```
4. **Configurar a variável de ambiente do Worker:**
   - Acesse **Worker `hk-api-proxy` -> Settings -> Variables and Secrets -> Add**:
     - **Type:** `Text`
     - **Variable name:** `HEROKU_ORIGIN`
     - **Value:** `https://<SEU_APP_HEROKU>.herokuapp.com` *(sem barra `/` no final)*
   - Clique em **Deploy / Save**.
5. **Vincular a rota `/api/v1*` ao Worker:**
   - Acesse **Worker `hk-api-proxy` -> Settings -> Domains & Routes -> Add -> Route** *(ou em **otav.com.br -> Workers Routes -> Add route**)*:
     - **Zone:** `otav.com.br`
     - **Route:** `hk.otav.com.br/api/v1*`
     - **Worker:** `hk-api-proxy`
   - Salve a rota.

---

### 8.6 Passo 5 — Checklist de Validação Pós-Deploy

1. **Saúde da API pelo domínio final (via Cloudflare Worker -> Heroku):**
   ```bash
   curl -i https://hk.otav.com.br/api/v1/health
   ```
   Esperado: HTTP `200 OK` com `{ "status": "ok" }`.
2. **Frontend no GitHub Pages + Fallback de SPA:**
   - Abrir `https://hk.otav.com.br` -> deve carregar a tela de login via HTTPS.
   - Pressionar `F5` na URL `https://hk.otav.com.br/login` -> deve recarregar a tela normalmente (sem página 404 do GitHub).
3. **Fluxo de Login End-to-End:**
   - Fazer login com o e-mail e senha do `ADMIN` criados no seed.
   - No DevTools (aba Network), confirmar que a chamada `POST https://hk.otav.com.br/api/v1/auth/login` retorna `200 OK` na mesma origem (sem erro de CORS).
4. **Logs e Billing no Heroku:**
   - Acompanhar logs em tempo real para confirmar que não há erros de conexão SSL com o Postgres:
     ```bash
     heroku logs --tail -a hk-management-api
     ```
   - Confirmar que apenas o novo app e o banco `essential-0` estão ativos na conta Heroku.

---

## 9. Pipeline de CI/CD, Quality Gate e Estratégia de Verificações

O pipeline de **CI (Integração Contínua)** e **CD (Entrega/Deploy Contínuo)** será implementado com **GitHub Actions**, padronizado com **Vitest** para testes unitários e de integração (backend e frontend), e governado por **Branch Protection Rules** nas branches `develop` e `main`.

### 9.1 Hierarquia e Fluxo de Branches (`feature/*` -> `develop` -> `main`)

```mermaid
flowchart LR
    Feat["feature/* ou fix/*"] -->|"PR para develop"| Dev["develop (Integração / Sem Deploy)"]
    Dev -->|"CI Completo + Quality Gate"| DevOK{"CI Verde?"}
    DevOK -- "Sim" --> PRMain["PR: develop -> main"]
    PRMain -->|"CI Completo + Quality Gate + Revisão"| Main["main (Produção - Somente via PR)"]
    Main -->|"Merge aprovado dispara CD"| Prod(["Deploy Automático: Heroku + GitHub Pages"])
```

| Branch | Papel | Regras de Proteção e CI/CD |
|---|---|---|
| **`feature/*` / `fix/*`** | Desenvolvimento isolado de novas funcionalidades e correções | Criadas sempre a partir da `develop`; integradas via PR para `develop`. |
| **`develop`** | Branch principal de desenvolvimento e integração contínua | **Sem ambiente de deploy (CD não roda nesta branch).** Todo `push` ou `pull_request` para `develop` executa **todos os estágios do CI + Quality Gate** obrigatoriamente. |
| **`main`** | Branch estável de produção | **Aceita alterações exclusivamente via Pull Request** (push direto bloqueado, normalmente via PR `develop -> main`). Exige **CI + Quality Gate 100% aprovados** antes do merge; **todo PR aprovado e mergeado na `main` dispara automaticamente o pipeline de CD** para produção (`https://hk.otav.com.br`). |

> **Configuração de Branch Protection no GitHub (`Settings -> Branches`):**
> - **`main`:** ativar *Require a pull request before merging*, *Require status checks to pass before merging* (todos os jobs do CI + `quality-gate`), *Require branches to be up to date before merging* e bloquear *force push* / *push direto*.
> - **`develop`:** ativar *Require status checks to pass before merging* (todos os jobs do CI + `quality-gate`) e bloquear *force push*.

---

### 9.2 Visão Geral do Fluxo CI/CD

```mermaid
flowchart TD
    TriggerDev(["PR ou Push na develop"]) --> Stage1
    TriggerPRMain(["PR develop -> main"]) --> Stage1
    TriggerMergeMain(["Merge de PR aprovado na main"]) --> Stage1

    subgraph CI["Pipeline de CI (.github/workflows/ci.yml)"]
        subgraph Stage1["Estágio 1 - Verificação Estática e Segurança (Paralelo)"]
            S1A["Backend: ESLint, Prettier, tsc, prisma validate, npm audit"]
            S1B["Frontend: ESLint, Prettier, ng build prod, npm audit"]
            S1C["Segurança Estática: Gitleaks, Hadolint, CodeQL / SAST"]
        end

        subgraph Stage2["Estágio 2 - Testes Unitários (Paralelo)"]
            S2A["Backend: Vitest + unplugin-swc + Coverage (lcov)"]
            S2B["Frontend: Vitest (Angular) + Coverage (lcov)"]
        end

        subgraph Stage3["Estágio 3 - Testes de Integração"]
            S3A["Service Postgres 16 + prisma migrate deploy + Vitest/Supertest"]
        end

        subgraph Stage4["Estágio 4 - Container e Verificação Dinâmica"]
            S4A["Docker Build (backend) + Trivy Image Scan"]
            S4B["Stack Efêmera: Playwright E2E + OWASP ZAP Baseline (DAST)"]
            S4A --> S4B
        end

        subgraph Stage5["Estágio 5 - Quality Gate"]
            QG{"Quality Gate Aprovado? (SonarCloud + Thresholds + 0 Erros)"}
        end

        Stage1 --> Stage2
        Stage1 --> Stage3
        Stage2 --> Stage4
        Stage3 --> Stage4
        Stage4 --> QG
    end

    QG -- "Reprovado" --> Fail(["Bloquear Merge / Abortar Deploy"])
    QG -- "Aprovado (develop ou PR aberto)" --> NoCD(["Validado (Sem Deploy)"])
    QG -- "Aprovado (Merge na main)" --> CD_Back

    subgraph CD["Pipeline de CD (.github/workflows/cd.yml) - Somente branch main"]
        CD_Back["1. Deploy Backend (Heroku Container + migrate deploy)"]
        CD_Smoke1{"2. Smoke Test API (/api/v1/health == 200)?"}
        CD_Rollback["Rollback automático no Heroku (heroku rollback)"]
        CD_Front["3. Build e Deploy Frontend (GitHub Pages + 404.html + CNAME)"]
        CD_Smoke2["4. Smoke Test Final (https://hk.otav.com.br + /api/v1/health)"]

        CD_Back --> CD_Smoke1
        CD_Smoke1 -- "Falhou" --> CD_Rollback
        CD_Smoke1 -- "OK" --> CD_Front
        CD_Front --> CD_Smoke2
    end

    CD_Smoke2 --> Done(["Deploy em Produção Concluído"])
```

---

### 9.3 Matriz de Verificações e Ferramentas

| Categoria | Objetivo | Ferramentas | Escopo Principal |
|---|---|---|---|
| **Verificação Estática (Código e Tipos)** | Garantir padrão de código, tipagem estrita, integridade do schema e build limpo antes de executar testes | **ESLint** (`@typescript-eslint`, `angular-eslint`), **Prettier**, **TypeScript (`tsc --noEmit`)**, **Angular CLI (`ng build`)**, **Prisma CLI (`prisma validate`)**, **Hadolint** (`Dockerfile`) | `backend/`, `frontend/`, `schema.prisma`, `backend/Dockerfile` |
| **Verificação Estática de Segurança (SAST / SCA / Secrets)** | Detectar vulnerabilidades no código-fonte, bibliotecas vulneráveis e credenciais vazadas | **SonarCloud** (SAST + qualidade), **GitHub CodeQL**, **Gitleaks** (segredos), **`npm audit`** (SCA), **Trivy** (filesystem e imagem Docker) | Todo o repositório e imagem Docker do backend |
| **Testes Unitários** | Validar regras de negócio e componentes de forma isolada, rápida e determinística | **Vitest** + `unplugin-swc` + `@vitest/coverage-v8` (`@nestjs/testing`) no backend; **Vitest** (`@angular/build:unit-test` / `@analogjs/vitest-angular` + `@vitest/coverage-v8`) no frontend | Serviços de domínio, cálculo de preços/descontos, filtro RBAC, guards, interceptors e formulários |
| **Testes de Integração** | Validar contratos HTTP, autenticação JWT, RBAC real, transações de estoque e integridade do PostgreSQL | **Vitest + Supertest** (`vitest.integration.config.ts`) + **PostgreSQL 16** (service container no GitHub Actions) | Fluxos ponta a ponta da API (`/auth`, `/users`, `/materials`, `/products`, `/customers`, `/quotes`) |
| **Verificação Dinâmica (E2E e DAST)** | Validar o sistema **em execução real** (navegador + rede + segurança de runtime) | **Playwright** (E2E) e **OWASP ZAP Baseline Scan** (`zaproxy/action-baseline`, DAST) | Stack completa efêmera (`Postgres` + container `NestJS` + `Angular` compilado) |
| **Quality Gate** | Impor critérios objetivos e bloqueantes de qualidade e segurança antes do merge e do CD | **SonarCloud Quality Gate** + **GitHub Actions Status Checks** + **Branch Protection Rules** | Cobertura, duplicação, bugs, code smells, vulnerabilidades e status de todos os testes |

---

### 9.4 Detalhamento das Etapas do CI (`.github/workflows/ci.yml`)

Acionado em `push` e `pull_request` direcionados às branches `develop` e `main`.

#### Estágio 1 — Verificação Estática e Segurança de Código
Executado em paralelo logo no início para dar feedback rápido (*fail fast*):

1. **Job `static-backend`:**
   - `npm ci` (instalação reprodutível via `package-lock.json`).
   - `npx prisma validate` (valida sintaxe e relações do `schema.prisma`).
   - `npm run lint` (ESLint com zero warnings permitidos: `--max-warnings=0`).
   - `npm run format:check` (`prettier --check`).
   - `npx tsc --noEmit` (checagem estrita de tipos).
   - `npm run build` (garante compilação NestJS sem erros).
   - `npm audit --omit=dev --audit-level=high` (bloqueia vulnerabilidades `High`/`Critical` em dependências de produção).
2. **Job `static-frontend`:**
   - `npm ci`, `npm run lint` (`angular-eslint`), `npm run format:check`.
   - `npx ng build --configuration production --base-href /` (valida templates Angular, AOT, budgets de bundle e TypeScript).
   - `npm audit --omit=dev --audit-level=high`.
3. **Job `security-static`:**
   - **Gitleaks (`gitleaks/gitleaks-action`):** varre commits/diff em busca de tokens, senhas ou chaves JWT expostas.
   - **Hadolint (`hadolint/hadolint-action`):** valida boas práticas e segurança em `backend/Dockerfile`.
   - **GitHub CodeQL (`github/codeql-action`):** análise SAST para JavaScript/TypeScript (injeção, XSS, desserialização insegura, falhas de autenticação).

#### Estágio 2 — Testes Unitários (`Vitest`)
Executado em paralelo entre backend e frontend com **Vitest**, gerando relatórios de cobertura via `@vitest/coverage-v8` em formato `lcov.info`:

1. **Job `unit-backend` (`Vitest + unplugin-swc`):**
   - Comando: `npm run test:cov` (`vitest run --coverage`).
   - Utiliza `unplugin-swc` no `vitest.config.ts` para suporte completo a decorators e `emitDecoratorMetadata` do NestJS, mantendo execução ultrarrápida.
   - Casos obrigatórios cobertos:
     - **Materiais:** cálculo `totalValue = unitCost + expenseValue + profitValue`; serialização/DTO garantindo remoção de `unitCost`, `expenseValue` e `profitValue` para `OPERATOR`.
     - **Produtos:** recálculo de `materialsTotalValue` a partir da receita (`product_materials`) e preservação de `salePrice` editável.
     - **Orçamentos:** cálculo de `productsSubtotal`, `materialsSubtotal`, desconto `FIXED` e `PERCENT` (com piso em `0`), máquina de estados válida/inválida, lógica de prioridade de baixa de estoque (pronto -> receita sob encomenda -> avulsos) e geração de `stockAlerts[]` (`LOW_STOCK` / `NEGATIVE_STOCK`).
     - **Auth/RBAC:** `JwtAuthGuard` e `RolesGuard`.
2. **Job `unit-frontend` (`Vitest` no Angular):**
   - Comando: `npm run test:cov` (`ng test --watch=false --coverage` com runner `vitest` / `vitest run --coverage`, rodando sem dependência de navegador Karma).
   - Casos obrigatórios cobertos:
     - `AuthGuard`, `RoleGuard` (bloqueio da aba Usuários para `OPERATOR`), `JwtInterceptor` (injeção de `Bearer` e tratamento de `401`).
     - Serviços de formatação monetária BRL, montagem do texto/link WhatsApp e cálculos reativos nos formulários de Material, Produto e Orçamento.

#### Estágio 3 — Testes de Integração (`Vitest + Supertest`)
Executa contra um banco **PostgreSQL 16 real e isolado** no próprio runner do GitHub Actions (`services: postgres`):

1. **Job `integration-backend` (`Vitest + Supertest`):**
   - Sobe `postgres:16-alpine` com healthcheck (`pg_isready`).
   - Executa `npx prisma migrate deploy` e `npx prisma db seed`.
   - Executa `npm run test:integration` (`vitest run --config vitest.integration.config.ts`, com `fileParallelism: false` para garantir isolamento determinístico de estado no PostgreSQL entre suítes):
     - Autenticação (`POST /api/v1/auth/login` válido, inválido e usuário inativo; `GET /api/v1/auth/me`).
     - Controle de acesso real: `OPERATOR` recebe `403` em `/users` e `POST/PATCH/DELETE /materials`, consegue ajustar estoque via `PATCH /materials/:id/stock` e **nunca** recebe `unitCost`, `expenseValue` ou `profitValue` nas respostas de `GET /materials`.
     - **Cenário completo do Terço + 2 Pérolas extras:** cadastro de materiais -> criação do produto Terço -> cadastro de cliente -> criação do orçamento com `1 Terço + 2 Pérolas` -> alteração de preço de um material comprovando que o produto atualiza `materialsTotalValue`, mas o orçamento salvo mantém o **snapshot** -> aprovação do orçamento (`PATCH /quotes/:id/status`) verificando baixa exata de estoque + `stockAlerts[]` + registros em `stock_movements` -> cancelamento do orçamento aprovado verificando estorno exato (`QUOTE_CANCELLATION_REVERSAL`).
     - Integridade referencial: retorno `409 Conflict` ao tentar excluir cliente/material/produto com vínculos.
     - Sanitização do endpoint `GET /api/v1/quotes/:id/share` (garantindo ausência de custos/despesas/lucros internos).

#### Estágio 4 — Build de Container, Scan de Imagem e Verificação Dinâmica
Valida o artefato final de produção em execução real:

1. **Build e Segurança de Container (`Docker + Trivy`):**
   - Constrói a imagem `backend/Dockerfile` (`docker build -t hk-api:ci ./backend`).
   - Executa **Trivy (`aquasecurity/trivy-action`)** sobre `hk-api:ci` falhando em vulnerabilidades `HIGH` ou `CRITICAL` (`exit-code: 1`, `ignore-unfixed: true`).
2. **Ambiente Efêmero Integrado:**
   - Sobe container `postgres:16-alpine`, aplica `prisma migrate deploy` + `seed`, sobe o container `hk-api:ci` na porta `3000` e serve o bundle de produção do Angular (`dist/.../browser`) com proxy `/api/v1` para o container da API (simulando exatamente o comportamento de produção com Cloudflare Worker).
3. **Testes E2E (`Playwright`):**
   - Executa a suíte em `e2e/` com Chromium headless:
     - Redirecionamento automático para `/login` quando não autenticado.
     - Login como `ADMIN`: visibilidade das 5 abas e dos campos de custo/despesa/lucro em Materiais.
     - Login como `OPERATOR`: ausência da aba Usuários e ausência de campos de custo/despesa/lucro em Materiais.
     - Fluxo de criação, aprovação (com exibição de alertas de estoque), visualização de impressão/PDF e geração de link WhatsApp de um orçamento.
4. **Análise Dinâmica de Segurança — DAST (`OWASP ZAP Baseline`):**
   - Executa `zaproxy/action-baseline` apontando para `http://localhost:3000/api/v1` (e especificação OpenAPI/Swagger gerada no ambiente de CI).
   - Verifica cabeçalhos de segurança HTTP (`Helmet`: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), `Cache-Control: no-store`, ausência de stack traces em respostas de erro (`4xx`/`5xx`) e proteções básicas contra XSS/SQLi/exposição indevida.
   - Publica o relatório HTML/Markdown do ZAP como artefato do workflow.

#### Estágio 5 — Quality Gate (Bloqueante)
O job `quality-gate` consolida os resultados de cobertura (`backend/coverage/lcov.info` e `frontend/coverage/lcov.info`), executa o **SonarCloud Scan** (`SonarSource/sonarqube-scan-action`) e aguarda o veredito do **SonarCloud Quality Gate** (`SonarSource/sonarqube-quality-gate-action`).

**Critérios mínimos obrigatórios do Quality Gate (aplicados tanto na `develop` quanto na `main`):**

| Métrica / Verificação | Limite Obrigatório | Comportamento ao Falhar |
|---|---|---|
| Lint (`ESLint`), Formatação (`Prettier`), Tipagem (`tsc`) e Build | **0 erros** (e `0 warnings` no lint) | Bloqueia merge e CD |
| Testes Unitários (`Vitest`), Integração (`Vitest + Supertest`) e E2E (`Playwright`) | **100% aprovados** | Bloqueia merge e CD |
| Cobertura de código (código novo e serviços críticos de domínio) | **>= 80%** linhas / **>= 75%** branches | Bloqueia merge e CD |
| Duplicação de código (código novo — SonarCloud) | **< 3%** | Bloqueia merge e CD |
| Ratings SonarCloud (Reliability, Security, Maintainability) | **Nota A** (0 Bugs, 0 Vulnerabilities) | Bloqueia merge e CD |
| Segredos vazados (`Gitleaks`) | **0 ocorrências** | Bloqueia merge e CD |
| Vulnerabilidades de dependências e imagem (`npm audit` + `Trivy`) | **0 Critical / 0 High** (com fix disponível) | Bloqueia merge e CD |
| DAST (`OWASP ZAP Baseline`) | **0 alertas High** | Bloqueia merge e CD |

---

### 9.5 Detalhamento das Etapas do CD (`.github/workflows/cd.yml`)

O pipeline de **CD** roda **exclusivamente** quando um Pull Request aprovado (vindo da `develop`) é mergeado na branch `main` (ou via `workflow_dispatch` manual na `main`), **nunca** na `develop`, e somente após o **CI + Quality Gate** terem sido concluídos com sucesso para o commit (`workflow_run` vinculado ao `ci.yml` com `conclusion == 'success'` na branch `main`).

Os dois jobs de produção (`deploy-backend` e `deploy-frontend`) usam o **GitHub Environment `PRD`**. Isso separa as credenciais e variáveis de produção do repositório e permite criar posteriormente um ambiente `TQS` sem reutilizar ou sobrescrever os valores de `PRD`. O ambiente `PRD` deve aceitar deployments somente de branches protegidas, mantendo a `main` como única origem efetiva do CD:

1. **Etapa 1 — Deploy do Backend (Heroku Container Registry):**
   - Autentica no registry da Heroku com `HEROKU_API_KEY`.
   - Faz build e push da imagem do `backend/Dockerfile` (`heroku container:push web -a $HEROKU_APP_NAME`).
   - Promove o container (`heroku container:release web -a $HEROKU_APP_NAME`) e executa migrations com segurança (`heroku run npx prisma migrate deploy -a $HEROKU_APP_NAME` — ou automaticamente via `heroku.yml` release phase).
2. **Etapa 2 — Smoke Test Pós-Deploy da API + Rollback Automático:**
   - Executa chamadas HTTP com retry (até 5 tentativas com intervalo de 5s) em:
     - `GET https://<HEROKU_APP>.herokuapp.com/api/v1/health`
     - `GET https://hk.otav.com.br/api/v1/health`
   - Se qualquer endpoint não retornar HTTP `200 OK` com `{ "status": "ok" }`, o workflow aciona rollback automático (`heroku rollback -a $HEROKU_APP_NAME`) e interrompe o deploy do frontend.
3. **Etapa 3 — Deploy do Frontend (GitHub Pages):**
   - Executa somente após o backend estar saudável (`needs: deploy-backend`).
   - Compila o Angular (`npx ng build --configuration production --base-href /`), copia `index.html` para `404.html`, cria `.nojekyll` e `CNAME` (`hk.otav.com.br`) e publica via `actions/upload-pages-artifact` + `actions/deploy-pages`.
4. **Etapa 4 — Smoke Test Final em Produção:**
   - Verifica `GET https://hk.otav.com.br` (HTTP `200 OK`), `GET https://hk.otav.com.br/login` (SPA fallback funcional) e `GET https://hk.otav.com.br/api/v1/health` (integração final via Cloudflare Worker).

#### Environment, secrets e variables necessários no GitHub

1. Acesse **Repository -> Settings -> Environments -> New environment** e crie `PRD`.
2. Em **Deployment branches and tags**, selecione **Protected branches only** (a branch `main` deve estar protegida).
3. Dentro do environment `PRD`, abra **Environment secrets / Environment variables** e configure:

| Secret / Variable | Tipo no `PRD` | Uso |
|---|---|---|
| `HEROKU_API_KEY` | Environment secret | Autenticação do GitHub Actions no Heroku Container Registry e CLI |
| `HEROKU_APP_NAME` | Environment variable | Nome do app de produção na Heroku (ex.: `hk-management-api`) |
| `HEROKU_ORIGIN` | Environment variable | URL direta do app Heroku para smoke test (ex.: `https://hk-management-api.herokuapp.com`) |

O `SONAR_TOKEN` continua sendo um **secret do repositório**, pois é consumido pelo CI e não representa credencial de deploy. Secrets de ambiente têm precedência sobre secrets de repositório com o mesmo nome, portanto mova `HEROKU_API_KEY` do nível do repositório para `PRD` para evitar dependência acidental entre ambientes.

Quando o `TQS` for criado, repita a configuração em **Settings -> Environments -> TQS** usando app, banco e credenciais próprios. O workflow poderá selecionar `PRD` ou `TQS` por evento/entrada, sem colocar credenciais no arquivo YAML.
