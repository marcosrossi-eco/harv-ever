# Harv Ever — Prognóstico de Demanda & Planejamento de Produção

Aplicação web desenvolvida para a marca **Harv Ever** (chinelos de estilo popular) com foco em organização de catálogo por grade, importação/exportação CSV e Excel, busca semântica em banco vetorial complementar, previsão estatística de demanda (30, 60 e 90 dias) e planejamento exato de produção por tamanho.

---

## 1. Arquitetura e Tecnologias

- **Frontend & API:** Next.js 15 (App Router), React 19, TypeScript estrito, Tailwind CSS e Lucide Icons.
- **Banco Estruturado:** SQLite nativo do Node.js v24 (`node:sqlite` / `DatabaseSync`) armazenado em `./data/harv-ever.db` com tabelas para produtos (`products`), vetores (`product_vectors`), vendas (`sales`), planos de produção (`production_plans`) e auditoria de previsões (`forecast_runs`).
- **Banco Vetorial Complementar:** Embeddings locais determinísticos de 256 dimensões (`src/lib/vector-store.ts`) normalizados em L2 com expansão de sinônimos do setor calçadista e trigramas morfológicos em português, persistidos na tabela `product_vectors` e consultados por similaridade de cosseno. A busca vetorial atua exclusivamente na descoberta semântica do catálogo e não substitui os modelos numéricos.
- **Motor Estatístico de Demanda (`src/lib/forecasting.ts`):**
  - *Baseline explicável:* Suavização Exponencial Simples (SES).
  - *Modelo comparativo (quando histórico >= 42 dias):* Holt-Winters Aditivo com tendência amortecida e sazonalidade semanal (7 dias).
  - *Validação temporal sem vazamento futuro:* Divisão cronológica estrita (treino no passado, teste nos últimos 7–21 dias) com cálculo de **MAE** e **WMAPE**.
  - Se o histórico for insuficiente (`< 14` dias ou `< 7` dias ativos), o sistema bloqueia a projeção numérica e informa claramente ao usuário.
- **Planejador de Produção (`src/lib/production.ts`):** Distribuição pelo **Método do Maior Resto (Hamilton)** garantindo soma inteira idêntica ao lote total informado, separando *Demanda Prevista*, *Estoque Atual* e *Déficit Líquido*, com aviso explícito de revisão humana.
- **Planilhas CSV / Excel (`src/lib/import-export.ts`):** Biblioteca `xlsx` (SheetJS) com validação prévia linha a linha antes de gravar no banco e sanitização contra *formula injection* na exportação.

---

## 2. Grade de Tamanhos Obrigatória

- **Infantil:** `30, 31, 32, 33, 34`
- **Juvenil:** `35, 36, 37, 38, 39`
- **Adulto:** `40, 41, 42, 43, 44`

---

## 3. Segurança e LGPD

- **Credenciais:** Variáveis sensíveis (`HARV_EVER_LGPD_SECRET`, `HARV_EVER_DB_PATH`) isoladas em `.env.local` (baseado em `.env.example`), nunca expostas ao navegador.
- **Validação de Upload:** Aceita apenas `.csv`, `.xlsx` e `.xls` até `5 MB`, bloqueando e reportando erros de grade, datas ou valores antes de persistir no SQLite.
- **LGPD:** Opção ativa por padrão na importação para pseudonimizar identificadores da coluna `cliente` via HMAC-SHA256 (`LGPD-...`) antes da gravação em banco.

---

## 4. Instalação, Configuração e Execução

1. Acesse a pasta do projeto e instale as dependências:
   ```powershell
   cd "c:\Users\89713893034\Desktop\aula antigravity\rep\harv-ever"
   npm.cmd install
   ```
2. (Opcional) Copie `.env.example` para `.env.local` e defina sua chave `HARV_EVER_LGPD_SECRET`.
3. Execute os testes automatizados (grade, importação, distribuição exata, busca vetorial e backtesting):
   ```powershell
   npm.cmd test
   ```
4. Gere o build de produção e inicie o servidor:
   ```powershell
   npm.cmd run build
   npm.cmd run start
   ```
   Ou em modo de desenvolvimento:
   ```powershell
   npm.cmd run dev
   ```
