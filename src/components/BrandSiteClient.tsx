"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Menu,
  Minus,
  Package,
  Plus,
  Ruler,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { ALL_CATEGORIES, SIZE_GRADE } from "@/lib/sizing";
import {
  ProductRecord,
  SemanticSearchHit,
  SizeCategory,
} from "@/types/harv-ever";

interface CartLine {
  product: ProductRecord;
  quantity: number;
}

const CATEGORY_META: Record<
  SizeCategory,
  {
    title: string;
    subtitle: string;
    image: string;
    badgeColor: string;
    highlight: string;
  }
> = {
  Infantil: {
    title: "Linha Infantil",
    subtitle: "Tamanhos 30, 31, 32, 33 e 34",
    image: "/images/linha-infantil.jpg",
    badgeColor: "bg-sky-600 text-white",
    highlight: "Tiras anatômicas macias para brincar o dia inteiro.",
  },
  Juvenil: {
    title: "Linha Juvenil",
    subtitle: "Tamanhos 35, 36, 37, 38 e 39",
    image: "/images/linha-juvenil.jpg",
    badgeColor: "bg-amber-500 text-slate-950",
    highlight: "Visual urbano versátil para escola, lazer e praia.",
  },
  Adulto: {
    title: "Linha Adulto",
    subtitle: "Tamanhos 40, 41, 42, 43 e 44",
    image: "/images/linha-adulto.jpg",
    badgeColor: "bg-brand-900 text-white",
    highlight: "Solado antiderrapante reforçado com preço popular.",
  },
};

const SIZE_MEASUREMENTS: {
  size: number;
  category: SizeCategory;
  cm: string;
}[] = [
  { size: 30, category: "Infantil", cm: "20,0 cm" },
  { size: 31, category: "Infantil", cm: "20,7 cm" },
  { size: 32, category: "Infantil", cm: "21,3 cm" },
  { size: 33, category: "Infantil", cm: "22,0 cm" },
  { size: 34, category: "Infantil", cm: "22,7 cm" },
  { size: 35, category: "Juvenil", cm: "23,3 cm" },
  { size: 36, category: "Juvenil", cm: "24,0 cm" },
  { size: 37, category: "Juvenil", cm: "24,7 cm" },
  { size: 38, category: "Juvenil", cm: "25,3 cm" },
  { size: 39, category: "Juvenil", cm: "26,0 cm" },
  { size: 40, category: "Adulto", cm: "26,7 cm" },
  { size: 41, category: "Adulto", cm: "27,3 cm" },
  { size: 42, category: "Adulto", cm: "28,0 cm" },
  { size: 43, category: "Adulto", cm: "28,7 cm" },
  { size: 44, category: "Adulto", cm: "29,3 cm" },
];

interface ModelGroup {
  key: string;
  category: SizeCategory;
  model: string;
  color: string;
  material: string;
  unitPrice: number;
  itemsBySize: Map<number, ProductRecord>;
}

export function BrandSiteClient() {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [hasDemoData, setHasDemoData] = useState(false);
  const [activeCategory, setActiveCategory] = useState<SizeCategory | "Todas">(
    "Todas"
  );
  const [selectedSizeByGroup, setSelectedSizeByGroup] = useState<
    Record<string, number>
  >({});

  // Semantic Search
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchHits, setSearchHits] = useState<SemanticSearchHit[]>([]);

  // Cart & Order simulation
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [customerName, setCustomerName] = useState("Cliente Harv Ever");
  const [region, setRegion] = useState("Sudeste");
  const [channel, setChannel] = useState("Site Oficial Harv Ever");
  const [orderFeedback, setOrderFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState(false);

  async function loadCatalog() {
    const res = await fetch("/api/store");
    if (res.ok) {
      const json = (await res.json()) as {
        products: ProductRecord[];
        hasDemoData: boolean;
      };
      setProducts(json.products);
      setHasDemoData(json.hasDemoData);
    }
  }

  useEffect(() => {
    loadCatalog();
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      const res = await fetch(
        `/api/products?semantic=${encodeURIComponent(trimmed)}`
      );
      if (res.ok) {
        const json = await res.json();
        setSearchHits(json.hits || []);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const modelGroups = useMemo<ModelGroup[]>(() => {
    const map = new Map<string, ModelGroup>();
    for (const p of products) {
      if (activeCategory !== "Todas" && p.category !== activeCategory) continue;
      const key = `${p.category}::${p.model}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          category: p.category,
          model: p.model,
          color: p.color,
          material: p.material,
          unitPrice: p.unitPrice,
          itemsBySize: new Map(),
        });
      }
      map.get(key)!.itemsBySize.set(p.size, p);
    }
    return Array.from(map.values());
  }, [products, activeCategory]);

  function getActiveProductForGroup(group: ModelGroup): ProductRecord | undefined {
    const chosenSize = selectedSizeByGroup[group.key];
    if (chosenSize && group.itemsBySize.has(chosenSize)) {
      return group.itemsBySize.get(chosenSize);
    }
    const orderedSizes = SIZE_GRADE[group.category];
    for (const sz of orderedSizes) {
      if (group.itemsBySize.has(sz)) return group.itemsBySize.get(sz);
    }
    return Array.from(group.itemsBySize.values())[0];
  }

  function addToCart(product: ProductRecord, qty = 1) {
    setOrderFeedback(null);
    setCart((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        return prev.map((l) =>
          l.product.id === product.id
            ? { ...l, quantity: l.quantity + qty }
            : l
        );
      }
      return [...prev, { product, quantity: qty }];
    });
    setCartOpen(true);
  }

  function addCategoryPack(cat: SizeCategory, pairsPerSize = 2) {
    const catProducts = products.filter((p) => p.category === cat);
    if (catProducts.length === 0) return;
    setOrderFeedback(null);
    setCart((prev) => {
      const next = [...prev];
      for (const prod of catProducts) {
        const idx = next.findIndex((l) => l.product.id === prod.id);
        if (idx >= 0) {
          next[idx] = { ...next[idx], quantity: next[idx].quantity + pairsPerSize };
        } else {
          next.push({ product: prod, quantity: pairsPerSize });
        }
      }
      return next;
    });
    setCartOpen(true);
  }

  function updateQty(productId: number, nextQty: number) {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((l) => l.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((l) =>
        l.product.id === productId ? { ...l, quantity: nextQty } : l
      )
    );
  }

  const cartCount = cart.reduce((sum, l) => sum + l.quantity, 0);
  const cartTotal = cart.reduce(
    (sum, l) => sum + l.product.unitPrice * l.quantity,
    0
  );

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (cart.length === 0) return;
    setSubmittingOrder(true);
    setOrderFeedback(null);
    try {
      const res = await fetch("/api/store", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          region,
          channel,
          items: cart.map((l) => ({
            productId: l.product.id,
            quantity: l.quantity,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setOrderFeedback({
          ok: false,
          message: json.error || "Falha ao registrar pedido.",
        });
        return;
      }
      setOrderFeedback({ ok: true, message: json.message });
      setCart([]);
      await loadCatalog();
    } finally {
      setSubmittingOrder(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {/* Top Announcement Bar */}
      <div className="bg-brand-900 text-white text-[11px] sm:text-xs py-2 px-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <span className="font-semibold text-amber-300 hidden sm:inline">
            VERÃO HARV EVER
          </span>
          <p className="flex-1 text-center truncate">
            Chinelos populares do 30 ao 44 · Conforto em borracha EVA &amp; atacado para lojistas
          </p>
          <Link
            href="/painel"
            className="hidden md:inline-flex items-center gap-1 text-blue-200 hover:text-white underline underline-offset-4 shrink-0"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Painel PCP &amp; Demanda
          </Link>
        </div>
      </div>

      {/* Main Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-700 hover:bg-slate-100 rounded-md"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <a href="#topo" className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-lg bg-brand-900 text-white font-black text-sm flex items-center justify-center tracking-tight">
                HE
              </span>
              <div className="leading-none">
                <span className="text-lg sm:text-xl font-extrabold tracking-tight text-brand-900 block">
                  HARV EVER
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-600 hidden sm:block">
                  Chinelos Populares
                </span>
              </div>
            </a>
          </div>

          {/* Desktop Navigation */}
          <nav
            aria-label="Navegação do site"
            className="hidden lg:flex items-center gap-6 text-xs font-bold uppercase tracking-wider text-slate-700"
          >
            <a href="#colecoes" className="hover:text-brand-700">
              Coleções
            </a>
            <button
              type="button"
              onClick={() => {
                setActiveCategory("Infantil");
                document
                  .getElementById("colecoes")
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
              className="hover:text-brand-700"
            >
              Infantil (30–34)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveCategory("Juvenil");
                document
                  .getElementById("colecoes")
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
              className="hover:text-brand-700"
            >
              Juvenil (35–39)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveCategory("Adulto");
                document
                  .getElementById("colecoes")
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
              className="hover:text-brand-700"
            >
              Adulto (40–44)
            </button>
            <a href="#medidas" className="hover:text-brand-700">
              Tabela de Medidas
            </a>
            <a href="#atacado" className="hover:text-brand-700">
              Atacado
            </a>
          </nav>

          {/* Semantic Search & Cart */}
          <div className="flex items-center gap-2">
            <div className="relative hidden md:block w-64">
              <label htmlFor="brand-semantic-search" className="sr-only">
                Buscar chinelos por modelo, categoria ou material
              </label>
              <input
                id="brand-semantic-search"
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Buscar chinelo infantil, EVA..."
                className="w-full h-9 pl-8 pr-3 bg-slate-100 border border-slate-200 rounded-full text-xs focus:bg-white focus:border-brand-700"
              />
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />

              {searchOpen && searchQuery.trim() && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-80 overflow-y-auto">
                  <div className="px-3 py-1.5 bg-slate-50 border-b text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex justify-between">
                    <span>Busca Vetorial Harv Ever</span>
                    <button
                      type="button"
                      onClick={() => setSearchOpen(false)}
                      className="text-slate-700 hover:underline"
                    >
                      Fechar
                    </button>
                  </div>
                  {searchHits.length === 0 ? (
                    <p className="p-3 text-xs text-slate-500">
                      Nenhum chinelo encontrado.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {searchHits.slice(0, 6).map((hit) => (
                        <li
                          key={hit.product.id}
                          className="p-2.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">
                              {hit.product.model} · Tam. {hit.product.size}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {hit.product.category} · {hit.product.material}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              addToCart(hit.product, 1);
                              setSearchOpen(false);
                            }}
                            className="px-2.5 py-1 bg-brand-700 text-white rounded text-[11px] font-semibold shrink-0"
                          >
                            + R$ {hit.product.unitPrice.toFixed(2)}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <Link
              href="/painel"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 hover:border-brand-700 rounded-lg text-xs font-semibold text-slate-700"
            >
              <BarChart3 className="w-3.5 h-3.5 text-brand-700" />
              Painel PCP
            </Link>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label="Abrir sacola de pedidos"
              className="relative inline-flex items-center gap-1.5 px-3.5 py-2 bg-brand-900 hover:bg-brand-700 text-white rounded-lg text-xs font-bold transition-colors"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Sacola</span>
              {cartCount > 0 && (
                <span className="px-1.5 py-0.5 bg-amber-400 text-slate-950 rounded-full text-[10px] font-black">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section
        id="topo"
        className="bg-gradient-to-br from-slate-950 via-brand-900 to-blue-800 text-white"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-400 text-slate-950 rounded-full text-xs font-extrabold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              Coleção Popular · Grade Completa 30 ao 44
            </span>
            <h1 className="text-4xl sm:text-5xl font-black leading-tight tracking-tight">
              Conforto popular para caminhar o Brasil inteiro.
            </h1>
            <p className="text-sm sm:text-base text-blue-100 leading-relaxed max-w-xl">
              Os chinelos <strong>Harv Ever</strong> unem borracha macia de alta durabilidade, tiras confortáveis e preço acessível para toda a família — nas linhas <strong>Infantil (30–34)</strong>, <strong>Juvenil (35–39)</strong> e <strong>Adulto (40–44)</strong>.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <a
                href="#colecoes"
                className="px-6 py-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs sm:text-sm uppercase tracking-wider rounded-lg inline-flex items-center gap-2 transition-colors"
              >
                Escolher Numeração
                <ArrowRight className="w-4 h-4" />
              </a>
              <a
                href="#atacado"
                className="px-6 py-3 bg-white/10 hover:bg-white/20 border border-white/25 text-white font-bold text-xs sm:text-sm uppercase tracking-wider rounded-lg transition-colors"
              >
                Comprar no Atacado
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-white/15 aspect-[4/3]">
              <img
                src="/images/hero-chinelos.jpg"
                alt="Chinelos populares Harv Ever em ambiente de verão"
                className="w-full h-full object-cover"
              />
              <div className="absolute bottom-4 left-4 right-4 bg-slate-950/80 backdrop-blur px-4 py-3 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold text-amber-300">
                    ESTOQUE INTEGRADO AO PCP
                  </p>
                  <p className="text-slate-200">
                    A partir de R$ 22,90 · Grade 30 a 44 disponível
                  </p>
                </div>
                {hasDemoData && (
                  <span className="px-2 py-1 bg-amber-400/20 border border-amber-300/40 text-amber-200 rounded text-[10px] font-semibold">
                    Catálogo Demo
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Value Pillars */}
      <section className="border-b border-slate-200 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              icon: Package,
              title: "Grade Completa 30–44",
              desc: "Infantil, Juvenil e Adulto sempre padronizados.",
            },
            {
              icon: ShieldCheck,
              title: "Borracha Antiderrapante",
              desc: "EVA macio e solado texturizado resistente.",
            },
            {
              icon: Store,
              title: "Varejo & Atacado",
              desc: "Pedidos avulsos ou grades fechadas para lojistas.",
            },
            {
              icon: Truck,
              title: "Envio Rápido Nacional",
              desc: "Estoque sincronizado em tempo real com a fábrica.",
            },
          ].map((p) => {
            const Icon = p.icon;
            return (
              <div key={p.title} className="flex items-start gap-3">
                <Icon className="w-5 h-5 text-brand-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    {p.title}
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">{p.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Category & Interactive Size Storefront */}
      <section
        id="colecoes"
        className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-brand-700">
              Catálogo Oficial Harv Ever
            </span>
            <h2 className="text-3xl font-black text-slate-900 mt-1">
              Escolha sua Linha e Numeração
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            {(["Todas", ...ALL_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-4 py-2 rounded-full text-xs font-bold transition-colors ${
                  activeCategory === cat
                    ? "bg-brand-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {cat === "Todas"
                  ? "Todas (30–44)"
                  : `${cat} (${SIZE_GRADE[cat][0]}–${SIZE_GRADE[cat][4]})`}
              </button>
            ))}
          </div>
        </div>

        {/* Product Model Cards */}
        {modelGroups.length === 0 ? (
          <div className="p-10 bg-slate-50 border border-slate-200 rounded-2xl text-center space-y-2">
            <p className="font-bold text-slate-800">
              Nenhum modelo cadastrado nesta categoria no momento.
            </p>
            <Link
              href="/painel"
              className="inline-block text-xs font-bold text-brand-700 underline"
            >
              Cadastrar produtos ou importar planilha no Painel PCP
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            {modelGroups.map((group) => {
              const meta = CATEGORY_META[group.category];
              const activeProd = getActiveProductForGroup(group);
              if (!activeProd) return null;

              return (
                <article
                  key={group.key}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col"
                >
                  <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                    <img
                      src={meta.image}
                      alt={`${group.model} — ${meta.title}`}
                      className="w-full h-full object-cover"
                    />
                    <span
                      className={`absolute top-3 left-3 px-3 py-1 rounded-full text-[11px] font-bold ${meta.badgeColor}`}
                    >
                      {meta.title} · {SIZE_GRADE[group.category][0]}–
                      {SIZE_GRADE[group.category][4]}
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex flex-col space-y-4">
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-lg font-extrabold text-slate-900">
                          {group.model}
                        </h3>
                        <span className="text-lg font-black text-brand-700">
                          R$ {activeProd.unitPrice.toFixed(2)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Cor: <strong>{activeProd.color}</strong> · Material:{" "}
                        <strong>{activeProd.material}</strong>
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {meta.highlight}
                      </p>
                    </div>

                    {/* Interactive Size Selector */}
                    <div>
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className="font-bold text-slate-700">
                          Selecione o tamanho:
                        </span>
                        <span
                          className={`font-semibold ${
                            activeProd.stockQty < 60
                              ? "text-amber-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {activeProd.stockQty > 0
                            ? `${activeProd.stockQty} pares em estoque`
                            : "Esgotado"}
                        </span>
                      </div>

                      <div className="grid grid-cols-5 gap-2">
                        {SIZE_GRADE[group.category].map((sz) => {
                          const item = group.itemsBySize.get(sz);
                          const isSelected = activeProd.size === sz;
                          return (
                            <button
                              key={sz}
                              type="button"
                              disabled={!item}
                              onClick={() =>
                                setSelectedSizeByGroup((prev) => ({
                                  ...prev,
                                  [group.key]: sz,
                                }))
                              }
                              className={`h-10 rounded-lg text-xs font-extrabold border transition-colors ${
                                !item
                                  ? "bg-slate-100 text-slate-300 border-slate-200 cursor-not-allowed"
                                  : isSelected
                                  ? "bg-brand-900 text-white border-brand-900"
                                  : "bg-white text-slate-800 border-slate-300 hover:border-brand-700"
                              }`}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-auto pt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={activeProd.stockQty <= 0}
                        onClick={() => addToCart(activeProd, 1)}
                        className="flex-1 py-2.5 px-4 bg-brand-700 hover:bg-brand-600 disabled:opacity-40 text-white rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        Adicionar Tam. {activeProd.size}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Size Measurement Guide */}
      <section
        id="medidas"
        className="bg-slate-50 border-y border-slate-200 py-14"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] text-brand-700">
                <Ruler className="w-4 h-4" />
                Guia Oficial de Numeração
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
                Tabela de Medidas Harv Ever (30 ao 44)
              </h2>
            </div>
            <p className="text-xs text-slate-600 max-w-md">
              Meça do calcanhar até a ponta do maior dedo. Para pés mais largos ou maior folga no verão, opte por um número acima dentro da faixa.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {ALL_CATEGORIES.map((cat) => (
              <div
                key={cat}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm"
              >
                <div className="px-4 py-3 bg-brand-900 text-white flex items-center justify-between">
                  <span className="font-bold text-sm">Categoria {cat}</span>
                  <span className="text-xs text-amber-300 font-semibold">
                    {SIZE_GRADE[cat][0]}–{SIZE_GRADE[cat][4]}
                  </span>
                </div>
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="py-2 px-4">Tamanho</th>
                      <th className="py-2 px-4 text-right">
                        Comprimento do Pé
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {SIZE_MEASUREMENTS.filter((m) => m.category === cat).map(
                      (row) => (
                        <tr key={row.size}>
                          <td className="py-2 px-4 font-bold text-slate-900">
                            {row.size}
                          </td>
                          <td className="py-2 px-4 text-right text-slate-600">
                            {row.cm}
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Brand Story & Quality */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-5">
          <div className="rounded-2xl overflow-hidden shadow-lg aspect-[4/5] bg-slate-100">
            <img
              src="/images/fabrica-qualidade.jpg"
              alt="Qualidade e conforto dos chinelos Harv Ever no dia a dia"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
        <div className="lg:col-span-7 space-y-4">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-brand-700">
            Sobre a Harv Ever
          </span>
          <h2 className="text-3xl font-black text-slate-900">
            Produção popular inteligente: sem falta nas prateleiras, sem desperdício na fábrica.
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            A <strong>Harv Ever</strong> nasceu para entregar chinelos duráveis, macios e com preço honesto para mercados, farmácias, redes populares e consumidores finais. Cada grade — do <strong>30 infantil</strong> ao <strong>44 adulto</strong> — é planejada com base no giro real de vendas para garantir que o tamanho mais procurado esteja sempre disponível.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
              <strong className="text-slate-900 block">
                Composto EVA + Borracha
              </strong>
              <span className="text-slate-600">
                Leveza na pisada com solado que não deforma fácil.
              </span>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
              <strong className="text-slate-900 block">
                Gestão Orientada a Dados
              </strong>
              <span className="text-slate-600">
                Loja integrada em tempo real ao{" "}
                <Link href="/painel" className="text-brand-700 underline">
                  Painel PCP de Demanda
                </Link>
                .
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Wholesale / B2B Quick Grade Pack */}
      <section
        id="atacado"
        className="bg-brand-900 text-white py-14"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-3 max-w-xl">
            <span className="text-xs font-extrabold uppercase tracking-[0.2em] text-amber-300">
              Atacado &amp; Lojistas
            </span>
            <h2 className="text-3xl font-black">
              Abasteça sua loja com grade fechada em 1 clique
            </h2>
            <p className="text-sm text-blue-100">
              Adicione um pacote completo (2 pares de cada tamanho da linha escolhida = 10 pares por grade) direto na sacola e registre seu pedido integrado ao nosso controle de produção.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {ALL_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => addCategoryPack(cat, 2)}
                className="p-4 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl text-left transition-colors"
              >
                <span className="text-[11px] font-bold uppercase text-amber-300">
                  Pack 10 Pares
                </span>
                <p className="text-base font-extrabold mt-0.5">{cat}</p>
                <p className="text-xs text-blue-100 mt-0.5">
                  Tam. {SIZE_GRADE[cat].join(", ")}
                </p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-slate-950 text-slate-400 py-10 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div>
            <p className="text-white font-extrabold tracking-wider">
              HARV EVER · CHINELOS POPULARES
            </p>
            <p className="mt-1">
              Grade Infantil (30–34), Juvenil (35–39) e Adulto (40–44) · Dados protegidos conforme LGPD.
            </p>
          </div>
          <div className="flex items-center gap-5">
            <a href="#colecoes" className="hover:text-white">
              Coleções
            </a>
            <a href="#medidas" className="hover:text-white">
              Medidas
            </a>
            <Link
              href="/painel"
              className="text-amber-300 hover:text-amber-200 font-semibold"
            >
              Acessar Painel PCP &amp; Demanda
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full p-5 flex flex-col space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <span className="font-black text-brand-900">HARV EVER</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <a
              href="#colecoes"
              onClick={() => setMobileMenuOpen(false)}
              className="text-sm font-semibold py-1"
            >
              Coleções (30 ao 44)
            </a>
            <a
              href="#medidas"
              onClick={() => setMobileMenuOpen(false)}
              className="text-sm font-semibold py-1"
            >
              Tabela de Medidas
            </a>
            <a
              href="#atacado"
              onClick={() => setMobileMenuOpen(false)}
              className="text-sm font-semibold py-1"
            >
              Atacado B2B
            </a>
            <Link
              href="/painel"
              onClick={() => setMobileMenuOpen(false)}
              className="mt-2 py-2.5 px-4 bg-brand-900 text-white rounded-lg text-xs font-bold text-center"
            >
              Abrir Painel PCP &amp; Demanda
            </Link>
          </aside>
        </div>
      )}

      {/* Cart & Order Drawer */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Sacola de pedidos Harv Ever"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setCartOpen(false)}
          />
          <aside className="relative z-10 w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-extrabold text-lg text-slate-900 flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-brand-700" />
                Sua Sacola ({cartCount} pares)
              </h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Fechar sacola"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {orderFeedback && (
                <div
                  className={`p-3.5 rounded-xl border text-xs ${
                    orderFeedback.ok
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-red-50 border-red-200 text-red-900"
                  }`}
                >
                  <p className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {orderFeedback.message}
                  </p>
                  {orderFeedback.ok && (
                    <Link
                      href="/painel"
                      className="inline-block mt-2 font-bold underline"
                    >
                      Ver venda registrada no Painel PCP →
                    </Link>
                  )}
                </div>
              )}

              {cart.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-12">
                  Sua sacola está vazia. Selecione uma numeração na vitrine para montar seu pedido.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {cart.map((line) => (
                    <li
                      key={line.product.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {line.product.model}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {line.product.category} · Tam.{" "}
                          <strong>{line.product.size}</strong> · R${" "}
                          {line.product.unitPrice.toFixed(2)}
                        </p>
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateQty(line.product.id, line.quantity - 1)
                            }
                            aria-label="Diminuir quantidade"
                            className="p-1 border border-slate-300 rounded"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="text-xs font-bold px-1">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateQty(line.product.id, line.quantity + 1)
                            }
                            aria-label="Aumentar quantidade"
                            className="p-1 border border-slate-300 rounded"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="text-right">
                        <p className="text-sm font-bold text-slate-900">
                          R${" "}
                          {(line.product.unitPrice * line.quantity).toFixed(2)}
                        </p>
                        <button
                          type="button"
                          onClick={() => updateQty(line.product.id, 0)}
                          aria-label="Remover item"
                          className="text-slate-400 hover:text-red-600 mt-1"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {cart.length > 0 && (
              <form
                onSubmit={handleCheckout}
                className="p-5 border-t border-slate-200 bg-slate-50 space-y-3"
              >
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label
                      htmlFor="cart-client"
                      className="block font-semibold text-slate-600 mb-1"
                    >
                      Cliente / Loja
                    </label>
                    <input
                      id="cart-client"
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full h-8 px-2 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="cart-region"
                      className="block font-semibold text-slate-600 mb-1"
                    >
                      Região
                    </label>
                    <select
                      id="cart-region"
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="w-full h-8 px-2 border border-slate-300 rounded bg-white"
                    >
                      <option value="Sudeste">Sudeste</option>
                      <option value="Nordeste">Nordeste</option>
                      <option value="Sul">Sul</option>
                      <option value="Centro-Oeste">Centro-Oeste</option>
                      <option value="Norte">Norte</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="cart-channel"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Canal
                  </label>
                  <select
                    id="cart-channel"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value)}
                    className="w-full h-8 px-2 border border-slate-300 rounded bg-white text-xs"
                  >
                    <option value="Site Oficial Harv Ever">
                      Site Oficial (Varejo)
                    </option>
                    <option value="Atacado">Atacado / Lojista</option>
                  </select>
                </div>

                <div className="flex items-baseline justify-between pt-2 border-t border-slate-200">
                  <span className="text-xs font-bold uppercase text-slate-600">
                    Total do Pedido
                  </span>
                  <span className="text-xl font-black text-slate-900">
                    R$ {cartTotal.toFixed(2)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submittingOrder}
                  className="w-full py-3 bg-brand-700 hover:bg-brand-600 text-white rounded-xl text-xs font-extrabold uppercase tracking-wider transition-colors"
                >
                  {submittingOrder
                    ? "Registrando..."
                    : "Confirmar Pedido & Atualizar Estoque"}
                </button>
              </form>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
