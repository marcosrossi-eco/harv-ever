import { ProductRecord, SemanticSearchHit } from "@/types/harv-ever";

const VECTOR_DIM = 256;

const SYNONYM_GROUPS: Record<string, string[]> = {
  chinelo: ["sandalia", "rasteira", "calcado", "dedo", "havaiana", "popular"],
  popular: ["economico", "dia", "basico", "classico", "tradicional", "casual"],
  infantil: ["crianca", "menino", "menina", "kids", "30", "31", "32", "33", "34"],
  juvenil: ["adolescente", "teen", "jovem", "35", "36", "37", "38", "39"],
  adulto: ["masculino", "feminino", "unissex", "40", "41", "42", "43", "44"],
  borracha: ["pvc", "flexivel", "antiderrapante", "duravel", "praia"],
  eva: ["leve", "macio", "conforto", "anatomico"],
  estampado: ["floral", "tropical", "grafite", "colorido", "listrado"],
};

function normalizeTokenText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ");
}

function stemPt(token: string): string {
  if (token.length > 4 && token.endsWith("ais")) return token.slice(0, -3) + "al";
  if (token.length > 4 && token.endsWith("eis")) return token.slice(0, -3) + "el";
  if (token.length > 4 && token.endsWith("ois")) return token.slice(0, -3) + "ol";
  if (token.length > 3 && token.endsWith("is")) return token.slice(0, -2) + "il";
  if (token.length > 4 && token.endsWith("es")) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith("s")) return token.slice(0, -1);
  return token;
}

function hashFnv1a(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

export function buildProductSemanticText(p: {
  code: string;
  name: string;
  model: string;
  color: string;
  material: string;
  category: string;
  size: number;
}): string {
  return [
    `chinelo popular harv ever`,
    p.code,
    p.name,
    p.model,
    p.color,
    p.material,
    p.category,
    `tamanho ${p.size}`,
  ].join(" ");
}

/**
 * Generates a deterministic 256-dim L2-normalized semantic vector using
 * Portuguese token stems, character trigrams, and footwear synonym expansion.
 */
export function generateTextEmbedding(text: string): number[] {
  const vec = new Float64Array(VECTOR_DIM);
  const normalized = normalizeTokenText(text);
  const rawTokens = normalized.split(/\s+/).filter((t) => t.length >= 2);

  const expandedTokens: { token: string; weight: number }[] = [];
  for (const raw of rawTokens) {
    const stemmed = stemPt(raw);
    expandedTokens.push({ token: raw, weight: 1.0 });
    if (stemmed !== raw) expandedTokens.push({ token: stemmed, weight: 0.85 });

    // Synonym expansion
    for (const [root, syns] of Object.entries(SYNONYM_GROUPS)) {
      if (raw === root || stemmed === root || syns.includes(raw) || syns.includes(stemmed)) {
        expandedTokens.push({ token: root, weight: 0.65 });
        for (const s of syns) {
          expandedTokens.push({ token: s, weight: 0.35 });
        }
      }
    }

    // Character 3-grams for morphological tolerance
    if (raw.length >= 3) {
      for (let i = 0; i <= raw.length - 3; i++) {
        expandedTokens.push({ token: `g3:${raw.slice(i, i + 3)}`, weight: 0.3 });
      }
    }
  }

  for (const { token, weight } of expandedTokens) {
    const idx = hashFnv1a(token) % VECTOR_DIM;
    const sign = (hashFnv1a(token, 97) & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  }

  let normSq = 0;
  for (let i = 0; i < VECTOR_DIM; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq) || 1;
  return Array.from(vec, (v) => Number((v / norm).toFixed(6)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
  }
  return Number(Math.max(0, Math.min(1, dot)).toFixed(4));
}

export function rankProductsByVector(
  query: string,
  entries: { product: ProductRecord; vector: number[]; sourceText: string }[],
  limit = 12
): SemanticSearchHit[] {
  const qVec = generateTextEmbedding(query);
  const qTokens = normalizeTokenText(query)
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .map(stemPt);

  return entries
    .map((entry) => {
      const sim = cosineSimilarity(qVec, entry.vector);
      const srcNorm = normalizeTokenText(entry.sourceText);
      const matchedTerms = Array.from(
        new Set(qTokens.filter((t) => srcNorm.includes(t)))
      );
      const categoryMatchBoost = matchedTerms.includes(
        stemPt(normalizeTokenText(entry.product.category))
      )
        ? 0.15
        : 0;
      const combined = Number(
        Math.min(1, sim + categoryMatchBoost).toFixed(4)
      );
      return {
        product: entry.product,
        similarityScore: combined,
        matchedTerms,
      };
    })
    .filter((hit) => hit.similarityScore > 0.12 || hit.matchedTerms.length > 0)
    .sort((a, b) => b.similarityScore - a.similarityScore)
    .slice(0, limit);
}
