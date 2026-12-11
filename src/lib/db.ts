import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  ALL_CATEGORIES,
  SIZE_GRADE,
  validateCategoryAndSize,
} from "@/lib/sizing";
import {
  buildProductSemanticText,
  generateTextEmbedding,
  rankProductsByVector,
} from "@/lib/vector-store";
import {
  ProductRecord,
  SaleRecord,
  SemanticSearchHit,
  SizeCategory,
} from "@/types/harv-ever";

let cachedDb: DatabaseSync | null = null;
let cachedDbPath: string | null = null;

function resolveDbPath(customPath?: string): string {
  if (customPath) return customPath;
  const envPath = process.env.HARV_EVER_DB_PATH;
  if (envPath) {
    return path.isAbsolute(envPath)
      ? envPath
      : path.resolve(process.cwd(), envPath);
  }
  return path.resolve(process.cwd(), "data", "harv-ever.db");
}

export function getDb(customPath?: string): DatabaseSync {
  const targetPath = resolveDbPath(customPath);
  if (cachedDb && cachedDbPath === targetPath) {
    return cachedDb;
  }

  if (targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      model TEXT NOT NULL,
      color TEXT NOT NULL,
      material TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('Infantil', 'Juvenil', 'Adulto')),
      size INTEGER NOT NULL,
      unit_price REAL NOT NULL DEFAULT 0,
      stock_qty INTEGER NOT NULL DEFAULT 0,
      produced_qty INTEGER NOT NULL DEFAULT 0,
      lead_time_days INTEGER,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_vectors (
      product_id INTEGER PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
      source_text TEXT NOT NULL,
      vector_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      sale_date TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity >= 0),
      unit_price REAL NOT NULL CHECK (unit_price >= 0),
      total_amount REAL NOT NULL CHECK (total_amount >= 0),
      region TEXT,
      customer_ref TEXT,
      channel TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(sale_date);
    CREATE INDEX IF NOT EXISTS idx_sales_product ON sales(product_id);

    CREATE TABLE IF NOT EXISTS production_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      total_planned INTEGER NOT NULL,
      horizon_days INTEGER NOT NULL,
      distribution_json TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS forecast_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      horizon_days INTEGER NOT NULL,
      category TEXT NOT NULL,
      model_used TEXT NOT NULL,
      mae REAL,
      wmape REAL,
      confidence TEXT NOT NULL,
      history_start TEXT,
      history_end TEXT,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  cachedDb = db;
  cachedDbPath = targetPath;
  return db;
}

export function resetDbConnectionForTests(): void {
  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {}
  }
  cachedDb = null;
  cachedDbPath = null;
}

function mapProductRow(row: Record<string, unknown>): ProductRecord {
  return {
    id: Number(row.id),
    code: String(row.code),
    name: String(row.name),
    model: String(row.model),
    color: String(row.color),
    material: String(row.material),
    category: row.category as SizeCategory,
    size: Number(row.size),
    unitPrice: Number(row.unit_price),
    stockQty: Number(row.stock_qty),
    producedQty: Number(row.produced_qty),
    leadTimeDays:
      row.lead_time_days === null || row.lead_time_days === undefined
        ? null
        : Number(row.lead_time_days),
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
  };
}

export function upsertProductAndVector(
  db: DatabaseSync,
  input: {
    code: string;
    name: string;
    model: string;
    color: string;
    material: string;
    category: string;
    size: number;
    unitPrice: number;
    stockQty: number;
    producedQty?: number;
    leadTimeDays?: number | null;
    isDemo?: boolean;
  }
): ProductRecord {
  const check = validateCategoryAndSize(input.category, input.size);
  if (!check.ok) {
    throw new Error(check.message);
  }

  const stmt = db.prepare(`
    INSERT INTO products (
      code, name, model, color, material, category, size,
      unit_price, stock_qty, produced_qty, lead_time_days, is_demo
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET
      name = excluded.name,
      model = excluded.model,
      color = excluded.color,
      material = excluded.material,
      category = excluded.category,
      size = excluded.size,
      unit_price = excluded.unit_price,
      stock_qty = excluded.stock_qty,
      produced_qty = CASE
        WHEN excluded.produced_qty > 0 THEN excluded.produced_qty
        ELSE products.produced_qty
      END,
      lead_time_days = COALESCE(excluded.lead_time_days, products.lead_time_days),
      is_demo = excluded.is_demo
    RETURNING *
  `);

  const row = stmt.get(
    input.code.trim().toUpperCase(),
    input.name.trim(),
    input.model.trim(),
    input.color.trim(),
    input.material.trim(),
    check.category,
    check.size,
    Number(input.unitPrice) || 0,
    Math.max(0, Math.trunc(Number(input.stockQty) || 0)),
    Math.max(0, Math.trunc(Number(input.producedQty ?? 0) || 0)),
    input.leadTimeDays ?? null,
    input.isDemo ? 1 : 0
  ) as Record<string, unknown>;

  const product = mapProductRow(row);
  const sourceText = buildProductSemanticText(product);
  const vec = generateTextEmbedding(sourceText);

  db.prepare(`
    INSERT INTO product_vectors (product_id, source_text, vector_json, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(product_id) DO UPDATE SET
      source_text = excluded.source_text,
      vector_json = excluded.vector_json,
      updated_at = datetime('now')
  `).run(product.id, sourceText, JSON.stringify(vec));

  return product;
}

export function listProducts(db: DatabaseSync): ProductRecord[] {
  const rows = db
    .prepare("SELECT * FROM products ORDER BY category, size, model, code")
    .all() as Record<string, unknown>[];
  return rows.map(mapProductRow);
}

export function listSales(
  db: DatabaseSync,
  filters?: {
    startDate?: string;
    endDate?: string;
    category?: SizeCategory | "Todas";
    size?: number;
    model?: string;
    region?: string;
  }
): (SaleRecord & {
  productCode: string;
  productName: string;
  model: string;
  category: SizeCategory;
  size: number;
})[] {
  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (filters?.startDate) {
    clauses.push("s.sale_date >= ?");
    params.push(filters.startDate);
  }
  if (filters?.endDate) {
    clauses.push("s.sale_date <= ?");
    params.push(filters.endDate);
  }
  if (filters?.category && filters.category !== "Todas") {
    clauses.push("p.category = ?");
    params.push(filters.category);
  }
  if (filters?.size) {
    clauses.push("p.size = ?");
    params.push(filters.size);
  }
  if (filters?.model && filters.model !== "Todos") {
    clauses.push("p.model = ?");
    params.push(filters.model);
  }
  if (filters?.region && filters.region !== "Todas") {
    clauses.push("s.region = ?");
    params.push(filters.region);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const sql = `
    SELECT s.*, p.code AS product_code, p.name AS product_name,
           p.model AS model, p.category AS category, p.size AS size
    FROM sales s
    JOIN products p ON p.id = s.product_id
    ${where}
    ORDER BY s.sale_date ASC, s.id ASC
  `;
  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    productId: Number(r.product_id),
    saleDate: String(r.sale_date),
    quantity: Number(r.quantity),
    unitPrice: Number(r.unit_price),
    totalAmount: Number(r.total_amount),
    region: r.region ? String(r.region) : null,
    customerRef: r.customer_ref ? String(r.customer_ref) : null,
    channel: r.channel ? String(r.channel) : null,
    isDemo: Number(r.is_demo) === 1,
    productCode: String(r.product_code),
    productName: String(r.product_name),
    model: String(r.model),
    category: r.category as SizeCategory,
    size: Number(r.size),
  }));
}

export function semanticSearchProducts(
  db: DatabaseSync,
  query: string,
  limit = 12
): SemanticSearchHit[] {
  const rows = db
    .prepare(
      `
      SELECT p.*, pv.source_text, pv.vector_json
      FROM products p
      JOIN product_vectors pv ON pv.product_id = p.id
    `
    )
    .all() as Record<string, unknown>[];

  const entries = rows.map((r) => ({
    product: mapProductRow(r),
    sourceText: String(r.source_text),
    vector: JSON.parse(String(r.vector_json)) as number[],
  }));

  return rankProductsByVector(query, entries, limit);
}

export function clearAllData(db: DatabaseSync): void {
  db.exec(`
    DELETE FROM sales;
    DELETE FROM product_vectors;
    DELETE FROM products;
    DELETE FROM production_plans;
    DELETE FROM forecast_runs;
  `);
}

export function seedFictionalDemoData(db: DatabaseSync): {
  productsCreated: number;
  salesCreated: number;
} {
  clearAllData(db);

  const modelsByCategory: Record<
    SizeCategory,
    { model: string; color: string; material: string; price: number }
  > = {
    Infantil: {
      model: "Harv Pop Kids",
      color: "Azul Turquesa",
      material: "Borracha EVA Macia",
      price: 22.9,
    },
    Juvenil: {
      model: "Harv Street Teen",
      color: "Preto Grafite",
      material: "Borracha Popular Flex",
      price: 27.9,
    },
    Adulto: {
      model: "Harv Clássico Popular",
      color: "Azul Marinho",
      material: "Borracha Antiderrapante",
      price: 32.9,
    },
  };

  // Realistic bell-shaped size weights per category
  const sizeWeights: Record<number, number> = {
    30: 0.75,
    31: 0.95,
    32: 1.3,
    33: 1.15,
    34: 0.85,
    35: 0.8,
    36: 1.05,
    37: 1.35,
    38: 1.2,
    39: 0.9,
    40: 1.15,
    41: 1.4,
    42: 1.35,
    43: 0.95,
    44: 0.65,
  };

  const stockBase: Record<number, number> = {
    30: 140,
    31: 110,
    32: 45, // intentionally low alert!
    33: 160,
    34: 130,
    35: 150,
    36: 185,
    37: 55, // intentionally low alert!
    38: 170,
    39: 140,
    40: 210,
    41: 75, // intentionally low alert!
    42: 240,
    43: 165,
    44: 115,
  };

  const createdProducts: ProductRecord[] = [];
  for (const cat of ALL_CATEGORIES) {
    const spec = modelsByCategory[cat];
    for (const size of SIZE_GRADE[cat]) {
      const code = `HE-${cat.slice(0, 3).toUpperCase()}-${size}`;
      const prod = upsertProductAndVector(db, {
        code,
        name: `Chinelo ${spec.model} Tam. ${size} (DEMO)`,
        model: spec.model,
        color: spec.color,
        material: spec.material,
        category: cat,
        size,
        unitPrice: spec.price,
        stockQty: stockBase[size] ?? 120,
        producedQty: 300,
        leadTimeDays: 7,
        isDemo: true,
      });
      createdProducts.push(prod);
    }
  }

  // Generate 70 days of deterministic fictional sales with gentle upward trend + weekend seasonality
  const regions = ["Sudeste", "Nordeste", "Sul", "Centro-Oeste"];
  const channels = ["Atacado", "Varejo Popular", "Distribuidor"];
  const endDate = new Date("2026-12-05T12:00:00Z");
  const totalDays = 70;

  const insertSale = db.prepare(`
    INSERT INTO sales (
      product_id, sale_date, quantity, unit_price, total_amount,
      region, customer_ref, channel, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  let salesCreated = 0;
  db.exec("BEGIN TRANSACTION");
  try {
    for (let dayOffset = totalDays - 1; dayOffset >= 0; dayOffset--) {
      const d = new Date(endDate);
      d.setUTCDate(endDate.getUTCDate() - dayOffset);
      const isoDate = d.toISOString().slice(0, 10);
      const dayOfWeek = d.getUTCDay(); // 0=Sun..6=Sat
      const seasonality = dayOfWeek === 5 || dayOfWeek === 6 ? 1.28 : dayOfWeek === 0 ? 0.82 : 1.0;
      const trend = 1 + ((totalDays - dayOffset) / totalDays) * 0.16;

      for (let i = 0; i < createdProducts.length; i++) {
        const p = createdProducts[i];
        const weight = sizeWeights[p.size] ?? 1.0;
        const catMult = p.category === "Adulto" ? 10 : p.category === "Juvenil" ? 7 : 6;
        const deterministicJitter = ((dayOffset * 7 + i * 3) % 5) - 2;
        const qty = Math.max(
          1,
          Math.round(catMult * weight * seasonality * trend + deterministicJitter)
        );
        const region = regions[(dayOffset + i) % regions.length];
        const channel = channels[(dayOffset + i) % channels.length];

        insertSale.run(
          p.id,
          isoDate,
          qty,
          p.unitPrice,
          Number((qty * p.unitPrice).toFixed(2)),
          region,
          `CLI-DEMO-${((i + dayOffset) % 12) + 1}`,
          channel
        );
        salesCreated++;
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return {
    productsCreated: createdProducts.length,
    salesCreated,
  };
}
