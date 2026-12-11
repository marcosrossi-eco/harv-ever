import { ALL_SIZES, getCategoryForSize } from "@/lib/sizing";
import {
  ForecastHorizon,
  ForecastResult,
  ProductRecord,
  SaleRecord,
  SizeCategory,
  SizeForecastRow,
  TimeSeriesPoint,
} from "@/types/harv-ever";

export interface ForecastInput {
  products: ProductRecord[];
  sales: (SaleRecord & {
    category: SizeCategory;
    size: number;
    model: string;
  })[];
  horizonDays: ForecastHorizon;
  categoryFilter?: SizeCategory | "Todas";
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function enumerateDates(startIso: string, endIso: string): string[] {
  const out: string[] = [];
  let cursor = startIso;
  while (cursor <= endIso && out.length < 730) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return out;
}

/**
 * Simple Exponential Smoothing (SES) baseline.
 */
function forecastSES(series: number[], steps: number, alpha = 0.28): number[] {
  if (series.length === 0) return Array(steps).fill(0);
  let level = series[0];
  for (let i = 1; i < series.length; i++) {
    level = alpha * series[i] + (1 - alpha) * level;
  }
  const safe = Math.max(0, level);
  return Array(steps).fill(safe);
}

/**
 * Additive Holt-Winters with weekly (period=7) seasonality and damped trend.
 * Used only when enough history (>= 42 days) is available.
 */
function forecastHoltWinters(
  series: number[],
  steps: number,
  seasonLen = 7
): number[] {
  if (series.length < seasonLen * 3) {
    return forecastSES(series, steps);
  }

  const alpha = 0.25;
  const beta = 0.08;
  const gamma = 0.2;
  const phi = 0.85; // damped trend to avoid unrealistic runaway extrapolation

  // Initial level = mean of first season
  let level =
    series.slice(0, seasonLen).reduce((a, b) => a + b, 0) / seasonLen;
  const secondMean =
    series.slice(seasonLen, seasonLen * 2).reduce((a, b) => a + b, 0) /
    seasonLen;
  let trend = (secondMean - level) / seasonLen;

  const seasonal = Array(seasonLen).fill(0);
  for (let i = 0; i < seasonLen; i++) {
    seasonal[i] = series[i] - level;
  }

  for (let t = 0; t < series.length; t++) {
    const sIdx = t % seasonLen;
    const prevLevel = level;
    const prevTrend = trend;
    const prevSeason = seasonal[sIdx];

    level = alpha * (series[t] - prevSeason) + (1 - alpha) * (prevLevel + phi * prevTrend);
    trend = beta * (level - prevLevel) + (1 - beta) * phi * prevTrend;
    seasonal[sIdx] = gamma * (series[t] - level) + (1 - gamma) * prevSeason;
  }

  const forecasts: number[] = [];
  let dampedSum = 0;
  for (let h = 1; h <= steps; h++) {
    dampedSum += Math.pow(phi, h);
    const sIdx = (series.length + h - 1) % seasonLen;
    const val = level + dampedSum * trend + seasonal[sIdx];
    forecasts.push(Math.max(0, val));
  }
  return forecasts;
}

function computeErrors(
  actual: number[],
  predicted: number[]
): { mae: number; wmapePercent: number } {
  const n = Math.min(actual.length, predicted.length);
  if (n === 0) return { mae: 0, wmapePercent: 0 };

  let absErrSum = 0;
  let actualSum = 0;
  for (let i = 0; i < n; i++) {
    absErrSum += Math.abs(actual[i] - predicted[i]);
    actualSum += Math.abs(actual[i]);
  }
  const mae = Number((absErrSum / n).toFixed(2));
  const wmapePercent =
    actualSum > 0 ? Number(((absErrSum / actualSum) * 100).toFixed(1)) : 0;
  return { mae, wmapePercent };
}

export function runDemandForecast(input: ForecastInput): ForecastResult {
  const categoryFilter = input.categoryFilter ?? "Todas";

  const scopedProducts = input.products.filter(
    (p) => categoryFilter === "Todas" || p.category === categoryFilter
  );
  const scopedSales = input.sales.filter(
    (s) => categoryFilter === "Todas" || s.category === categoryFilter
  );

  const hasDemoData =
    scopedProducts.some((p) => p.isDemo) || scopedSales.some((s) => s.isDemo);

  const targetSizes = ALL_SIZES.filter((sz) => {
    const cat = getCategoryForSize(sz);
    return categoryFilter === "Todas" || cat === categoryFilter;
  });

  // Aggregate stock & historical qty per size
  const stockBySize = new Map<number, number>();
  const leadTimeBySize = new Map<number, number | null>();
  for (const p of scopedProducts) {
    stockBySize.set(p.size, (stockBySize.get(p.size) ?? 0) + p.stockQty);
    if (p.leadTimeDays !== null && !leadTimeBySize.has(p.size)) {
      leadTimeBySize.set(p.size, p.leadTimeDays);
    }
  }

  const histBySize = new Map<number, number>();
  const dailyTotalMap = new Map<string, number>();
  const dailyBySizeMap = new Map<number, Map<string, number>>();

  for (const s of scopedSales) {
    histBySize.set(s.size, (histBySize.get(s.size) ?? 0) + s.quantity);
    dailyTotalMap.set(s.saleDate, (dailyTotalMap.get(s.saleDate) ?? 0) + s.quantity);
    if (!dailyBySizeMap.has(s.size)) dailyBySizeMap.set(s.size, new Map());
    const m = dailyBySizeMap.get(s.size)!;
    m.set(s.saleDate, (m.get(s.saleDate) ?? 0) + s.quantity);
  }

  const totalCurrentStock = Array.from(stockBySize.values()).reduce(
    (a, b) => a + b,
    0
  );
  const totalHistoricalQty = Array.from(histBySize.values()).reduce(
    (a, b) => a + b,
    0
  );

  const sortedDates = Array.from(dailyTotalMap.keys()).sort();
  if (sortedDates.length === 0 || totalHistoricalQty === 0) {
    return {
      horizonDays: input.horizonDays,
      categoryFilter,
      sufficientData: false,
      confidenceLevel: "Insuficiente",
      confidenceMessage:
        "Não há histórico de vendas suficiente no filtro atual. Importe vendas reais (CSV/Excel) ou cadastre registros antes de gerar previsões.",
      modelSelected: "Sem modelo (histórico ausente)",
      modelExplanation:
        "Por integridade estatística, o sistema não inventa vendas ou previsões quando não existem dados históricos.",
      mae: null,
      wmapePercent: null,
      backtestWindowDays: 0,
      historyStart: null,
      historyEnd: null,
      historyDaysCount: 0,
      totalHistoricalQty: 0,
      totalPredictedQty: 0,
      totalCurrentStock,
      hasDemoData,
      bySize: targetSizes.map((sz) => ({
        size: sz,
        category: getCategoryForSize(sz)!,
        predictedQty: 0,
        sharePercent: 0,
        currentStock: stockBySize.get(sz) ?? 0,
        netGap: 0,
        leadTimeDays: leadTimeBySize.get(sz) ?? null,
        historicalQty: 0,
      })),
      series: [],
    };
  }

  const historyStart = sortedDates[0];
  const historyEnd = sortedDates[sortedDates.length - 1];
  const timeline = enumerateDates(historyStart, historyEnd);
  const totalSeries = timeline.map((d) => dailyTotalMap.get(d) ?? 0);
  const activeDays = sortedDates.length;

  // Minimum sufficiency check: require at least 14 distinct days of history
  if (timeline.length < 14 || activeDays < 7) {
    return {
      horizonDays: input.horizonDays,
      categoryFilter,
      sufficientData: false,
      confidenceLevel: "Insuficiente",
      confidenceMessage: `Histórico insuficiente (${activeDays} dias com vendas em janela de ${timeline.length} dias). São necessários pelo menos 14 dias de histórico para backtesting e projeção confiável.`,
      modelSelected: "Bloqueado por histórico insuficiente",
      modelExplanation:
        "Evitamos gerar previsões numéricas sem validação temporal mínima. Continue alimentando vendas ou importe um histórico maior.",
      mae: null,
      wmapePercent: null,
      backtestWindowDays: 0,
      historyStart,
      historyEnd,
      historyDaysCount: timeline.length,
      totalHistoricalQty,
      totalPredictedQty: 0,
      totalCurrentStock,
      hasDemoData,
      bySize: targetSizes.map((sz) => ({
        size: sz,
        category: getCategoryForSize(sz)!,
        predictedQty: 0,
        sharePercent: 0,
        currentStock: stockBySize.get(sz) ?? 0,
        netGap: 0,
        leadTimeDays: leadTimeBySize.get(sz) ?? null,
        historicalQty: histBySize.get(sz) ?? 0,
      })),
      series: timeline.map((date, idx) => ({
        date,
        actualQty: totalSeries[idx],
        forecastQty: null,
      })),
    };
  }

  // Chronological train/test split (no future leakage)
  const holdoutDays = Math.min(21, Math.max(7, Math.floor(timeline.length * 0.25)));
  const splitIdx = timeline.length - holdoutDays;
  const trainSeries = totalSeries.slice(0, splitIdx);
  const testSeries = totalSeries.slice(splitIdx);

  const sesBacktest = forecastSES(trainSeries, holdoutDays);
  const sesErr = computeErrors(testSeries, sesBacktest);

  let useHoltWinters = false;
  let chosenModel = "Suavização Exponencial Simples (SES)";
  let chosenMae = sesErr.mae;
  let chosenWmape = sesErr.wmapePercent;
  let modelExplanation =
    "Selecionamos o modelo baseline SES por ser explicável, estável e adequado ao volume de histórico disponível (< 42 dias para decomposição sazonal robusta).";

  if (trainSeries.length >= 28 && timeline.length >= 42) {
    const hwBacktest = forecastHoltWinters(trainSeries, holdoutDays, 7);
    const hwErr = computeErrors(testSeries, hwBacktest);
    if (hwErr.wmapePercent <= sesErr.wmapePercent) {
      useHoltWinters = true;
      chosenModel = "Holt-Winters Aditivo (Tendência + Sazonalidade Semanal)";
      chosenMae = hwErr.mae;
      chosenWmape = hwErr.wmapePercent;
      modelExplanation = `Com ${timeline.length} dias de histórico, comparamos SES (WMAPE ${sesErr.wmapePercent}%) e Holt-Winters (WMAPE ${hwErr.wmapePercent}%) em validação temporal sem vazamento futuro. Holt-Winters obteve menor erro e captura tendência + ciclo semanal.`;
    } else {
      modelExplanation = `Comparamos SES (WMAPE ${sesErr.wmapePercent}%) e Holt-Winters (WMAPE ${hwErr.wmapePercent}%) na janela de teste de ${holdoutDays} dias. O modelo simples SES teve menor erro e foi mantido.`;
    }
  }

  // Forecast total future horizon
  const futureDaily = useHoltWinters
    ? forecastHoltWinters(totalSeries, input.horizonDays, 7)
    : forecastSES(totalSeries, input.horizonDays);

  // Per-size forecast proportional/model-based using each size's recent series
  const rawSizePredictions = new Map<number, number>();
  for (const sz of targetSizes) {
    const szMap = dailyBySizeMap.get(sz);
    if (!szMap || szMap.size === 0) {
      rawSizePredictions.set(sz, 0);
      continue;
    }
    const szSeries = timeline.map((d) => szMap.get(d) ?? 0);
    const szFuture = useHoltWinters
      ? forecastHoltWinters(szSeries, input.horizonDays, 7)
      : forecastSES(szSeries, input.horizonDays);
    const szSum = Math.round(szFuture.reduce((a, b) => a + b, 0));
    rawSizePredictions.set(sz, Math.max(0, szSum));
  }

  // Reconcile per-size sum gently with category totals so shares are coherent
  const totalPredictedQty = Array.from(rawSizePredictions.values()).reduce(
    (a, b) => a + b,
    0
  );

  // Compute shares within each category (important when categoryFilter === 'Todas')
  const categoryPredictedSums = new Map<SizeCategory, number>();
  for (const sz of targetSizes) {
    const cat = getCategoryForSize(sz)!;
    categoryPredictedSums.set(
      cat,
      (categoryPredictedSums.get(cat) ?? 0) + (rawSizePredictions.get(sz) ?? 0)
    );
  }

  const bySize: SizeForecastRow[] = targetSizes.map((sz) => {
    const cat = getCategoryForSize(sz)!;
    const predictedQty = rawSizePredictions.get(sz) ?? 0;
    const catSum = categoryPredictedSums.get(cat) ?? 0;
    const sharePercent =
      catSum > 0 ? Number(((predictedQty / catSum) * 100).toFixed(1)) : 0;
    const currentStock = stockBySize.get(sz) ?? 0;
    const netGap = Math.max(0, predictedQty - currentStock);

    return {
      size: sz,
      category: cat,
      predictedQty,
      sharePercent,
      currentStock,
      netGap,
      leadTimeDays: leadTimeBySize.get(sz) ?? null,
      historicalQty: histBySize.get(sz) ?? 0,
    };
  });

  // Confidence level based on sample length & backtest WMAPE
  let confidenceLevel: ForecastResult["confidenceLevel"] = "Média";
  let confidenceMessage = `Previsão baseada em ${timeline.length} dias (${totalHistoricalQty} pares vendidos) com erro médio WMAPE de ${chosenWmape}% em validação temporal.`;

  if (timeline.length >= 56 && chosenWmape <= 18) {
    confidenceLevel = "Alta";
  } else if (timeline.length < 28 || chosenWmape > 32) {
    confidenceLevel = "Baixa";
    confidenceMessage +=
      " Atenção: variabilidade elevada ou janela histórica curta; utilize com revisão comercial.";
  }

  // Build chart time series (historical actuals + projected horizon)
  const series: TimeSeriesPoint[] = [
    ...timeline.map((date, idx) => ({
      date,
      actualQty: totalSeries[idx],
      forecastQty: null,
    })),
    ...futureDaily.map((val, idx) => ({
      date: addDays(historyEnd, idx + 1),
      actualQty: null,
      forecastQty: Math.round(val),
    })),
  ];

  return {
    horizonDays: input.horizonDays,
    categoryFilter,
    sufficientData: true,
    confidenceLevel,
    confidenceMessage,
    modelSelected: chosenModel,
    modelExplanation,
    mae: chosenMae,
    wmapePercent: chosenWmape,
    backtestWindowDays: holdoutDays,
    historyStart,
    historyEnd,
    historyDaysCount: timeline.length,
    totalHistoricalQty,
    totalPredictedQty,
    totalCurrentStock,
    hasDemoData,
    bySize,
    series,
  };
}
