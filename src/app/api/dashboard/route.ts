import { NextRequest, NextResponse } from "next/server";
import {
  clearAllData,
  getDb,
  listProducts,
  listSales,
  seedFictionalDemoData,
} from "@/lib/db";
import { runDemandForecast } from "@/lib/forecasting";
import { normalizeCategory } from "@/lib/sizing";
import { ForecastHorizon, SizeCategory } from "@/types/harv-ever";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const sp = req.nextUrl.searchParams;

    // Seed demo dataset on initial empty DB unless user explicitly cleared it
    const existingCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM products").get() as { cnt: number }
    ).cnt;
    if (existingCount === 0 && sp.get("skipSeed") !== "1") {
      seedFictionalDemoData(db);
    }

    const horizonRaw = Number(sp.get("horizon") || "30");
    const horizon: ForecastHorizon =
      horizonRaw === 60 || horizonRaw === 90 ? horizonRaw : 30;

    const rawCat = sp.get("category") || "Todas";
    const categoryFilter: SizeCategory | "Todas" =
      rawCat === "Todas" ? "Todas" : normalizeCategory(rawCat) || "Todas";

    const sizeParam = sp.get("size") ? Number(sp.get("size")) : undefined;
    const modelParam = sp.get("model") || undefined;
    const regionParam = sp.get("region") || undefined;
    const startDate = sp.get("startDate") || undefined;
    const endDate = sp.get("endDate") || undefined;

    const allProducts = listProducts(db);
    const filteredProducts = allProducts.filter((p) => {
      if (categoryFilter !== "Todas" && p.category !== categoryFilter)
        return false;
      if (sizeParam && p.size !== sizeParam) return false;
      if (modelParam && modelParam !== "Todos" && p.model !== modelParam)
        return false;
      return true;
    });

    const sales = listSales(db, {
      startDate,
      endDate,
      category: categoryFilter,
      size: sizeParam,
      model: modelParam,
      region: regionParam,
    });

    const forecast = runDemandForecast({
      products: filteredProducts,
      sales,
      horizonDays: horizon,
      categoryFilter,
    });

    // Save forecast audit log when sufficient data exists
    if (forecast.sufficientData) {
      db.prepare(`
        INSERT INTO forecast_runs (
          horizon_days, category, model_used, mae, wmape, confidence,
          history_start, history_end, payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        horizon,
        categoryFilter,
        forecast.modelSelected,
        forecast.mae,
        forecast.wmapePercent,
        forecast.confidenceLevel,
        forecast.historyStart,
        forecast.historyEnd,
        JSON.stringify(forecast.bySize)
      );
    }

    // Low stock alerts based on 30-day demand vs current stock (only when data is sufficient)
    const forecast30 =
      horizon === 30
        ? forecast
        : runDemandForecast({
            products: filteredProducts,
            sales,
            horizonDays: 30,
            categoryFilter,
          });

    const lowStockAlerts = forecast30.sufficientData
      ? forecast30.bySize
          .filter((row) => row.currentStock < row.predictedQty * 0.6)
          .map((row) => ({
            size: row.size,
            category: row.category,
            currentStock: row.currentStock,
            predicted30d: row.predictedQty,
            deficit: Math.max(0, row.predictedQty - row.currentStock),
            leadTimeDays: row.leadTimeDays,
          }))
      : [];

    const allSalesUnfiltered = listSales(db);
    const availableModels = Array.from(
      new Set(allProducts.map((p) => p.model))
    ).sort();
    const availableRegions = Array.from(
      new Set(
        allSalesUnfiltered
          .map((s) => s.region)
          .filter((r): r is string => Boolean(r))
      )
    ).sort();

    const totalRevenue = Number(
      sales.reduce((sum, s) => sum + s.totalAmount, 0).toFixed(2)
    );

    return NextResponse.json({
      products: filteredProducts,
      allProductsCount: allProducts.length,
      availableModels,
      availableRegions,
      totalRevenue,
      forecast,
      lowStockAlerts,
      hasDemoData: allProducts.some((p) => p.isDemo) || sales.some((s) => s.isDemo),
    });
  } catch (err) {
    console.error("Dashboard GET error:", err);
    return NextResponse.json(
      { error: "Erro ao processar dados do painel." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { action?: string };
    const db = getDb();

    if (body.action === "seed_demo") {
      const result = seedFictionalDemoData(db);
      return NextResponse.json({
        ok: true,
        message: `Base fictícia de demonstração recarregada (${result.productsCreated} SKUs e ${result.salesCreated} vendas).`,
      });
    }

    if (body.action === "clear_all") {
      clearAllData(db);
      return NextResponse.json({
        ok: true,
        message: "Todos os dados (incluindo demonstração) foram limpos.",
      });
    }

    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    console.error("Dashboard POST error:", err);
    return NextResponse.json(
      { error: "Falha ao executar operação no banco." },
      { status: 500 }
    );
  }
}
