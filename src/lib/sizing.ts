import { SizeCategory } from "@/types/harv-ever";

export const SIZE_GRADE: Record<SizeCategory, readonly number[]> = {
  Infantil: [30, 31, 32, 33, 34],
  Juvenil: [35, 36, 37, 38, 39],
  Adulto: [40, 41, 42, 43, 44],
} as const;

export const ALL_CATEGORIES: readonly SizeCategory[] = [
  "Infantil",
  "Juvenil",
  "Adulto",
] as const;

export const ALL_SIZES: readonly number[] = [
  30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44,
] as const;

export function normalizeCategory(raw: string): SizeCategory | null {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (cleaned === "infantil") return "Infantil";
  if (cleaned === "juvenil") return "Juvenil";
  if (cleaned === "adulto") return "Adulto";
  return null;
}

export function getCategoryForSize(size: number): SizeCategory | null {
  if (!Number.isInteger(size)) return null;
  for (const category of ALL_CATEGORIES) {
    if (SIZE_GRADE[category].includes(size)) {
      return category;
    }
  }
  return null;
}

export function isValidSizeForCategory(
  category: SizeCategory,
  size: number
): boolean {
  return Number.isInteger(size) && SIZE_GRADE[category].includes(size);
}

export function validateCategoryAndSize(
  rawCategory: string,
  rawSize: number | string
):
  | { ok: true; category: SizeCategory; size: number }
  | { ok: false; field: "categoria" | "tamanho"; message: string } {
  const category = normalizeCategory(String(rawCategory ?? ""));
  if (!category) {
    return {
      ok: false,
      field: "categoria",
      message: `Categoria inválida "${rawCategory}". Use exatamente: Infantil, Juvenil ou Adulto.`,
    };
  }

  const parsedSize =
    typeof rawSize === "number" ? rawSize : Number(String(rawSize).trim());
  if (!Number.isInteger(parsedSize)) {
    return {
      ok: false,
      field: "tamanho",
      message: `Tamanho inválido "${rawSize}". Deve ser um número inteiro.`,
    };
  }

  if (!isValidSizeForCategory(category, parsedSize)) {
    const allowed = SIZE_GRADE[category].join(", ");
    return {
      ok: false,
      field: "tamanho",
      message: `O tamanho ${parsedSize} não pertence à categoria ${category} (permitidos: ${allowed}).`,
    };
  }

  return { ok: true, category, size: parsedSize };
}
