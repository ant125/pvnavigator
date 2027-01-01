import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ElektroautoLadeprofilArticle } from "../_articles/elektroauto-ladeprofil";
import { HaushaltslastprofilH25Article } from "../_articles/haushaltslastprofil-h25";
import { PhysikalischesSpeichermodellArticle } from "../_articles/physikalisches-speichermodell";
import { PvErzeugungArticle } from "../_articles/pv-erzeugung";
import { TechnischeSpeicherdimensionierungArticle } from "../_articles/technische-speicherdimensionierung";
import {
  METHODIK_ARTICLES,
  getMethodikArticle,
} from "@/lib/methodik/catalog";
import { loadEvHomeChargingExample } from "@/lib/methodik/exampleCsv";

export function generateStaticParams() {
  return METHODIK_ARTICLES.map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = getMethodikArticle(slug);
  if (!article) {
    return { title: "Methodik | SPEICHERGRENZE" };
  }
  return {
    title: `${article.title} | Methodik | SPEICHERGRENZE`,
    description: article.summary,
  };
}

export default async function MethodikArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = getMethodikArticle(slug);
  if (!article) notFound();

  if (article.slug === "haushaltslastprofil-h25") {
    return <HaushaltslastprofilH25Article article={article} />;
  }

  if (article.slug === "elektroauto-ladeprofil") {
    const example = loadEvHomeChargingExample();
    return (
      <ElektroautoLadeprofilArticle article={article} example={example} />
    );
  }

  if (article.slug === "pv-erzeugung") {
    return <PvErzeugungArticle article={article} />;
  }

  if (article.slug === "physikalisches-speichermodell") {
    return <PhysikalischesSpeichermodellArticle article={article} />;
  }

  if (article.slug === "technische-speicherdimensionierung") {
    return <TechnischeSpeicherdimensionierungArticle article={article} />;
  }

  notFound();
}
