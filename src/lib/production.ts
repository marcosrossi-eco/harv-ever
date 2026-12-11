import {
  ProductionAllocationRow,
  ProductionPlanOutput,
  SizeForecastRow,
} from "@/types/harv-ever";

/**
 * Largest Remainder Method (Hamilton apportionment).
 * Guarantees that integer allocations sum EXACTLY to `totalUnits`.
 */
export function distributeExactByWeights(
  totalUnits: number,
  weights: number[]
): number[] {
  const safeTotal = Math.max(0, Math.trunc(totalUnits));
  if (weights.length === 0) return [];
  if (safeTotal === 0) return weights.map(() => 0);

  const weightSum = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  const effectiveWeights =
    weightSum > 0 ? weights.map((w) => Math.max(0, w)) : weights.map(() => 1);
  const denom = effectiveWeights.reduce((a, b) => a + b, 0);

  const rawQuotas = effectiveWeights.map((w) => (w / denom) * safeTotal);
  const floors = rawQuotas.map((q) => Math.floor(q));
  let remainder = safeTotal - floors.reduce((a, b) => a + b, 0);

  const indexedRemainders = rawQuotas
    .map((q, idx) => ({ idx, frac: q - floors[idx] }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  for (let i = 0; i < remainder; i++) {
    floors[indexedRemainders[i % indexedRemainders.length].idx] += 1;
  }

  return floors;
}

export function buildProductionPlan(params: {
  forecastRows: SizeForecastRow[];
  totalToProduce: number;
  mode: "demanda" | "cobertura";
}): ProductionPlanOutput {
  const { forecastRows, totalToProduce, mode } = params;
  const safeTotal = Math.max(0, Math.trunc(totalToProduce));

  const weights =
    mode === "cobertura"
      ? forecastRows.map((r) => {
          const gap = Math.max(0, r.predictedQty - r.currentStock);
          return gap;
        })
      : forecastRows.map((r) => r.predictedQty);

  // If coverage mode has zero gap across all sizes, fallback gracefully to demand weights
  const allZeroCoverage =
    mode === "cobertura" && weights.every((w) => w === 0);
  const effectiveWeights = allZeroCoverage
    ? forecastRows.map((r) => r.predictedQty)
    : weights;

  const allocated = distributeExactByWeights(safeTotal, effectiveWeights);
  const totalForecastDemand = forecastRows.reduce(
    (sum, r) => sum + r.predictedQty,
    0
  );

  const rows: ProductionAllocationRow[] = forecastRows.map((r, idx) => {
    const netCoverageNeeded = Math.max(0, r.predictedQty - r.currentStock);
    const allocatedProduction = allocated[idx] ?? 0;
    return {
      size: r.size,
      category: r.category,
      predictedDemand: r.predictedQty,
      demandSharePercent:
        totalForecastDemand > 0
          ? Number(((r.predictedQty / totalForecastDemand) * 100).toFixed(1))
          : 0,
      currentStock: r.currentStock,
      netCoverageNeeded,
      allocatedProduction,
      projectedFinalStock: r.currentStock + allocatedProduction,
    };
  });

  const premises: string[] = [
    mode === "cobertura"
      ? allZeroCoverage
        ? "O estoque atual já cobre a demanda prevista; o lote informado foi distribuído proporcionalmente à participação prevista de demanda."
        : "Distribuição ponderada pelo déficit líquido de cobertura (Demanda Prevista − Estoque Atual), usando Método do Maior Resto para soma exata."
      : "Distribuição proporcional à participação de demanda prevista por tamanho (Método do Maior Resto para soma exata).",
    "Não foram descontados pedidos em aberto já faturados, estoque reservado ou perdas de produção.",
  ];

  const hasMissingLeadTime = forecastRows.some((r) => r.leadTimeDays === null);
  if (hasMissingLeadTime) {
    premises.push(
      "Parte ou totalidade dos SKUs não possui prazo de reposição (lead time) informado."
    );
  }

  return {
    totalRequested: safeTotal,
    totalAllocated: rows.reduce((s, r) => s + r.allocatedProduction, 0),
    mode,
    premises,
    humanReviewNotice:
      "Revisão humana obrigatória: esta sugestão matemática não substitui a validação do PCP sobre pedidos pendentes, estoque reservado, capacidade de injeção/corte e prazo de reposição de matéria-prima.",
    rows,
  };
}
