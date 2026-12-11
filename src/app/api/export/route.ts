import { NextRequest, NextResponse } from "next/server";
import { exportForecastAndProductionBuffer } from "@/lib/import-export";
import { ProductionPlanOutput, SizeForecastRow } from "@/types/harv-ever";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      format?: "csv" | "xlsx";
      forecastRows: SizeForecastRow[];
      productionPlan?: ProductionPlanOutput | null;
    };

    const format = body.format === "csv" ? "csv" : "xlsx";
    const buf = exportForecastAndProductionBuffer({
      format,
      forecastRows: body.forecastRows || [],
      productionPlan: body.productionPlan ?? null,
    });

    const filename =
      format === "csv"
        ? "harv-ever-previsao-producao.csv"
        : "harv-ever-previsao-producao.xlsx";

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type":
          format === "csv"
            ? "text/csv; charset=utf-8"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    console.error("Export POST error:", err);
    return NextResponse.json(
      { error: "Erro ao exportar arquivo." },
      { status: 500 }
    );
  }
}
