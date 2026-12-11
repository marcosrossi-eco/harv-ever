import { NextRequest, NextResponse } from "next/server";
import {
  getDb,
  listProducts,
  semanticSearchProducts,
  upsertProductAndVector,
} from "@/lib/db";
import { validateCategoryAndSize } from "@/lib/sizing";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const semantic = req.nextUrl.searchParams.get("semantic");

    if (semantic && semantic.trim()) {
      const hits = semanticSearchProducts(db, semantic.trim(), 15);
      return NextResponse.json({
        mode: "semantic_vector",
        note: "Busca semântica vetorial complementar sobre descrições de produtos. Não substitui cálculos estruturados de demanda.",
        hits,
      });
    }

    return NextResponse.json({
      mode: "structured",
      products: listProducts(db),
    });
  } catch (err) {
    console.error("Products GET error:", err);
    return NextResponse.json(
      { error: "Erro ao listar produtos." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const code = String(body.code ?? "").trim();
    const name = String(body.name ?? "").trim();
    const model = String(body.model ?? "").trim();
    const color = String(body.color ?? "").trim();
    const material = String(body.material ?? "").trim();

    if (!code || !name || !model || !color || !material) {
      return NextResponse.json(
        {
          error:
            "Preencha código, nome, modelo, cor e material do chinelo.",
        },
        { status: 400 }
      );
    }

    const sizeValidation = validateCategoryAndSize(
      String(body.category ?? ""),
      String(body.size ?? "")
    );
    if (!sizeValidation.ok) {
      return NextResponse.json(
        { error: sizeValidation.message },
        { status: 400 }
      );
    }

    const unitPrice = Number(body.unitPrice ?? 0);
    const stockQty = Number(body.stockQty ?? 0);
    const producedQty = Number(body.producedQty ?? 0);
    const leadTimeDays =
      body.leadTimeDays === "" ||
      body.leadTimeDays === null ||
      body.leadTimeDays === undefined
        ? null
        : Number(body.leadTimeDays);

    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return NextResponse.json(
        { error: "Preço unitário inválido." },
        { status: 400 }
      );
    }
    if (!Number.isInteger(stockQty) || stockQty < 0) {
      return NextResponse.json(
        { error: "Estoque deve ser número inteiro >= 0." },
        { status: 400 }
      );
    }
    if (!Number.isInteger(producedQty) || producedQty < 0) {
      return NextResponse.json(
        { error: "Quantidade produzida deve ser número inteiro >= 0." },
        { status: 400 }
      );
    }

    const db = getDb();
    const created = upsertProductAndVector(db, {
      code,
      name,
      model,
      color,
      material,
      category: sizeValidation.category,
      size: sizeValidation.size,
      unitPrice,
      stockQty,
      producedQty,
      leadTimeDays:
        leadTimeDays !== null && Number.isInteger(leadTimeDays) && leadTimeDays >= 0
          ? leadTimeDays
          : null,
      isDemo: false,
    });

    return NextResponse.json({ ok: true, product: created }, { status: 201 });
  } catch (err) {
    console.error("Products POST error:", err);
    return NextResponse.json(
      { error: "Erro ao cadastrar produto." },
      { status: 500 }
    );
  }
}
