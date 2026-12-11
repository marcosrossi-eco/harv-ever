import type { Metadata } from "next";
import React from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Harv Ever | Prognóstico de Demanda & Planejamento por Tamanho",
  description:
    "Sistema de organização de catálogo, busca vetorial, previsão de demanda (30/60/90 dias) e planejamento de produção por grade de tamanhos para a Harv Ever.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen bg-slate-50 text-slate-900 font-sans">
        {children}
      </body>
    </html>
  );
}
