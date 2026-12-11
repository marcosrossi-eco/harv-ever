import { NextRequest, NextResponse } from "next/server";
import { buildTemplateWorkbook } from "@/lib/import-export";

export async function GET(req: NextRequest) {
  const format =
    req.nextUrl.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const buf = buildTemplateWorkbook(format);
  const filename =
    format === "csv"
      ? "modelo-importacao-harv-ever.csv"
      : "modelo-importacao-harv-ever.xlsx";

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
}
