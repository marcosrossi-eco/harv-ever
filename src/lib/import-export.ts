import crypto from "node:crypto";
import * as XLSX from "xlsx";
import { validateCategoryAndSize } from "@/lib/sizing";
import {
  ImportValidationError,
  NormalizedImportRow,
  ProductionPlanOutput,
  SizeForecastRow,
} from "@/types/harv-ever";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export const TEMPLATE_HEADERS = [
  "codigo_produto",
  "nome_produto",
  "modelo",
  "cor",
  "material",
  "categoria",
  "tamanho",
  "data_venda",
  "quantidade_vendida",
  "preco_unitario",
  "regiao",
  "cliente",
  "canal_venda",
  "quantidade_estoque",
  "quantidade_produzida",
  "prazo_reposicao_dias",
] as const;

const HEADER_ALIASES: Record<string, (typeof TEMPLATE_HEADERS)[number]> = {
  codigo: "codigo_produto",
  codigo_produto: "codigo_produto",
  sku: "codigo_produto",
  nome: "nome_produto",
  nome_produto: "nome_produto",
  produto: "nome_produto",
  modelo: "modelo",
  cor: "cor",
  material: "material",
  categoria: "categoria",
  tamanho: "tamanho",
  grade: "tamanho",
  data: "data_venda",
  data_venda: "data_venda",
  quantidade_vendida: "quantidade_vendida",
  qtd_vendida: "quantidade_vendida",
  vendas: "quantidade_vendida",
  preco: "preco_unitario",
  preco_unitario: "preco_unitario",
  regiao: "regiao",
  cliente: "cliente",
  canal: "canal_venda",
  canal_venda: "canal_venda",
  estoque: "quantidade_estoque",
  quantidade_estoque: "quantidade_estoque",
  produzida: "quantidade_produzida",
  quantidade_produzida: "quantidade_produzida",
  prazo_reposicao: "prazo_reposicao_dias",
  prazo_reposicao_dias: "prazo_reposicao_dias",
};

function normalizeHeaderKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

/**
 * Neutralizes Excel/CSV formula injection (=, +, -, @, tab, CR) on export.
 */
export function sanitizeSpreadsheetCell(value: string | number | null | undefined): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return value;
  const trimmed = value.trimStart();
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Pseudonymizes customer identifier for LGPD compliance when personal data is imported.
 */
export function pseudonymizeCustomer(
  rawCustomer: string | null,
  anonymize: boolean
): string | null {
  if (!rawCustomer || !rawCustomer.trim()) return null;
  const clean = rawCustomer.trim();
  if (!anonymize) return clean;

  const secret =
    process.env.HARV_EVER_LGPD_SECRET || "harv-ever-local-lgpd-default-salt";
  const digest = crypto
    .createHmac("sha256", secret)
    .update(clean)
    .digest("hex")
    .slice(0, 12)
    .toUpperCase();
  return `LGPD-${digest}`;
}

export function parseFlexibleDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;

  // Excel serial date number
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 20000 && raw < 90000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const m = String(parsed.m).padStart(2, "0");
      const d = String(parsed.d).padStart(2, "0");
      return `${parsed.y}-${m}-${d}`;
    }
  }

  const s = String(raw).trim();
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const dt = new Date(`${s}T12:00:00Z`);
    if (!Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === s) {
      return s;
    }
    return null;
  }

  // DD/MM/YYYY
  const brMatch = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brMatch) {
    const [, dd, mm, yyyy] = brMatch;
    const iso = `${yyyy}-${mm}-${dd}`;
    const dt = new Date(`${iso}T12:00:00Z`);
    if (!Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === iso) {
      return iso;
    }
    return null;
  }

  return null;
}

function parseNonNegativeNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return 0;
  const str = String(raw).trim().replace(",", ".");
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function parseAndValidateSpreadsheet(
  buffer: Buffer,
  options?: { anonymizeCustomers?: boolean }
): {
  validRows: NormalizedImportRow[];
  errors: ImportValidationError[];
} {
  const workbook = XLSX.read(buffer, { type: "buffer", raw: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return {
      validRows: [],
      errors: [{ rowNumber: 1, field: "arquivo", message: "Planilha vazia ou ilegível." }],
    };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
  });

  if (rawObjects.length === 0) {
    return {
      validRows: [],
      errors: [{ rowNumber: 1, field: "arquivo", message: "Nenhuma linha de dados encontrada." }],
    };
  }

  const validRows: NormalizedImportRow[] = [];
  const errors: ImportValidationError[] = [];

  rawObjects.forEach((rawRow, idx) => {
    const rowNumber = idx + 2; // 1-based + header row
    const mapped: Partial<Record<(typeof TEMPLATE_HEADERS)[number], unknown>> = {};

    for (const [k, v] of Object.entries(rawRow)) {
      const canonical = HEADER_ALIASES[normalizeHeaderKey(k)];
      if (canonical) mapped[canonical] = v;
    }

    const code = String(mapped.codigo_produto ?? "").trim();
    const name = String(mapped.nome_produto ?? "").trim();
    const model = String(mapped.modelo ?? "").trim() || "Popular Clássico";
    const color = String(mapped.cor ?? "").trim() || "Padrão";
    const material = String(mapped.material ?? "").trim() || "Borracha EVA";

    if (!code) {
      errors.push({
        rowNumber,
        field: "codigo_produto",
        message: "Código do produto é obrigatório.",
      });
    }
    if (!name) {
      errors.push({
        rowNumber,
        field: "nome_produto",
        message: "Nome do produto é obrigatório.",
      });
    }

    const sizeCheck = validateCategoryAndSize(
      String(mapped.categoria ?? ""),
      String(mapped.tamanho ?? "")
    );
    if (!sizeCheck.ok) {
      errors.push({
        rowNumber,
        field: sizeCheck.field,
        message: sizeCheck.message,
      });
    }

    const saleDate = parseFlexibleDate(mapped.data_venda);
    if (!saleDate) {
      errors.push({
        rowNumber,
        field: "data_venda",
        message: `Data inválida "${mapped.data_venda}". Use YYYY-MM-DD ou DD/MM/YYYY.`,
      });
    }

    const quantitySold = parseNonNegativeNumber(mapped.quantidade_vendida);
    if (quantitySold === null || !Number.isInteger(quantitySold)) {
      errors.push({
        rowNumber,
        field: "quantidade_vendida",
        message: `Quantidade vendida inválida "${mapped.quantidade_vendida}". Informe número inteiro >= 0.`,
      });
    }

    const unitPrice = parseNonNegativeNumber(mapped.preco_unitario);
    if (unitPrice === null) {
      errors.push({
        rowNumber,
        field: "preco_unitario",
        message: `Preço unitário inválido "${mapped.preco_unitario}". Informe valor >= 0.`,
      });
    }

    const stockQty = parseNonNegativeNumber(mapped.quantidade_estoque);
    if (stockQty === null || !Number.isInteger(stockQty)) {
      errors.push({
        rowNumber,
        field: "quantidade_estoque",
        message: `Estoque inválido "${mapped.quantidade_estoque}". Informe inteiro >= 0.`,
      });
    }

    const producedQty = parseNonNegativeNumber(mapped.quantidade_produzida);
    if (producedQty === null || !Number.isInteger(producedQty)) {
      errors.push({
        rowNumber,
        field: "quantidade_produzida",
        message: `Quantidade produzida inválida "${mapped.quantidade_produzida}". Informe inteiro >= 0.`,
      });
    }

    const rawLead = String(mapped.prazo_reposicao_dias ?? "").trim();
    let leadTimeDays: number | null = null;
    if (rawLead !== "") {
      const parsedLead = Number(rawLead);
      if (!Number.isInteger(parsedLead) || parsedLead < 0) {
        errors.push({
          rowNumber,
          field: "prazo_reposicao_dias",
          message: `Prazo de reposição inválido "${rawLead}". Informe dias inteiros >= 0.`,
        });
      } else {
        leadTimeDays = parsedLead;
      }
    }

    const hasRowError = errors.some((e) => e.rowNumber === rowNumber);
    if (!hasRowError && sizeCheck.ok && saleDate) {
      const rawCustomer = String(mapped.cliente ?? "").trim() || null;
      validRows.push({
        code,
        name,
        model,
        color,
        material,
        category: sizeCheck.category,
        size: sizeCheck.size,
        saleDate,
        quantitySold: quantitySold!,
        unitPrice: unitPrice!,
        region: String(mapped.regiao ?? "").trim() || null,
        customerRef: pseudonymizeCustomer(
          rawCustomer,
          options?.anonymizeCustomers ?? true
        ),
        channel: String(mapped.canal_venda ?? "").trim() || null,
        stockQty: stockQty!,
        producedQty: producedQty!,
        leadTimeDays,
      });
    }
  });

  return { validRows, errors };
}

export function buildTemplateWorkbook(format: "csv" | "xlsx"): Buffer {
  const sampleRows = [
    {
      codigo_produto: "HE-INF-32",
      nome_produto: "Chinelo Harv Pop Kids 32",
      modelo: "Harv Pop Kids",
      cor: "Azul Turquesa",
      material: "Borracha EVA",
      categoria: "Infantil",
      tamanho: 32,
      data_venda: "2026-11-15",
      quantidade_vendida: 24,
      preco_unitario: 22.9,
      regiao: "Sudeste",
      cliente: "Loja Popular Centro",
      canal_venda: "Atacado",
      quantidade_estoque: 110,
      quantidade_produzida: 180,
      prazo_reposicao_dias: 7,
    },
    {
      codigo_produto: "HE-JUV-37",
      nome_produto: "Chinelo Harv Street Teen 37",
      modelo: "Harv Street Teen",
      cor: "Preto Grafite",
      material: "Borracha Flex",
      categoria: "Juvenil",
      tamanho: 37,
      data_venda: "2026-11-15",
      quantidade_vendida: 31,
      preco_unitario: 27.9,
      regiao: "Nordeste",
      cliente: "Distribuidora Bahia",
      canal_venda: "Distribuidor",
      quantidade_estoque: 95,
      quantidade_produzida: 200,
      prazo_reposicao_dias: 7,
    },
    {
      codigo_produto: "HE-ADU-41",
      nome_produto: "Chinelo Harv Clássico Popular 41",
      modelo: "Harv Clássico Popular",
      cor: "Azul Marinho",
      material: "Borracha Antiderrapante",
      categoria: "Adulto",
      tamanho: 41,
      data_venda: "2026-11-15",
      quantidade_vendida: 45,
      preco_unitario: 32.9,
      regiao: "Sul",
      cliente: "Rede Calçados Sul",
      canal_venda: "Varejo Popular",
      quantidade_estoque: 150,
      quantidade_produzida: 300,
      prazo_reposicao_dias: 5,
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows, {
    header: [...TEMPLATE_HEADERS],
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Modelo_Harv_Ever");

  if (format === "csv") {
    const csv = XLSX.utils.sheet_to_csv(ws);
    return Buffer.from("\uFEFF" + csv, "utf8");
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export function exportForecastAndProductionBuffer(params: {
  format: "csv" | "xlsx";
  forecastRows: SizeForecastRow[];
  productionPlan?: ProductionPlanOutput | null;
}): Buffer {
  const rows = params.forecastRows.map((f) => {
    const prodRow = params.productionPlan?.rows.find(
      (r) => r.size === f.size && r.category === f.category
    );
    return {
      Categoria: sanitizeSpreadsheetCell(f.category),
      Tamanho: f.size,
      Vendas_Historicas_Pares: f.historicalQty,
      Demanda_Prevista_Pares: f.predictedQty,
      Participacao_Categoria_Pct: f.sharePercent,
      Estoque_Atual_Pares: f.currentStock,
      Deficit_Cobertura_Pares: f.netGap,
      Producao_Sugerida_Pares: prodRow ? prodRow.allocatedProduction : 0,
      Estoque_Projetado_Final: prodRow
        ? prodRow.projectedFinalStock
        : f.currentStock,
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Grade_Demanda_HarvEver");

  if (params.format === "csv") {
    const csv = XLSX.utils.sheet_to_csv(ws);
    return Buffer.from("\uFEFF" + csv, "utf8");
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
