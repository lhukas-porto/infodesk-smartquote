import React, { useState, useMemo } from 'react';
import { 
  BarChart3, 
  TrendingUp, 
  DollarSign, 
  CheckCircle2, 
  Clock, 
  Percent, 
  Building2, 
  Filter, 
  CalendarDays,
  FileText,
  ArrowUpRight,
  Zap,
  Package,
  Tag,
  ExternalLink,
  Layers,
  Sparkles,
  Truck,
  ChevronRight,
  AlertTriangle,
  ShieldCheck
} from 'lucide-react';
import { Quote, ClientCompany, Product } from '../types';
import { 
  formatCompanyPrefix, 
  resolveSupplierName,
  normalizeToOfficialCategory,
  inferOfficialCategoryFromProduct,
  normalizeSearchText,
  normalizeQuoteCode
} from '../utils/aiEmailParser';
import { getClientCompanies } from '../utils/storage';
import { parseQuoteTimestamp, isSameDay, updateDraftQuotesToToday } from '../utils/dateUtils';
import { formatBRL } from '../utils/currencyFormatter';

export { parseQuoteTimestamp, isSameDay, updateDraftQuotesToToday };

export type DatePeriodFilter = 'today' | '7days' | 'thisMonth' | '30days' | '90days' | 'all' | 'custom';

interface DashboardViewProps {
  quotes: Quote[];
  clientCompanies?: ClientCompany[];
  products?: Product[];
  onNavigateToHistory: () => void;
  onNavigateToBuilder: () => void;
  onOpenQuote?: (quote: Quote) => void;
}

/**
 * Busca e normaliza a empresa EXATAMENTE como está cadastrada no Gerenciamento de Clientes (client_companies).
 */
export function resolveClientDisplayName(
  rawCompany: string | undefined, 
  registeredCompanies?: ClientCompany[]
): string {
  if (!rawCompany || !rawCompany.trim()) return 'Cliente não informado';
  const clean = rawCompany.trim().replace(/^(ao|à|a|para)\s+/i, '').trim();
  const norm = clean.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  let list: ClientCompany[] = [];
  try {
    list = registeredCompanies && registeredCompanies.length > 0 
      ? registeredCompanies 
      : getClientCompanies();
  } catch {
    list = registeredCompanies || [];
  }

  // 1. Tenta correspondência exata
  for (const c of list) {
    const cClean = (c.name || '').replace(/^(ao|à|a|para)\s+/i, '').trim();
    const cNorm = cClean.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (cNorm === norm) {
      const pref = c.prefix || (c.name.trim().toLowerCase().startsWith('ao ') ? 'Ao' : 'À');
      return `${pref} ${cClean}`;
    }
  }

  // 2. Tenta correspondência por contenção ou palavras-chave significativas
  for (const c of list) {
    const cClean = (c.name || '').replace(/^(ao|à|a|para)\s+/i, '').trim();
    const cNorm = cClean.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (cNorm.includes(norm) || norm.includes(cNorm)) {
      const pref = c.prefix || (c.name.trim().toLowerCase().startsWith('ao ') ? 'Ao' : 'À');
      return `${pref} ${cClean}`;
    }
    const cWords = cNorm.split(/\s+/).filter(w => w.length >= 3);
    const qWords = norm.split(/\s+/).filter(w => w.length >= 3);
    if (cWords.some(cw => qWords.includes(cw))) {
      const pref = c.prefix || (c.name.trim().toLowerCase().startsWith('ao ') ? 'Ao' : 'À');
      return `${pref} ${cClean}`;
    }
  }

  // 3. Formatação gramatical oficial
  return formatCompanyPrefix(rawCompany);
}

export function getCategoryBadgeStyle(category?: string): string {
  if (!category) return 'bg-slate-100 text-slate-700 border-slate-200';
  const c = category.toLowerCase();
  if (c.includes('redes') || c.includes('telefonia')) return 'bg-sky-50 text-sky-800 border-sky-200';
  if (c.includes('informática') || c.includes('hardware')) return 'bg-indigo-50 text-indigo-800 border-indigo-200';
  if (c.includes('elétrica') || c.includes('iluminação')) return 'bg-amber-50 text-amber-900 border-amber-300';
  if (c.includes('ferramentas') || c.includes('medição')) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (c.includes('papelaria') || c.includes('artes') || c.includes('escritório')) return 'bg-purple-50 text-purple-800 border-purple-200';
  if (c.includes('eletrodomésticos') || c.includes('refrigeração') || c.includes('copa')) return 'bg-cyan-50 text-cyan-800 border-cyan-200';
  if (c.includes('limpeza') || c.includes('higiene') || c.includes('descartáveis')) return 'bg-teal-50 text-teal-800 border-teal-200';
  if (c.includes('energia') || c.includes('nobreaks') || c.includes('baterias')) return 'bg-orange-50 text-orange-800 border-orange-200';
  if (c.includes('impressão') || c.includes('automação')) return 'bg-rose-50 text-rose-800 border-rose-200';
  if (c.includes('construção') || c.includes('acabamento') || c.includes('marcenaria')) return 'bg-stone-100 text-stone-800 border-stone-300';
  if (c.includes('equipamentos') || c.includes('industriais')) return 'bg-slate-100 text-slate-800 border-slate-300';
  if (c.includes('áudio') || c.includes('vídeo') || c.includes('apresentação')) return 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200';
  if (c.includes('monitores') || c.includes('displays') || c.includes('tvs')) return 'bg-blue-50 text-blue-800 border-blue-200';
  if (c.includes('pet shop') || c.includes('veterinária')) return 'bg-lime-50 text-lime-900 border-lime-300';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function getCategoryIcon(category?: string): string {
  if (!category) return '🏷️';
  const c = category.toLowerCase();
  if (c.includes('redes') || c.includes('telefonia')) return '🌐';
  if (c.includes('informática') || c.includes('hardware')) return '💻';
  if (c.includes('elétrica') || c.includes('iluminação')) return '⚡';
  if (c.includes('ferramentas') || c.includes('medição')) return '🔩';
  if (c.includes('papelaria') || c.includes('artes') || c.includes('escritório')) return '📄';
  if (c.includes('eletrodomésticos') || c.includes('refrigeração') || c.includes('copa')) return '🧊';
  if (c.includes('limpeza') || c.includes('higiene') || c.includes('descartáveis')) return '🧻';
  if (c.includes('energia') || c.includes('nobreaks') || c.includes('baterias')) return '🔋';
  if (c.includes('impressão') || c.includes('automação')) return '🖨️';
  if (c.includes('construção') || c.includes('acabamento') || c.includes('marcenaria')) return '🧱';
  if (c.includes('equipamentos') || c.includes('industriais')) return '⚙️';
  if (c.includes('áudio') || c.includes('vídeo') || c.includes('apresentação')) return '🎙️';
  if (c.includes('monitores') || c.includes('displays') || c.includes('tvs')) return '🖥️';
  if (c.includes('pet shop') || c.includes('veterinária')) return '🐾';
  return '📦';
}

export function getCategoryBarColor(category?: string): string {
  if (!category) return 'bg-slate-400';
  const c = category.toLowerCase();
  if (c.includes('redes') || c.includes('telefonia')) return 'bg-sky-500';
  if (c.includes('informática') || c.includes('hardware')) return 'bg-indigo-500';
  if (c.includes('elétrica') || c.includes('iluminação')) return 'bg-amber-500';
  if (c.includes('ferramentas') || c.includes('medição')) return 'bg-emerald-500';
  if (c.includes('papelaria') || c.includes('artes') || c.includes('escritório')) return 'bg-purple-500';
  if (c.includes('eletrodomésticos') || c.includes('refrigeração') || c.includes('copa')) return 'bg-cyan-500';
  if (c.includes('limpeza') || c.includes('higiene') || c.includes('descartáveis')) return 'bg-teal-500';
  if (c.includes('energia') || c.includes('nobreaks') || c.includes('baterias')) return 'bg-orange-500';
  if (c.includes('impressão') || c.includes('automação')) return 'bg-rose-500';
  if (c.includes('construção') || c.includes('acabamento') || c.includes('marcenaria')) return 'bg-stone-500';
  if (c.includes('equipamentos') || c.includes('industriais')) return 'bg-slate-500';
  if (c.includes('áudio') || c.includes('vídeo') || c.includes('apresentação')) return 'bg-fuchsia-500';
  if (c.includes('monitores') || c.includes('displays') || c.includes('tvs')) return 'bg-blue-500';
  if (c.includes('pet shop') || c.includes('veterinária')) return 'bg-lime-500';
  return 'bg-slate-400';
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  quotes,
  clientCompanies,
  products,
  onNavigateToHistory,
  onNavigateToBuilder,
  onOpenQuote
}) => {
  const [selectedDepartment, setSelectedDepartment] = useState<string | null>(null);
  const [period, setPeriod] = useState<DatePeriodFilter>('thisMonth');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  // Rótulo textual amigável do período ativo
  const getPeriodLabel = (p: DatePeriodFilter): string => {
    switch (p) {
      case 'today': return 'Hoje';
      case '7days': return '7 dias';
      case 'thisMonth': return 'Este Mês';
      case '30days': return '30 dias';
      case '90days': return '90 dias';
      case 'custom': return 'Personalizado';
      case 'all': 
      default:
        return 'Histórico';
    }
  };

  // Filtra as cotações por período selecionado
  const filteredQuotes = useMemo(() => {
    if (period === 'all') return quotes;

    const now = new Date();

    if (period === 'today') {
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
      return quotes.filter(q => {
        const t = parseQuoteTimestamp(q);
        return t >= startOfToday && t <= endOfToday;
      });
    }

    if (period === '7days') {
      const past7d = now.getTime() - (7 * 24 * 60 * 60 * 1000);
      return quotes.filter(q => {
        const t = parseQuoteTimestamp(q);
        return t >= past7d;
      });
    }

    if (period === 'thisMonth') {
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
      return quotes.filter(q => {
        const t = parseQuoteTimestamp(q);
        return t >= startOfMonth;
      });
    }

    if (period === '30days') {
      const past30d = now.getTime() - (30 * 24 * 60 * 60 * 1000);
      return quotes.filter(q => {
        const t = parseQuoteTimestamp(q);
        return t >= past30d;
      });
    }

    if (period === '90days') {
      const past90d = now.getTime() - (90 * 24 * 60 * 60 * 1000);
      return quotes.filter(q => {
        const t = parseQuoteTimestamp(q);
        return t >= past90d;
      });
    }

    if (period === 'custom') {
      const startMs = customStartDate ? new Date(`${customStartDate}T00:00:00`).getTime() : 0;
      const endMs = customEndDate ? new Date(`${customEndDate}T23:59:59`).getTime() : Number.MAX_SAFE_INTEGER;
      return quotes.filter(q => {
        const t = parseQuoteTimestamp(q);
        return t >= startMs && t <= endMs;
      });
    }

    return quotes;
  }, [quotes, period, customStartDate, customEndDate]);

  // Cálculos de KPIs Estratégicos e Analíticos (com deduplicação de propostas e lucro líquido real)
  const stats = useMemo(() => {
    // Deduplica propostas pelo código normalizado ou ID para jamais somar duplicatas no BI
    const dedupMap = new Map<string, Quote>();
    for (const q of filteredQuotes) {
      const normCode = normalizeQuoteCode(q.code);
      const key = normCode || q.id || '';
      if (!key) continue;
      const prev = dedupMap.get(key);
      if (!prev) {
        dedupMap.set(key, q);
      } else {
        const prevTs = prev.updatedAt ? new Date(prev.updatedAt).getTime() : 0;
        const currTs = q.updatedAt ? new Date(q.updatedAt).getTime() : 0;
        if (currTs >= prevTs) {
          dedupMap.set(key, q);
        }
      }
    }
    const uniqueQuotes = Array.from(dedupMap.values());

    const totalQuotes = uniqueQuotes.length;
    let totalQuotedAmount = 0;
    let totalApprovedAmount = 0;
    let totalApprovedCost = 0;
    let totalQuotedCost = 0;
    let approvedCount = 0;
    let sentCount = 0;
    let draftCount = 0;
    let negotiatingCount = 0;
    let lostCount = 0;
    let totalMarginSum = 0;

    const clientMap: Record<string, { company: string; count: number; totalAmount: number; approvedAmount: number }> = {};
    const supplierMap: Record<string, { supplier: string; itemCount: number; totalAmount: number; quoteCount: number }> = {};
    const categoryMap: Record<string, { category: string; itemCount: number; totalAmount: number }> = {};
    const categoryProductsMap: Record<string, Record<string, { name: string; soldQty: number; soldAmount: number; quotedQty: number; quotedAmount: number }>> = {};
    const lossReasonMap: Record<string, { reason: string; count: number; totalAmount: number }> = {};
    const supplierScorecardMap: Record<string, { supplier: string; purchasesCount: number; quotedTotal: number; actualTotal: number }> = {};
    let totalProjectedProfitOnPurchased = 0;
    let totalRealizedProfitOnPurchased = 0;
    const reconciledDeals: Array<{ code: string; client: string; projectedProfit: number; realizedProfit: number; delta: number }> = [];

    for (const q of uniqueQuotes) {
      const amt = q.totalAmount || 0;
      totalQuotedAmount += amt;
      totalMarginSum += (q.averageMargin !== undefined && q.averageMargin !== null ? Number(q.averageMargin) : 0);

      const status = q.status || 'draft';
      const isApproved = status === 'approved';

      let quoteApprovedRevenue = 0;
      let quoteApprovedRealCost = 0;
      let quoteHasApprovedItems = false;

      if (isApproved) {
        if (q.items && q.items.length > 0) {
          const approvedItems = q.items.filter(it => !(it.approved === false && it.approvedQuantity === 0) && !(it.isOptional && it.approved !== true));
          if (approvedItems.length > 0) {
            quoteHasApprovedItems = true;
            for (const it of approvedItems) {
              const qty = (it.approvedQuantity !== undefined && it.approvedQuantity > 0)
                ? it.approvedQuantity
                : (it.quantity > 0 ? it.quantity : 1);
              const itemRev = (it.unitPrice && it.unitPrice > 0)
                ? (it.unitPrice * qty)
                : (it.totalPrice || 0);
              const itemCost = (it.actualCostPrice !== undefined && Number(it.actualCostPrice) > 0)
                ? Number(it.actualCostPrice)
                : ((it.costPrice || 0) * qty);
              const itemShip = it.actualShippingCost !== undefined
                ? Number(it.actualShippingCost)
                : ((it.shippingCost ?? q.globalShipping ?? 0) * qty);
              const itemTaxPct = it.actualTaxPercent ?? it.taxPercent ?? q.globalTaxPercent ?? 9.1;
              const itemTax = itemRev * (itemTaxPct / 100);

              quoteApprovedRevenue += itemRev;
              quoteApprovedRealCost += (itemCost + itemShip + itemTax);

              if (it.actualCostPrice !== undefined && Number(it.actualCostPrice) > 0 && (it.costPrice || 0) > 0) {
                const quotedItemCost = (it.costPrice || 0) * qty;
                const quotedShip = (it.shippingCost ?? q.globalShipping ?? 0) * qty;
                const projTax = itemRev * ((it.taxPercent ?? q.globalTaxPercent ?? 9.1) / 100);
                const projProf = itemRev - quotedItemCost - quotedShip - projTax;
                const realProf = itemRev - Number(it.actualCostPrice) - itemShip - itemTax;
                totalProjectedProfitOnPurchased += projProf;
                totalRealizedProfitOnPurchased += realProf;

                const realSupp = (it.actualSupplier || it.supplier || 'Fornecedor não informado').trim();
                if (!supplierScorecardMap[realSupp]) {
                  supplierScorecardMap[realSupp] = { supplier: realSupp, purchasesCount: 0, quotedTotal: 0, actualTotal: 0 };
                }
                supplierScorecardMap[realSupp].purchasesCount++;
                supplierScorecardMap[realSupp].quotedTotal += quotedItemCost;
                supplierScorecardMap[realSupp].actualTotal += Number(it.actualCostPrice);
              }
            }
            const purchasedItemsInQuote = approvedItems.filter(it => it.actualCostPrice !== undefined && Number(it.actualCostPrice) > 0);
            if (purchasedItemsInQuote.length > 0) {
              let qProj = 0;
              let qReal = 0;
              purchasedItemsInQuote.forEach(it => {
                const qty = (it.approvedQuantity !== undefined && it.approvedQuantity > 0) ? it.approvedQuantity : (it.quantity > 0 ? it.quantity : 1);
                const rev = (it.unitPrice && it.unitPrice > 0) ? (it.unitPrice * qty) : (it.totalPrice || 0);
                const qCost = (it.costPrice || 0) * qty;
                const qShip = (it.shippingCost ?? q.globalShipping ?? 0) * qty;
                const rShip = it.actualShippingCost !== undefined ? Number(it.actualShippingCost) : qShip;
                const qTax = rev * ((it.taxPercent ?? q.globalTaxPercent ?? 9.1) / 100);
                const rTax = rev * ((it.actualTaxPercent ?? it.taxPercent ?? q.globalTaxPercent ?? 9.1) / 100);
                qProj += (rev - qCost - qShip - qTax);
                qReal += (rev - Number(it.actualCostPrice) - rShip - rTax);
              });
              reconciledDeals.push({
                code: q.code || q.id,
                client: resolveClientDisplayName(q.clientCompany, clientCompanies),
                projectedProfit: qProj,
                realizedProfit: qReal,
                delta: qReal - qProj
              });
            }
          }
        } else if ((q.approvedTotalAmount ?? amt) > 0) {
          quoteHasApprovedItems = true;
          quoteApprovedRevenue = q.approvedTotalAmount !== undefined ? Number(q.approvedTotalAmount) : amt;
          const markup = q.averageMargin !== undefined && q.averageMargin !== null ? Number(q.averageMargin) : 35;
          const estTax = q.totalTaxes !== undefined && q.totalTaxes > 0 ? Number(q.totalTaxes) : (quoteApprovedRevenue * ((q.globalTaxPercent ?? 9.1) / 100));
          const netRev = Math.max(0, quoteApprovedRevenue - estTax);
          const estBaseCost = markup > 0 ? netRev / (1 + (markup / 100)) : netRev;
          quoteApprovedRealCost = estBaseCost + estTax;
        }

        if (quoteApprovedRevenue <= 0 && q.approvedTotalAmount && q.approvedTotalAmount > 0) {
          quoteApprovedRevenue = Number(q.approvedTotalAmount);
        }

        if (quoteHasApprovedItems && quoteApprovedRevenue > 0) {
          approvedCount++;
          totalApprovedAmount += quoteApprovedRevenue;
          totalApprovedCost += quoteApprovedRealCost;
        } else {
          sentCount++;
        }
      } else if (status === 'sent') {
        sentCount++;
      } else if (status === 'negotiating') {
        negotiatingCount++;
      } else if (status === 'rejected' || status === 'lost') {
        lostCount++;
        const reasonKey = (q.lossReason && q.lossReason.trim()) ? q.lossReason.trim() : 'Motivo não informado';
        if (!lossReasonMap[reasonKey]) {
          lossReasonMap[reasonKey] = { reason: reasonKey, count: 0, totalAmount: 0 };
        }
        lossReasonMap[reasonKey].count++;
        lossReasonMap[reasonKey].totalAmount += amt;
      } else {
        draftCount++;
      }

      // Agrupamento por cliente buscando no cadastro oficial
      const clientName = resolveClientDisplayName(q.clientCompany, clientCompanies);
      if (!clientMap[clientName]) {
        clientMap[clientName] = { company: clientName, count: 0, totalAmount: 0, approvedAmount: 0 };
      }
      clientMap[clientName].count++;
      clientMap[clientName].totalAmount += amt;
      if (isApproved && quoteHasApprovedItems) {
        clientMap[clientName].approvedAmount += quoteApprovedRevenue;
      }

      // Custos e Mix por Fornecedor e Categoria Oficial
      let quoteCost = 0;
      if (q.items && q.items.length > 0) {
        for (const it of q.items) {
          const qty = it.quantity || 1;
          const cost = (it.costPrice || 0) * qty;
          const itemAmt = (it.totalPrice || ((it.unitPrice || 0) * qty)) || (cost > 0 ? cost * 1.35 : 0);
          quoteCost += cost;

          // Fornecedores & Distribuidores
          const supp = resolveSupplierName(it, products);
          if (!supplierMap[supp]) {
            supplierMap[supp] = { supplier: supp, itemCount: 0, totalAmount: 0, quoteCount: 0 };
          }
          supplierMap[supp].itemCount += qty;
          supplierMap[supp].totalAmount += cost > 0 ? cost : itemAmt * 0.75;
          supplierMap[supp].quoteCount++;

          // Categorias Oficiais (prioriza categoria atualizada no Catálogo + classificador inteligente para corrigir itens antigos)
          const normItName = normalizeSearchText(it.name);
          const matchedCatalog = (products || []).find(p =>
            (it.productId && p.id === it.productId) ||
            (it.partNumber && p.partNumber && it.partNumber.trim().toLowerCase() === p.partNumber.trim().toLowerCase()) ||
            (normItName && p.name && normalizeSearchText(p.name) === normItName)
          );
          const rawCat = (matchedCatalog?.category && matchedCatalog.category !== 'Diversos & Sazonais')
            ? matchedCatalog.category
            : (it.category || '');
          const cat = inferOfficialCategoryFromProduct(it.name, it.description, it.ncm || matchedCatalog?.ncm, rawCat);
          if (!categoryMap[cat]) {
            categoryMap[cat] = { category: cat, itemCount: 0, totalAmount: 0 };
          }
          categoryMap[cat].itemCount += qty;
          categoryMap[cat].totalAmount += itemAmt;

          if (!categoryProductsMap[cat]) categoryProductsMap[cat] = {};
          const prodKey = normItName || (it.name || 'Produto').trim().toLowerCase();
          if (!categoryProductsMap[cat][prodKey]) {
            categoryProductsMap[cat][prodKey] = {
              name: (matchedCatalog?.name || it.name || 'Produto sem nome').trim(),
              soldQty: 0,
              soldAmount: 0,
              quotedQty: 0,
              quotedAmount: 0
            };
          }
          categoryProductsMap[cat][prodKey].quotedQty += qty;
          categoryProductsMap[cat][prodKey].quotedAmount += itemAmt;
          const isApprovedItem = isApproved && !(it.approved === false && it.approvedQuantity === 0) && !(it.isOptional && it.approved !== true);
          if (isApprovedItem) {
            const soldQ = (it.approvedQuantity !== undefined && it.approvedQuantity > 0) ? it.approvedQuantity : qty;
            const soldA = (it.unitPrice && it.unitPrice > 0) ? (it.unitPrice * soldQ) : itemAmt;
            categoryProductsMap[cat][prodKey].soldQty += soldQ;
            categoryProductsMap[cat][prodKey].soldAmount += soldA;
          }
        }
      } else {
        const markup = q.averageMargin !== undefined && q.averageMargin !== null ? Number(q.averageMargin) : 35;
        const estCost = markup > 0 ? amt / (1 + (markup / 100)) : amt;
        quoteCost = estCost;
      }

      totalQuotedCost += quoteCost;
    }

    const approvedGrossProfit = Math.max(0, totalApprovedAmount - totalApprovedCost);
    const totalQuotedGrossProfit = Math.max(0, totalQuotedAmount - totalQuotedCost);

    const conversionRate = (sentCount + approvedCount + negotiatingCount + lostCount) > 0 
      ? (approvedCount / (sentCount + approvedCount + negotiatingCount + lostCount)) * 100 
      : 0;

    const averageTicket = totalQuotes > 0 ? totalQuotedAmount / totalQuotes : 0;
    const approvedAverageTicket = approvedCount > 0 ? totalApprovedAmount / approvedCount : 0;
    const averageMargin = totalQuotes > 0 ? totalMarginSum / totalQuotes : 0;

    // Top Clientes
    const topClients = Object.values(clientMap)
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .slice(0, 5);

    // Top Fornecedores & Distribuidores
    const topSuppliers = Object.values(supplierMap)
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .slice(0, 5);

    // Mix de Categorias (com percentual relativo)
    const totalCategoryVolume = Object.values(categoryMap).reduce((acc, c) => acc + c.totalAmount, 0) || totalQuotedAmount || 1;
    const topCategories = Object.values(categoryMap)
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .map(cat => {
        const prodEntries = Object.values(categoryProductsMap[cat.category] || {});
        const topProducts = prodEntries
          .sort((a, b) => {
            if (b.soldAmount !== a.soldAmount) return b.soldAmount - a.soldAmount;
            if (b.soldQty !== a.soldQty) return b.soldQty - a.soldQty;
            return b.quotedAmount - a.quotedAmount;
          })
          .slice(0, 5);
        return {
          ...cat,
          percentage: Math.min(100, Math.max(0, (cat.totalAmount / totalCategoryVolume) * 100)),
          badgeStyle: getCategoryBadgeStyle(cat.category),
          icon: getCategoryIcon(cat.category),
          barColor: getCategoryBarColor(cat.category),
          topProducts
        };
      });

    // Radar de Oportunidades Quentes (Propostas em Negociação Ativa ou Enviadas recentes)
    const hotOpportunities = uniqueQuotes
      .filter(q => q.status === 'negotiating' || q.status === 'sent')
      .sort((a, b) => (b.totalAmount || 0) - (a.totalAmount || 0))
      .slice(0, 3);

    // Fallback se não houver cotações em negociação: pega as maiores propostas ativas
    const displayOpportunities = hotOpportunities.length > 0 
      ? hotOpportunities 
      : uniqueQuotes
          .filter(q => q.status !== 'rejected' && q.status !== 'lost')
          .sort((a, b) => (b.totalAmount || 0) - (a.totalAmount || 0))
          .slice(0, 3);

    const lossReasons = Object.values(lossReasonMap).sort((a, b) => b.count - a.count).slice(0, 6);
    const supplierScorecard = Object.values(supplierScorecardMap)
      .map(s => ({
        ...s,
        variancePct: s.quotedTotal > 0 ? ((s.actualTotal - s.quotedTotal) / s.quotedTotal) * 100 : 0
      }))
      .sort((a, b) => b.actualTotal - a.actualTotal)
      .slice(0, 6);
    const topReconciledDeals = reconciledDeals.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 5);

    return {
      totalQuotes,
      totalQuotedAmount,
      totalApprovedAmount,
      totalApprovedCost,
      totalQuotedCost,
      approvedGrossProfit,
      totalQuotedGrossProfit,
      approvedCount,
      sentCount,
      draftCount,
      negotiatingCount,
      lostCount,
      conversionRate,
      averageTicket,
      approvedAverageTicket,
      averageMargin,
      topClients,
      topSuppliers,
      topCategories,
      displayOpportunities,
      lossReasons,
      supplierScorecard,
      topReconciledDeals,
      totalProjectedProfitOnPurchased,
      totalRealizedProfitOnPurchased
    };
  }, [filteredQuotes, clientCompanies, products]);

  // Dias decorridos desde a cotação
  const getDaysPending = (q: Quote): number => {
    const t = parseQuoteTimestamp(q);
    const diffMs = Date.now() - t;
    return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      
      {/* ─── HEADER EXECUTIVO COM DESIGN SYSTEM OFICIAL ─── */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-gradient-to-br from-amber-500 to-amber-700 text-white rounded-2xl shadow-sm shrink-0">
            <BarChart3 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="sq-page-title">
                Dashboard Comercial & Inteligência de Vendas
              </h1>
            </div>
            <p className="sq-page-subtitle">
              Métricas executivas, rentabilidade e oportunidades em aberto.
            </p>
          </div>
        </div>

        {/* Filtros de Período & Contador Rápido */}
        <div className="flex flex-col sm:items-end items-stretch gap-2.5 ml-auto shrink-0 w-full sm:w-auto">
          {/* Badge Contador Rápido no Header */}
          <div className="flex items-center gap-2 px-3.5 py-1.5 bg-amber-50/90 border border-amber-200/90 rounded-xl text-amber-950 shadow-2xs self-start sm:self-end">
            <FileText className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="text-xs font-semibold text-slate-600">No período:</span>
            <span className="font-mono font-bold text-amber-900 text-sm bg-white px-2.5 py-0.5 rounded-lg border border-amber-200 shadow-2xs tabular-nums">
              {stats.totalQuotes} {stats.totalQuotes === 1 ? 'orçamento' : 'orçamentos'}
            </span>
          </div>

          {/* Botões de Seleção de Período */}
          <div className="flex items-center justify-start sm:justify-end bg-slate-100 p-1 rounded-xl border border-slate-200 gap-0.5 overflow-x-auto scrollbar-thin max-w-full self-stretch sm:self-end shadow-2xs">
            <button
              type="button"
              onClick={() => setPeriod('today')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                period === 'today' ? 'bg-white text-amber-800 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => setPeriod('7days')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                period === '7days' ? 'bg-white text-amber-800 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              7 dias
            </button>
            <button
              type="button"
              onClick={() => setPeriod('thisMonth')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                period === 'thisMonth' ? 'bg-white text-amber-800 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Este Mês
            </button>
            <button
              type="button"
              onClick={() => setPeriod('30days')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                period === '30days' ? 'bg-white text-amber-800 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              30 dias
            </button>
            <button
              type="button"
              onClick={() => setPeriod('90days')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                period === '90days' ? 'bg-white text-amber-800 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              90 dias
            </button>
            <button
              type="button"
              onClick={() => setPeriod('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                period === 'all' ? 'bg-white text-amber-800 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setPeriod('custom')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 flex items-center gap-1.5 ${
                period === 'custom' ? 'bg-white text-amber-800 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Filtrar por intervalo de datas"
            >
              <CalendarDays className="w-3.5 h-3.5 text-amber-600" />
              <span>Datas</span>
            </button>
          </div>
        </div>
      </div>

      {/* Barra de Filtro Customizado de Datas */}
      {period === 'custom' && (
        <div className="bg-amber-50/80 border border-amber-200/90 p-3 rounded-2xl flex flex-wrap items-center justify-end gap-3 text-xs animate-fadeIn ml-auto w-fit shadow-2xs">
          <div className="flex items-center gap-1.5 font-bold text-amber-950">
            <Filter className="w-3.5 h-3.5 text-amber-600" />
            <span>Intervalo Personalizado:</span>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-slate-600 font-semibold">De:</label>
            <input
              type="date"
              value={customStartDate}
              onChange={e => setCustomStartDate(e.target.value)}
              className="bg-white border border-slate-200 px-2.5 py-1 rounded-xl text-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 text-xs font-mono shadow-2xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-slate-600 font-semibold">Até:</label>
            <input
              type="date"
              value={customEndDate}
              onChange={e => setCustomEndDate(e.target.value)}
              className="bg-white border border-slate-200 px-2.5 py-1 rounded-xl text-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 text-xs font-mono shadow-2xs"
            />
          </div>
          {(customStartDate || customEndDate) && (
            <button
              type="button"
              onClick={() => { setCustomStartDate(''); setCustomEndDate(''); }}
              className="text-xs font-bold text-amber-800 hover:text-amber-950 underline ml-auto cursor-pointer"
            >
              Limpar datas
            </button>
          )}
        </div>
      )}

      {/* ─── 6 CARDS DE MÉTRICAS SUPERIORES (WORKSTATION 3D COM BORDAS DE ACENTO E HOVER TÁTIL) ─── */}
      <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3">
        
        {/* Card 1: Orçamentos Emitidos */}
        <div className="sq-accent-top-amber bg-white border border-slate-200/90 p-3 sm:p-3.5 rounded-2xl shadow-2xs relative overflow-hidden bg-gradient-to-br from-white via-white to-amber-50/40 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-md cursor-default">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] tracking-wider text-amber-900 flex items-center gap-1.5 shrink-0 font-bold uppercase">
              <FileText className="w-3.5 h-3.5 text-amber-600" />
              Orçamentos
            </span>
            <span className="px-1.5 py-0.5 bg-amber-100 text-amber-900 rounded-md text-[10px] font-bold font-mono whitespace-nowrap shrink-0">
              {getPeriodLabel(period)}
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono mt-1 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
            <span className="text-amber-700">{stats.totalQuotes}</span>
            <span className="text-xs font-semibold text-slate-500 font-sans">
              {stats.totalQuotes === 1 ? 'cotação' : 'cotações'}
            </span>
          </div>
          <div className="text-[10px] text-slate-500 font-medium mt-1 truncate" title={`${stats.approvedCount} aprovados · ${stats.sentCount + stats.negotiatingCount} em negociação`}>
            {stats.approvedCount} aprovados · {stats.sentCount + stats.negotiatingCount} em negoc.
          </div>
        </div>

        {/* Card 2: Volume Cotado Total */}
        <div className="sq-accent-top-amber bg-white border border-slate-200/90 p-3 sm:p-3.5 rounded-2xl shadow-2xs flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-md cursor-default">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] tracking-wider text-slate-500 shrink-0 font-bold uppercase">
              Volume Cotado
            </span>
            <DollarSign className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <div className="text-base sm:text-base xl:text-base 2xl:text-lg font-bold text-slate-900 font-mono mt-1 whitespace-nowrap tracking-tight tabular-nums" title={formatBRL(stats.totalQuotedAmount)}>
            {formatBRL(stats.totalQuotedAmount)}
          </div>
          <div className="text-[10px] text-slate-400 font-medium mt-0.5 truncate">
            Soma de {stats.totalQuotes} {stats.totalQuotes === 1 ? 'proposta' : 'propostas'}
          </div>
        </div>

        {/* Card 3: Vendas Aprovadas */}
        <div className="sq-accent-top-emerald bg-white border border-slate-200/90 p-3 sm:p-3.5 rounded-2xl shadow-2xs flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-md cursor-default">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] tracking-wider text-emerald-700 shrink-0 font-bold uppercase">
              Vendas Aprovadas
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="text-base sm:text-base xl:text-base 2xl:text-lg font-bold text-emerald-700 font-mono mt-1 whitespace-nowrap tracking-tight tabular-nums" title={formatBRL(stats.totalApprovedAmount)}>
            {formatBRL(stats.totalApprovedAmount)}
          </div>
          <div className="text-[10px] text-emerald-600/80 font-medium mt-0.5 truncate font-mono">
            {stats.approvedCount} pedidos fechados • {getPeriodLabel(period)}
          </div>
        </div>

        {/* Card 4 (NOVO): Lucro Bruto Realizado em R$ */}
        <div className="sq-accent-top-emerald bg-white border border-slate-200/90 p-3 sm:p-3.5 rounded-2xl shadow-2xs bg-gradient-to-br from-white via-white to-emerald-50/40 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-md cursor-default">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] tracking-wider text-emerald-800 flex items-center gap-1 shrink-0 font-bold uppercase">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              Lucro Realizado
            </span>
            <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-900 rounded-md text-[10px] font-bold font-mono shrink-0">
              R$
            </span>
          </div>
          <div className="text-base sm:text-base xl:text-base 2xl:text-lg font-black text-emerald-700 font-mono mt-1 whitespace-nowrap tracking-tight tabular-nums" title={formatBRL(stats.approvedGrossProfit)}>
            {formatBRL(stats.approvedGrossProfit)}
          </div>
          <div className="text-[10px] text-emerald-700/80 font-medium mt-0.5 truncate font-mono">
            Margem: {stats.totalApprovedAmount > 0 ? ((stats.approvedGrossProfit / stats.totalApprovedAmount) * 100).toFixed(1) : stats.averageMargin.toFixed(1)}% aplicada
          </div>
        </div>

        {/* Card 5: Taxa de Conversão */}
        <div className="sq-accent-top-purple bg-white border border-slate-200/90 p-3 sm:p-3.5 rounded-2xl shadow-2xs flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-md cursor-default">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] tracking-wider text-slate-500 shrink-0 font-bold uppercase">
              Conversão
            </span>
            <Percent className="w-4 h-4 text-purple-600 shrink-0" />
          </div>
          <div className="text-base sm:text-base xl:text-base 2xl:text-lg font-bold text-purple-700 font-mono mt-1 whitespace-nowrap tabular-nums">
            {stats.conversionRate.toFixed(1)}%
          </div>
          <div className="text-[10px] text-slate-400 font-medium mt-0.5 truncate">
            Aprovadas / Apresentadas
          </div>
        </div>

        {/* Card 6: Ticket Médio Comparativo */}
        <div className="sq-accent-top-amber bg-white border border-slate-200/90 p-3 sm:p-3.5 rounded-2xl shadow-2xs flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-md cursor-default">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] tracking-wider text-slate-500 shrink-0 font-bold uppercase">
              Ticket Médio
            </span>
            <Tag className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <div className="text-base sm:text-base xl:text-base 2xl:text-lg font-bold text-slate-900 font-mono mt-1 whitespace-nowrap tracking-tight tabular-nums" title={formatBRL(stats.averageTicket)}>
            {formatBRL(stats.averageTicket)}
          </div>
          <div className="text-[10px] text-slate-400 font-medium mt-0.5 truncate tabular-nums">
            Fechado: {formatBRL(stats.approvedAverageTicket)}
          </div>
        </div>

      </div>

      {/* ─── GRID CENTRAL: FUNIL & MIX DE DEPARTAMENTOS (7 COLS) | RANKINGS (5 COLS) ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Coluna Esquerda: Funil Visual de Vendas + Mix de Departamentos (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Card Funil Comercial com Esteira Visual de Pipeline */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="sq-section-title">
                <TrendingUp className="w-4 h-4 text-amber-600" />
                <span>Funil de Conversão & Esteira Comercial</span>
              </h2>
              <span className="text-xs text-slate-400 font-medium">Ciclo completo de vendas</span>
            </div>

            {/* Esteira Visual Conectada (Pipeline Horizontal) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 bg-slate-50 rounded-2xl border border-slate-200/80">
              {/* Estágio 1: Rascunho */}
              <div className="bg-white p-2.5 rounded-xl border border-amber-200/60 shadow-2xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-[10px] font-bold text-amber-900 uppercase">
                  <span>1. Rascunho</span>
                  <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-lg font-black font-mono text-slate-900 tabular-nums">{stats.draftCount}</span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    {stats.totalQuotes > 0 ? ((stats.draftCount / stats.totalQuotes) * 100).toFixed(0) : 0}%
                  </span>
                </div>
              </div>

              {/* Estágio 2: Enviada */}
              <div className="bg-white p-2.5 rounded-xl border border-amber-300/80 shadow-2xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-[10px] font-bold text-amber-900 uppercase">
                  <span>2. Enviada</span>
                  <span className="w-2 h-2 rounded-full bg-amber-600"></span>
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-lg font-black font-mono text-slate-900 tabular-nums">{stats.sentCount}</span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    {stats.totalQuotes > 0 ? ((stats.sentCount / stats.totalQuotes) * 100).toFixed(0) : 0}%
                  </span>
                </div>
              </div>

              {/* Estágio 3: Negociação */}
              <div className="bg-white p-2.5 rounded-xl border border-purple-200/80 shadow-2xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-[10px] font-bold text-purple-900 uppercase">
                  <span>3. Negociação</span>
                  <span className="w-2 h-2 rounded-full bg-purple-600"></span>
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-lg font-black font-mono text-slate-900 tabular-nums">{stats.negotiatingCount}</span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    {stats.totalQuotes > 0 ? ((stats.negotiatingCount / stats.totalQuotes) * 100).toFixed(0) : 0}%
                  </span>
                </div>
              </div>

              {/* Estágio 4: Aprovada */}
              <div className="bg-white p-2.5 rounded-xl border border-emerald-300/80 shadow-2xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-[10px] font-bold text-emerald-900 uppercase">
                  <span>4. Aprovada</span>
                  <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-lg font-black font-mono text-emerald-700 tabular-nums">{stats.approvedCount}</span>
                  <span className="text-[10px] font-bold text-emerald-600">
                    {stats.totalQuotes > 0 ? ((stats.approvedCount / stats.totalQuotes) * 100).toFixed(0) : 0}%
                  </span>
                </div>
              </div>
            </div>

            {/* Barras Proporcionais Detalhadas */}
            <div className="space-y-3.5 pt-1">
              {[
                { label: 'Rascunhos em Edição', count: stats.draftCount, color: 'bg-amber-400', barBg: 'bg-amber-100', dotBg: 'bg-amber-400' },
                { label: 'Propostas Enviadas ao Cliente', count: stats.sentCount, color: 'bg-amber-600', barBg: 'bg-amber-100', dotBg: 'bg-amber-600' },
                { label: 'Em Negociação Ativa (Quentes)', count: stats.negotiatingCount, color: 'bg-purple-600', barBg: 'bg-purple-100', dotBg: 'bg-purple-600' },
                { label: 'Vendas Aprovadas (Fechadas)', count: stats.approvedCount, color: 'bg-emerald-600', barBg: 'bg-emerald-100', dotBg: 'bg-emerald-600' },
                { label: 'Propostas Declinadas / Perdidas', count: stats.lostCount, color: 'bg-rose-400', barBg: 'bg-rose-100', dotBg: 'bg-rose-400' },
              ].map(stage => {
                const pct = stats.totalQuotes > 0 ? (stage.count / stats.totalQuotes) * 100 : 0;
                return (
                  <div key={stage.label} className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-700 flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${stage.dotBg}`}></span>
                        <span>{stage.label}</span>
                      </span>
                      <span className="font-mono text-slate-600 font-bold tabular-nums">
                        {stage.count} <span className="text-xs text-slate-400 font-sans">({pct.toFixed(0)}%)</span>
                      </span>
                    </div>
                    <div className={`h-2.5 w-full ${stage.barBg} rounded-full overflow-hidden`}>
                      <div 
                        className={`h-full ${stage.color} rounded-full transition-all duration-500`}
                        style={{ width: `${Math.max(pct, stage.count > 0 ? 4 : 0)}%` }}
                      ></div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card Mix de Departamentos (As 15 Categorias Oficiais) */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="sq-section-title">
                <Layers className="w-4 h-4 text-amber-600" />
                <span>Mix de Departamentos (15 Categorias Oficiais)</span>
              </h2>
              <span className="text-xs text-slate-400 font-medium">Clique no departamento para ver o Top 5</span>
            </div>

            {stats.topCategories.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">Nenhum dado categorizado no período selecionado.</p>
            ) : (
              <div className="space-y-4">
                {/* Barra Proporcional Multi-Cor */}
                <div className="w-full h-3 rounded-full overflow-hidden flex bg-slate-100 shadow-2xs">
                  {stats.topCategories.map((cat, idx) => (
                    <div 
                      key={idx}
                      onClick={() => setSelectedDepartment(prev => prev === cat.category ? null : cat.category)}
                      className={`${cat.barColor} h-full transition-all duration-500 cursor-pointer hover:opacity-85`}
                      style={{ width: `${cat.percentage}%` }}
                      title={`${cat.category}: ${cat.percentage.toFixed(1)}% (clique para ver Top 5 produtos)`}
                    />
                  ))}
                </div>

                {/* Grid de Tags Temáticas com Ícones */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {stats.topCategories.slice(0, 6).map((cat, idx) => {
                    const isSelected = selectedDepartment === cat.category;
                    return (
                      <button
                        type="button"
                        key={idx}
                        onClick={() => setSelectedDepartment(prev => prev === cat.category ? null : cat.category)}
                        className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 shadow-2xs transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xs cursor-pointer text-left ${cat.badgeStyle} ${isSelected ? 'ring-2 ring-amber-500 shadow-sm' : ''}`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-base shrink-0">{cat.icon}</span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{cat.category}</p>
                            <p className="text-[10px] opacity-80">{cat.itemCount} item(ns) cotado(s)</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono font-bold text-xs tabular-nums">{cat.percentage.toFixed(1)}%</span>
                          <p className="text-[10px] opacity-75 font-mono tabular-nums">
                            {formatBRL(cat.totalAmount)}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Drill-down: Top 5 Produtos Mais Vendidos do Departamento Selecionado */}
                {selectedDepartment && (() => {
                  const deptData = stats.topCategories.find(c => c.category === selectedDepartment);
                  if (!deptData) return null;
                  return (
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 animate-fadeIn">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-base">{deptData.icon}</span>
                          <h3 className="text-xs font-bold text-slate-900 truncate">
                            Top 5 Produtos Mais Vendidos — {deptData.category}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedDepartment(null)}
                          className="text-[11px] font-bold text-slate-500 hover:text-slate-800 px-2 py-0.5 rounded-lg hover:bg-slate-200/70 cursor-pointer"
                        >
                          Fechar
                        </button>
                      </div>
                      {deptData.topProducts.length === 0 ? (
                        <p className="text-xs text-slate-400 py-2 text-center">Nenhum produto registrado neste departamento.</p>
                      ) : (
                        <div className="space-y-1.5">
                          {deptData.topProducts.map((tp, rankIdx) => {
                            const hasSales = tp.soldAmount > 0;
                            return (
                              <div key={rankIdx} className="bg-white border border-slate-200/90 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="w-5 h-5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-mono font-bold text-[11px] flex items-center justify-center shrink-0">
                                    #{rankIdx + 1}
                                  </span>
                                  <span className="font-semibold text-slate-800 truncate" title={tp.name}>
                                    {tp.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                    hasSales
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                  }`}>
                                    {hasSales ? `${tp.soldQty} vendido(s)` : `${tp.quotedQty} cotado(s)`}
                                  </span>
                                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                                    {formatBRL(hasSales ? tp.soldAmount : tp.quotedAmount)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

        </div>

        {/* Coluna Direita: Top Clientes & Top Fornecedores (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Top 5 Clientes */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="sq-section-title">
                <Building2 className="w-4 h-4 text-amber-600" />
                <span>Top 5 Clientes por Faturamento</span>
              </h2>
            </div>

            {stats.topClients.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">Nenhum cliente com propostas neste período.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {stats.topClients.map((c, idx) => (
                  <div key={c.company} className="py-2.5 px-2 rounded-xl flex items-center justify-between text-xs group transition-colors duration-150 hover:bg-amber-50/50">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1 pr-2">
                      <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold flex items-center justify-center shrink-0">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900 truncate group-hover:text-amber-800 transition">{c.company}</p>
                        <p className="text-[10px] text-slate-400">{c.count} proposta(s) · {c.approvedAmount > 0 ? `${formatBRL(c.approvedAmount)} fechado` : 'Em prospecção'}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono font-bold text-slate-900 tabular-nums">
                      {formatBRL(c.totalAmount)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top 5 Fornecedores & Distribuidores (Inteligência de Compras - ATIVAÇÃO) */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="sq-section-title">
                <Truck className="w-4 h-4 text-emerald-600" />
                <span>Top 5 Fornecedores & Distribuidores</span>
              </h2>
              <span className="text-xs text-slate-400 font-medium">Base de Custo</span>
            </div>

            {stats.topSuppliers.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">Nenhum dado de fornecedor apurado no período.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {stats.topSuppliers.map((s, idx) => (
                  <div key={s.supplier} className="py-2.5 px-2 rounded-xl flex items-center justify-between text-xs group transition-colors duration-150 hover:bg-emerald-50/50">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1 pr-2">
                      <span className="w-5 h-5 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-bold flex items-center justify-center shrink-0">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900 truncate group-hover:text-emerald-700 transition">{s.supplier}</p>
                        <p className="text-[10px] text-slate-400">{s.itemCount} peças/itens negociados</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono font-bold text-emerald-800 tabular-nums">
                      {formatBRL(s.totalAmount)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

      </div>

      {/* ─── BI DE PERDAS, RECONCILIAÇÃO DE LUCRO E SCORECARD DE FORNECEDORES ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 1. Motivos de Perda */}
        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="sq-section-title">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>Motivos de Perda</span>
            </h2>
            <span className="text-[11px] font-mono font-bold text-slate-500">{stats.lostCount} perdida(s)</span>
          </div>
          {stats.lossReasons.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">Nenhuma proposta perdida registrada neste período.</p>
          ) : (
            <div className="space-y-2.5">
              {stats.lossReasons.map(lr => (
                <div key={lr.reason} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 truncate pr-2">{lr.reason}</span>
                    <span className="font-mono font-bold text-rose-700 shrink-0">{lr.count} ({formatBRL(lr.totalAmount)})</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-rose-500 rounded-full"
                      style={{ width: `${Math.min(100, stats.lostCount > 0 ? (lr.count / stats.lostCount) * 100 : 0)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 2. Reconciliação: Lucro Orçado vs Realizado */}
        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="sq-section-title">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <span>Lucro Orçado vs. Realizado</span>
            </h2>
            {stats.topReconciledDeals.length > 0 && (
              <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                stats.totalRealizedProfitOnPurchased >= stats.totalProjectedProfitOnPurchased
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}>
                {stats.totalRealizedProfitOnPurchased >= stats.totalProjectedProfitOnPurchased ? '+' : ''}
                {formatBRL(stats.totalRealizedProfitOnPurchased - stats.totalProjectedProfitOnPurchased)}
              </span>
            )}
          </div>
          {stats.topReconciledDeals.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">Sem compras registradas neste período para comparar.</p>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200/80">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Lucro Previsto</span>
                  <span className="font-mono font-bold text-slate-800">{formatBRL(stats.totalProjectedProfitOnPurchased)}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Lucro Realizado</span>
                  <span className="font-mono font-bold text-emerald-700">{formatBRL(stats.totalRealizedProfitOnPurchased)}</span>
                </div>
              </div>
              {stats.topReconciledDeals.map(deal => (
                <div key={deal.code} className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5 last:border-0">
                  <div className="min-w-0 pr-2">
                    <span className="font-mono font-bold text-slate-700">{deal.code}</span>
                    <span className="text-slate-400 ml-1.5 truncate">{deal.client}</span>
                  </div>
                  <span className={`font-mono font-bold shrink-0 ${deal.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {deal.delta >= 0 ? '+' : ''}{formatBRL(deal.delta)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. Scorecard de Fornecedores */}
        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="sq-section-title">
              <ShieldCheck className="w-4 h-4 text-amber-600" />
              <span>Scorecard de Fornecedores</span>
            </h2>
            <span className="text-[11px] font-mono font-bold text-slate-500">Desvio vs. Cotado</span>
          </div>
          {stats.supplierScorecard.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">Registre compras reais para avaliar desvios de fornecedores.</p>
          ) : (
            <div className="space-y-2">
              {stats.supplierScorecard.map(sc => (
                <div key={sc.supplier} className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5 last:border-0">
                  <div className="min-w-0 pr-2">
                    <span className="font-bold text-slate-800 block truncate">{sc.supplier}</span>
                    <span className="text-[10px] text-slate-400">{sc.purchasesCount} compra(s) • {formatBRL(sc.actualTotal)}</span>
                  </div>
                  <span className={`font-mono font-bold px-2 py-0.5 rounded-md border shrink-0 ${
                    sc.variancePct <= 0
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : sc.variancePct <= 5
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}>
                    {sc.variancePct > 0 ? '+' : ''}{sc.variancePct.toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ─── RADAR DE OPORTUNIDADES QUENTES (FOLLOW-UP DE FECHAMENTO) ─── */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-50 text-amber-600 rounded-xl border border-amber-200 shrink-0">
              <Zap className="w-4 h-4 text-amber-600" />
            </div>
            <div>
              <h2 className="sq-section-title">
                Radar de Oportunidades Quentes (Follow-up Ativo)
              </h2>
              <p className="text-xs text-slate-500">
                Cotações prioritárias para acelerar o fechamento.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onNavigateToHistory}
            className="text-xs font-bold text-amber-700 hover:text-amber-900 flex items-center gap-1 cursor-pointer self-start sm:self-auto"
          >
            <span>Ver Histórico Completo</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {stats.displayOpportunities.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-slate-200/80">
            Nenhuma oportunidade em aberto no momento. Todas as propostas estão finalizadas!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-1">
            {stats.displayOpportunities.map(opp => {
              const days = getDaysPending(opp);
              const clientName = resolveClientDisplayName(opp.clientCompany, clientCompanies);
              const statusLabel = opp.status === 'negotiating' 
                ? 'Em Negociação' 
                : (opp.status === 'sent' ? 'Enviada ao Cliente' : 'Rascunho Ativo');
              const statusBadgeColor = opp.status === 'negotiating'
                ? 'bg-purple-50 text-purple-800 border-purple-200'
                : 'bg-amber-50 text-amber-900 border-amber-200';

              return (
                <div 
                  key={opp.id} 
                  className="bg-white border border-slate-200 hover:border-amber-400 rounded-2xl p-4 transition-all duration-200 shadow-2xs hover:shadow-md flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${statusBadgeColor}`}>
                        {statusLabel}
                      </span>
                      <span className="text-[10px] font-mono font-bold text-slate-400">
                        {opp.code || 'Sem código'}
                      </span>
                    </div>

                    <h3 className="font-bold text-sm text-slate-900 truncate" title={clientName}>
                      {clientName}
                    </h3>

                    <div className="flex items-baseline justify-between pt-1">
                      <span className="text-base font-black text-slate-900 font-mono tabular-nums">
                        {formatBRL(opp.totalAmount || 0)}
                      </span>
                      <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 tabular-nums">
                        {opp.averageMargin || 35}% margem
                      </span>
                    </div>

                    <p className="text-[10px] text-slate-400 flex items-center gap-1 pt-0.5">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>{days === 0 ? 'Criado hoje' : `Aguardando retorno há ${days} dia(s)`}</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenQuote) {
                        onOpenQuote(opp);
                      } else {
                        onNavigateToHistory();
                      }
                    }}
                    className="w-full py-2 px-3 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/90 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-98 shadow-2xs"
                  >
                    <span>Acompanhar Cotação</span>
                    <ArrowUpRight className="w-3.5 h-3.5 stroke-[2.5]" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
};
