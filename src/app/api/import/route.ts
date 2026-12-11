import { NextRequest, NextResponse } from "next/server";
import { clearAllData, getDb, upsertProductAndVector } from "@/lib/db";
import {
  MAX_UPLOAD_BYTES,
  parseAndValidateSpreadsheet,
} from "@/lib/import-export";

const ALLOWED_EXT = /\.(csv|xlsx|xls)$/i;

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const anonymize = formData.get("anonymize") !== "false";
    const replaceDemo = formData.get("replaceDemo") === "true";

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Selecione um arquivo CSV ou Excel (.xlsx)." },
        { status: 400 }
      );
    }

    if (!ALLOWED_EXT.test(file.name)) {
      return NextResponse.json(
        {
          error:
            "Formato não suportado. Envie apenas arquivos .csv, .xlsx ou .xls.",
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Arquivo excede o limite máximo de 5 MB." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const { validRows, errors } = parseAndValidateSpreadsheet(buffer, {
      anonymizeCustomers: anonymize,
    });

    if (errors.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Foram encontrados ${errors.length} erro(s) de validação na planilha. Corrija antes de importar.`,
          validationErrors: errors.slice(0, 50),
          totalErrors: errors.length,
        },
        { status: 400 }
      );
    }

    const db = getDb();
    if (replaceDemo) {
      clearAllData(db);
    }

    let importedSales = 0;
    const touchedCodes = new Set<string>();

    const insertSale = db.prepare(`
      INSERT INTO sales (
        product_id, sale_date, quantity, unit_price, total_amount,
        region, customer_ref, channel, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);

    db.exec("BEGIN TRANSACTION");
    try {
      for (const row of validRows) {
        const product = upsertProductAndVector(db, {
          code: row.code,
          name: row.name,
          model: row.model,
          color: row.color,
          material: row.material,
          category: row.category,
          size: row.size,
          unitPrice: row.unitPrice,
          stockQty: row.stockQty,
          producedQty: row.producedQty,
          leadTimeDays: row.leadTimeDays,
          isDemo: false,
        });
        touchedCodes.add(product.code);

        if (row.quantitySold > 0) {
          insertSale.run(
            product.id,
            row.saleDate,
            row.quantitySold,
            row.unitPrice,
            Number((row.quantitySold * row.unitPrice).toFixed(2)),
            row.region,
            row.customerRef,
            row.channel
          );
          importedSales++;
        }
      }
      db.exec("COMMIT");
    } catch (txErr) {
      db.exec("ROLLBACK");
      throw txErr;
    }

    return NextResponse.json({
      ok: true,
      message: `Importação concluída: ${validRows.length} linha(s) válidas processadas, ${touchedCodes.size} SKU(s) e ${importedSales} registro(s) de venda salvos.`,
      productsCount: touchedCodes.size,
      salesCount: importedSales,
    });
  } catch (err) {
    console.error("Import POST error:", err);
    return NextResponse.json(
      { error: "Falha ao ler ou gravar os dados da planilha." },
      { status: 500 }
    );
  }
}
