import { describe, expect, it, beforeEach, afterEach } from "vitest";
import * as XLSX from "xlsx";
import {
  ALL_CATEGORIES,
  SIZE_GRADE,
  getCategoryForSize,
  isValidSizeForCategory,
  validateCategoryAndSize,
} from "@/lib/sizing";
import {
  buildTemplateWorkbook,
  exportForecastAndProductionBuffer,
  parseAndValidateSpreadsheet,
  sanitizeSpreadsheetCell,
} from "@/lib/import-export";
import {
  buildProductionPlan,
  distributeExactByWeights,
} from "@/lib/production";
import { runDemandForecast } from "@/lib/forecasting";
import {
  getDb,
  listProducts,
  listSales,
  resetDbConnectionForTests,
  seedFictionalDemoData,
  semanticSearchProducts,
} from "@/lib/db";

describe("1. Grade de Tamanhos Harv Ever", () => {
  it("valida exatamente Infantil (30-34), Juvenil (35-39) e Adulto (40-44)", () => {
    expect(SIZE_GRADE.Infantil).toEqual([30, 31, 32, 33, 34]);
    expect(SIZE_GRADE.Juvenil).toEqual([35, 36, 37, 38, 39]);
    expect(SIZE_GRADE.Adulto).toEqual([40, 41, 42, 43, 44]);

    for (const cat of ALL_CATEGORIES) {
      for (const sz of SIZE_GRADE[cat]) {
        expect(isValidSizeForCategory(cat, sz)).toBe(true);
        expect(getCategoryForSize(sz)).toBe(cat);
      }
    }
  });

  it("rejeita tamanhos fora da categoria ou fora da grade", () => {
    expect(isValidSizeForCategory("Infantil", 35)).toBe(false);
    expect(isValidSizeForCategory("Juvenil", 40)).toBe(false);
    expect(isValidSizeForCategory("Adulto", 29)).toBe(false);
    expect(isValidSizeForCategory("Adulto", 45)).toBe(false);

    const errRes = validateCategoryAndSize("Infantil", 38);
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.field).toBe("tamanho");
      expect(errRes.message).toContain("Infantil");
    }
  });
});

describe("2. Importação e Validação CSV/Excel", () => {
  it("valida corretamente a planilha-modelo gerada em XLSX e CSV", () => {
    const xlsxBuf = buildTemplateWorkbook("xlsx");
    const parsedXlsx = parseAndValidateSpreadsheet(xlsxBuf, {
      anonymizeCustomers: true,
    });
    expect(parsedXlsx.errors).toHaveLength(0);
    expect(parsedXlsx.validRows).toHaveLength(3);
    // Verifica pseudonimização LGPD do cliente
    expect(parsedXlsx.validRows[0].customerRef).toMatch(/^LGPD-/);

    const csvBuf = buildTemplateWorkbook("csv");
    const parsedCsv = parseAndValidateSpreadsheet(csvBuf);
    expect(parsedCsv.errors).toHaveLength(0);
    expect(parsedCsv.validRows).toHaveLength(3);
  });

  it("reporta erros claros de linha para tamanho inválido, data inválida e quantidade negativa", () => {
    const badRows = [
      {
        codigo_produto: "HE-ERR-1",
        nome_produto: "Chinelo Teste",
        modelo: "Popular",
        cor: "Preto",
        material: "Borracha",
        categoria: "Infantil",
        tamanho: 42, // Erro: 42 é Adulto
        data_venda: "32/13/2026", // Erro: data inválida
        quantidade_vendida: -5, // Erro: negativo
        preco_unitario: 25,
        quantidade_estoque: 10,
        quantidade_produzida: 20,
      },
    ];
    const ws = XLSX.utils.json_to_sheet(badRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Dados");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const { validRows, errors } = parseAndValidateSpreadsheet(buf);
    expect(validRows).toHaveLength(0);
    expect(errors.length).toBeGreaterThanOrEqual(3);
    expect(errors.some((e) => e.field === "tamanho" && e.rowNumber === 2)).toBe(true);
    expect(errors.some((e) => e.field === "data_venda")).toBe(true);
    expect(errors.some((e) => e.field === "quantidade_vendida")).toBe(true);
  });

  it("protege células contra formula injection na exportação", () => {
    expect(sanitizeSpreadsheetCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(sanitizeSpreadsheetCell("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(sanitizeSpreadsheetCell("Infantil")).toBe("Infantil");
  });
});

describe("3. Cálculo Exato da Distribuição de Produção", () => {
  it("garante soma exata mesmo em quantidades ímpares e pesos fracionados", () => {
    const weights = [13.7, 21.3, 33.1, 19.4, 12.5];
    for (const total of [1, 7, 99, 333, 1001, 2547]) {
      const alloc = distributeExactByWeights(total, weights);
      const sum = alloc.reduce((a, b) => a + b, 0);
      expect(sum).toBe(total);
      expect(alloc.every((q) => Number.isInteger(q) && q >= 0)).toBe(true);
    }
  });

  it("separa demanda prevista, estoque atual e produção sugerida somando exatamente o total", () => {
    const forecastRows = [
      { size: 30, category: "Infantil" as const, predictedQty: 120, sharePercent: 20, currentStock: 100, netGap: 20, leadTimeDays: 7, historicalQty: 200 },
      { size: 31, category: "Infantil" as const, predictedQty: 150, sharePercent: 25, currentStock: 80, netGap: 70, leadTimeDays: 7, historicalQty: 250 },
      { size: 32, category: "Infantil" as const, predictedQty: 180, sharePercent: 30, currentStock: 40, netGap: 140, leadTimeDays: 7, historicalQty: 300 },
      { size: 33, category: "Infantil" as const, predictedQty: 90, sharePercent: 15, currentStock: 95, netGap: 0, leadTimeDays: 7, historicalQty: 150 },
      { size: 34, category: "Infantil" as const, predictedQty: 60, sharePercent: 10, currentStock: 30, netGap: 30, leadTimeDays: 7, historicalQty: 100 },
    ];

    const plan = buildProductionPlan({
      forecastRows,
      totalToProduce: 503,
      mode: "cobertura",
    });

    expect(plan.totalRequested).toBe(503);
    expect(plan.totalAllocated).toBe(503);
    const sum = plan.rows.reduce((s, r) => s + r.allocatedProduction, 0);
    expect(sum).toBe(503);
    expect(plan.humanReviewNotice).toContain("Revisão humana");

    const exported = exportForecastAndProductionBuffer({
      format: "csv",
      forecastRows,
      productionPlan: plan,
    });
    expect(exported.toString("utf8")).toContain("Infantil");
  });
});

describe("4. Banco SQLite, Busca Vetorial e Prognóstico Temporal", () => {
  beforeEach(() => {
    resetDbConnectionForTests();
  });

  afterEach(() => {
    resetDbConnectionForTests();
  });

  it("não inventa previsões quando o histórico é vazio ou insuficiente", () => {
    const resEmpty = runDemandForecast({
      products: [],
      sales: [],
      horizonDays: 30,
    });
    expect(resEmpty.sufficientData).toBe(false);
    expect(resEmpty.confidenceLevel).toBe("Insuficiente");
    expect(resEmpty.totalPredictedQty).toBe(0);
  });

  it("executa backtesting sem vazamento futuro e encontra produtos via busca vetorial", () => {
    const db = getDb(":memory:");
    seedFictionalDemoData(db);

    const products = listProducts(db);
    const sales = listSales(db);
    expect(products).toHaveLength(15);
    expect(sales.length).toBeGreaterThan(500);

    const forecast30 = runDemandForecast({
      products,
      sales,
      horizonDays: 30,
      categoryFilter: "Infantil",
    });
    expect(forecast30.sufficientData).toBe(true);
    expect(forecast30.hasDemoData).toBe(true);
    expect(forecast30.mae).not.toBeNull();
    expect(forecast30.wmapePercent).not.toBeNull();
    expect(forecast30.bySize).toHaveLength(5);

    const shareSum = forecast30.bySize.reduce((s, r) => s + r.sharePercent, 0);
    expect(Math.round(shareSum)).toBe(100);

    const hits = semanticSearchProducts(db, "chinelos populares infantis", 5);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].product.category).toBe("Infantil");
  });
});
