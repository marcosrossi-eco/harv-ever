import { NextRequest, NextResponse } from "next/server";
import { getDb, listProducts, seedFictionalDemoData } from "@/lib/db";
import { pseudonymizeCustomer } from "@/lib/import-export";

export async function GET() {
  try {
    const db = getDb();
    const existingCount = (
      db.prepare("SELECT COUNT(*) AS cnt FROM products").get() as { cnt: number }
    ).cnt;
    if (existingCount === 0) {
      seedFictionalDemoData(db);
    }

    const products = listProducts(db);
    return NextResponse.json({
      products,
      hasDemoData: products.some((p) => p.isDemo),
    });
  } catch (err) {
    console.error("Store GET error:", err);
    return NextResponse.json(
      { error: "Erro ao carregar catálogo da loja." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      customerName?: string;
      region?: string;
      channel?: string;
      items?: { productId: number; quantity: number }[];
    };

    const items = body.items ?? [];
    if (items.length === 0) {
      return NextResponse.json(
        { error: "Adicione ao menos um chinelo à sacola." },
        { status: 400 }
      );
    }

    const db = getDb();
    const todayIso = new Date().toISOString().slice(0, 10);
    const customerRef = pseudonymizeCustomer(
      body.customerName || "Cliente Site",
      true
    );
    const region = (body.region || "Sudeste").trim();
    const channel = (body.channel || "Site Oficial Harv Ever").trim();

    const getProd = db.prepare("SELECT * FROM products WHERE id = ?");
    const updateStock = db.prepare(
      "UPDATE products SET stock_qty = MAX(0, stock_qty - ?) WHERE id = ?"
    );
    const insertSale = db.prepare(`
      INSERT INTO sales (
        product_id, sale_date, quantity, unit_price, total_amount,
        region, customer_ref, channel, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);

    let totalOrderValue = 0;
    let totalPairs = 0;

    db.exec("BEGIN TRANSACTION");
    try {
      for (const entry of items) {
        const qty = Math.trunc(Number(entry.quantity));
        if (!Number.isInteger(qty) || qty <= 0) {
          throw new Error("Quantidade inválida no pedido.");
        }
        const prod = getProd.get(entry.productId) as
          | Record<string, unknown>
          | undefined;
        if (!prod) {
          throw new Error(`Produto ID ${entry.productId} não encontrado.`);
        }
        const unitPrice = Number(prod.unit_price);
        const lineTotal = Number((unitPrice * qty).toFixed(2));
        totalOrderValue += lineTotal;
        totalPairs += qty;

        updateStock.run(qty, entry.productId);
        insertSale.run(
          entry.productId,
          todayIso,
          qty,
          unitPrice,
          lineTotal,
          region,
          customerRef,
          channel
        );
      }
      db.exec("COMMIT");
    } catch (txErr) {
      db.exec("ROLLBACK");
      throw txErr;
    }

    const orderNumber = `HE-${Math.floor(100000 + Math.random() * 899999)}`;
    return NextResponse.json({
      ok: true,
      orderNumber,
      totalPairs,
      totalAmount: Number(totalOrderValue.toFixed(2)),
      message: `Pedido ${orderNumber} registrado com sucesso! Estoque e histórico de vendas atualizados no Painel PCP.`,
    });
  } catch (err) {
    console.error("Store POST error:", err);
    return NextResponse.json(
      { error: "Não foi possível registrar o pedido." },
      { status: 500 }
    );
  }
}
