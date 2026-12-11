"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  Factory,
  FileSpreadsheet,
  Info,
  PackagePlus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { ALL_CATEGORIES, ALL_SIZES, SIZE_GRADE } from "@/lib/sizing";
import { ForecastChart } from "@/components/ForecastChart";
import {
  ForecastHorizon,
  ForecastResult,
  ImportValidationError,
  ProductRecord,
  ProductionPlanOutput,
  SemanticSearchHit,
  SizeCategory,
} from "@/types/harv-ever";

interface LowStockAlert {
  size: number;
  category: SizeCategory;
  currentStock: number;
  predicted30d: number;
  deficit: number;
  leadTimeDays: number | null;
}

interface DashboardPayload {
  products: ProductRecord[];
  allProductsCount: number;
  availableModels: string[];
  availableRegions: string[];
  totalRevenue: number;
  forecast: ForecastResult;
  lowStockAlerts: LowStockAlert[];
  hasDemoData: boolean;
}

type ActiveTab = "forecast" | "production" | "catalog" | "semantic";

export function HarvEverDashboard() {
  const [tab, setTab] = useState<ActiveTab>("forecast");
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [skipSeed, setSkipSeed] = useState(false);

  // Filters
  const [horizon, setHorizon] = useState<ForecastHorizon>(30);
  const [category, setCategory] = useState<SizeCategory | "Todas">("Todas");
  const [sizeFilter, setSizeFilter] = useState<string>("");
  const [modelFilter, setModelFilter] = useState<string>("Todos");
  const [regionFilter, setRegionFilter] = useState<string>("Todas");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");

  // Production planner
  const [totalToProduce, setTotalToProduce] = useState<string>("1200");
  const [prodMode, setProdMode] = useState<"demanda" | "cobertura">("cobertura");
  const [productionPlan, setProductionPlan] =
    useState<ProductionPlanOutput | null>(null);
  const [prodError, setProdError] = useState<string | null>(null);

  // Manual product registration
  const [formCode, setFormCode] = useState("");
  const [formName, setFormName] = useState("");
  const [formModel, setFormModel] = useState("Harv Popular Clássico");
  const [formColor, setFormColor] = useState("Azul");
  const [formMaterial, setFormMaterial] = useState("Borracha EVA");
  const [formCategory, setFormCategory] = useState<SizeCategory>("Infantil");
  const [formSize, setFormSize] = useState<number>(32);
  const [formPrice, setFormPrice] = useState("24.90");
  const [formStock, setFormStock] = useState("100");
  const [formProduced, setFormProduced] = useState("150");
  const [formLeadTime, setFormLeadTime] = useState("7");
  const [formMessage, setFormMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Spreadsheet import
  const [importFile, setImportFile] = useState<File | null>(null);
  const [anonymizeLgpd, setAnonymizeLgpd] = useState(true);
  const [replaceDemoOnImport, setReplaceDemoOnImport] = useState(true);
  const [importErrors, setImportErrors] = useState<ImportValidationError[]>([]);
  const [importStatus, setImportStatus] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Semantic vector search
  const [semanticQuery, setSemanticQuery] = useState(
    "chinelos populares infantis"
  );
  const [semanticHits, setSemanticHits] = useState<SemanticSearchHit[]>([]);
  const [semanticNote, setSemanticNote] = useState<string>("");

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set("horizon", String(horizon));
      qs.set("category", category);
      if (sizeFilter) qs.set("size", sizeFilter);
      if (modelFilter !== "Todos") qs.set("model", modelFilter);
      if (regionFilter !== "Todas") qs.set("region", regionFilter);
      if (startDate) qs.set("startDate", startDate);
      if (endDate) qs.set("endDate", endDate);
      if (skipSeed) qs.set("skipSeed", "1");

      const res = await fetch(`/api/dashboard?${qs.toString()}`);
      if (res.ok) {
        const json = (await res.json()) as DashboardPayload;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [
    horizon,
    category,
    sizeFilter,
    modelFilter,
    regionFilter,
    startDate,
    endDate,
    skipSeed,
  ]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Keep selected size valid when category changes in registration form
  useEffect(() => {
    const allowed = SIZE_GRADE[formCategory];
    if (!allowed.includes(formSize)) {
      setFormSize(allowed[0]);
    }
  }, [formCategory, formSize]);

  async function handleDemoAction(action: "seed_demo" | "clear_all") {
    setSkipSeed(action === "clear_all");
    await fetch("/api/dashboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    setProductionPlan(null);
    await fetchDashboard();
  }

  async function handleCalculateProduction(e: React.FormEvent) {
    e.preventDefault();
    setProdError(null);
    const total = Number(totalToProduce);
    const res = await fetch("/api/production", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        totalToProduce: total,
        horizon,
        category,
        mode: prodMode,
        savePlan: true,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setProdError(json.error || "Erro ao calcular grade de produção.");
      setProductionPlan(null);
      return;
    }
    setProductionPlan(json.plan);
  }

  async function handleExport(format: "csv" | "xlsx") {
    if (!data) return;
    const res = await fetch("/api/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        format,
        forecastRows: data.forecast.bySize,
        productionPlan,
      }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      format === "csv"
        ? "harv-ever-previsao-producao.csv"
        : "harv-ever-previsao-producao.xlsx";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setFormMessage(null);
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: formCode,
        name: formName,
        model: formModel,
        color: formColor,
        material: formMaterial,
        category: formCategory,
        size: formSize,
        unitPrice: Number(formPrice),
        stockQty: Number(formStock),
        producedQty: Number(formProduced),
        leadTimeDays: formLeadTime ? Number(formLeadTime) : null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setFormMessage({ ok: false, text: json.error || "Erro ao cadastrar." });
      return;
    }
    setFormMessage({
      ok: true,
      text: `Produto ${json.product.code} (${json.product.category} Tam. ${json.product.size}) salvo e indexado no banco vetorial.`,
    });
    setFormCode("");
    setFormName("");
    await fetchDashboard();
  }

  async function handleImportUpload(e: React.FormEvent) {
    e.preventDefault();
    setImportErrors([]);
    setImportStatus(null);
    if (!importFile) {
      setImportStatus({
        ok: false,
        text: "Selecione um arquivo .csv ou .xlsx antes de importar.",
      });
      return;
    }

    const fd = new FormData();
    fd.append("file", importFile);
    fd.append("anonymize", String(anonymizeLgpd));
    fd.append("replaceDemo", String(replaceDemoOnImport));

    const res = await fetch("/api/import", {
      method: "POST",
      body: fd,
    });
    const json = await res.json();
    if (!res.ok) {
      setImportStatus({
        ok: false,
        text: json.error || "Falha na validação da planilha.",
      });
      setImportErrors(json.validationErrors || []);
      return;
    }

    setSkipSeed(false);
    setImportStatus({ ok: true, text: json.message });
    setImportFile(null);
    await fetchDashboard();
  }

  async function handleSemanticSearch(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!semanticQuery.trim()) return;
    const res = await fetch(
      `/api/products?semantic=${encodeURIComponent(semanticQuery.trim())}`
    );
    if (res.ok) {
      const json = await res.json();
      setSemanticHits(json.hits || []);
      setSemanticNote(json.note || "");
    }
  }

  useEffect(() => {
    if (tab === "semantic" && semanticHits.length === 0) {
      handleSemanticSearch();
    }
  }, [tab]);

  const forecast = data?.forecast;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="bg-brand-900 text-white border-b border-blue-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="px-2.5 py-1 bg-white text-brand-900 text-xs font-extrabold tracking-wider rounded">
                HARV EVER
              </span>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                Planejamento de Demanda &amp; Grade de Produção
              </h1>
            </div>
            <p className="text-xs text-blue-200 mt-1">
              Chinelos Populares · Grade Infantil (30–34), Juvenil (35–39) e Adulto (40–44)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/"
              className="px-3 py-1.5 bg-white text-brand-900 hover:bg-blue-50 text-xs font-bold rounded inline-flex items-center gap-1.5"
            >
              Ver Site da Marca
            </a>
            <button
              type="button"
              onClick={() => handleDemoAction("seed_demo")}
              className="px-3 py-1.5 bg-blue-800 hover:bg-blue-700 text-xs font-medium rounded inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Recarregar Demo Fictícia
            </button>
            <button
              type="button"
              onClick={() => handleDemoAction("clear_all")}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-medium rounded inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpar Base
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Fictional Demo Disclosure Banner */}
        {data?.hasDemoData && (
          <div
            role="status"
            className="p-3.5 bg-amber-50 border border-amber-300 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950"
          >
            <div className="flex items-start sm:items-center gap-2">
              <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong>DADOS FICTÍCIOS DE DEMONSTRAÇÃO ATIVOS:</strong> Os números exibidos atualmente são simulados para validação da ferramenta. Importe sua planilha real na aba <em>Cadastro &amp; Importação</em> para substituí-los.
              </span>
            </div>
          </div>
        )}

        {/* Global Filters Bar */}
        <section
          aria-label="Filtros do painel"
          className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm"
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div>
              <label
                htmlFor="filter-horizon"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
              >
                Horizonte Previsão
              </label>
              <select
                id="filter-horizon"
                value={horizon}
                onChange={(e) =>
                  setHorizon(Number(e.target.value) as ForecastHorizon)
                }
                className="w-full h-9 px-2.5 border border-slate-300 rounded-md text-xs bg-white"
              >
                <option value={30}>Próximos 30 dias</option>
                <option value={60}>Próximos 60 dias</option>
                <option value={90}>Próximos 90 dias</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-category"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
              >
                Categoria
              </label>
              <select
                id="filter-category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value as SizeCategory | "Todas");
                  setSizeFilter("");
                }}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-md text-xs bg-white"
              >
                <option value="Todas">Todas (30–44)</option>
                <option value="Infantil">Infantil (30–34)</option>
                <option value="Juvenil">Juvenil (35–39)</option>
                <option value="Adulto">Adulto (40–44)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-size"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
              >
                Tamanho
              </label>
              <select
                id="filter-size"
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value)}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-md text-xs bg-white"
              >
                <option value="">Todos</option>
                {(category === "Todas" ? ALL_SIZES : SIZE_GRADE[category]).map(
                  (sz) => (
                    <option key={sz} value={sz}>
                      Tam. {sz}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-model"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
              >
                Modelo
              </label>
              <select
                id="filter-model"
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-md text-xs bg-white"
              >
                <option value="Todos">Todos os modelos</option>
                {data?.availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-region"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
              >
                Região
              </label>
              <select
                id="filter-region"
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="w-full h-9 px-2.5 border border-slate-300 rounded-md text-xs bg-white"
              >
                <option value="Todas">Todas as regiões</option>
                {data?.availableRegions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label
                  htmlFor="filter-start"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
                >
                  De
                </label>
                <input
                  id="filter-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-9 px-1.5 border border-slate-300 rounded-md text-[11px] bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="filter-end"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
                >
                  Até
                </label>
                <input
                  id="filter-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full h-9 px-1.5 border border-slate-300 rounded-md text-[11px] bg-white"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Summary KPI Cards */}
        <section
          aria-label="Resumo de vendas e estoque"
          className="grid grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">
              Vendas no Histórico
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {forecast ? forecast.totalHistoricalQty.toLocaleString("pt-BR") : "—"}{" "}
              <span className="text-xs font-normal text-slate-500">pares</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              {forecast?.historyStart
                ? `${forecast.historyStart} até ${forecast.historyEnd}`
                : "Sem período"}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">
              Receita no Período
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              R${" "}
              {data
                ? data.totalRevenue.toLocaleString("pt-BR", {
                    minimumFractionDigits: 2,
                  })
                : "0,00"}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              {data?.products.length ?? 0} SKU(s) no filtro
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">
              Estoque Atual Total
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {forecast ? forecast.totalCurrentStock.toLocaleString("pt-BR") : "—"}{" "}
              <span className="text-xs font-normal text-slate-500">pares</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              {data?.lowStockAlerts.length ?? 0} alerta(s) de estoque baixo
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">
              Demanda Prevista ({horizon}d)
            </p>
            <p className="text-2xl font-bold text-blue-700 mt-1">
              {forecast?.sufficientData
                ? `${forecast.totalPredictedQty.toLocaleString("pt-BR")} pares`
                : "Insuficiente"}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Confiança:{" "}
              <strong>{forecast?.confidenceLevel ?? "—"}</strong>
            </p>
          </div>
        </section>

        {/* Low Stock Alerts */}
        {data && data.lowStockAlerts.length > 0 && (
          <section className="bg-red-50 border border-red-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-red-900 font-semibold text-sm mb-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              Alertas de Estoque Baixo (abaixo de 60% da demanda prevista em 30 dias)
            </div>
            <div className="flex flex-wrap gap-2">
              {data.lowStockAlerts.map((alert) => (
                <span
                  key={`${alert.category}-${alert.size}`}
                  className="px-3 py-1.5 bg-white border border-red-200 rounded-lg text-xs text-red-900"
                >
                  <strong>
                    {alert.category} Tam. {alert.size}
                  </strong>
                  : estoque {alert.currentStock} vs. prev. 30d{" "}
                  {alert.predicted30d} (déficit {alert.deficit} pares
                  {alert.leadTimeDays !== null
                    ? ` · reposição ${alert.leadTimeDays}d`
                    : ""}
                  )
                </span>
              ))}
            </div>
          </section>
        )}

        {/* Navigation Tabs */}
        <nav
          aria-label="Seções do sistema"
          className="flex flex-wrap gap-2 border-b border-slate-200 pb-2"
        >
          {[
            { id: "forecast", label: "Prognóstico & Gráficos", icon: BarChart3 },
            {
              id: "production",
              label: "Planejamento da Produção",
              icon: Factory,
            },
            {
              id: "catalog",
              label: "Cadastro & Importação CSV/Excel",
              icon: FileSpreadsheet,
            },
            {
              id: "semantic",
              label: "Busca Semântica Vetorial",
              icon: Search,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as ActiveTab)}
                className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                  active
                    ? "bg-brand-700 text-white shadow-sm"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* TAB 1: FORECAST & CHARTS */}
        {tab === "forecast" && forecast && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Série Histórica vs. Demanda Prevista ({horizon} dias)
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Modelo: <strong>{forecast.modelSelected}</strong>
                    {forecast.mae !== null &&
                      ` · Backtest (${forecast.backtestWindowDays}d): MAE ${forecast.mae} pares/dia | WMAPE ${forecast.wmapePercent}%`}
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleExport("csv")}
                    className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-md text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport("xlsx")}
                    className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar Excel
                  </button>
                </div>
              </div>

              <div
                className={`p-3 rounded-lg border text-xs ${
                  forecast.sufficientData
                    ? "bg-blue-50 border-blue-200 text-blue-950"
                    : "bg-amber-50 border-amber-300 text-amber-950"
                }`}
              >
                <p>
                  <strong>Análise &amp; Confiança ({forecast.confidenceLevel}):</strong>{" "}
                  {forecast.confidenceMessage}
                </p>
                <p className="mt-1 text-slate-700">{forecast.modelExplanation}</p>
              </div>

              <ForecastChart series={forecast.series} />
            </div>

            {/* Breakdown Table by Size */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Previsão por Tamanho e Categoria ({horizon} dias)
                </h3>
                <span className="text-xs text-slate-500">
                  {loading ? "Atualizando..." : `${forecast.bySize.length} tamanhos`}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="py-3 px-4 border-b">Categoria</th>
                      <th className="py-3 px-4 border-b">Tamanho</th>
                      <th className="py-3 px-4 border-b text-right">
                        Histórico (pares)
                      </th>
                      <th className="py-3 px-4 border-b text-right">
                        Previsto ({horizon}d)
                      </th>
                      <th className="py-3 px-4 border-b text-right">
                        % na Categoria
                      </th>
                      <th className="py-3 px-4 border-b text-right">
                        Estoque Atual
                      </th>
                      <th className="py-3 px-4 border-b text-right">
                        Déficit Líquido
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {forecast.bySize.map((row) => (
                      <tr key={`${row.category}-${row.size}`} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-medium">{row.category}</td>
                        <td className="py-2.5 px-4 font-bold">{row.size}</td>
                        <td className="py-2.5 px-4 text-right">
                          {row.historicalQty.toLocaleString("pt-BR")}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-blue-700">
                          {row.predictedQty.toLocaleString("pt-BR")}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {row.sharePercent.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {row.currentStock.toLocaleString("pt-BR")}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {row.netGap > 0 ? (
                            <span className="px-2 py-0.5 bg-red-100 text-red-800 rounded font-semibold">
                              -{row.netGap}
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-medium">
                              Coberto
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PRODUCTION PLANNING */}
        {tab === "production" && (
          <div className="space-y-6">
            <form
              onSubmit={handleCalculateProduction}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Distribuição Exata de Lote de Produção por Tamanho
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Informe a quantidade total a fabricar ({category === "Todas" ? "todas as categorias" : category}, horizonte {horizon} dias). A soma das quantidades sugeridas será exatamente igual ao total informado.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div>
                  <label
                    htmlFor="prod-total"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Quantidade Total a Produzir (pares)
                  </label>
                  <input
                    id="prod-total"
                    type="number"
                    min={1}
                    step={1}
                    value={totalToProduce}
                    onChange={(e) => setTotalToProduce(e.target.value)}
                    className="w-full h-10 px-3 border border-slate-300 rounded-lg text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prod-mode"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Critério de Distribuição
                  </label>
                  <select
                    id="prod-mode"
                    value={prodMode}
                    onChange={(e) =>
                      setProdMode(e.target.value as "demanda" | "cobertura")
                    }
                    className="w-full h-10 px-3 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="cobertura">
                      Cobrir Déficit Líquido (Demanda − Estoque)
                    </option>
                    <option value="demanda">
                      Proporcional à Demanda Prevista
                    </option>
                  </select>
                </div>

                <button
                  type="submit"
                  className="h-10 px-5 bg-brand-700 hover:bg-brand-600 text-white rounded-lg text-sm font-semibold transition-colors"
                >
                  Calcular Grade Sugerida
                </button>
              </div>

              {prodError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded">
                  {prodError}
                </p>
              )}
            </form>

            {productionPlan && (
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <div className="p-5 border-b border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Grade Sugerida de Produção — Soma Exata:{" "}
                        <span className="text-emerald-700">
                          {productionPlan.totalAllocated.toLocaleString("pt-BR")} /{" "}
                          {productionPlan.totalRequested.toLocaleString("pt-BR")} pares
                        </span>
                      </h3>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleExport("csv")}
                        className="px-3 py-1.5 border border-slate-300 rounded-md text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExport("xlsx")}
                        className="px-3 py-1.5 bg-emerald-700 text-white rounded-md text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> Excel
                      </button>
                    </div>
                  </div>

                  {/* Human Review Warning */}
                  <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-950 space-y-1">
                    <p className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                      {productionPlan.humanReviewNotice}
                    </p>
                    <ul className="list-disc pl-5 text-[11px] space-y-0.5">
                      {productionPlan.premises.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                      <tr>
                        <th className="py-3 px-4 border-b">Categoria</th>
                        <th className="py-3 px-4 border-b">Tamanho</th>
                        <th className="py-3 px-4 border-b text-right">
                          Demanda Prevista
                        </th>
                        <th className="py-3 px-4 border-b text-right">
                          Estoque Atual
                        </th>
                        <th className="py-3 px-4 border-b text-right">
                          Déficit Cobertura
                        </th>
                        <th className="py-3 px-4 border-b text-right">
                          Produção Sugerida
                        </th>
                        <th className="py-3 px-4 border-b text-right">
                          Estoque Final Proj.
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {productionPlan.rows.map((row) => (
                        <tr key={`${row.category}-${row.size}`}>
                          <td className="py-2.5 px-4">{row.category}</td>
                          <td className="py-2.5 px-4 font-bold">{row.size}</td>
                          <td className="py-2.5 px-4 text-right">
                            {row.predictedDemand}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            {row.currentStock}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-600">
                            {row.netCoverageNeeded}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-brand-700">
                            {row.allocatedProduction}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            {row.projectedFinalStock}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: CATALOG & CSV/EXCEL IMPORT */}
        {tab === "catalog" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Import Box */}
            <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Upload className="w-4 h-4 text-brand-700" />
                    Importar Planilha CSV ou Excel
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Validação automática de grade (Infantil 30–34, Juvenil 35–39, Adulto 40–44), datas e quantidades antes de gravar no SQLite.
                  </p>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Baixar planilha-modelo pronta:
                </span>
                <div className="flex gap-2">
                  <a
                    href="/api/template?format=xlsx"
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Modelo .xlsx
                  </a>
                  <a
                    href="/api/template?format=csv"
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Modelo .csv
                  </a>
                </div>
              </div>

              <form onSubmit={handleImportUpload} className="space-y-3">
                <div>
                  <label
                    htmlFor="import-file"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Selecionar arquivo (.csv, .xlsx) — Máx. 5 MB
                  </label>
                  <input
                    id="import-file"
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    onChange={(e) =>
                      setImportFile(e.target.files?.[0] ?? null)
                    }
                    className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white"
                  />
                </div>

                <div className="space-y-2 text-xs text-slate-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={anonymizeLgpd}
                      onChange={(e) => setAnonymizeLgpd(e.target.checked)}
                      className="accent-brand-700 w-4 h-4"
                    />
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                      Pseudonimizar coluna &ldquo;cliente&rdquo; conforme LGPD (HMAC-SHA256)
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={replaceDemoOnImport}
                      onChange={(e) =>
                        setReplaceDemoOnImport(e.target.checked)
                      }
                      className="accent-brand-700 w-4 h-4"
                    />
                    <span>
                      Limpar dados fictícios de demonstração ao concluir importação
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 bg-brand-700 hover:bg-brand-600 text-white rounded-lg text-xs font-semibold uppercase tracking-wider"
                >
                  Validar e Importar Planilha
                </button>
              </form>

              {importStatus && (
                <div
                  className={`p-3 rounded-lg text-xs border ${
                    importStatus.ok
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-red-50 border-red-200 text-red-900"
                  }`}
                >
                  <p className="font-semibold flex items-center gap-1.5">
                    {importStatus.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    {importStatus.text}
                  </p>
                  {importErrors.length > 0 && (
                    <ul className="mt-2 space-y-1 max-h-48 overflow-y-auto list-disc pl-5">
                      {importErrors.map((err, i) => (
                        <li key={i}>
                          <strong>Linha {err.rowNumber}</strong> ({err.field}):{" "}
                          {err.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>

            {/* Manual Product Form */}
            <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <PackagePlus className="w-4 h-4 text-brand-700" />
                Cadastrar / Atualizar Chinelo
              </h2>

              <form onSubmit={handleCreateProduct} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="p-code"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Código SKU *
                    </label>
                    <input
                      id="p-code"
                      type="text"
                      required
                      value={formCode}
                      onChange={(e) => setFormCode(e.target.value)}
                      placeholder="Ex: HE-INF-31"
                      className="w-full h-9 px-3 border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="p-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Nome do Produto *
                    </label>
                    <input
                      id="p-name"
                      type="text"
                      required
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="Ex: Chinelo Harv Pop Kids"
                      className="w-full h-9 px-3 border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="p-model"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Modelo
                    </label>
                    <input
                      id="p-model"
                      type="text"
                      required
                      value={formModel}
                      onChange={(e) => setFormModel(e.target.value)}
                      className="w-full h-9 px-3 border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="p-color"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Cor
                    </label>
                    <input
                      id="p-color"
                      type="text"
                      required
                      value={formColor}
                      onChange={(e) => setFormColor(e.target.value)}
                      className="w-full h-9 px-3 border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="p-mat"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Material
                    </label>
                    <input
                      id="p-mat"
                      type="text"
                      required
                      value={formMaterial}
                      onChange={(e) => setFormMaterial(e.target.value)}
                      className="w-full h-9 px-3 border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="p-cat"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Categoria
                    </label>
                    <select
                      id="p-cat"
                      value={formCategory}
                      onChange={(e) =>
                        setFormCategory(e.target.value as SizeCategory)
                      }
                      className="w-full h-9 px-2.5 border border-slate-300 rounded-md text-xs bg-white"
                    >
                      {ALL_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c} ({SIZE_GRADE[c][0]}–{SIZE_GRADE[c][4]})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="p-size"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Tamanho (Grade)
                    </label>
                    <select
                      id="p-size"
                      value={formSize}
                      onChange={(e) => setFormSize(Number(e.target.value))}
                      className="w-full h-9 px-2.5 border border-slate-300 rounded-md text-xs bg-white"
                    >
                      {SIZE_GRADE[formCategory].map((sz) => (
                        <option key={sz} value={sz}>
                          {sz}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="p-price"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Preço (R$)
                    </label>
                    <input
                      id="p-price"
                      type="number"
                      step="0.01"
                      min="0"
                      value={formPrice}
                      onChange={(e) => setFormPrice(e.target.value)}
                      className="w-full h-9 px-3 border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="p-stock"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Estoque Atual
                    </label>
                    <input
                      id="p-stock"
                      type="number"
                      min="0"
                      value={formStock}
                      onChange={(e) => setFormStock(e.target.value)}
                      className="w-full h-9 px-3 border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="p-prod"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Qtd. Produzida
                    </label>
                    <input
                      id="p-prod"
                      type="number"
                      min="0"
                      value={formProduced}
                      onChange={(e) => setFormProduced(e.target.value)}
                      className="w-full h-9 px-3 border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="p-lead"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Reposição (dias)
                    </label>
                    <input
                      id="p-lead"
                      type="number"
                      min="0"
                      value={formLeadTime}
                      onChange={(e) => setFormLeadTime(e.target.value)}
                      className="w-full h-9 px-3 border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold uppercase tracking-wider"
                >
                  Salvar Produto &amp; Indexar Vetor
                </button>
              </form>

              {formMessage && (
                <p
                  className={`p-3 rounded-lg text-xs border ${
                    formMessage.ok
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-red-50 border-red-200 text-red-900"
                  }`}
                >
                  {formMessage.text}
                </p>
              )}
            </section>
          </div>
        )}

        {/* TAB 4: SEMANTIC VECTOR SEARCH */}
        {tab === "semantic" && (
          <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Database className="w-4 h-4 text-brand-700" />
                Busca Semântica em Banco Vetorial
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                {semanticNote ||
                  "Pesquisa por similaridade de cosseno sobre embeddings das descrições dos chinelos (modelo, cor, material e faixa etária), complementando os filtros estruturados do SQLite."}
              </p>
            </div>

            <form onSubmit={handleSemanticSearch} className="flex gap-2">
              <label htmlFor="semantic-input" className="sr-only">
                Buscar produtos por descrição semântica
              </label>
              <input
                id="semantic-input"
                type="text"
                value={semanticQuery}
                onChange={(e) => setSemanticQuery(e.target.value)}
                placeholder="Ex: chinelos populares infantis, borracha antiderrapante adulto..."
                className="flex-1 h-10 px-3 border border-slate-300 rounded-lg text-sm"
              />
              <button
                type="submit"
                className="h-10 px-5 bg-brand-700 hover:bg-brand-600 text-white rounded-lg text-xs font-semibold uppercase tracking-wider"
              >
                Buscar
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {[
                "chinelos populares infantis",
                "borracha macia adolescente juvenil",
                "chinelo adulto antiderrapante marinho",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setSemanticQuery(preset);
                    fetch(
                      `/api/products?semantic=${encodeURIComponent(preset)}`
                    )
                      .then((r) => r.json())
                      .then((j) => {
                        setSemanticHits(j.hits || []);
                        setSemanticNote(j.note || "");
                      });
                  }}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs text-slate-700"
                >
                  &ldquo;{preset}&rdquo;
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {semanticHits.map((hit) => (
                <article
                  key={hit.product.id}
                  className="p-3.5 border border-slate-200 rounded-lg bg-slate-50 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-brand-700">
                      {hit.product.code}
                    </span>
                    <span className="px-2 py-0.5 bg-blue-100 text-blue-900 rounded font-semibold">
                      Similaridade {(hit.similarityScore * 100).toFixed(0)}%
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {hit.product.name}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {hit.product.category} · Tam. {hit.product.size} ·{" "}
                    {hit.product.material} · {hit.product.color}
                  </p>
                  <p className="text-xs text-slate-700 pt-1">
                    Estoque: <strong>{hit.product.stockQty} pares</strong> ·
                    Preço: <strong>R$ {hit.product.unitPrice.toFixed(2)}</strong>
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
