import { NextRequest, NextResponse } from "next/server";
import { getDb, listProducts, listSales } from "@/lib/db";
import { runDemandForecast } from "@/lib/forecasting";
import { buildProductionPlan } from "@/lib/production";
import { normalizeCategory } from "@/lib/sizing";
import { ForecastHorizon, SizeCategory } from "@/types/harv-ever";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      totalToProduce?: number;
      horizon?: number;
      category?: string;
      mode?: "demanda" | "cobertura";
      savePlan?: boolean;
    };

    const totalToProduce = Number(body.totalToProduce);
    if (!Number.isInteger(totalToProduce) || totalToProduce <= 0) {
      return NextResponse.json(
        {
          error:
            "Informe uma quantidade total inteira positiva para planejar a produção.",
        },
        { status: 400 }
      );
    }

    const horizon: ForecastHorizon =
      body.horizon === 60 || body.horizon === 90 ? body.horizon : 30;
    const rawCat = body.category || "Todas";
    const categoryFilter: SizeCategory | "Todas" =
      rawCat === "Todas" ? "Todas" : normalizeCategory(rawCat) || "Todas";
    const mode = body.mode === "cobertura" ? "cobertura" : "demanda";

    const db = getDb();
    const products = listProducts(db);
    const sales = listSales(db, { category: categoryFilter });

    const forecast = runDemandForecast({
      products,
      sales,
      horizonDays: horizon,
      categoryFilter,
    });

    if (!forecast.sufficientData) {
      return NextResponse.json(
        {
          error:
            "Não há histórico suficiente para distribuir produção pela previsão de demanda. Importe dados históricos primeiro.",
        },
        { status: 400 }
      );
    }

    const plan = buildProductionPlan({
      forecastRows: forecast.bySize,
      totalToProduce,
      mode,
    });

    if (body.savePlan) {
      db.prepare(`
        INSERT INTO production_plans (
          category, total_planned, horizon_days, distribution_json, notes
        ) VALUES (?, ?, ?, ?, ?)
      `).run(
        categoryFilter,
        plan.totalAllocated,
        horizon,
        JSON.stringify(plan.rows),
        plan.humanReviewNotice
      );
    }

    return NextResponse.json({ ok: true, plan, forecast });
  } catch (err) {
    console.error("Production POST error:", err);
    return NextResponse.json(
      { error: "Erro ao calcular distribuição de produção." },
      { status: 500 }
    );
  }
}
