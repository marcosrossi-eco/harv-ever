export type SizeCategory = "Infantil" | "Juvenil" | "Adulto";

export type ForecastHorizon = 30 | 60 | 90;

export interface ProductRecord {
  id: number;
  code: string;
  name: string;
  model: string;
  color: string;
  material: string;
  category: SizeCategory;
  size: number;
  unitPrice: number;
  stockQty: number;
  producedQty: number;
  leadTimeDays: number | null;
  isDemo: boolean;
  createdAt: string;
}

export interface SaleRecord {
  id: number;
  productId: number;
  saleDate: string; // YYYY-MM-DD
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  region: string | null;
  customerRef: string | null;
  channel: string | null;
  isDemo: boolean;
}

export interface SizeForecastRow {
  size: number;
  category: SizeCategory;
  predictedQty: number;
  sharePercent: number;
  currentStock: number;
  netGap: number; // max(0, predictedQty - currentStock)
  leadTimeDays: number | null;
  historicalQty: number;
}

export interface TimeSeriesPoint {
  date: string;
  actualQty: number | null;
  forecastQty: number | null;
}

export interface ForecastResult {
  horizonDays: ForecastHorizon;
  categoryFilter: SizeCategory | "Todas";
  sufficientData: boolean;
  confidenceLevel: "Alta" | "Média" | "Baixa" | "Insuficiente";
  confidenceMessage: string;
  modelSelected: string;
  modelExplanation: string;
  mae: number | null;
  wmapePercent: number | null;
  backtestWindowDays: number;
  historyStart: string | null;
  historyEnd: string | null;
  historyDaysCount: number;
  totalHistoricalQty: number;
  totalPredictedQty: number;
  totalCurrentStock: number;
  hasDemoData: boolean;
  bySize: SizeForecastRow[];
  series: TimeSeriesPoint[];
}

export interface ProductionAllocationRow {
  size: number;
  category: SizeCategory;
  predictedDemand: number;
  demandSharePercent: number;
  currentStock: number;
  netCoverageNeeded: number;
  allocatedProduction: number;
  projectedFinalStock: number;
}

export interface ProductionPlanOutput {
  totalRequested: number;
  totalAllocated: number;
  mode: "demanda" | "cobertura";
  premises: string[];
  humanReviewNotice: string;
  rows: ProductionAllocationRow[];
}

export interface ImportValidationError {
  rowNumber: number;
  field: string;
  message: string;
}

export interface NormalizedImportRow {
  code: string;
  name: string;
  model: string;
  color: string;
  material: string;
  category: SizeCategory;
  size: number;
  saleDate: string;
  quantitySold: number;
  unitPrice: number;
  region: string | null;
  customerRef: string | null;
  channel: string | null;
  stockQty: number;
  producedQty: number;
  leadTimeDays: number | null;
}

export interface SemanticSearchHit {
  product: ProductRecord;
  similarityScore: number;
  matchedTerms: string[];
}
