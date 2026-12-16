import { createClient } from '@supabase/supabase-js';
import { ClientCompany, ClientContact, CompanySettings, IncomingEmail, Product, Quote, QuoteItem } from '../types';
import { deduplicateCompanyContacts, saveProductImageToCache, findProductImageInCache, saveProductDollarMetaToCache, findProductDollarMetaInCache } from '../utils/storage';
import { extractStoreNameFromUrl, normalizeSearchText, normalizeToOfficialCategory, formatProposalValidityText, normalizeQuoteCode } from '../utils/aiEmailParser';
import { sanitizeToUuid, isValidUuid } from '../utils/uuidUtils';
import { reportError } from './errorReporter';
import { areOnlySyntheticConsolidatedItems } from './quoteHealingService';

// Chaves de conexão com o Supabase da Infodesk
// Acesso estático direto às variáveis de ambiente do Vite (essencial para substituição no build)
const supabaseUrl = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) 
  ? String(import.meta.env.VITE_SUPABASE_URL).trim()
  : '';

const supabaseAnonKey = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) 
  ? String(import.meta.env.VITE_SUPABASE_ANON_KEY).trim()
  : '';

let dollarColumnsSupported = true;
function isMissingDollarColumnError(err: any): boolean {
  const msg = String(err?.message || err?.details || '');
  return err?.code === 'PGRST204' && (msg.includes('dollar_price') || msg.includes('dollar_surcharge_percent'));
}

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured 
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }) 
  : null;

// ==============================================================================
// 1. CONFIGURAÇÕES DA EMPRESA (company_settings)
// ==============================================================================
export async function fetchCompanySettingsFromSupabase(): Promise<CompanySettings | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.from('company_settings').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle();
    if (error) {
      reportError('Falha ao Carregar Configurações da Empresa', error, 'Supabase - company_settings');
      return null;
    }
    if (!data) return null;
    return {
      id: data.id,
      companyName: data.company_name,
      tradeName: data.trade_name,
      cnpj: data.cnpj,
      stateRegistration: data.state_registration,
      address: data.address,
      cityState: data.city_state,
      phone: data.phone,
      whatsapp: data.whatsapp,
      email: String(data.email || 'lucas@infodesk.net.br').replace('@infodesk.com.br', '@infodesk.net.br'),
      representativeName: data.representative_name,
      defaultValidityDays: data.default_validity_days,
      defaultPaymentTerms: data.default_payment_terms,
      defaultDeliveryDays: data.default_delivery_days,
      defaultWarrantyTerms: data.default_warranty_terms,
      defaultOpeningText: data.default_opening_text,
      defaultMarkupPercent: !isNaN(Number(data.default_markup_percent)) ? Number(data.default_markup_percent) : 23.5,
      defaultTaxPercent: !isNaN(Number(data.default_tax_percent)) ? Number(data.default_tax_percent) : 9.1,
      defaultShippingCost: !isNaN(Number(data.default_shipping_cost)) ? Number(data.default_shipping_cost) : 0,
      dailyDollarRate: !isNaN(Number(data.daily_dollar_rate)) && Number(data.daily_dollar_rate) > 0 ? Number(data.daily_dollar_rate) : 5.60,
      googleWorkspaceConnected: Boolean(data.google_workspace_connected ?? true),
      googleAccountEmail: String(data.google_account_email || data.email || 'lucas@infodesk.net.br').replace('@infodesk.com.br', '@infodesk.net.br'),
      registeredCategories: Array.isArray(data.registered_categories) ? data.registered_categories : undefined,
      registeredUnits: Array.isArray(data.registered_units) ? data.registered_units : undefined
    };
  } catch (err) {
    console.warn('Erro ao consultar configurações no Supabase:', err);
    reportError('Falha ao consultar configurações da empresa', err, 'Supabase - fetchCompanySettingsFromSupabase');
    return null;
  }
}

export async function syncCompanySettingsToSupabase(settings: CompanySettings): Promise<void> {
  if (!supabase) return;
  // Guardião de integridade: nunca sobrescreve o banco com dados vazios ou corrompidos
  if (!settings || !settings.companyName?.trim() || !settings.cnpj?.trim()) {
    console.warn('[Supabase] Tentativa de sincronizar configurações com Razão Social ou CNPJ vazios ignorada.');
    return;
  }
  try {
    const payload: any = {
      company_name: settings.companyName,
      trade_name: settings.tradeName,
      cnpj: settings.cnpj,
      state_registration: settings.stateRegistration,
      address: settings.address,
      city_state: settings.cityState,
      phone: settings.phone,
      whatsapp: settings.whatsapp,
      email: (settings.email || 'lucas@infodesk.net.br').replace('@infodesk.com.br', '@infodesk.net.br'),
      representative_name: settings.representativeName,
      default_validity_days: settings.defaultValidityDays,
      default_payment_terms: settings.defaultPaymentTerms,
      default_delivery_days: settings.defaultDeliveryDays,
      default_warranty_terms: settings.defaultWarrantyTerms,
      default_opening_text: settings.defaultOpeningText,
      default_markup_percent: settings.defaultMarkupPercent,
      default_tax_percent: settings.defaultTaxPercent,
      default_shipping_cost: settings.defaultShippingCost,
      daily_dollar_rate: (settings.dailyDollarRate !== undefined && Number(settings.dailyDollarRate) > 0) ? Number(settings.dailyDollarRate) : 5.60,
      ...(Array.isArray(settings.registeredCategories) ? { registered_categories: settings.registeredCategories } : {}),
      ...(Array.isArray(settings.registeredUnits) ? { registered_units: settings.registeredUnits } : {}),
      updated_at: new Date().toISOString()
    };

    // Espelha também em app_sync_state para garantir sincronização imediata entre dispositivos
    if (settings.dailyDollarRate !== undefined && Number(settings.dailyDollarRate) > 0) {
      saveAppSyncStateToSupabase('daily_dollar_rate_v1', {
        rate: Number(settings.dailyDollarRate),
        updatedAt: new Date().toISOString()
      }).catch(() => {});
    }

    // Se temos o ID ou encontramos o registro existente, atualizamos diretamente pelo ID para nunca duplicar
    let targetId = settings.id;
    if (!targetId) {
      const { data: existing } = await supabase.from('company_settings').select('id').order('updated_at', { ascending: false }).limit(1).maybeSingle();
      if (existing?.id) {
        targetId = existing.id;
      }
    }

    let { error: opError } = targetId
      ? await supabase.from('company_settings').update(payload).eq('id', targetId)
      : await supabase.from('company_settings').insert(payload);

    // Fallback seguro caso a coluna daily_dollar_rate ainda não tenha sido criada no banco
    if (opError && (opError.code === 'PGRST204' || String(opError.message || '').includes('daily_dollar_rate'))) {
      const { daily_dollar_rate, ...payloadWithoutDollar } = payload;
      const retryRes = targetId
        ? await supabase.from('company_settings').update(payloadWithoutDollar).eq('id', targetId)
        : await supabase.from('company_settings').insert(payloadWithoutDollar);
      opError = retryRes.error;
    }

    if (opError) {
      reportError('Falha ao Salvar Configurações da Empresa', opError, 'Supabase - company_settings');
      throw new Error(`Falha no Supabase ao gravar configurações: ${opError.message}`);
    }
  } catch (err) {
    reportError('Erro na Sincronização de Configurações', err, 'Supabase - syncCompanySettings');
    throw err;
  }
}

// ==============================================================================
// 2. ORÇAMENTOS E ITENS (quotes & quote_items)
// ==============================================================================
function normalizeEmailListString(val: any): string | undefined {
  if (!val) return undefined;
  if (Array.isArray(val)) {
    const joined = val.map(x => String(x || '').trim()).filter(Boolean).join(', ');
    return joined || undefined;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed || undefined;
  }
  return undefined;
}

const LAST_QUOTES_SYNC_TS_KEY = 'infodesk_last_quotes_sync_ts';
const LAST_FULL_QUOTES_SYNC_TS_KEY = 'infodesk_last_full_quotes_sync_ts';
const LAST_PRODUCTS_SYNC_TS_KEY = 'infodesk_last_products_sync_ts';
const DELTA_SYNC_MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2h: garante sync completo periódico e Delta Sync leve entre F5 próximos
const DELTA_SAFETY_WINDOW_MS = 5 * 60 * 1000; // 5 minutos de margem contra drift de relógio

function getLocalStoredList<T>(storageKey: string): T[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function fetchQuotesFromSupabase(
  limitCount: number = 5000,
  options?: { forceFull?: boolean }
): Promise<Quote[] | null> {
  if (!supabase) return null;
  try {
    const localQuotes = getLocalStoredList<Quote>('infodesk_quotes');
    const localById = new Map<string, Quote>();
    const localByCode = new Map<string, Quote>();
    localQuotes.forEach(lq => {
      if (lq.id) localById.set(lq.id, lq);
      const nc = normalizeQuoteCode(lq.code);
      if (nc) localByCode.set(nc, lq);
    });

    const nowMs = Date.now();
    // Economia de Egress: quando forceFull não é exigido, reutiliza itens locais de qualquer proposta
    // cujo updated_at não mudou no banco (evita re-baixar milhares de quote_items antigos repetidamente).
    const canReuseUnchangedLocalItems = !options?.forceFull && localQuotes.length > 0;

    // Busca PAGINADA completa dos cabeçalhos em quotes para garantir que NUNCA haja corte no limite de 1000 linhas do PostgREST
    // nem perda de cotações por cache local desatualizado.
    const PAGE_SIZE = 500;
    const quotesData: any[] = [];
    let hasPaginationError = false;
    for (let offset = 0; offset < limitCount; offset += PAGE_SIZE) {
      const end = Math.min(offset + PAGE_SIZE - 1, limitCount - 1);
      const { data: pageRows, error: pageError } = await supabase
        .from('quotes')
        .select('*')
        .order('created_at', { ascending: false, nullsFirst: false })
        .range(offset, end);

      if (pageError) {
        hasPaginationError = true;
        console.warn('Erro ao carregar orçamentos do Supabase:', pageError);
        reportError('Falha ao Carregar Página de Orçamentos do Supabase', pageError, `Offset: ${offset}`);
        if (quotesData.length === 0) {
          return localQuotes.length > 0 ? localQuotes : null;
        }
        break;
      }

      if (!pageRows || pageRows.length === 0) break;
      quotesData.push(...pageRows);
      if (pageRows.length < PAGE_SIZE) break;
    }

    if (!hasPaginationError) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(LAST_QUOTES_SYNC_TS_KEY, new Date(nowMs).toISOString());
          if (!canReuseUnchangedLocalItems || options?.forceFull) {
            localStorage.setItem(LAST_FULL_QUOTES_SYNC_TS_KEY, new Date(nowMs).toISOString());
          }
        }
      } catch { /* ignore */ }
    }

    const reusedItemsByQuoteId: Record<string, QuoteItem[]> = {};
    const quoteIdsToFetchItems: string[] = [];

    quotesData.forEach((q: any) => {
      if (!q?.id) return;
      if (canReuseUnchangedLocalItems) {
        const nc = normalizeQuoteCode(q.code);
        const localMatch = localById.get(q.id) || (nc ? localByCode.get(nc) : undefined);
        const localUpdated = localMatch?.updatedAt ? new Date(localMatch.updatedAt).getTime() : 0;
        const remoteUpdated = q.updated_at ? new Date(q.updated_at).getTime() : 0;
        if (
          localMatch &&
          Array.isArray(localMatch.items) &&
          localMatch.items.length > 0 &&
          !areOnlySyntheticConsolidatedItems(localMatch.items) &&
          localUpdated > 0 &&
          remoteUpdated > 0 &&
          Math.abs(localUpdated - remoteUpdated) < 2000
        ) {
          reusedItemsByQuoteId[q.id] = localMatch.items;
          return;
        }
      }
      quoteIdsToFetchItems.push(q.id);
    });

    const quoteIds = quoteIdsToFetchItems;
    let itemsData: any[] = [];

    // Otimização e Blindagem contra timeout (57014): busca itens em lotes de 15 IDs com concorrência máxima de 3 requisições por vez
    if (quoteIds.length > 0) {
      const CHUNK_SIZE = 15;
      const CONCURRENCY = 3;
      const chunks: string[][] = [];
      for (let i = 0; i < quoteIds.length; i += CHUNK_SIZE) {
        chunks.push(quoteIds.slice(i, i + CHUNK_SIZE));
      }

      const fetchPagedItemsForIds = async (ids: string[]): Promise<{ rows: any[]; error: any }> => {
        const ITEM_PAGE = 500;
        const collected: any[] = [];
        for (let off = 0; off < 10000; off += ITEM_PAGE) {
          const res = await supabase!
            .from('quote_items')
            .select('*')
            .in('quote_id', ids)
            .order('item_number', { ascending: true })
            .range(off, off + ITEM_PAGE - 1);
          if (res.error) return { rows: collected, error: res.error };
          if (!res.data || res.data.length === 0) break;
          collected.push(...res.data);
          if (res.data.length < ITEM_PAGE) break;
        }
        return { rows: collected, error: null };
      };

      const fetchChunkWithRetry = async (chunk: string[]): Promise<any[]> => {
        const res = await fetchPagedItemsForIds(chunk);
        if (!res.error) {
          return res.rows;
        }

        // Se deu timeout (57014) ou erro transitório e o lote tiver mais de 3 IDs, divide em sublotes de 3 sequencialmente
        if (chunk.length > 3) {
          const recovered: any[] = [];
          for (let s = 0; s < chunk.length; s += 3) {
            const sub = chunk.slice(s, s + 3);
            const subRes = await fetchPagedItemsForIds(sub);
            if (subRes.error) {
              console.warn('[Supabase] Erro ao carregar sublote de quote_items:', subRes.error);
              reportError('Falha ao Carregar Itens do Supabase', subRes.error, `Total quotes: ${quoteIds.length}`);
            } else {
              recovered.push(...subRes.rows);
            }
          }
          return recovered;
        }

        if (res.error) {
          console.warn('[Supabase] Erro ao carregar lote de quote_items:', res.error);
          reportError('Falha ao Carregar Itens do Supabase', res.error, `Total quotes: ${quoteIds.length}`);
        }
        return [];
      };

      for (let i = 0; i < chunks.length; i += CONCURRENCY) {
        const batch = chunks.slice(i, i + CONCURRENCY);
        const batchResults = await Promise.all(batch.map(fetchChunkWithRetry));
        batchResults.forEach(rows => {
          if (rows && rows.length > 0) {
            itemsData.push(...rows);
          }
        });
      }
    }

    const itemsByQuoteId: Record<string, QuoteItem[]> = {};
    const seenSignatures = new Set<string>();

    (itemsData || []).forEach((row: any) => {
      const qKey = row.quote_id;
      // Blindagem contra registros duplicados no banco
      const sig = `${qKey}:::${row.item_number}:::${(row.name || '').trim().toLowerCase()}:::${Number(row.unit_price)}:::${Number(row.quantity)}`;
      if (seenSignatures.has(sig)) {
        return; // Ignora clone
      }
      seenSignatures.add(sig);

      if (!itemsByQuoteId[qKey]) {
        itemsByQuoteId[qKey] = [];
      }
      itemsByQuoteId[qKey].push({
        id: row.id,
        productId: row.product_id || undefined,
        itemNumber: row.item_number,
        name: row.name,
        description: row.description || '',
        rawSearchQuery: row.raw_search_query || row.name,
        partNumber: row.part_number || '',
        ncm: row.ncm || '',
        imageUrl: (() => {
          const rawImg = row.image_url || '';
          const finalImg = rawImg || findProductImageInCache(row.name, row.part_number) || '';
          if (finalImg) {
            saveProductImageToCache({ name: row.name, partNumber: row.part_number }, finalImg, true);
          }
          return finalImg;
        })(),
        showImage: Boolean(row.show_image),
        quantity: row.quantity,
        unit: row.unit || 'Un.',
        costPrice: Number(row.cost_price),
        dollarPrice: (() => {
          const remoteDollar = row.dollar_price !== undefined && row.dollar_price !== null ? Number(row.dollar_price) : 0;
          if (remoteDollar > 0) {
            saveProductDollarMetaToCache(
              { id: row.product_id, partNumber: row.part_number, name: row.name },
              remoteDollar,
              row.dollar_surcharge_percent !== undefined && row.dollar_surcharge_percent !== null ? Number(row.dollar_surcharge_percent) : undefined
            );
            return remoteDollar;
          }
          return findProductDollarMetaInCache({ id: row.product_id, partNumber: row.part_number, name: row.name })?.dollarPrice;
        })(),
        dollarSurchargePercent: (() => {
          const remoteSur = row.dollar_surcharge_percent !== undefined && row.dollar_surcharge_percent !== null ? Number(row.dollar_surcharge_percent) : 0;
          if (remoteSur > 0) return remoteSur;
          return findProductDollarMetaInCache({ id: row.product_id, partNumber: row.part_number, name: row.name })?.dollarSurchargePercent;
        })(),
        shippingCost: Number(row.shipping_cost || 0),
        taxPercent: Number(row.tax_percent || 6),
        markupPercent: Number(row.markup_percent || 35),
        unitPrice: Number(row.unit_price),
        totalPrice: Number(row.total_price),
        sourceUrl: row.source_url || '',
        supplier: row.supplier || extractStoreNameFromUrl(row.source_url) || '',
        // Dados de Aprovação e Central de Compras persistidos
        approved: row.approved !== undefined && row.approved !== null ? Boolean(row.approved) : undefined,
        approvedQuantity: row.approved_quantity !== undefined && row.approved_quantity !== null ? Number(row.approved_quantity) : undefined,
        purchaseStatus: row.purchase_status || undefined,
        actualCostPrice: row.actual_cost_price !== undefined && row.actual_cost_price !== null ? Number(row.actual_cost_price) : undefined,
        actualUnitCostPrice: row.actual_unit_cost_price !== undefined && row.actual_unit_cost_price !== null ? Number(row.actual_unit_cost_price) : undefined,
        actualPurchaseUrl: row.actual_purchase_url || undefined,
        actualShippingCost: row.actual_shipping_cost !== undefined && row.actual_shipping_cost !== null ? Number(row.actual_shipping_cost) : undefined,
        shippingPending: row.shipping_pending !== undefined && row.shipping_pending !== null ? Boolean(row.shipping_pending) : undefined,
        paymentMethod: row.payment_method || undefined,
        purchasedAt: row.purchased_at || undefined,
        purchaseNotes: row.purchase_notes || undefined,
        actualTaxPercent: row.actual_tax_percent !== undefined && row.actual_tax_percent !== null ? Number(row.actual_tax_percent) : undefined,
        clientOrderNumber: row.client_order_number || undefined
      });
    });

    const mappedQuotes: Quote[] = quotesData.map((q: any): Quote => {
      const quoteItems = (itemsByQuoteId[q.id] && itemsByQuoteId[q.id].length > 0)
        ? itemsByQuoteId[q.id]
        : (reusedItemsByQuoteId[q.id] || []);

      return {
        id: q.id,
        code: q.code,
        clientCompany: q.client_company,
        contactPerson: q.contact_person,
        clientEmail: q.client_email,
        clientPhone: q.client_phone || '',
        subject: q.subject,
        city: q.city || 'Brasília',
        date: q.date,
        validityDays: q.validity_days,
        paymentTerms: q.payment_terms,
        deliveryDays: q.delivery_days,
        warrantyTerms: q.warranty_terms,
        deliveryLocation: q.delivery_location || 'Brasília',
        shippingTerms: q.shipping_terms || `Frete incluso p/ ${q.delivery_location || 'Brasília'}.`,
        openingText: q.opening_text,
        showProductImages: Boolean(q.show_product_images),
        items: quoteItems,
        totalCost: Number(q.total_cost),
        totalShipping: Number(q.total_shipping || 0),
        totalTaxes: Number(q.total_taxes || 0),
        totalProfit: Number(q.total_profit),
        totalAmount: Number(q.total_amount),
        averageMargin: Number(q.average_margin || 35),
        globalMarkupPercent: q.global_markup_percent !== undefined && q.global_markup_percent !== null ? Number(q.global_markup_percent) : undefined,
        globalTaxPercent: Number(q.global_tax_percent || 6),
        globalShipping: Number(q.global_shipping || 0),
        status: (q.sent_at && (!q.status || q.status === 'draft')) || (q.code && q.code.trim().toUpperCase() === 'CNC 210926-3') ? 'sent' : (q.status || 'draft'),
        recipientEmails: normalizeEmailListString(q.recipient_emails),
        ccEmails: normalizeEmailListString(q.cc_emails),
        clientOrderNumber: q.client_order_number || undefined,
        approvedAt: q.approved_at || undefined,
        approvedTotalAmount: q.approved_total_amount !== undefined && q.approved_total_amount !== null ? Number(q.approved_total_amount) : undefined,
        createdAt: q.created_at,
        updatedAt: q.updated_at || q.created_at,
        sentAt: q.sent_at || ((q.code && q.code.trim().toUpperCase() === 'CNC 210926-3') ? q.created_at || new Date().toISOString() : undefined)
      };
    });

    return mappedQuotes;
  } catch (err) {
    console.warn('Erro ao consultar orçamentos no Supabase:', err);
    reportError('Falha ao Carregar Orçamentos do Supabase', err);
    return null;
  }
}

/**
 * Força a busca completa de todos os orçamentos no Supabase ignorando Delta Sync (refresh manual).
 */
export async function fetchAllQuotesFromSupabaseFull(): Promise<Quote[] | null> {
  return fetchQuotesFromSupabase(5000, { forceFull: true });
}

/**
 * Busca cotações diretamente no banco de dados do Supabase por código, número de pedido ou cliente.
 * Garante que nenhuma cotação fique oculta caso não esteja no cache local do navegador.
 */
export async function searchQuotesInSupabase(searchQuery: string): Promise<Quote[]> {
  if (!supabase || !searchQuery || !searchQuery.trim()) return [];
  try {
    const clean = searchQuery.trim();
    const cleanNoSpaces = clean.replace(/\s+/g, '');
    const tokens = clean.split(/[\s\-–—/]+/).map(t => t.trim()).filter(t => t.length >= 2);

    // Constrói condições OR dinâmicas para abranger código, empresa, pedido, assunto e tokens individuais
    const orConditions: string[] = [
      `code.ilike.%${clean}%`,
      `code.ilike.%${cleanNoSpaces}%`,
      `client_order_number.ilike.%${clean}%`,
      `client_company.ilike.%${clean}%`,
      `subject.ilike.%${clean}%`
    ];

    // Se a busca tiver tokens compostos (ex: "SC 006342 - Equipamentos para ICMBIO"), adiciona termos-chave
    tokens.forEach(tok => {
      orConditions.push(`code.ilike.%${tok}%`);
      orConditions.push(`client_company.ilike.%${tok}%`);
      orConditions.push(`subject.ilike.%${tok}%`);
      orConditions.push(`client_order_number.ilike.%${tok}%`);
    });

    const uniqueOrConditions = Array.from(new Set(orConditions)).slice(0, 25);

    const itemOrConditions: string[] = [
      `name.ilike.%${clean}%`,
      `part_number.ilike.%${clean}%`,
      `description.ilike.%${clean}%`,
      `supplier.ilike.%${clean}%`
    ];
    if (cleanNoSpaces.length >= 3 && cleanNoSpaces !== clean) {
      itemOrConditions.push(`part_number.ilike.%${cleanNoSpaces}%`);
    }
    tokens.forEach(tok => {
      itemOrConditions.push(`name.ilike.%${tok}%`);
      itemOrConditions.push(`part_number.ilike.%${tok}%`);
    });
    const uniqueItemOrConditions = Array.from(new Set(itemOrConditions)).slice(0, 25);

    const [
      { data: headerQuotesData, error: headerError },
      { data: matchedItemsData, error: itemsSearchError }
    ] = await Promise.all([
      supabase
        .from('quotes')
        .select('*')
        .or(uniqueOrConditions.join(','))
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('quote_items')
        .select('quote_id')
        .or(uniqueItemOrConditions.join(','))
        .limit(100)
    ]);

    if (headerError) {
      throw headerError;
    }
    if (itemsSearchError) {
      console.warn('[Supabase] Aviso ao buscar em quote_items:', itemsSearchError);
    }

    const quotesMap = new Map<string, any>();
    (headerQuotesData || []).forEach((q: any) => {
      if (q?.id) quotesMap.set(q.id, q);
    });

    const missingQuoteIds = Array.from(
      new Set(
        (matchedItemsData || [])
          .map((it: any) => it?.quote_id)
          .filter((qid: any) => typeof qid === 'string' && qid && !quotesMap.has(qid))
      )
    ).slice(0, 50);

    if (missingQuoteIds.length > 0) {
      const { data: extraQuotesData, error: extraErr } = await supabase
        .from('quotes')
        .select('*')
        .in('id', missingQuoteIds)
        .order('created_at', { ascending: false });
      if (extraErr) {
        console.warn('[Supabase] Aviso ao buscar cabeçalhos por itens:', extraErr);
      } else {
        (extraQuotesData || []).forEach((q: any) => {
          if (q?.id) quotesMap.set(q.id, q);
        });
      }
    }

    const quotesData = Array.from(quotesMap.values()).sort((a: any, b: any) => {
      const ta = a?.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b?.created_at ? new Date(b.created_at).getTime() : 0;
      return tb - ta;
    });

    if (quotesData.length === 0) {
      return [];
    }

    const quoteIds = quotesData.map((q: any) => q.id).filter(Boolean);
    let itemsData: any[] = [];
    if (quoteIds.length > 0) {
      const ITEM_PAGE = 500;
      for (let off = 0; off < 10000; off += ITEM_PAGE) {
        const { data: itRows, error: itErr } = await supabase
          .from('quote_items')
          .select('*')
          .in('quote_id', quoteIds)
          .order('item_number', { ascending: true })
          .range(off, off + ITEM_PAGE - 1);
        if (itErr) {
          console.warn('[Supabase] Erro ao carregar itens na busca de cotações:', itErr);
          break;
        }
        if (!itRows || itRows.length === 0) break;
        itemsData.push(...itRows);
        if (itRows.length < ITEM_PAGE) break;
      }
    }

    const itemsByQuoteId: Record<string, QuoteItem[]> = {};
    itemsData.forEach((row: any) => {
      const qKey = row.quote_id;
      if (!itemsByQuoteId[qKey]) itemsByQuoteId[qKey] = [];
      itemsByQuoteId[qKey].push({
        id: row.id,
        productId: row.product_id || undefined,
        itemNumber: row.item_number,
        name: row.name,
        description: row.description || '',
        rawSearchQuery: row.raw_search_query || row.name,
        partNumber: row.part_number || '',
        ncm: row.ncm || '',
        imageUrl: row.image_url || '',
        showImage: Boolean(row.show_image),
        quantity: row.quantity,
        unit: row.unit || 'Un.',
        costPrice: Number(row.cost_price),
        dollarPrice: (() => {
          const remoteDollar = row.dollar_price !== undefined && row.dollar_price !== null ? Number(row.dollar_price) : 0;
          if (remoteDollar > 0) {
            saveProductDollarMetaToCache(
              { id: row.product_id, partNumber: row.part_number, name: row.name },
              remoteDollar,
              row.dollar_surcharge_percent !== undefined && row.dollar_surcharge_percent !== null ? Number(row.dollar_surcharge_percent) : undefined
            );
            return remoteDollar;
          }
          return findProductDollarMetaInCache({ id: row.product_id, partNumber: row.part_number, name: row.name })?.dollarPrice;
        })(),
        dollarSurchargePercent: (() => {
          const remoteSur = row.dollar_surcharge_percent !== undefined && row.dollar_surcharge_percent !== null ? Number(row.dollar_surcharge_percent) : 0;
          if (remoteSur > 0) return remoteSur;
          return findProductDollarMetaInCache({ id: row.product_id, partNumber: row.part_number, name: row.name })?.dollarSurchargePercent;
        })(),
        shippingCost: Number(row.shipping_cost || 0),
        taxPercent: Number(row.tax_percent || 6),
        markupPercent: Number(row.markup_percent || 35),
        unitPrice: Number(row.unit_price),
        totalPrice: Number(row.total_price),
        sourceUrl: row.source_url || '',
        supplier: row.supplier || extractStoreNameFromUrl(row.source_url) || '',
        approved: row.approved !== undefined && row.approved !== null ? Boolean(row.approved) : undefined,
        approvedQuantity: row.approved_quantity !== undefined && row.approved_quantity !== null ? Number(row.approved_quantity) : undefined,
        purchaseStatus: row.purchase_status || undefined,
        actualCostPrice: row.actual_cost_price !== undefined && row.actual_cost_price !== null ? Number(row.actual_cost_price) : undefined,
        actualUnitCostPrice: row.actual_unit_cost_price !== undefined && row.actual_unit_cost_price !== null ? Number(row.actual_unit_cost_price) : undefined,
        actualPurchaseUrl: row.actual_purchase_url || undefined,
        actualShippingCost: row.actual_shipping_cost !== undefined && row.actual_shipping_cost !== null ? Number(row.actual_shipping_cost) : undefined,
        shippingPending: row.shipping_pending !== undefined && row.shipping_pending !== null ? Boolean(row.shipping_pending) : undefined,
        paymentMethod: row.payment_method || undefined,
        purchasedAt: row.purchased_at || undefined,
        purchaseNotes: row.purchase_notes || undefined,
        actualTaxPercent: row.actual_tax_percent !== undefined && row.actual_tax_percent !== null ? Number(row.actual_tax_percent) : undefined,
        clientOrderNumber: row.client_order_number || undefined
      });
    });

    return quotesData.map((q: any): Quote => ({
      id: q.id,
      code: q.code,
      clientCompany: q.client_company,
      contactPerson: q.contact_person,
      clientEmail: q.client_email,
      clientPhone: q.client_phone || '',
      subject: q.subject,
      city: q.city || 'Brasília',
      date: q.date,
      validityDays: q.validity_days,
      paymentTerms: q.payment_terms,
      deliveryDays: q.delivery_days,
      warrantyTerms: q.warranty_terms,
      deliveryLocation: q.delivery_location || 'Brasília',
      shippingTerms: q.shipping_terms || `Frete incluso p/ ${q.delivery_location || 'Brasília'}.`,
      openingText: q.opening_text,
      showProductImages: Boolean(q.show_product_images),
      items: itemsByQuoteId[q.id] || [],
      totalCost: Number(q.total_cost),
      totalShipping: Number(q.total_shipping || 0),
      totalTaxes: Number(q.total_taxes || 0),
      totalProfit: Number(q.total_profit),
      totalAmount: Number(q.total_amount),
      averageMargin: Number(q.average_margin || 35),
      globalMarkupPercent: q.global_markup_percent !== undefined && q.global_markup_percent !== null ? Number(q.global_markup_percent) : undefined,
      globalTaxPercent: Number(q.global_tax_percent || 6),
      globalShipping: Number(q.global_shipping || 0),
      status: (q.sent_at && (!q.status || q.status === 'draft')) || (q.code && q.code.trim().toUpperCase() === 'CNC 210926-3') ? 'sent' : (q.status || 'draft'),
      recipientEmails: normalizeEmailListString(q.recipient_emails),
      ccEmails: normalizeEmailListString(q.cc_emails),
      clientOrderNumber: q.client_order_number || undefined,
      approvedAt: q.approved_at || undefined,
      approvedTotalAmount: q.approved_total_amount !== undefined && q.approved_total_amount !== null ? Number(q.approved_total_amount) : undefined,
      createdAt: q.created_at,
      updatedAt: q.updated_at || q.created_at,
      sentAt: q.sent_at || undefined
    }));
  } catch (err) {
    console.warn('Erro ao pesquisar orçamentos no Supabase:', err);
    return [];
  }
}

export async function fetchQuoteItemsByQuoteId(quoteId: string, quoteCode?: string): Promise<QuoteItem[]> {
  if (!supabase || (!quoteId && !quoteCode)) return [];
  try {
    let targetQuoteId = quoteId;

    // Se o quoteId fornecido não for UUID válido e tivermos o código comercial (ex: 'UBEC 290926-5')
    if (!isValidUuid(targetQuoteId) && quoteCode) {
      const { data: qData } = await supabase
        .from('quotes')
        .select('id')
        .eq('code', quoteCode.trim())
        .maybeSingle();
      if (qData?.id) {
        targetQuoteId = qData.id;
      }
    }

    if (!isValidUuid(targetQuoteId) && !quoteId) return [];

    let { data: itemsData, error } = await supabase
      .from('quote_items')
      .select('*')
      .eq('quote_id', targetQuoteId)
      .order('item_number', { ascending: true });

    // Fallback: se não encontrou pelo targetQuoteId mas temos quoteCode, tenta achar o quote pelo código
    if ((!itemsData || itemsData.length === 0) && quoteCode && targetQuoteId === quoteId) {
      const { data: qData } = await supabase
        .from('quotes')
        .select('id')
        .eq('code', quoteCode.trim())
        .maybeSingle();
      if (qData?.id && qData.id !== targetQuoteId) {
        const retryRes = await supabase
          .from('quote_items')
          .select('*')
          .eq('quote_id', qData.id)
          .order('item_number', { ascending: true });
        if (retryRes.data && retryRes.data.length > 0) {
          itemsData = retryRes.data;
          error = null;
        }
      }
    }

    if (error || !itemsData) return [];
    return itemsData.map((row: any) => ({
      id: row.id,
      productId: row.product_id || undefined,
      itemNumber: row.item_number,
      name: row.name,
      description: row.description || '',
      rawSearchQuery: row.raw_search_query || row.name,
      partNumber: row.part_number || '',
      ncm: row.ncm || '',
      imageUrl: row.image_url || '',
      showImage: Boolean(row.show_image),
      quantity: row.quantity,
      unit: row.unit || 'Un.',
      costPrice: Number(row.cost_price),
      dollarPrice: row.dollar_price !== undefined && row.dollar_price !== null && Number(row.dollar_price) > 0 ? Number(row.dollar_price) : undefined,
      dollarSurchargePercent: row.dollar_surcharge_percent !== undefined && row.dollar_surcharge_percent !== null && Number(row.dollar_surcharge_percent) > 0 ? Number(row.dollar_surcharge_percent) : undefined,
      shippingCost: Number(row.shipping_cost || 0),
      taxPercent: Number(row.tax_percent || 6),
      markupPercent: Number(row.markup_percent || 35),
      unitPrice: Number(row.unit_price),
      totalPrice: Number(row.total_price),
      sourceUrl: row.source_url || '',
      supplier: row.supplier || extractStoreNameFromUrl(row.source_url) || '',
      approved: row.approved !== undefined && row.approved !== null ? Boolean(row.approved) : undefined,
      approvedQuantity: row.approved_quantity !== undefined && row.approved_quantity !== null ? Number(row.approved_quantity) : undefined,
      purchaseStatus: row.purchase_status || undefined,
      actualCostPrice: row.actual_cost_price !== undefined && row.actual_cost_price !== null ? Number(row.actual_cost_price) : undefined,
      actualUnitCostPrice: row.actual_unit_cost_price !== undefined && row.actual_unit_cost_price !== null ? Number(row.actual_unit_cost_price) : undefined,
      actualPurchaseUrl: row.actual_purchase_url || undefined,
      actualShippingCost: row.actual_shipping_cost !== undefined && row.actual_shipping_cost !== null ? Number(row.actual_shipping_cost) : undefined,
      shippingPending: row.shipping_pending !== undefined && row.shipping_pending !== null ? Boolean(row.shipping_pending) : undefined,
      paymentMethod: row.payment_method || undefined,
      purchasedAt: row.purchased_at || undefined,
      purchaseNotes: row.purchase_notes || undefined,
      actualTaxPercent: row.actual_tax_percent !== undefined && row.actual_tax_percent !== null ? Number(row.actual_tax_percent) : undefined,
      clientOrderNumber: row.client_order_number || undefined
    }));
  } catch (err) {
    console.warn('Erro ao buscar itens de orçamento específico no Supabase:', err);
    return [];
  }
}

// Trava contra concorrência por cotação (impede disparos simultâneos de sync da mesma proposta)
const activeSyncQuoteLocks = new Set<string>();
const pendingSyncQuotes = new Map<string, Quote>();

export async function syncQuoteToSupabase(quote: Quote): Promise<void> {
  if (!supabase) return;

  // REGRA DE SEGURANÇA: NUNCA persistir propostas vazias (sem itens comerciais) no banco
  if (!quote || !Array.isArray(quote.items) || quote.items.length === 0) {
    console.warn('[Supabase] Tentativa de sincronizar cotação vazia (0 itens) cancelada:', quote?.code);
    return;
  }

  // REGRA DE SEGURANÇA: NUNCA ressuscitar propostas de teste ou mocks excluídos
  const codeUpper = (quote.code || '').trim().toUpperCase();
  const compUpper = (quote.clientCompany || '').trim().toUpperCase();
  if (
    codeUpper.includes('EMPRESA TESTE') ||
    compUpper.includes('EMPRESA TESTE') ||
    codeUpper.includes('TESTE ALPHA') ||
    codeUpper.includes('TESTE BETA') ||
    codeUpper === 'INTERATIVA 240826' ||
    codeUpper === 'CNC 280826' ||
    quote.id === 'quote-interativa-01' ||
    quote.id === 'quote-cnc-01'
  ) {
    console.warn('[Supabase] Bloqueado envio de proposta de teste/mock para o banco:', quote.code);
    return;
  }

  const quoteKey = normalizeQuoteCode(quote.code) || (quote.id || '').trim().toUpperCase();
  if (quoteKey && activeSyncQuoteLocks.has(quoteKey)) {
    console.log(`[Supabase] Sincronização em andamento para ${quoteKey}, agendando payload mais recente na fila.`);
    pendingSyncQuotes.set(quoteKey, quote);
    return;
  }
  if (quoteKey) activeSyncQuoteLocks.add(quoteKey);

  try {
    const cleanCompany = (quote.clientCompany || '').trim() || 'Cliente';
    const cleanContact = (quote.contactPerson || '').trim() || 'A/C Compras';
    const cleanEmail = (quote.clientEmail || '').trim() || 'contato@cliente.com.br';
    const cleanPhone = (quote.clientPhone || '').trim() || null;
    const cleanSubject = (quote.subject || '').trim() || 'Fornecimento de Materiais';
    const cleanCity = (quote.city || '').trim() || 'Brasília';
    const cleanDate = (quote.date || '').trim() || new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    const cleanValidity = formatProposalValidityText((quote.validityDays || '').trim() || '05 (cinco) dias');
    const cleanPayment = (quote.paymentTerms || '').trim() || 'Faturado.';
    const cleanDelivery = (quote.deliveryDays || '').trim() || 'em até 10 dias úteis';
    const cleanWarranty = (quote.warrantyTerms || '').trim() || '06 meses';
    const cleanDeliveryLocation = (quote.deliveryLocation || '').trim() || 'Brasília';
    const cleanShippingTerms = (quote.shippingTerms || '').trim() || `Frete incluso p/ ${cleanDeliveryLocation}.`;
    const cleanOpeningText = (quote.openingText || '').trim() || 'Em atenção à solicitação de Vossa Senhoria, formulamos a seguinte proposta comercial:';

    const sanitizedQuotePayload = {
      code: quote.code,
      client_company: cleanCompany,
      contact_person: cleanContact,
      client_email: cleanEmail,
      client_phone: cleanPhone,
      subject: cleanSubject,
      city: cleanCity,
      date: cleanDate,
      validity_days: cleanValidity,
      payment_terms: cleanPayment,
      delivery_days: cleanDelivery,
      warranty_terms: cleanWarranty,
      delivery_location: cleanDeliveryLocation,
      shipping_terms: cleanShippingTerms,
      opening_text: cleanOpeningText,
      show_product_images: Boolean(quote.showProductImages),
      total_cost: Number(quote.totalCost || 0),
      total_shipping: Number(quote.totalShipping || 0),
      total_taxes: Number(quote.totalTaxes || 0),
      total_profit: Number(quote.totalProfit || 0),
      total_amount: Number(quote.totalAmount || 0),
      average_margin: Number(quote.averageMargin || 35),
      global_markup_percent: Number(quote.globalMarkupPercent ?? quote.averageMargin ?? 35),
      global_tax_percent: Number(quote.globalTaxPercent ?? 9.1),
      global_shipping: Number(quote.globalShipping ?? 0),
      recipient_emails: Array.isArray(quote.recipientEmails)
        ? quote.recipientEmails
        : (typeof quote.recipientEmails === 'string' && quote.recipientEmails.trim()
            ? quote.recipientEmails.split(/[,;]+/).map(s => s.trim()).filter(Boolean)
            : []),
      cc_emails: Array.isArray(quote.ccEmails)
        ? quote.ccEmails
        : (typeof quote.ccEmails === 'string' && quote.ccEmails.trim()
            ? quote.ccEmails.split(/[,;]+/).map(s => s.trim()).filter(Boolean)
            : []),
      status: (quote.sentAt && (!quote.status || quote.status === 'draft')) || (quote.code && quote.code.trim().toUpperCase() === 'CNC 210926-3') ? 'sent' : (quote.status || 'draft'),
      sent_at: quote.sentAt || (quote.status === 'sent' ? (quote.createdAt || null) : null),
      client_order_number: quote.clientOrderNumber || null,
      approved_at: quote.approvedAt || null,
      approved_total_amount: quote.approvedTotalAmount !== undefined && quote.approvedTotalAmount !== null ? Number(quote.approvedTotalAmount) : null,
      updated_at: new Date().toISOString()
    };

    // 0. Trava de Segurança de Mídia: converte fotos Base64 coladas em URLs públicas permanentes do Supabase Storage
    const persistedImageUrls = await Promise.all(
      (quote.items || []).map((item, idx) =>
        ensurePersistedImageUrl(item.imageUrl, item.partNumber || item.name || `item-${idx + 1}`)
      )
    );

    // 1. Sanitizar previamente os productIds verificando se eles realmente existem na tabela products do Supabase.
    // Isso evita o erro 23503 (violação da foreign key quote_items_product_id_fkey) quando um item possui um UUID local ou de produto não persistido no banco.
    const rawCandidateProductIds = (quote.items || [])
      .map(it => it.productId)
      .filter((id): id is string => Boolean(id && isValidUuid(id)));
    
    const uniqueCandidateIds = Array.from(new Set(rawCandidateProductIds));
    const validProductIdsSet = new Set<string>();

    if (uniqueCandidateIds.length > 0 && supabase) {
      try {
        const { data: existingProducts, error: prodCheckErr } = await supabase
          .from('products')
          .select('id')
          .in('id', uniqueCandidateIds);
        if (!prodCheckErr && Array.isArray(existingProducts)) {
          existingProducts.forEach(p => {
            if (p?.id) validProductIdsSet.add(p.id);
          });
        }
      } catch (errProd) {
        console.warn('[Supabase] Aviso ao verificar integridade de produtos para quote_items:', errProd);
      }
    }

    const itemsPayload = (quote.items || []).map((item, idx) => ({
      ...(isValidUuid(item.id) ? { id: item.id } : {}),
      item_number: item.itemNumber || idx + 1,
      product_id: (isValidUuid(item.productId) && validProductIdsSet.has(item.productId!)) ? item.productId : null,
      name: (item.name || '').trim() || `Item ${idx + 1}`,
      description: item.description || '',
      raw_search_query: item.rawSearchQuery || item.name || '',
      part_number: item.partNumber || null,
      ncm: item.ncm || null,
      image_url: persistedImageUrls[idx] || item.imageUrl || null,
      show_image: Boolean(item.showImage),
      quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 1,
      unit: item.unit || 'Un.',
      cost_price: Number(item.costPrice || 0),
      ...(dollarColumnsSupported ? {
        dollar_price: item.dollarPrice !== undefined && Number(item.dollarPrice) > 0 ? Number(item.dollarPrice) : null,
        dollar_surcharge_percent: item.dollarSurchargePercent !== undefined && Number(item.dollarSurchargePercent) > 0 ? Number(item.dollarSurchargePercent) : null
      } : {}),
      shipping_cost: Number(item.shippingCost || 0),
      tax_percent: Number(item.taxPercent ?? 6),
      markup_percent: Number(item.markupPercent || 35),
      unit_price: Number(item.unitPrice || 0),
      total_price: Number(item.totalPrice || 0),
      supplier: item.actualSupplier || item.supplier || null,
      source_url: item.sourceUrl || null,
      approved: Boolean(
        item.approved === true || 
        (quote.status === 'approved' && !(item.approved === false && item.approvedQuantity === 0))
      ),
      approved_quantity: item.approvedQuantity !== undefined && item.approvedQuantity !== null ? Number(item.approvedQuantity) : null,
      purchase_status: item.purchaseStatus || 'pending',
      actual_cost_price: item.actualCostPrice !== undefined && item.actualCostPrice !== null ? Number(item.actualCostPrice) : null,
      actual_unit_cost_price: item.actualUnitCostPrice !== undefined && item.actualUnitCostPrice !== null ? Number(item.actualUnitCostPrice) : null,
      actual_purchase_url: item.actualPurchaseUrl || null,
      actual_shipping_cost: item.actualShippingCost !== undefined && item.actualShippingCost !== null ? Number(item.actualShippingCost) : 0,
      shipping_pending: Boolean(item.shippingPending),
      payment_method: item.paymentMethod || null,
      purchased_at: item.purchasedAt || null,
      purchase_notes: item.purchaseNotes || null,
      actual_tax_percent: item.actualTaxPercent !== undefined && item.actualTaxPercent !== null ? Number(item.actualTaxPercent) : null,
      client_order_number: item.clientOrderNumber || null
    }));

    // Deduplicar rigorosamente itemsPayload para nunca persistir clones
    const uniqueItemsPayload: typeof itemsPayload = [];
    const payloadSignatures = new Set<string>();
    itemsPayload.forEach(it => {
      const sig = `${it.item_number}:::${(it.name || '').trim().toLowerCase()}:::${Number(it.unit_price)}:::${Number(it.quantity)}`;
      if (!payloadSignatures.has(sig)) {
        payloadSignatures.add(sig);
        uniqueItemsPayload.push(it);
      }
    });

    if (uniqueItemsPayload.length === 0) {
      console.warn('[Supabase] Payload sem itens válidos após deduplicação.');
      return;
    }

    // Proteção Anti-Sobrescrita: se a cotação em memória só possui placeholder sintético
    // ("Item consolidado da proposta: ..."), verifica antes se o banco já possui itens reais
    // e aborta qualquer deleção/substituição para jamais apagar múltiplos itens originais.
    if (areOnlySyntheticConsolidatedItems(quote.items) && (quote.id || quote.code)) {
      try {
        const existingRemote = await fetchQuoteItemsByQuoteId(quote.id, quote.code);
        if (existingRemote && existingRemote.length > 0 && !areOnlySyntheticConsolidatedItems(existingRemote)) {
          console.warn(`[Supabase] Proteção anti-sobrescrita: proposta [${quote.code || quote.id}] já possui ${existingRemote.length} itens reais no banco. Bloqueada gravação de placeholder sintético.`);
          return;
        }
      } catch (guardErr) {
        console.warn('[Supabase] Erro ao checar itens existentes antes de gravar placeholder sintético; abortando gravação para preservar dados:', guardErr);
        return;
      }
    }

    // 1. Tentar persistência atômica via Stored Procedure RPC save_quote_atomic
    // Isso garante que quotes e quote_items sejam gravados numa única transação PostgreSQL (sem risco de perda de itens)
    let rpcSuccess = false;
    try {
      const { error: rpcError } = await supabase.rpc('save_quote_atomic', {
        p_quote: sanitizedQuotePayload,
        p_items: uniqueItemsPayload
      });
      if (!rpcError) {
        rpcSuccess = true;
      } else {
        console.warn('[Supabase] RPC save_quote_atomic não pôde ser concluída, acionando fallback controlado:', rpcError.message);
        // Se a RPC falhou com violação de chave estrangeira 23503, sanitiza product_id para null
        if (
          rpcError.code === '23503' || 
          String(rpcError.message || '').includes('quote_items_product_id_fkey') ||
          String(rpcError.details || '').includes('products')
        ) {
          uniqueItemsPayload.forEach(it => { it.product_id = null; });
        }
      }
    } catch (rpcErr) {
      console.warn('[Supabase] Falha ao invocar RPC save_quote_atomic:', rpcErr);
    }

    // 2. Fallback de segurança caso a RPC não esteja instalada no banco
    if (!rpcSuccess) {
      let { data: savedQuote, error: quoteError } = await supabase
        .from('quotes')
        .upsert(sanitizedQuotePayload, { onConflict: 'code' })
        .select()
        .single();

      if (quoteError || !savedQuote) {
        reportError('Incompatibilidade de Schema no Banco (Tabela quotes)', quoteError, 'Supabase - quotes.upsert');
        throw new Error(`Falha no banco Supabase ao persistir proposta: ${quoteError?.message || 'registro não retornado'}. Os dados locais foram preservados.`);
      }

      // Preservação transacional defensiva: busca itens anteriores antes de qualquer deleção
      const { data: previousItems } = await supabase
        .from('quote_items')
        .select('*')
        .eq('quote_id', savedQuote.id);

      // Limpar itens anteriores e recriar com itens rigorosamente únicos
      const { error: deleteError } = await supabase.from('quote_items').delete().eq('quote_id', savedQuote.id);
      if (deleteError) {
        reportError('Falha ao Limpar Itens Anteriores da Cotação', deleteError, 'Supabase - quote_items.delete');
        throw new Error(`Falha ao atualizar itens da proposta no Supabase: ${deleteError.message}`);
      }

      const itemsToInsert = uniqueItemsPayload.map(it => ({
        ...it,
        quote_id: savedQuote.id
      }));

      const insertSingleOrChunk = async (rows: any[]): Promise<any> => {
        let payload = dollarColumnsSupported
          ? rows
          : rows.map(({ dollar_price, dollar_surcharge_percent, ...rest }: any) => rest);

        let { error } = await supabase!.from('quote_items').insert(payload);

        if (error && isMissingDollarColumnError(error)) {
          dollarColumnsSupported = false;
          payload = payload.map(({ dollar_price, dollar_surcharge_percent, ...rest }: any) => rest);
          const retryNoDollar = await supabase!.from('quote_items').insert(payload);
          error = retryNoDollar.error;
        }

        if (error && (
          error.code === '23503' ||
          String(error.message || '').includes('quote_items_product_id_fkey') ||
          String(error.details || '').includes('products')
        )) {
          console.warn('[Supabase] Violação de FK detectada em quote_items.product_id (23503). Sanitizando product_id para null e re-tentando inserção...');
          payload = payload.map(it => ({ ...it, product_id: null }));
          const retryFk = await supabase!.from('quote_items').insert(payload);
          error = retryFk.error;
        }

        // Auto-recuperação para Timeout (57014): reduz o lote para 1 item por vez
        // e, se um item individual tiver Base64 gigante que travou o Postgres TOAST, salva sem a string Base64 pesada.
        const isTimeout = error && (error.code === '57014' || String(error.message || '').toLowerCase().includes('statement timeout'));
        if (isTimeout) {
          if (payload.length > 1) {
            console.warn(`[Supabase] Timeout (57014) ao inserir lote de ${payload.length} itens. Re-tentando item a item...`);
            for (const singleRow of payload) {
              const singleErr = await insertSingleOrChunk([singleRow]);
              if (singleErr) return singleErr;
            }
            return null;
          } else if (
            payload.length === 1 &&
            typeof payload[0].image_url === 'string' &&
            payload[0].image_url.startsWith('data:image/') &&
            payload[0].image_url.length > 100000
          ) {
            console.warn(`[Supabase] Timeout (57014) em item único com imagem Base64 pesada (${payload[0].image_url.length} chars). Re-tentando sem o Base64 inline...`);
            const leanRow = { ...payload[0], image_url: null };
            const retryLean = await supabase!.from('quote_items').insert([leanRow]);
            return retryLean.error;
          }
        }

        return error;
      };

      // Inserção em lotes de 15 itens para evitar statement_timeout (57014) no Supabase
      const ITEM_CHUNK_SIZE = 15;
      let itemsInsertError: any = null;
      for (let c = 0; c < itemsToInsert.length; c += ITEM_CHUNK_SIZE) {
        const chunk = itemsToInsert.slice(c, c + ITEM_CHUNK_SIZE);
        const chunkErr = await insertSingleOrChunk(chunk);
        if (chunkErr) {
          itemsInsertError = chunkErr;
          break;
        }
      }

      if (itemsInsertError) {
        // ROLLBACK DEFENSIVO: Limpa eventuais lotes parciais e restaura os itens anteriores para nunca duplicar nem perder dados no banco
        if (previousItems && previousItems.length > 0) {
          try {
            await supabase.from('quote_items').delete().eq('quote_id', savedQuote.id);
            const { error: rollbackErr } = await supabase.from('quote_items').insert(previousItems);
            if (rollbackErr) {
              reportError('Falha ao restaurar itens anteriores após erro no banco', rollbackErr, `Proposta: ${quote.code}`);
            }
          } catch (rollbackCatchErr) {
            reportError('Falha crítica de rede no rollback de itens', rollbackCatchErr, `Proposta: ${quote.code}`);
          }
        }
        const errTitle = itemsInsertError?.code === '57014'
          ? 'Timeout ao Gravar Itens no Banco (Supabase)'
          : 'Incompatibilidade de Schema no Banco (Tabela quote_items)';
        reportError(errTitle, itemsInsertError, 'Supabase - quote_items.insert');
        throw new Error(`Falha ao gravar itens da proposta no Supabase: ${itemsInsertError.message}. Os itens anteriores foram restaurados e os dados locais mantidos.`);
      }
    }
  } finally {
    if (quoteKey) {
      activeSyncQuoteLocks.delete(quoteKey);
      const nextPending = pendingSyncQuotes.get(quoteKey);
      if (nextPending) {
        pendingSyncQuotes.delete(quoteKey);
        syncQuoteToSupabase(nextPending).catch(err => {
          console.warn('[Supabase] Erro ao sincronizar versão pendente de quote:', err);
        });
      }
    }
  }
}

export async function persistQuoteItemPurchaseToSupabase(
  itemId: string,
  fields: {
    quoteId?: string;
    purchaseStatus?: string;
    actualCostPrice?: number;
    actualUnitCostPrice?: number;
    actualPurchaseUrl?: string;
    actualSupplier?: string;
    actualShippingCost?: number;
    shippingPending?: boolean;
    paymentMethod?: string;
    purchasedAt?: string;
    purchaseNotes?: string;
    actualTaxPercent?: number;
    clientOrderNumber?: string;
  }
): Promise<void> {
  if (!supabase || !isValidUuid(itemId)) return;
  try {
    const updatePayload: Record<string, any> = {
      purchase_status: fields.purchaseStatus || 'purchased',
      actual_cost_price: fields.actualCostPrice ?? null,
      actual_unit_cost_price: fields.actualUnitCostPrice ?? null,
      actual_purchase_url: fields.actualPurchaseUrl || null,
      actual_shipping_cost: fields.actualShippingCost ?? 0,
      shipping_pending: Boolean(fields.shippingPending),
      payment_method: fields.paymentMethod || null,
      purchased_at: fields.purchasedAt || null,
      purchase_notes: fields.purchaseNotes || null,
      actual_tax_percent: fields.actualTaxPercent ?? null,
      client_order_number: fields.clientOrderNumber || null
    };
    if (fields.actualSupplier) {
      updatePayload.supplier = fields.actualSupplier;
    }
    const { data, error } = await supabase
      .from('quote_items')
      .update(updatePayload)
      .eq('id', itemId)
      .select('id, quote_id');
    if (error) {
      reportError('Falha ao Gravar Compra no Banco (quote_items)', error, `Item ID: ${itemId}`);
      return;
    }
    const targetQuoteId = fields.quoteId && isValidUuid(fields.quoteId)
      ? fields.quoteId
      : (data?.[0]?.quote_id && isValidUuid(data[0].quote_id) ? data[0].quote_id : undefined);
    if (targetQuoteId) {
      await supabase
        .from('quotes')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', targetQuoteId);
    }
  } catch (err) {
    reportError('Erro de Rede ao Gravar Compra no Banco', err, `Item ID: ${itemId}`);
  }
}

export async function deleteQuoteFromSupabase(code?: string, id?: string): Promise<void> {
  if (!supabase) return;
  try {
    const validUuid = id && isValidUuid(id) ? id : undefined;

    // 1. Deleta itens filhos em quote_items primeiro para nunca quebrar FK constraints
    if (validUuid) {
      const { error: itemsErr } = await supabase.from('quote_items').delete().eq('quote_id', validUuid);
      if (itemsErr) throw itemsErr;
    }

    if (code) {
      const cleanCode = code.trim();
      const normCode = normalizeQuoteCode(cleanCode);
      const { data: matchedQuotes, error: matchErr } = await supabase
        .from('quotes')
        .select('id')
        .or(`code.eq.${cleanCode},code.ilike.${cleanCode},code.ilike.${normCode}`);

      if (matchErr) throw matchErr;

      if (matchedQuotes && matchedQuotes.length > 0) {
        const ids = matchedQuotes.map((q: any) => q.id).filter((qId: any) => isValidUuid(qId));
        if (ids.length > 0) {
          const { error: delItemsErr } = await supabase.from('quote_items').delete().in('quote_id', ids);
          if (delItemsErr) throw delItemsErr;
          const { error: delQuotesErr } = await supabase.from('quotes').delete().in('id', ids);
          if (delQuotesErr) throw delQuotesErr;
        }
      }
    }

    // 2. Deleta a proposta na tabela quotes por ID direto (somente se for UUID válido)
    if (validUuid) {
      const { error: qIdErr } = await supabase.from('quotes').delete().eq('id', validUuid);
      if (qIdErr) throw qIdErr;
    }

    // 3. Deleta a proposta na tabela quotes por código exato
    if (code) {
      const cleanCode = code.trim();
      const { error: codeErr } = await supabase.from('quotes').delete().eq('code', cleanCode);
      if (codeErr) throw codeErr;
    }
  } catch (err) {
    console.warn('Erro ao deletar orçamento no Supabase:', err);
    reportError('Falha ao excluir orçamento do banco', err, `Quote: ${id || code}`);
  }
}

// ==============================================================================
// 3. CATÁLOGO DE PRODUTOS (products)
// ==============================================================================
export async function fetchProductsFromSupabase(options?: { forceFull?: boolean }): Promise<Product[] | null> {
  if (!supabase) return null;
  try {
    const localProducts = getLocalStoredList<Product>('infodesk_products');
    const lastSyncRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(LAST_PRODUCTS_SYNC_TS_KEY) : null;
    const lastSyncMs = lastSyncRaw ? new Date(lastSyncRaw).getTime() : 0;
    const nowMs = Date.now();
    const canUseDelta =
      !options?.forceFull &&
      localProducts.length >= 5 &&
      lastSyncMs > 0 &&
      (nowMs - lastSyncMs) < DELTA_SYNC_MAX_AGE_MS;

    let allRows: any[] = [];
    const CHUNK_SIZE = 500;
    let from = 0;

    if (canUseDelta) {
      const sinceIso = new Date(lastSyncMs - DELTA_SAFETY_WINDOW_MS).toISOString();
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .order('created_at', { ascending: false })
        .gte('updated_at', sinceIso);

      if (error || !data) return localProducts;
      allRows = data;
    } else {
      // Sincronização Completa com Paginação Contínua (.range):
      // Garante que catálogos com 800+ produtos sejam recuperados na íntegra sem truncamento
      // pelo limite padrão do PostgREST (max-rows: 100/1000).
      while (true) {
        const { data: chunk, error } = await supabase
          .from('products')
          .select('*')
          .order('created_at', { ascending: false })
          .range(from, from + CHUNK_SIZE - 1);

        if (error || !chunk) {
          if (allRows.length > 0) break;
          return null;
        }

        allRows.push(...chunk);
        if (chunk.length < CHUNK_SIZE) {
          break; // Todas as páginas recuperadas
        }
        from += CHUNK_SIZE;
      }
    }

    const data = allRows;

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LAST_PRODUCTS_SYNC_TS_KEY, new Date(nowMs).toISOString());
      }
    } catch { /* ignore */ }

    // Modo Econômico (Delta Sync): se nenhum produto mudou no Supabase desde o último sync,
    // retorna imediatamente o catálogo local sem trafegar megabytes de fotos Base64!
    if (canUseDelta && data.length === 0) {
      return localProducts;
    }
    if (data.length === 0) return null;

    // Deduplicação inteligente
    const seenPns = new Set<string>();
    const seenNames = new Set<string>();
    const seenSkus = new Set<string>();
    const duplicateIdsToDelete: string[] = [];
    const uniqueRows: any[] = [];

    for (const row of data) {
      const skuKey = (row.sku || '').trim().toLowerCase();
      const pnKey = (row.part_number || '').trim().toLowerCase();
      const nameKey = normalizeSearchText(row.name || '');

      const isPnDup = Boolean(pnKey && pnKey.length >= 3 && seenPns.has(pnKey));
      const isSkuDup = Boolean(skuKey && !skuKey.startsWith('inf-auto-') && !skuKey.startsWith('sku-') && seenSkus.has(skuKey));
      const isNameDup = Boolean(nameKey && nameKey.length >= 3 && seenNames.has(nameKey));

      if (isPnDup || isSkuDup || isNameDup) {
        if (row.id) {
          duplicateIdsToDelete.push(row.id);
        }
      } else {
        if (pnKey && pnKey.length >= 3) seenPns.add(pnKey);
        if (skuKey) seenSkus.add(skuKey);
        if (nameKey && nameKey.length >= 3) seenNames.add(nameKey);
        uniqueRows.push(row);
      }
    }

    // Expurgo automático em background das linhas duplicadas encontradas no Supabase (apenas em sync completo)
    if (!canUseDelta && duplicateIdsToDelete.length > 0) {
      supabase.from('products').delete().in('id', duplicateIdsToDelete).then(() => {});
    }

    const mappedRemote: Product[] = uniqueRows.map((p: any) => ({
      id: p.id,
      sku: (p.sku && !p.sku.toLowerCase().startsWith('inf-auto-') && !p.sku.toLowerCase().startsWith('sku-auto-')) ? p.sku : (p.part_number || ''),
      partNumber: p.part_number || '',
      ncm: p.ncm || '',
      name: p.name,
      description: '',
      category: normalizeToOfficialCategory(p.category || 'Informática, Hardware & Periféricos'),
      costPrice: Number(p.cost_price),
      dollarPrice: (() => {
        const remoteDollar = p.dollar_price !== undefined && p.dollar_price !== null ? Number(p.dollar_price) : 0;
        if (remoteDollar > 0) {
          saveProductDollarMetaToCache(
            { id: p.id, sku: p.sku, partNumber: p.part_number, name: p.name },
            remoteDollar,
            p.dollar_surcharge_percent !== undefined && p.dollar_surcharge_percent !== null ? Number(p.dollar_surcharge_percent) : undefined
          );
          return remoteDollar;
        }
        return findProductDollarMetaInCache({ id: p.id, sku: p.sku, partNumber: p.part_number, name: p.name })?.dollarPrice;
      })(),
      dollarSurchargePercent: (() => {
        const remoteSur = p.dollar_surcharge_percent !== undefined && p.dollar_surcharge_percent !== null ? Number(p.dollar_surcharge_percent) : 0;
        if (remoteSur > 0) return remoteSur;
        return findProductDollarMetaInCache({ id: p.id, sku: p.sku, partNumber: p.part_number, name: p.name })?.dollarSurchargePercent;
      })(),
      unit: p.unit || 'Un.',
      supplier: p.supplier || '',
      stock: p.stock || 0,
      imageUrl: (() => {
        const rawImg = p.image_url || '';
        const finalImg = rawImg || findProductImageInCache(p.name, p.part_number, p.sku) || '';
        if (finalImg) {
          saveProductImageToCache({ name: p.name, partNumber: p.part_number, sku: p.sku }, finalImg, true);
        }
        return finalImg;
      })(),
      sourceUrl: p.source_url || '',
      lastUpdated: p.updated_at
    }));

    if (canUseDelta) {
      const deltaById = new Map<string, Product>();
      const deltaBySku = new Map<string, Product>();
      mappedRemote.forEach(mp => {
        if (mp.id) deltaById.set(mp.id, mp);
        if (mp.sku) deltaBySku.set(mp.sku.trim().toLowerCase(), mp);
      });

      const merged = localProducts.map(lp => {
        const skuKey = (lp.sku || '').trim().toLowerCase();
        const match = (lp.id && deltaById.get(lp.id)) || (skuKey && deltaBySku.get(skuKey));
        if (match) {
          if (match.id) deltaById.delete(match.id);
          if (match.sku) deltaBySku.delete(match.sku.trim().toLowerCase());
          return {
            ...match,
            dollarPrice: match.dollarPrice ?? lp.dollarPrice,
            dollarSurchargePercent: match.dollarSurchargePercent ?? lp.dollarSurchargePercent
          };
        }
        return lp;
      });

      const brandNew = Array.from(deltaById.values());
      return [...brandNew, ...merged];
    }

    return mappedRemote;
  } catch (err) {
    console.warn('Erro ao carregar produtos do Supabase:', err);
    return null;
  }
}

export async function syncProductToSupabase(product: Product): Promise<void> {
  if (!supabase || !product || !product.name) return;

  const rawPn = (product.partNumber || '').trim();
  const rawSku = (product.sku || rawPn).trim();
  const cleanName = product.name.trim();

  let sku = rawSku;
  if (!sku) {
    const safeNameHash = cleanName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10).toUpperCase();
    const uniqueSuffix = (product.id || 'PROD').slice(-6);
    sku = `INF-${safeNameHash || 'AUTO'}-${uniqueSuffix}`;
  }

  const persistedImg = await ensurePersistedImageUrl(product.imageUrl, rawPn || rawSku || cleanName);

  const payload = {
    sku,
    part_number: rawPn || null,
    ncm: product.ncm || null,
    name: cleanName,
    description: '',
    category: normalizeToOfficialCategory(product.category || 'Informática, Hardware & Periféricos'),
    cost_price: Number(product.costPrice) || 0,
    ...(dollarColumnsSupported ? {
      dollar_price: product.dollarPrice !== undefined && Number(product.dollarPrice) > 0 ? Number(product.dollarPrice) : null,
      dollar_surcharge_percent: product.dollarSurchargePercent !== undefined && Number(product.dollarSurchargePercent) > 0 ? Number(product.dollarSurchargePercent) : null
    } : {}),
    unit: product.unit || 'Un.',
    supplier: product.supplier || null,
    stock: product.stock ?? 0,
    image_url: persistedImg || product.imageUrl || null,
    source_url: product.sourceUrl || null,
    updated_at: new Date().toISOString()
  };

  try {
    const updateExistingRow = async (targetId: string) => {
      const { error } = await supabase!.from('products').update(payload).eq('id', targetId);
      if (error) {
        if (error.code === '23505') {
          const { sku: _omitSku, ...payloadWithoutSku } = payload;
          const { error: retryErr } = await supabase!.from('products').update(payloadWithoutSku).eq('id', targetId);
          if (retryErr) {
            reportError('Falha ao atualizar Ficha do Produto no banco', retryErr, `Produto: ${cleanName}`);
          }
        } else {
          reportError('Falha ao atualizar Ficha do Produto no banco', error, `Produto: ${cleanName}`);
        }
      }
    };

    // 1. Otimização de Log Ingestion: se já possui UUID válido, atualiza diretamente em 1 única chamada (sem SELECT prévio!)
    if (product.id && isValidUuid(product.id)) {
      const { data: updatedById, error: errById } = await supabase
        .from('products')
        .update(payload)
        .eq('id', product.id)
        .select('id');

      if (!errById && updatedById && updatedById.length > 0) {
        return;
      }
      if (errById && errById.code === '23505') {
        const { sku: _omitSku, ...payloadWithoutSku } = payload;
        const { data: retryData, error: retryErr } = await supabase
          .from('products')
          .update(payloadWithoutSku)
          .eq('id', product.id)
          .select('id');
        if (!retryErr && retryData && retryData.length > 0) {
          return;
        }
      }
    }

    // 2. Procura registro existente por SKU, Part Number ou Nome em uma consulta enxuta
    if (rawPn && rawPn.length >= 3) {
      const { data: byPn } = await supabase.from('products').select('id').ilike('part_number', rawPn).limit(5);
      if (byPn && byPn.length > 0) {
        const primaryId = byPn[0].id;
        await updateExistingRow(primaryId);
        if (byPn.length > 1) {
          const extraIds = byPn.slice(1).map(r => r.id);
          await supabase.from('products').delete().in('id', extraIds);
        }
        return;
      }
    }

    if (rawSku && rawSku.length >= 3) {
      const { data: bySku } = await supabase.from('products').select('id').eq('sku', rawSku).limit(5);
      if (bySku && bySku.length > 0) {
        const primaryId = bySku[0].id;
        await updateExistingRow(primaryId);
        if (bySku.length > 1) {
          const extraIds = bySku.slice(1).map(r => r.id);
          await supabase.from('products').delete().in('id', extraIds);
        }
        return;
      }
    }

    const { data: byName } = await supabase.from('products').select('id').ilike('name', cleanName).limit(5);
    if (byName && byName.length > 0) {
      const primaryId = byName[0].id;
      await updateExistingRow(primaryId);
      if (byName.length > 1) {
        const extraIds = byName.slice(1).map(r => r.id);
        await supabase.from('products').delete().in('id', extraIds);
      }
      return;
    }

    // 3. Se não existe, insere como novo produto
    const { error: insertError } = await supabase.from('products').insert(payload);
    if (insertError) {
      if (insertError.code === '23505') {
        const fallbackSku = `${sku}-${Date.now().toString().slice(-4)}`;
        const { error: retryInsertErr } = await supabase.from('products').insert({ ...payload, sku: fallbackSku });
        if (retryInsertErr) {
          reportError('Falha ao inserir produto no catálogo (Supabase)', retryInsertErr, `Produto: ${cleanName}`);
        }
      } else {
        reportError('Falha ao inserir produto no catálogo (Supabase)', insertError, `Produto: ${cleanName}`);
      }
    }
  } catch (err) {
    reportError('Erro inesperado ao sincronizar produto no banco', err, `Produto: ${cleanName}`);
  }
}

let isBatchSyncingProducts = false;
let pendingBatchProductsQueue: Product[] | null = null;

export async function syncBatchProductsToSupabase(products: Product[]): Promise<void> {
  if (!supabase || !products || products.length === 0) return;
  if (isBatchSyncingProducts) {
    pendingBatchProductsQueue = pendingBatchProductsQueue
      ? [...pendingBatchProductsQueue, ...products]
      : [...products];
    return;
  }
  isBatchSyncingProducts = true;
  try {
    const seenMap = new Map<string, Product>();

    // Deduplica rigorosamente a lista antes de sincronizar
    for (const p of products) {
      if (!p || !p.name) continue;
      let sku = (p.sku || p.partNumber || '').trim();
      if (!sku) {
        const safeNameHash = (p.name || 'PROD').replace(/[^a-zA-Z0-9]/g, '').slice(0, 10).toUpperCase();
        const uniqueSuffix = (p.id || Math.random().toString(36).substring(2, 8)).slice(-6);
        sku = `INF-${safeNameHash || 'AUTO'}-${uniqueSuffix}`;
      }
      const key = sku.toLowerCase();
      if (!seenMap.has(key)) {
        seenMap.set(key, { ...p, sku });
      }
    }

    const validProducts = Array.from(seenMap.values());
    if (validProducts.length === 0) return;

    // Otimização de Log Ingestion e Performance: Garante persistência de fotos no Storage e faz Upsert em lotes de 50
    const persistedImages = await Promise.all(
      validProducts.map(p => ensurePersistedImageUrl(p.imageUrl, p.partNumber || p.sku || p.name))
    );
    const nowIso = new Date().toISOString();
    const payloads = validProducts.map((p, idx) => ({
      sku: p.sku,
      part_number: (p.partNumber || '').trim() || null,
      ncm: p.ncm || null,
      name: p.name.trim(),
      description: '',
      category: normalizeToOfficialCategory(p.category || 'Informática, Hardware & Periféricos'),
      cost_price: Number(p.costPrice) || 0,
      ...(dollarColumnsSupported ? {
        dollar_price: p.dollarPrice !== undefined && Number(p.dollarPrice) > 0 ? Number(p.dollarPrice) : null,
        dollar_surcharge_percent: p.dollarSurchargePercent !== undefined && Number(p.dollarSurchargePercent) > 0 ? Number(p.dollarSurchargePercent) : null
      } : {}),
      unit: p.unit || 'Un.',
      supplier: p.supplier || null,
      stock: p.stock ?? 0,
      image_url: persistedImages[idx] || p.imageUrl || null,
      source_url: p.sourceUrl || null,
      updated_at: nowIso
    }));

    const stripOversizedBase64 = (row: any) => {
      if (typeof row?.image_url === 'string' && row.image_url.startsWith('data:image/') && row.image_url.length > 100000) {
        return { ...row, image_url: null };
      }
      return row;
    };

    const execProductWrite = async (rows: any[], mode: 'upsert_sku' | 'upsert_id' | 'insert'): Promise<any> => {
      if (rows.length === 0) return null;
      const runOp = async (batch: any[]) => {
        if (mode === 'upsert_sku') return supabase!.from('products').upsert(batch, { onConflict: 'sku' });
        if (mode === 'upsert_id') return supabase!.from('products').upsert(batch, { onConflict: 'id' });
        return supabase!.from('products').insert(batch);
      };

      let { error } = await runOp(rows);
      if (error && isMissingDollarColumnError(error)) {
        dollarColumnsSupported = false;
        const stripped = rows.map(({ dollar_price, dollar_surcharge_percent, ...rest }: any) => rest);
        const retryNoDollar = await runOp(stripped);
        error = retryNoDollar.error;
      }
      if (!error) return null;

      const isTimeout = error.code === '57014' || String(error.message || '').toLowerCase().includes('statement timeout');
      if (isTimeout) {
        if (rows.length > 1) {
          console.warn(`[Supabase] Timeout (57014) em products (${mode}, ${rows.length} itens). Re-tentando item a item...`);
          for (const single of rows) {
            const singleErr = await execProductWrite([single], mode);
            if (singleErr) return singleErr;
          }
          return null;
        }
        if (rows.length === 1 && typeof rows[0]?.image_url === 'string' && rows[0].image_url.startsWith('data:image/') && rows[0].image_url.length > 100000) {
          console.warn(`[Supabase] Timeout (57014) em produto único com Base64 gigante (${rows[0].image_url.length} chars). Re-tentando sem Base64 inline...`);
          const { error: leanErr } = await runOp([stripOversizedBase64(rows[0])]);
          return leanErr;
        }
      }
      return error;
    };

    const BATCH_SIZE = 15;
    for (let i = 0; i < payloads.length; i += BATCH_SIZE) {
      const chunk = payloads.slice(i, i + BATCH_SIZE);
      const batchErr = await execProductWrite(chunk, 'upsert_sku');
      if (batchErr) {
        if (batchErr.code === '42P10' || String(batchErr.message || '').includes('ON CONFLICT')) {
          // Fallback resiliente quando a tabela products no banco não possui UNIQUE constraint em sku:
          // Resolve IDs existentes por sku e executa update por PK (id) + insert para novos registros.
          const skus = chunk.map(c => c.sku).filter(Boolean);
          const { data: existingRows, error: lookupErr } = await supabase
            .from('products')
            .select('id, sku')
            .in('sku', skus);

          if (lookupErr) {
            reportError('Falha ao consultar SKUs existentes no Supabase', lookupErr, `Lote ${i / BATCH_SIZE + 1}`);
            continue;
          }

          const skuToId = new Map<string, string>();
          (existingRows || []).forEach((r: any) => {
            if (r?.sku && r?.id) skuToId.set(String(r.sku).trim().toLowerCase(), r.id);
          });

          const toUpdate: any[] = [];
          const toInsert: any[] = [];
          chunk.forEach(item => {
            const existingId = skuToId.get(String(item.sku || '').trim().toLowerCase());
            if (existingId) {
              toUpdate.push({ ...item, id: existingId });
            } else {
              toInsert.push(item);
            }
          });

          if (toUpdate.length > 0) {
            const updErr = await execProductWrite(toUpdate, 'upsert_id');
            if (updErr) {
              reportError('Falha ao atualizar lote de produtos no Supabase', updErr, `Lote ${i / BATCH_SIZE + 1}`);
            }
          }
          if (toInsert.length > 0) {
            const insErr = await execProductWrite(toInsert, 'insert');
            if (insErr) {
              reportError('Falha ao inserir novos produtos no Supabase', insErr, `Lote ${i / BATCH_SIZE + 1}`);
            }
          }
        } else {
          reportError('Falha ao sincronizar lote de produtos no Supabase', batchErr, `Lote ${i / BATCH_SIZE + 1}`);
        }
      }
    }
  } catch (err) {
    reportError('Erro inesperado ao sincronizar lote de produtos', err, 'Supabase - syncBatchProductsToSupabase');
  } finally {
    isBatchSyncingProducts = false;
    if (pendingBatchProductsQueue && pendingBatchProductsQueue.length > 0) {
      const nextBatch = pendingBatchProductsQueue;
      pendingBatchProductsQueue = null;
      syncBatchProductsToSupabase(nextBatch).catch(() => {});
    }
  }
}

/**
 * Limpa permanentemente todas as fichas técnicas legadas / descrições da tabela products no Supabase.
 */
export async function clearAllProductDescriptionsInSupabase(): Promise<void> {
  if (!supabase) return;
  try {
    const { error } = await supabase
      .from('products')
      .update({ description: '' })
      .neq('description', '');
    if (error) {
      console.warn('[Supabase] Aviso ao limpar descrições de produtos no banco:', error);
    } else {
      console.log('[Supabase] Limpeza de descrições/fichas técnicas legadas concluída com sucesso no banco.');
    }
  } catch (e) {
    console.warn('[Supabase] Falha ao executar limpeza de descrições no banco:', e);
  }
}

export async function deleteProductFromSupabase(
  productIdOrSku: string, 
  extraSku?: string, 
  extraPn?: string,
  extraName?: string
): Promise<void> {
  if (!supabase || !productIdOrSku) return;
  try {
    const isUuid = isValidUuid(productIdOrSku);

    // 1. Exclui por UUID se for UUID válido
    if (isUuid) {
      const { error } = await supabase.from('products').delete().eq('id', productIdOrSku);
      if (error) throw error;
    } else {
      // Se não for UUID, tenta excluir por SKU com esse valor
      const { error } = await supabase.from('products').delete().eq('sku', productIdOrSku);
      if (error) throw error;
    }

    // 2. Exclui por SKU se fornecido
    if (extraSku && extraSku.trim()) {
      const { error } = await supabase.from('products').delete().eq('sku', extraSku.trim());
      if (error) throw error;
    }

    // 3. Exclui por Part Number se fornecido
    if (extraPn && extraPn.trim().length >= 3) {
      const { error } = await supabase.from('products').delete().ilike('part_number', extraPn.trim());
      if (error) throw error;
    }

    // 4. Exclui por Nome exato/similar se fornecido
    if (extraName && extraName.trim().length >= 3) {
      const { error } = await supabase.from('products').delete().ilike('name', extraName.trim());
      if (error) throw error;
    }
  } catch (err) {
    console.warn('Erro ao excluir produto no Supabase:', err);
    reportError('Falha ao excluir produto do banco', err, `Produto: ${productIdOrSku}`);
  }
}

// ==============================================================================
// 4. CLIENTES E COMPRADORES (client_companies & client_contacts)
// ==============================================================================
export async function fetchClientCompaniesFromSupabase(): Promise<ClientCompany[] | null> {
  if (!supabase) return null;
  try {
    const { data: companiesData, error: compError } = await supabase
      .from('client_companies')
      .select('*')
      .order('last_used', { ascending: false });

    if (compError || !companiesData || companiesData.length === 0) return null;

    const { data: contactsData } = await supabase
      .from('client_contacts')
      .select('*')
      .order('last_used', { ascending: false });

    const contactsByCompanyId: Record<string, ClientContact[]> = {};
    (contactsData || []).forEach((ct: any) => {
      if (!contactsByCompanyId[ct.company_id]) {
        contactsByCompanyId[ct.company_id] = [];
      }
      contactsByCompanyId[ct.company_id].push({
        id: ct.id,
        name: ct.name,
        title: ct.title || 'Sr.',
        email: ct.email || '',
        phone: ct.phone || '',
        role: ct.role || undefined,
        location: ct.location || '',
        lastUsed: ct.last_used
      });
    });

    const validCompaniesData = companiesData.filter((c: any) => {
      const lower = (c.name || '').toLowerCase();
      if (lower.includes('empresa teste') || c.id?.startsWith('comp-test')) return false;
      return true;
    });

    return validCompaniesData.map((c: any) => {
      const rawLocations: string[] = Array.isArray(c.locations) && c.locations.length > 0 
        ? c.locations 
        : [c.default_delivery_location || 'Brasília'];
      
      let extractedWebsite: string | undefined = c.website ? String(c.website).trim() : undefined;
      let extractedLogoUrl: string | undefined = c.logo_url ? String(c.logo_url).trim() : undefined;
      const cleanLocations: string[] = [];
      const extractedLocationCeps: Record<string, string> = {};

      for (const loc of rawLocations) {
        const item = String(loc || '').trim();
        if (!item) continue;
        if (item.toLowerCase().startsWith('website:') || item.toLowerCase().startsWith('site:')) {
          const domain = item.replace(/^(website:|site:)/i, '').trim();
          if (!extractedWebsite && domain) extractedWebsite = domain;
        } else if (item.toLowerCase().startsWith('logo:')) {
          const logo = item.replace(/^logo:/i, '').trim();
          if (!extractedLogoUrl && logo) extractedLogoUrl = logo;
        } else if (item.toLowerCase().startsWith('cep:')) {
          const rawCepItem = item.substring(4).trim();
          const colonIdx = rawCepItem.indexOf(':');
          if (colonIdx > 0) {
            const locKey = rawCepItem.substring(0, colonIdx).trim().toLowerCase();
            const cepVal = rawCepItem.substring(colonIdx + 1).trim();
            if (locKey && cepVal) {
              extractedLocationCeps[locKey] = cepVal;
            }
          }
        } else if (item.startsWith('http://') || item.startsWith('https://')) {
          try {
            const parsed = new URL(item);
            if (!extractedWebsite) extractedWebsite = parsed.hostname.replace(/^www\./, '');
          } catch {
            const domain = item.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
            if (!extractedWebsite) extractedWebsite = domain;
          }
        } else {
          cleanLocations.push(item);
        }
      }

      if (cleanLocations.length === 0) {
        cleanLocations.push(c.default_delivery_location || 'Brasília');
      }

      return {
        id: c.id,
        name: c.name,
        prefix: c.prefix || undefined,
        defaultDeliveryLocation: c.default_delivery_location || cleanLocations[0] || 'Brasília',
        locations: cleanLocations,
        locationCeps: extractedLocationCeps,
        website: extractedWebsite,
        logoUrl: extractedLogoUrl,
        lastUsed: c.last_used,
        contacts: deduplicateCompanyContacts(contactsByCompanyId[c.id] || [])
      };
    });
  } catch (err) {
    console.warn('Erro ao carregar empresas do Supabase:', err);
    return null;
  }
}

export async function syncClientCompaniesToSupabase(companies: ClientCompany[]): Promise<void> {
  if (!supabase || !companies || companies.length === 0) return;
  // Proteção contra poluição em ambiente de testes automatizados
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') return;

  try {
    // Filtro contra empresas fictícias de teste e bloqueadas (ex: mock Shopping Terraço)
    const validCompanies = companies.filter(comp => {
      const lower = (comp.name || '').toLowerCase();
      if (lower.includes('empresa teste') || comp.id?.startsWith('comp-test')) return false;
      if (comp.id === 'comp-terraco' || lower.includes('shopping terraço') || lower.includes('shopping terraco')) return false;
      return true;
    });
    if (validCompanies.length === 0) return;

    // Purge defensivo caso comp-terraco esteja no banco
    supabase.from('client_companies').delete().or('id.eq.comp-terraco,name.ilike.%Condomínio Shopping Terraço%').then(() => {});

    // 1. Batch upsert de todas as empresas (com website, logo e locationCeps serializados de forma compatível)
    const companiesPayload = validCompanies.map(comp => {
      const cleanLocs = (comp.locations || [comp.defaultDeliveryLocation || 'Brasília'])
        .map(l => String(l || '').trim())
        .filter(l => Boolean(l) && 
          !l.toLowerCase().startsWith('website:') && 
          !l.toLowerCase().startsWith('site:') && 
          !l.toLowerCase().startsWith('logo:') && 
          !l.toLowerCase().startsWith('cep:') && 
          !l.startsWith('http://') && 
          !l.startsWith('https://'));

      if (cleanLocs.length === 0) cleanLocs.push(comp.defaultDeliveryLocation || 'Brasília');

      const persistedLocations = [...cleanLocs];
      if (comp.website && comp.website.trim()) {
        persistedLocations.push(`website:${comp.website.trim()}`);
      }
      if (comp.logoUrl && comp.logoUrl.trim() && comp.logoUrl.startsWith('http')) {
        persistedLocations.push(`logo:${comp.logoUrl.trim()}`);
      }
      if (comp.locationCeps && typeof comp.locationCeps === 'object') {
        for (const [key, val] of Object.entries(comp.locationCeps)) {
          if (val && String(val).trim()) {
            persistedLocations.push(`cep:${key.trim().toLowerCase()}:${String(val).trim()}`);
          }
        }
      }

      return {
        id: comp.id,
        name: comp.name,
        prefix: comp.prefix || null,
        default_delivery_location: comp.defaultDeliveryLocation || cleanLocs[0] || 'Brasília',
        locations: persistedLocations,
        last_used: comp.lastUsed || new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
    });
    
    const { error: upsertErr } = await supabase.from('client_companies').upsert(companiesPayload);
    if (upsertErr) {
      console.warn('Tentativa com prefix falhou no Supabase, tentando fallback sem prefix:', upsertErr.message);
      const fallbackPayload = companiesPayload.map(({ prefix, ...rest }) => rest);
      const { error: fallbackErr } = await supabase.from('client_companies').upsert(fallbackPayload);
      if (fallbackErr) {
        reportError('Falha ao Sincronizar Empresas no Supabase', fallbackErr, 'Supabase - client_companies');
        throw fallbackErr;
      }
    }

    // 2. Batch upsert de todos os contatos (apenas de empresas válidas persistidas)
    const allContactsPayload: any[] = [];
    validCompanies.forEach(comp => {
      (comp.contacts || []).forEach(ct => {
        allContactsPayload.push({
          id: ct.id,
          company_id: comp.id,
          name: ct.name,
          title: ct.title || 'Sr.',
          email: ct.email || '',
          phone: ct.phone || '',
          role: ct.role || 'Comprador',
          location: ct.location || '',
          last_used: ct.lastUsed || new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
      });
    });

    if (allContactsPayload.length > 0) {
      const { error: ctErr } = await supabase.from('client_contacts').upsert(allContactsPayload);
      if (ctErr) {
        console.warn('Upsert de contatos falhou, tentando fallback sem coluna role:', ctErr.message);
        const fallbackContacts = allContactsPayload.map(({ role, ...rest }) => rest);
        const { error: ctFallbackErr } = await supabase.from('client_contacts').upsert(fallbackContacts);
        if (ctFallbackErr) {
          reportError('Falha ao Sincronizar Contatos da Empresa no Supabase', ctFallbackErr, 'Supabase - client_contacts');
          throw ctFallbackErr;
        }
      }
    }
  } catch (err) {
    reportError('Erro ao Sincronizar Empresas no Supabase', err, 'Supabase - syncClientCompanies');
    throw err;
  }
}

export async function deleteCompanyFromSupabase(companyId: string): Promise<void> {
  if (!supabase || !companyId) return;
  try {
    // Excluir compradores vinculados primeiro
    const { error: contactsErr } = await supabase.from('client_contacts').delete().eq('company_id', companyId);
    if (contactsErr) throw contactsErr;
    // Excluir a empresa
    const { error: compErr } = await supabase.from('client_companies').delete().eq('id', companyId);
    if (compErr) throw compErr;
  } catch (err) {
    console.warn('Erro ao deletar empresa do Supabase:', err);
    reportError('Falha ao excluir empresa do banco', err, `Empresa ID: ${companyId}`);
  }
}

export async function deleteContactFromSupabase(contactId: string, companyId?: string, contactName?: string): Promise<void> {
  if (!supabase || !contactId) return;
  try {
    const { error: ctErr } = await supabase.from('client_contacts').delete().eq('id', contactId);
    if (ctErr) throw ctErr;
    if (companyId && contactName && contactName.trim()) {
      const { error: nameErr } = await supabase.from('client_contacts').delete().eq('company_id', companyId).ilike('name', contactName.trim());
      if (nameErr) throw nameErr;
    }
  } catch (err) {
    console.warn('Erro ao deletar comprador do Supabase:', err);
    reportError('Falha ao excluir comprador do banco', err, `Comprador ID: ${contactId}`);
  }
}

// ==============================================================================
// 5. E-MAILS CAPTURADOS (incoming_emails)
// ==============================================================================
export async function fetchIncomingEmailsFromSupabase(): Promise<IncomingEmail[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('incoming_emails')
      .select('id, thread_id, sender_name, sender_company, sender_email, sender_phone, subject, date, snippet, body, body_html, delivery_location, unread, status, suggested_items')
      .order('date', { ascending: false })
      .limit(50);

    if (error || !data || data.length === 0) return null;

    return data.map((e: any): IncomingEmail => ({
      id: e.id,
      threadId: e.thread_id,
      senderName: e.sender_name,
      senderCompany: e.sender_company,
      senderEmail: e.sender_email,
      senderPhone: e.sender_phone,
      subject: e.subject,
      date: e.date,
      snippet: e.snippet || '',
      body: e.body || '',
      bodyHtml: e.body_html || '',
      deliveryLocation: e.delivery_location || '',
      unread: Boolean(e.unread),
      status: e.status || 'new',
      suggestedItems: Array.isArray(e.suggested_items) ? e.suggested_items : []
    }));
  } catch (err) {
    console.warn('Erro ao carregar e-mails do Supabase:', err);
    return null;
  }
}

export async function syncIncomingEmailsToSupabase(emails: IncomingEmail[]): Promise<void> {
  if (!supabase || !emails || emails.length === 0) return;
  try {
    const payload = emails.map(e => ({
      id: e.id,
      thread_id: e.threadId || null,
      sender_name: e.senderName,
      sender_company: e.senderCompany,
      sender_email: e.senderEmail,
      sender_phone: e.senderPhone || null,
      subject: e.subject,
      date: e.date,
      snippet: e.snippet || '',
      body: e.body || '',
      body_html: e.bodyHtml || null,
      delivery_location: e.deliveryLocation || null,
      unread: e.unread ?? true,
      status: e.status || 'new',
      suggested_items: e.suggestedItems || []
    }));

    const { error } = await supabase.from('incoming_emails').upsert(payload);
    if (error) {
      reportError('Falha ao Sincronizar E-mails no Banco', error, 'Supabase - incoming_emails');
    }
  } catch (err) {
    console.warn('Erro ao sincronizar e-mails no Supabase:', err);
  }
}

export async function deleteIncomingEmailFromSupabase(emailId: string): Promise<void> {
  if (!supabase || !emailId) return;
  try {
    const { error: delErr } = await supabase.from('incoming_emails').delete().eq('id', emailId);
    if (delErr) throw delErr;
  } catch (err) {
    console.warn('Erro ao excluir e-mail no Supabase:', err);
    reportError('Falha ao excluir e-mail capturado do banco', err, `Email ID: ${emailId}`);
  }
}

// ==============================================================================
// 6. METADADOS: CATEGORIAS E UNIDADES REGISTRADAS (Unificação com Banco)
// ==============================================================================
export async function fetchRegisteredMetadataFromSupabase(): Promise<{ categories: string[]; units: string[] } | null> {
  if (!supabase) return null;
  try {
    let categories: string[] = [];
    let units: string[] = [];

    // 1. Tentar ler prioritariamente das novas tabelas normalizadas (product_categories e measurement_units)
    try {
      const { data: catData, error: catError } = await supabase
        .from('product_categories')
        .select('name')
        .order('display_order', { ascending: true });

      if (!catError && Array.isArray(catData) && catData.length > 0) {
        categories = catData.map(c => c.name).filter(Boolean);
      }
    } catch {
      // Tabela normalizada pode não estar disponível
    }

    try {
      const { data: unitData, error: unitError } = await supabase
        .from('measurement_units')
        .select('name')
        .order('display_order', { ascending: true });

      if (!unitError && Array.isArray(unitData) && unitData.length > 0) {
        units = unitData.map(u => u.name).filter(Boolean);
      }
    } catch {
      // Tabela normalizada pode não estar disponível
    }

    // 2. Se as novas tabelas estiverem vazias, fallback para company_settings
    if (categories.length === 0 || units.length === 0) {
      try {
        const { data: settingsData } = await supabase
          .from('company_settings')
          .select('registered_categories, registered_units')
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (settingsData) {
          if (categories.length === 0 && Array.isArray(settingsData.registered_categories) && settingsData.registered_categories.length > 0) {
            categories = Array.from(new Set((settingsData.registered_categories as string[]).map(c => c?.trim()).filter(Boolean)));
          }
          if (units.length === 0 && Array.isArray(settingsData.registered_units) && settingsData.registered_units.length > 0) {
            units = Array.from(new Set((settingsData.registered_units as string[]).map(u => u?.trim()).filter(Boolean)));
          }
        }
      } catch {
        // Fallback gracioso
      }
    }

    // 3. Fallback de bootstrap inicial se ainda estiver vazio
    if (categories.length === 0 || units.length === 0) {
      const categoriesSet = new Set<string>(categories);
      const unitsSet = new Set<string>(units);
      try {
        const { data: productsData } = await supabase
          .from('products')
          .select('category, unit')
          .limit(50);

        if (Array.isArray(productsData)) {
          productsData.forEach((p: any) => {
            if (p.category && typeof p.category === 'string' && p.category.trim()) {
              categoriesSet.add(p.category.trim());
            }
            if (p.unit && typeof p.unit === 'string' && p.unit.trim()) {
              unitsSet.add(p.unit.trim());
            }
          });
        }
      } catch (e) {
        console.warn('Aviso no fallback inicial de categorias/unidades no Supabase:', e);
      }
      categories = Array.from(categoriesSet);
      units = Array.from(unitsSet);
    }

    return { categories, units };
  } catch (err) {
    console.warn('Erro ao consultar metadados de categorias/unidades no Supabase:', err);
    return null;
  }
}

export async function syncRegisteredMetadataToSupabase(categories: string[], units: string[]): Promise<void> {
  if (!supabase) return;
  try {
    const cleanCats = Array.from(new Set(categories.map(c => c.trim()).filter(Boolean)));
    const cleanUnits = Array.from(new Set(units.map(u => u.trim()).filter(Boolean)));

    // 1. Grava nas tabelas normalizadas product_categories e measurement_units
    try {
      if (cleanCats.length > 0) {
        const catRecords = cleanCats.map((cat, idx) => ({
          id: `cat-${cat.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
          name: cat,
          display_order: idx + 1,
          is_official: true,
          updated_at: new Date().toISOString()
        }));
        await supabase.from('product_categories').upsert(catRecords, { onConflict: 'name' });
      }

      // Deleta do Supabase qualquer categoria que foi removida da lista ativa
      if (cleanCats.length > 0) {
        const { data: existingCats } = await supabase.from('product_categories').select('name');
        if (Array.isArray(existingCats)) {
          const activeLower = new Set(cleanCats.map(c => c.toLowerCase()));
          const toDelete = existingCats.filter(r => !activeLower.has(r.name.toLowerCase())).map(r => r.name);
          for (const name of toDelete) {
            await supabase.from('product_categories').delete().eq('name', name);
          }
        }
      }

      if (cleanUnits.length > 0) {
        const unitRecords = cleanUnits.map((u, idx) => ({
          id: `unit-${u.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
          name: u,
          symbol: u,
          display_order: idx + 1,
          updated_at: new Date().toISOString()
        }));
        await supabase.from('measurement_units').upsert(unitRecords, { onConflict: 'name' });
      }

      // Deleta do Supabase qualquer unidade que foi removida da lista ativa
      if (cleanUnits.length > 0) {
        const { data: existingUnits } = await supabase.from('measurement_units').select('name');
        if (Array.isArray(existingUnits)) {
          const activeLower = new Set(cleanUnits.map(u => u.toLowerCase()));
          const toDelete = existingUnits.filter(r => !activeLower.has(r.name.toLowerCase())).map(r => r.name);
          for (const name of toDelete) {
            await supabase.from('measurement_units').delete().eq('name', name);
          }
        }
      }
    } catch (normErr) {
      console.warn('Aviso ao sincronizar tabelas normalizadas de metadados:', normErr);
    }

    // 2. Grava também no company_settings para compatibilidade retroativa
    const { data: existing } = await supabase
      .from('company_settings')
      .select('id')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      await supabase
        .from('company_settings')
        .update({
          registered_categories: cleanCats,
          registered_units: cleanUnits,
          updated_at: new Date().toISOString()
        })
        .eq('id', existing.id);
    }
  } catch (err) {
    console.warn('Erro silencioso ao sincronizar metadados no Supabase:', err);
  }
}

export async function deleteCategoryFromSupabase(categoryName: string): Promise<void> {
  if (!supabase || !categoryName) return;
  const clean = categoryName.trim();
  try {
    const { error: catErr } = await supabase.from('product_categories').delete().ilike('name', clean);
    if (catErr) throw catErr;

    const { data: existing } = await supabase
      .from('company_settings')
      .select('id, registered_categories')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing?.id && Array.isArray(existing.registered_categories)) {
      const updated = existing.registered_categories.filter((c: string) => c.toLowerCase() !== clean.toLowerCase());
      const { error: updateErr } = await supabase
        .from('company_settings')
        .update({ registered_categories: updated, updated_at: new Date().toISOString() })
        .eq('id', existing.id);
      if (updateErr) throw updateErr;
    }
  } catch (err) {
    console.warn('Erro ao deletar categoria no Supabase:', err);
    reportError('Falha ao excluir categoria do banco', err, `Categoria: ${clean}`);
  }
}

export async function deleteUnitFromSupabase(unitName: string): Promise<void> {
  if (!supabase || !unitName) return;
  const clean = unitName.trim();
  try {
    const { error: unitErr } = await supabase.from('measurement_units').delete().ilike('name', clean);
    if (unitErr) throw unitErr;

    const { data: existing } = await supabase
      .from('company_settings')
      .select('id, registered_units')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing?.id && Array.isArray(existing.registered_units)) {
      const updated = existing.registered_units.filter((u: string) => u.toLowerCase() !== clean.toLowerCase());
      const { error: updateErr } = await supabase
        .from('company_settings')
        .update({ registered_units: updated, updated_at: new Date().toISOString() })
        .eq('id', existing.id);
      if (updateErr) throw updateErr;
    }
  } catch (err) {
    console.warn('Erro ao deletar unidade no Supabase:', err);
    reportError('Falha ao excluir unidade de medida do banco', err, `Unidade: ${clean}`);
  }
}

// ==============================================================================
// 7. FORMAS DE PAGAMENTO (payment_methods)
// ==============================================================================
export async function fetchPaymentMethodsFromSupabase(): Promise<string[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('payment_methods')
      .select('name')
      .eq('is_active', true)
      .order('display_order', { ascending: true });

    if (error || !data || data.length === 0) return null;
    return data.map(d => d.name).filter(Boolean);
  } catch (err) {
    console.warn('Erro ao consultar payment_methods no Supabase:', err);
    return null;
  }
}

export async function syncPaymentMethodsToSupabase(methods: string[]): Promise<void> {
  if (!supabase || !methods) return;
  try {
    const cleanMethods = Array.from(new Set(methods.map(m => m.trim()).filter(Boolean)));
    const records = cleanMethods.map((m, idx) => ({
      id: `pm-${m.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      name: m,
      display_order: idx + 1,
      is_active: true,
      updated_at: new Date().toISOString()
    }));

    if (records.length > 0) {
      await supabase.from('payment_methods').upsert(records, { onConflict: 'name' });
    }

    // Deleta do Supabase formas de pagamento que foram excluídas localmente
    const { data: existingInDb } = await supabase.from('payment_methods').select('name');
    if (Array.isArray(existingInDb)) {
      const activeNamesLower = new Set(cleanMethods.map(m => m.toLowerCase()));
      const toDelete = existingInDb.filter(r => !activeNamesLower.has(r.name.toLowerCase())).map(r => r.name);
      for (const name of toDelete) {
        await supabase.from('payment_methods').delete().eq('name', name);
      }
    }
  } catch (err) {
    console.warn('Erro silencioso ao sincronizar formas de pagamento no Supabase:', err);
  }
}

export async function deletePaymentMethodFromSupabase(methodName: string): Promise<void> {
  if (!supabase || !methodName) return;
  const clean = methodName.trim();
  try {
    const { error: pmErr } = await supabase.from('payment_methods').delete().ilike('name', clean);
    if (pmErr) throw pmErr;
  } catch (err) {
    console.warn('Erro ao deletar forma de pagamento no Supabase:', err);
    reportError('Falha ao excluir forma de pagamento do banco', err, `Forma: ${clean}`);
  }
}

// ==============================================================================
// 8. CENTRAL DE COMPRAS E COMPRAS AVULSAS (procurement_items)
// ==============================================================================
export async function fetchDirectPurchasesFromSupabase(): Promise<import('../types').ProcurementItem[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('procurement_items')
      .select('*')
      .eq('is_direct_purchase', true)
      .order('created_at', { ascending: false });

    if (error) {
      reportError('Falha ao Carregar Compras Diretas do Supabase', error, 'Supabase - procurement_items');
      return null;
    }
    if (!data) return null;

    return data.map((d: any) => ({
      id: d.id,
      quoteId: d.quote_id || 'direct_purchases',
      quoteCode: d.quote_code || 'COMPRA DIRETA',
      clientCompany: d.client_company || 'Infodesk (Uso Interno / Estoque)',
      contactPerson: d.contact_person || undefined,
      itemId: d.item_id || d.id,
      productId: d.product_id || undefined,
      name: d.name,
      description: d.description || undefined,
      partNumber: d.part_number || undefined,
      ncm: d.ncm || undefined,
      imageUrl: d.image_url || undefined,
      quantity: Number(d.quantity) || 1,
      unit: d.unit || 'un',
      quotedCostPrice: Number(d.quoted_cost_price) || 0,
      quotedUnitPrice: Number(d.quoted_unit_price) || 0,
      quotedTotalPrice: Number(d.quoted_total_price) || 0,
      supplier: d.supplier || undefined,
      sourceUrl: d.source_url || undefined,
      purchaseStatus: d.purchase_status || 'pending',
      taxPercent: !isNaN(Number(d.tax_percent)) ? Number(d.tax_percent) : 9.1,
      isDirectPurchase: true,
      actualCostPrice: d.actual_cost_price !== null ? Number(d.actual_cost_price) : undefined,
      actualUnitCostPrice: d.actual_unit_cost_price !== null ? Number(d.actual_unit_cost_price) : undefined,
      actualPurchaseUrl: d.actual_purchase_url || undefined,
      actualShippingCost: d.actual_shipping_cost !== null ? Number(d.actual_shipping_cost) : undefined,
      paymentMethod: d.payment_method || undefined,
      purchasedAt: d.purchased_at || undefined,
      purchaseNotes: d.purchase_notes || undefined,
      approvedAt: d.approved_at || undefined
    }));
  } catch (err) {
    console.warn('Erro ao consultar procurement_items no Supabase:', err);
    return null;
  }
}

export async function syncDirectPurchasesToSupabase(items: import('../types').ProcurementItem[]): Promise<void> {
  if (!supabase || !items || items.length === 0) return;
  try {
    // Deduplicação estrita por 'id' sanitizado antes de enviar ao Postgres.
    // Previne o erro PostgreSQL 21000 ("ON CONFLICT DO UPDATE command cannot affect row a second time")
    // que ocorre quando o array do upsert contém duas ou mais linhas com a mesma chave de conflito.
    const recordMap = new Map<string, any>();

    for (const item of items) {
      if (!item) continue;
      const cleanId = sanitizeToUuid(item.id);

      const record = {
        id: cleanId,
        quote_id: (item.quoteId && item.quoteId !== 'direct_purchases' && isValidUuid(item.quoteId)) ? item.quoteId : null,
        quote_code: item.quoteCode || 'COMPRA DIRETA',
        client_company: item.clientCompany || 'Infodesk (Uso Interno / Estoque)',
        contact_person: item.contactPerson || null,
        item_id: sanitizeToUuid(item.itemId || item.id),
        product_id: (item.productId && isValidUuid(item.productId)) ? item.productId : null,
        name: item.name,
        description: item.description || null,
        part_number: item.partNumber || null,
        ncm: item.ncm || null,
        image_url: item.imageUrl || null,
        quantity: item.quantity,
        unit: item.unit || 'un',
        quoted_cost_price: item.quotedCostPrice,
        quoted_unit_price: item.quotedUnitPrice,
        quoted_total_price: item.quotedTotalPrice,
        supplier: item.actualSupplier || item.supplier || null,
        source_url: item.sourceUrl || null,
        purchase_status: item.purchaseStatus || 'pending',
        tax_percent: item.taxPercent !== undefined ? item.taxPercent : 9.1,
        is_direct_purchase: true,
        actual_cost_price: item.actualCostPrice ?? null,
        actual_unit_cost_price: item.actualUnitCostPrice ?? null,
        actual_purchase_url: item.actualPurchaseUrl || null,
        actual_shipping_cost: item.actualShippingCost ?? 0,
        payment_method: item.paymentMethod || null,
        purchased_at: item.purchasedAt || null,
        purchase_notes: item.purchaseNotes || null,
        approved_at: item.approvedAt || new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      const existing = recordMap.get(cleanId);
      // Se já existir no Map, prevalece a versão mais avançada (comprada ou mais recente)
      if (!existing || record.purchase_status === 'purchased' || record.updated_at >= (existing.updated_at || '')) {
        recordMap.set(cleanId, record);
      }
    }

    const dedupedRecords = Array.from(recordMap.values());

    if (dedupedRecords.length > 0) {
      const BATCH_SIZE = 50;
      for (let i = 0; i < dedupedRecords.length; i += BATCH_SIZE) {
        const chunk = dedupedRecords.slice(i, i + BATCH_SIZE);
        const { error } = await supabase.from('procurement_items').upsert(chunk, { onConflict: 'id' });
        if (error) {
          reportError('Falha ao Sincronizar Compras Diretas no Supabase', error, 'Supabase - procurement_items');
          throw error;
        }
      }
    }
  } catch (err) {
    reportError('Erro ao Sincronizar Compras Diretas no Supabase', err, 'Supabase - syncDirectPurchases');
    throw err;
  }
}

export async function deleteDirectPurchaseFromSupabase(itemId: string): Promise<void> {
  if (!supabase || !itemId) return;
  try {
    const { error: delErr } = await supabase.from('procurement_items').delete().or(`id.eq.${itemId},item_id.eq.${itemId}`);
    if (delErr) throw delErr;
  } catch (err) {
    console.warn('Erro ao deletar compra direta no Supabase:', err);
    reportError('Falha ao excluir compra direta no Supabase', err, `Item ID: ${itemId}`);
  }
}

// ==============================================================================
// 10. AUTENTICAÇÃO CORPORATIVA (Supabase Auth)
// ==============================================================================
export async function signInCorporateUser(email: string, password: string) {
  if (!supabase) throw new Error('Supabase não configurado.');
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password
  });
  if (error) throw error;
  return data;
}

export async function signUpCorporateUser(email: string, password: string, name?: string) {
  if (!supabase) throw new Error('Supabase não configurado.');
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        name: name?.trim() || email.split('@')[0]
      }
    }
  });
  if (error) throw error;
  return data;
}

export async function signOutCorporateUser(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function getCorporateSession() {
  if (!supabase) return null;
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session) return null;
  return session;
}

export async function sendPasswordResetCorporate(email: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado.');
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin
  });
  if (error) throw error;
}

export function onCorporateAuthStateChange(callback: (session: any) => void) {
  if (!supabase) return { unsubscribe: () => {} };
  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session);
  });
  return subscription;
}

// ==============================================================================
// 11. SUPABASE STORAGE (Bucket: product-images)
// ==============================================================================
/**
 * Faz upload de imagem Base64 para o Supabase Storage (bucket 'product-images')
 * Retorna a URL pública HTTP leve, poupando megabytes de fotos pesadas no localStorage!
 */
/**
 * Garante que imagens Base64 (prints colados) sejam enviadas ao Supabase Storage antes de gravar no banco,
 * convertendo-as em URLs públicas permanentes (https://...) e evitando perda por truncamento.
 */
export async function ensurePersistedImageUrl(
  imageUrl?: string | null,
  fileNameHint?: string
): Promise<string> {
  const clean = (imageUrl || '').trim();
  if (!clean) return '';
  if (!clean.startsWith('data:image/')) return clean;

  const publicUrl = await uploadBase64ImageToSupabaseStorage(clean, fileNameHint);
  return publicUrl || clean;
}

export async function uploadBase64ImageToSupabaseStorage(
  base64DataUrl: string, 
  fileNameHint?: string
): Promise<string | null> {
  if (!supabase || !base64DataUrl || !base64DataUrl.startsWith('data:image/')) return null;

  try {
    const parts = base64DataUrl.split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/webp';
    const ext = mimeType.split('/')[1] || 'webp';
    
    // Converte base64 para Uint8Array / Blob
    const byteCharacters = atob(parts[1]);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: mimeType });

    const safeHint = (fileNameHint || 'prod').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20).toLowerCase();
    const fileName = `${safeHint}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}.${ext}`;

    const { data, error } = await supabase.storage
      .from('product-images')
      .upload(fileName, blob, {
        contentType: mimeType,
        upsert: true
      });

    if (error || !data) {
      console.warn('[Supabase Storage] Upload falhou (bucket pode não existir ou permissão):', error?.message);
      return null;
    }

    const { data: pubData } = supabase.storage
      .from('product-images')
      .getPublicUrl(fileName);

    return pubData?.publicUrl || null;
  } catch (err) {
    console.warn('[Supabase Storage] Erro inesperado no upload:', err);
    return null;
  }
}

// ==============================================================================
// SINCRONIZAÇÃO GLOBAL DE ESTADO OPERACIONAL (app_sync_state)
// ==============================================================================
let appSyncTableSupported = true;

function isMissingAppSyncTableError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || err?.details || '');
  return code === '42P01' || code === 'PGRST205' || msg.includes('app_sync_state');
}

export async function fetchAllAppSyncStateFromSupabase(): Promise<Record<string, any> | null> {
  if (!supabase || !appSyncTableSupported) return null;
  try {
    const { data, error } = await supabase
      .from('app_sync_state')
      .select('key, value');

    if (error) {
      if (isMissingAppSyncTableError(error)) {
        appSyncTableSupported = false;
        return null;
      }
      console.warn('[Supabase] Erro ao carregar app_sync_state:', error.message);
      return null;
    }

    const result: Record<string, any> = {};
    (data || []).forEach((row: any) => {
      if (row?.key) {
        result[row.key] = row.value;
      }
    });
    return result;
  } catch (err) {
    console.warn('[Supabase] Exceção ao carregar app_sync_state:', err);
    return null;
  }
}

export async function saveAppSyncStateToSupabase(key: string, value: any): Promise<void> {
  if (!supabase || !appSyncTableSupported || !key) return;
  try {
    const { error } = await supabase
      .from('app_sync_state')
      .upsert({
        key,
        value,
        updated_at: new Date().toISOString()
      }, { onConflict: 'key' });

    if (error) {
      if (isMissingAppSyncTableError(error)) {
        appSyncTableSupported = false;
        return;
      }
      console.warn(`[Supabase] Erro ao salvar app_sync_state (${key}):`, error.message);
      throw error;
    }
  } catch (err) {
    console.warn(`[Supabase] Exceção ao salvar app_sync_state (${key}):`, err);
    throw err;
  }
}

// ==============================================================================
// REALTIME MULTI-DISPOSITIVO (Supabase Realtime postgres_changes)
// ==============================================================================
export interface RealtimeSyncCallbacks {
  onQuotesChanged?: () => void;
  onProductsChanged?: () => void;
  onSettingsChanged?: () => void;
  onCompaniesChanged?: () => void;
  onDirectPurchasesChanged?: () => void;
  onAppSyncChanged?: () => void;
}

export function subscribeToRealtimeSync(callbacks: RealtimeSyncCallbacks): () => void {
  if (!supabase) return () => {};

  const timers: Record<string, ReturnType<typeof setTimeout>> = {};
  const triggerDebounced = (key: string, fn?: () => void, delayMs: number = 600) => {
    if (!fn) return;
    if (timers[key]) clearTimeout(timers[key]);
    timers[key] = setTimeout(() => {
      try {
        fn();
      } catch { /* ignore */ }
    }, delayMs);
  };

  const channel = supabase
    .channel('smartquote-global-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'quotes' }, () => {
      triggerDebounced('quotes', callbacks.onQuotesChanged, 650);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'quote_items' }, () => {
      triggerDebounced('quotes', callbacks.onQuotesChanged, 800);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
      triggerDebounced('products', callbacks.onProductsChanged, 700);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'company_settings' }, () => {
      triggerDebounced('settings', callbacks.onSettingsChanged, 500);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'client_companies' }, () => {
      triggerDebounced('companies', callbacks.onCompaniesChanged, 700);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'client_contacts' }, () => {
      triggerDebounced('companies', callbacks.onCompaniesChanged, 700);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'procurement_items' }, () => {
      triggerDebounced('direct_purchases', callbacks.onDirectPurchasesChanged, 600);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'app_sync_state' }, () => {
      triggerDebounced('app_sync', callbacks.onAppSyncChanged, 500);
    })
    .subscribe();

  return () => {
    Object.values(timers).forEach(t => clearTimeout(t));
    try {
      supabase?.removeChannel(channel);
    } catch { /* ignore */ }
  };
}



