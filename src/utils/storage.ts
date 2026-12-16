import { ClientCompany, ClientContact, CompanySettings, IncomingEmail, Product, Quote, QuoteItem, QuoteKit } from '../types';
import { defaultCompanySettings, initialClientCompanies, initialEmails, initialProducts, initialSentQuotes } from './mockData';
import { normalizeSearchText, normalizeToOfficialCategory } from './aiEmailParser';
import { sanitizeToUuid, generateUuid } from './uuidUtils';
import { reportError } from '../services/errorReporter';
import {
  syncRegisteredMetadataToSupabase,
  syncClientCompaniesToSupabase,
  syncCompanySettingsToSupabase,
  syncBatchProductsToSupabase,
  syncIncomingEmailsToSupabase,
  syncQuoteToSupabase,
  syncDirectPurchasesToSupabase,
  deleteDirectPurchaseFromSupabase,
  syncPaymentMethodsToSupabase,
  deleteCategoryFromSupabase,
  deleteUnitFromSupabase,
  deletePaymentMethodFromSupabase,
  deleteQuoteFromSupabase,
  deleteIncomingEmailFromSupabase,
  uploadBase64ImageToSupabaseStorage
} from '../services/supabase';

const SETTINGS_KEY = 'infodesk_settings';
const PRODUCTS_KEY = 'infodesk_products';
const EMAILS_KEY = 'infodesk_emails';
const QUOTES_KEY = 'infodesk_quotes';
const CLIENT_COMPANIES_KEY = 'infodesk_client_companies';
const CURRENT_DRAFT_QUOTE_KEY = 'infodesk_current_draft_quote';
const ACTIVE_TAB_KEY = 'infodesk_active_tab';
const MANUAL_ANALYSES_KEY = 'infodesk_manual_analyses';
const DELETED_QUOTE_CODES_KEY = 'infodesk_deleted_quote_codes';

const CURRENT_CACHE_VERSION = '2026-11-19-catalog-restore-v1';
const CACHE_VERSION_KEY = 'infodesk_cache_version';

export const ensureFreshCacheVersion = (): void => {
  try {
    const saved = localStorage.getItem(CACHE_VERSION_KEY);
    if (saved !== CURRENT_CACHE_VERSION) {
      // Limpa dados legados, fichas técnicas antigas e cache global compartilhado de CEPs
      // NUNCA remove 'infodesk_products' ou 'infodesk_deleted_products', preservando o catálogo e as exclusões do usuário
      localStorage.removeItem('infodesk_location_ceps');
      localStorage.setItem(CACHE_VERSION_KEY, CURRENT_CACHE_VERSION);
      console.log('[Storage] Cache version atualizada: isolamento total de CEPs por cliente e integridade do catálogo preservada.');
    } else {
      // Higienização preventiva
      localStorage.removeItem('infodesk_location_ceps');
      const raw = localStorage.getItem(PRODUCTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.some(p => p.description)) {
          const sanitized = parsed.map(p => ({ ...p, description: '' }));
          localStorage.setItem(PRODUCTS_KEY, JSON.stringify(sanitized));
        }
      }
    }
  } catch { /* noop */ }
};

ensureFreshCacheVersion();

export const isBlockedOrTestQuote = (q: { code?: string; clientCompany?: string; id?: string } | null | undefined): boolean => {
  if (!q) return true;
  const code = (q.code || '').trim().toLowerCase();
  const comp = (q.clientCompany || '').trim().toLowerCase();
  
  if (code.includes('empresa teste') || comp.includes('empresa teste')) return true;
  if (code.includes('teste alpha') || code.includes('teste beta')) return true;
  if (code === 'interativa 240826' || code === 'cnc 280826') return true;
  if (q.id === 'quote-interativa-01' || q.id === 'quote-cnc-01') return true;
  return false;
};

const DELETED_QUOTE_IDS_KEY = 'infodesk_deleted_quote_ids';

export const getDeletedQuoteIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DELETED_QUOTE_IDS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        return new Set(arr.filter(Boolean));
      }
    }
  } catch { /* noop */ }
  return new Set<string>();
};

export const recordDeletedQuoteId = (id: string): void => {
  if (!id) return;
  try {
    const set = getDeletedQuoteIds();
    set.add(id);
    localStorage.setItem(DELETED_QUOTE_IDS_KEY, JSON.stringify(Array.from(set)));
    syncDeletedQuotesToCloud();
  } catch { /* noop */ }
};

function syncDeletedQuotesToCloud(): void {
  try {
    syncAppSyncKeyToCloud('deleted_quotes_v1', {
      ids: Array.from(getDeletedQuoteIds()),
      codes: Array.from(getDeletedQuoteCodes()),
      updatedAt: new Date().toISOString()
    });
  } catch { /* noop */ }
}

export const unblockQuoteCode = (quoteCode?: string, quoteId?: string): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    if (quoteCode) {
      const upper = quoteCode.trim().toUpperCase();
      const norm = upper.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const raw = localStorage.getItem(DELETED_QUOTE_CODES_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          const filtered = arr.filter((c: string) => {
            const itemUpper = String(c || '').trim().toUpperCase();
            return itemUpper !== upper && itemUpper !== norm && !itemUpper.includes(upper);
          });
          localStorage.setItem(DELETED_QUOTE_CODES_KEY, JSON.stringify(filtered));
        }
      }
    }
    if (quoteId) {
      const rawIds = localStorage.getItem(DELETED_QUOTE_IDS_KEY);
      if (rawIds) {
        const arr = JSON.parse(rawIds);
        if (Array.isArray(arr)) {
          const filtered = arr.filter((id: string) => id !== quoteId);
          localStorage.setItem(DELETED_QUOTE_IDS_KEY, JSON.stringify(filtered));
        }
      }
    }
    syncDeletedQuotesToCloud();
  } catch { /* noop */ }
};

export const getDeletedQuoteCodes = (): Set<string> => {
  const defaultSet = new Set<string>();
  defaultSet.add('EMPRESA TESTE ALPHA 190926');
  defaultSet.add('EMPRESA TESTE BETA 190926');
  defaultSet.add('INTERATIVA 240826');
  defaultSet.add('CNC 280826');

  try {
    const raw = localStorage.getItem(DELETED_QUOTE_CODES_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        arr.forEach((c: string) => {
          if (c) {
            const upper = String(c).trim().toUpperCase();
            // NUNCA permite que códigos reais legítimos como SC 006342 fiquem bloqueados
            if (upper.includes('006342') || upper.includes('6342') || upper === 'SC 006342') {
              return;
            }
            defaultSet.add(upper);
          }
        });
      }
    }
  } catch { /* noop */ }
  return defaultSet;
};

export const recordDeletedQuoteCode = (quoteCode?: string, quoteId?: string): void => {
  try {
    if (quoteCode) {
      const upper = quoteCode.trim().toUpperCase();
      // Não bloqueia propostas reais como SC 006342
      if (upper.includes('006342') || upper.includes('6342')) {
        return;
      }
      const set = getDeletedQuoteCodes();
      set.add(upper);
      // Salva também versão normalizada sem acentos
      const norm = upper.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      set.add(norm);
      localStorage.setItem(DELETED_QUOTE_CODES_KEY, JSON.stringify(Array.from(set)));
    }
    if (quoteId) {
      const idSet = getDeletedQuoteIds();
      idSet.add(quoteId);
      localStorage.setItem(DELETED_QUOTE_IDS_KEY, JSON.stringify(Array.from(idSet)));
    }
    syncDeletedQuotesToCloud();
  } catch { /* noop */ }
};

export const isQuoteDeleted = (q: { id?: string; code?: string; clientCompany?: string } | null | undefined): boolean => {
  if (!q) return true;
  // Blindagem expressa: SC 006342 NUNCA deve ser considerada deletada ou bloqueada
  const rawCode = (q.code || '').trim().toUpperCase();
  if (rawCode.includes('006342') || rawCode.includes('6342')) {
    return false;
  }

  if (isBlockedOrTestQuote(q)) return true;

  if (q.id && getDeletedQuoteIds().has(q.id)) {
    return true;
  }

  if (q.code) {
    const deletedCodes = getDeletedQuoteCodes();
    const cleanCode = q.code.trim().toUpperCase();
    if (deletedCodes.has(cleanCode)) return true;
    const normCode = cleanCode.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (deletedCodes.has(normCode)) return true;
  }

  return false;
};

/**
 * Limpeza preventiva inteligente para evitar QuotaExceededError no localStorage.
 * Remove chaves de backup redundantes e caches antigos sem perder dados do usuário.
 */
export const pruneLocalStorage = (): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('infodesk_backup_items_') || k.startsWith('infodesk_price_cache_'))) {
        keysToRemove.push(k);
      }
    }
    // Remove backups redundantes para liberar blocos de megabytes
    keysToRemove.forEach(k => {
      try { localStorage.removeItem(k); } catch { /* noop */ }
    });
    console.warn(`[Storage] Limpeza preventiva executada: ${keysToRemove.length} chaves obsoletas liberadas.`);
  } catch (e) {
    console.error('Falha ao executar pruneLocalStorage:', e);
  }
};

/**
 * Sanitiza rigorosamente um item de cotação para duplicação ou criação de novo item.
 * Garante que dados de aprovação seletiva, ordem de compra (OC) e compras da esteira
 * JAMAIS sejam herdados da cotação original.
 */
export const sanitizeQuoteItemForDuplication = (item: QuoteItem, newIndex?: number): QuoteItem => {
  const cleanId = `item-${Date.now()}-${newIndex ?? 0}-${Math.random().toString(36).substring(2, 6)}`;
  return {
    ...item,
    id: cleanId,
    itemNumber: newIndex !== undefined ? newIndex + 1 : (item.itemNumber || 1),
    // Restaura o fornecedor cotado original caso tenha sido comprado em outro
    supplier: item.quotedSupplier || item.supplier || undefined,
    quotedSupplier: undefined,
    // Limpeza mandatória de aprovação e esteira de compras
    approved: undefined,
    approvedQuantity: undefined,
    purchaseStatus: undefined,
    actualCostPrice: undefined,
    actualUnitCostPrice: undefined,
    actualPurchaseUrl: undefined,
    actualSupplier: undefined,
    actualShippingCost: undefined,
    shippingPending: undefined,
    paymentMethod: undefined,
    purchasedAt: undefined,
    purchaseNotes: undefined,
    actualTaxPercent: undefined,
    clientOrderNumber: undefined
  };
};

/**
 * Higieniza uma cotação para garantir consistência de regras de negócio:
 * 1. Cotações que NÃO estão 'approved' nunca devem conter clientOrderNumber, approvedAt ou approvedTotalAmount.
 * 2. Cotações com status 'draft' nunca devem conter status de envio (sentAt), follow-up ou itens com status de compra/aprovação herdados.
 */
export const sanitizeDraftQuote = (quote: Quote): Quote => {
  const isApproved = quote.status === 'approved';
  const isDraft = quote.status === 'draft';

  const cleanedItems = (quote.items || []).map((it, idx) => {
    if (isDraft) {
      return {
        ...it,
        itemNumber: it.itemNumber || idx + 1,
        approved: undefined,
        approvedQuantity: undefined,
        purchaseStatus: undefined,
        actualCostPrice: undefined,
        actualUnitCostPrice: undefined,
        actualPurchaseUrl: undefined,
        actualSupplier: undefined,
        actualShippingCost: undefined,
        shippingPending: undefined,
        paymentMethod: undefined,
        purchasedAt: undefined,
        purchaseNotes: undefined,
        actualTaxPercent: undefined,
        clientOrderNumber: undefined,
        supplier: it.quotedSupplier || it.supplier || undefined,
        quotedSupplier: undefined
      };
    } else if (!isApproved) {
      return {
        ...it,
        approved: undefined,
        approvedQuantity: undefined,
        purchaseStatus: undefined,
        clientOrderNumber: undefined
      };
    }
    return it;
  });

  return {
    ...quote,
    clientOrderNumber: isApproved ? quote.clientOrderNumber : undefined,
    approvedAt: isApproved ? quote.approvedAt : undefined,
    approvedTotalAmount: isApproved ? quote.approvedTotalAmount : undefined,
    sentAt: isDraft ? undefined : quote.sentAt,
    followUpAt: isDraft ? undefined : quote.followUpAt,
    lastFollowUpSentAt: isDraft ? undefined : quote.lastFollowUpSentAt,
    items: cleanedItems
  };
};

export const doesQuoteNeedDraftSanitization = (q: Quote): boolean => {
  if (q.status !== 'approved' && (q.clientOrderNumber || q.approvedAt || q.approvedTotalAmount !== undefined)) {
    return true;
  }
  if (q.status === 'draft') {
    if (q.sentAt || q.followUpAt || q.lastFollowUpSentAt) return true;
    const hasResidualPurchaseData = (q.items || []).some(it => 
      it.approved === true ||
      it.purchaseStatus !== undefined ||
      it.clientOrderNumber !== undefined ||
      it.actualCostPrice !== undefined ||
      it.purchasedAt !== undefined ||
      it.paymentMethod !== undefined
    );
    if (hasResidualPurchaseData) return true;
  }
  return false;
};

export const getCurrentDraftQuote = (): Quote | null => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const saved = localStorage.getItem(CURRENT_DRAFT_QUOTE_KEY) || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(CURRENT_DRAFT_QUOTE_KEY) : null);
    if (saved) {
      let parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        if (isBlockedOrTestQuote(parsed) || getDeletedQuoteCodes().has((parsed.code || '').trim().toUpperCase())) {
          localStorage.removeItem(CURRENT_DRAFT_QUOTE_KEY);
          if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(CURRENT_DRAFT_QUOTE_KEY);
          return null;
        }

        if (parsed.status === 'draft' && doesQuoteNeedDraftSanitization(parsed)) {
          parsed = sanitizeDraftQuote(parsed);
          try {
            localStorage.setItem(CURRENT_DRAFT_QUOTE_KEY, JSON.stringify(parsed));
          } catch { /* noop */ }
        }

        if (Array.isArray(parsed.items)) {
          parsed.items = parsed.items.map((it: QuoteItem) => {
            let updatedIt = it;
            if (updatedIt && (!updatedIt.imageUrl || !updatedIt.imageUrl.trim()) && (updatedIt.name || updatedIt.partNumber)) {
              const cachedImg = findProductImageInCache(updatedIt.name, updatedIt.partNumber, updatedIt.sku);
              if (cachedImg) {
                updatedIt = { ...updatedIt, imageUrl: cachedImg, showImage: updatedIt.showImage !== false };
              }
            }
            if (updatedIt && updatedIt.imageUrl && updatedIt.imageUrl.trim() && updatedIt.showImage === false) {
              updatedIt = { ...updatedIt, showImage: true };
            }
            return updatedIt;
          });
          if (!parsed.openingText || parsed.openingText.trim() === 'Em atenção...' || parsed.openingText.trim() === 'Em atenção' || parsed.openingText.trim().startsWith('Em atenção ao que foi solicitado')) {
            parsed.openingText = defaultCompanySettings.defaultOpeningText;
          }
        if (!parsed.paymentTerms || parsed.paymentTerms.trim() === '30 dias' || parsed.paymentTerms.trim() === '30 dias.') {
          parsed.paymentTerms = 'Faturado.';
        }
        if (!parsed.warrantyTerms || parsed.warrantyTerms.includes('12 (doze) meses') || parsed.warrantyTerms.includes('contra eventuais problemas')) {
          parsed.warrantyTerms = '06 (seis) meses balcão para defeitos de fabricação.';
        }
        if (parsed.globalMarkupPercent === undefined || parsed.globalMarkupPercent === 35 || parsed.globalMarkupPercent === 20 || parsed.globalMarkupPercent === 25) {
          parsed.globalMarkupPercent = 23.5;
        }
        if (!parsed.subject || parsed.subject.trim() === 'Orçamento diversos' || parsed.subject.trim() === 'Fornecimento de Materiais e Equipamentos' || parsed.subject.trim() === 'Fornecimento de produtos para informática') {
          parsed.subject = 'Fornecimento de Materiais';
        }
          return parsed;
        }
      }
    }
  } catch (e) {
    console.error('Erro ao recuperar rascunho de cotação:', e);
  }
  return null;
};

let draftSyncTimer: any = null;
export const syncDraftQuoteDebounced = (_quote: Quote): void => {
  if (draftSyncTimer) clearTimeout(draftSyncTimer);
  // DESATIVADO: Nunca sincronizar rascunhos temporários de digitação para o Supabase!
  // O Supabase armazena exclusivamente cotações que o usuário explicitamente salvou (handleSaveQuote, handleSaveAsNewQuote, handleSendQuote, handleDuplicateQuote).
  // O rascunho de tela fica restrito ao localStorage para recuperação instantânea contra F5/queda de conexão.
};

export const saveCurrentDraftQuote = (quote: Quote | null): void => {
  if (typeof localStorage === 'undefined') return;
  if (!quote || isBlockedOrTestQuote(quote) || getDeletedQuoteCodes().has((quote.code || '').trim().toUpperCase())) {
    try {
      localStorage.removeItem(CURRENT_DRAFT_QUOTE_KEY);
      sessionStorage.removeItem(CURRENT_DRAFT_QUOTE_KEY);
    } catch { /* noop */ }
    return;
  }

  // Sanitiza preventivamente rascunhos para nunca persistir resíduos de OC ou compras
  const quoteToSave = (quote.status === 'draft' && doesQuoteNeedDraftSanitization(quote))
    ? sanitizeDraftQuote(quote)
    : quote;

  // Garante que fotos recém-adicionadas nos itens do rascunho já sejam salvas no cache de imagens
  if (Array.isArray(quoteToSave.items)) {
    quoteToSave.items.forEach(item => {
      if (item && item.imageUrl && item.imageUrl.trim()) {
        saveProductImageToCache({ name: item.name, partNumber: item.partNumber }, item.imageUrl.trim(), false);
      }
    });
  }

  const serialized = JSON.stringify(quoteToSave);

  try {
    localStorage.setItem(CURRENT_DRAFT_QUOTE_KEY, serialized);
  } catch (err: any) {
    console.warn('Quota excedida ao salvar rascunho. Executando limpeza automática...', err);
    pruneLocalStorage();
    try {
      localStorage.setItem(CURRENT_DRAFT_QUOTE_KEY, serialized);
    } catch (retryErr) {
      // Fallback resiliente: salva versão preservando todos os dados comerciais e removendo apenas imagens base64 muito pesadas (>90KB)
      try {
        const lightweightQuote: Quote = {
          ...quote,
          items: (quote.items || []).map(item => {
            if (item.imageUrl && item.imageUrl.trim()) {
              saveProductImageToCache({ name: item.name, partNumber: item.partNumber }, item.imageUrl.trim(), false);
            }
            return {
              ...item,
              imageUrl: (item.imageUrl && item.imageUrl.startsWith('data:') && item.imageUrl.length > 350000) ? '' : item.imageUrl
            };
          })
        };
        localStorage.setItem(CURRENT_DRAFT_QUOTE_KEY, JSON.stringify(lightweightQuote));
      } catch (stripErr) {
        console.warn('Persistindo rascunho no sessionStorage como fallback de segurança.', stripErr);
        try {
          sessionStorage.setItem(CURRENT_DRAFT_QUOTE_KEY, serialized);
        } catch (sessionErr) {
          console.error('Falha final ao salvar rascunho no sessionStorage:', sessionErr);
        }
      }
    }
  }

  if (quote.items && quote.items.length > 0) {
    try {
      if (quote.code) saveQuoteItemsBackup(quote.code, quote.items);
      if (quote.id) saveQuoteItemsBackup(quote.id, quote.items);
    } catch {
      // Ignora erro de backup secundário
    }
  }
};

export const saveQuoteItemsBackup = (key: string, items: QuoteItem[]): void => {
  if (!key || !Array.isArray(items) || items.length === 0) return;
  if (typeof localStorage === 'undefined') return;
  try {
    const cleanKey = key.trim().replace(/\s+/g, '_').toUpperCase();
    const cleanItems = items.map(it => {
      if (it.imageUrl && it.imageUrl.trim()) {
        saveProductImageToCache({ name: it.name, partNumber: it.partNumber }, it.imageUrl.trim(), true);
      }
      return {
        ...it,
        imageUrl: (it.imageUrl && it.imageUrl.startsWith('data:') && it.imageUrl.length > 350000) ? '' : it.imageUrl
      };
    });
    localStorage.setItem(`infodesk_backup_items_${cleanKey}`, JSON.stringify(cleanItems));
  } catch (e) {
    console.warn('Quota excedida ao salvar backup de itens. Ignorando para não travar a aplicação.');
  }
};

export const getQuoteItemsBackup = (key: string): QuoteItem[] | null => {
  if (!key) return null;
  if (typeof localStorage === 'undefined') return null;
  try {
    const cleanKey = key.trim().replace(/\s+/g, '_').toUpperCase();
    const saved = localStorage.getItem(`infodesk_backup_items_${cleanKey}`);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((it: QuoteItem) => {
          if (it && (!it.imageUrl || !it.imageUrl.trim()) && (it.name || it.partNumber)) {
            const cachedImg = findProductImageInCache(it.name, it.partNumber);
            if (cachedImg) {
              return { ...it, imageUrl: cachedImg };
            }
          }
          return it;
        });
      }
    }
  } catch (e) {
    console.warn('Erro ao ler backup de itens:', e);
  }
  return null;
};

export const getSavedActiveTab = (defaultTab: string = 'builder'): string => {
  try {
    const saved = localStorage.getItem(ACTIVE_TAB_KEY);
    if (saved === 'inbox') return 'builder';
    return saved && ['builder', 'preview', 'catalog', 'history', 'websearch', 'analyses', 'clients', 'dashboard', 'purchases'].includes(saved) ? saved : defaultTab;
  } catch {
    return defaultTab;
  }
};

export const saveActiveTab = (tab: string): void => {
  try {
    localStorage.setItem(ACTIVE_TAB_KEY, tab);
  } catch (e) {
    console.warn('Erro ao salvar aba ativa no localStorage:', e);
  }
};

// ─── Análises Avulsas (emails de foto/texto colados — ficam separados do inbox) ───

export const getManualAnalyses = (): IncomingEmail[] => {
  try {
    const saved = localStorage.getItem(MANUAL_ANALYSES_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed.map(sanitizeEmailObject);
    }
  } catch (e) {
    console.warn('Erro ao carregar análises avulsas:', e);
  }
  return [];
};

export const saveManualAnalyses = (analyses: IncomingEmail[]): void => {
  if (!analyses || !Array.isArray(analyses)) return;
  try {
    // Máximo 100 análises; imagens base64 são mantidas pois são o conteúdo principal
    const trimmed = analyses.slice(0, 100);
    localStorage.setItem(MANUAL_ANALYSES_KEY, JSON.stringify(trimmed));
    syncAppSyncKeyToCloud('manual_analyses_v1', trimmed);
  } catch (quotaErr) {
    console.warn('Quota localStorage atingida ao salvar análises avulsas. Removendo imagens base64...', quotaErr);
    try {
      const noImages = analyses.slice(0, 100).map(e => ({
        ...e,
        bodyHtml: e.bodyHtml?.replace(/src=["']data:image\/[^;]+;base64,[^"']{100,}["']/gi, 'src="" alt="[imagem]"')
      }));
      localStorage.setItem(MANUAL_ANALYSES_KEY, JSON.stringify(noImages));
    } catch (e2) {
      console.error('Não foi possível salvar análises avulsas:', e2);
    }
  }
};

export const getSettings = (): CompanySettings => {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(SETTINGS_KEY) : null;
  if (saved) {
    try { 
      const parsed = { ...defaultCompanySettings, ...JSON.parse(saved) };
      if (!parsed.defaultOpeningText || parsed.defaultOpeningText.trim() === 'Em atenção...' || parsed.defaultOpeningText.trim() === 'Em atenção' || parsed.defaultOpeningText.trim().startsWith('Em atenção ao que foi solicitado')) {
        parsed.defaultOpeningText = defaultCompanySettings.defaultOpeningText;
      }
      if (!parsed.defaultPaymentTerms || parsed.defaultPaymentTerms.trim() === '30 dias' || parsed.defaultPaymentTerms.trim() === '30 dias.') {
        parsed.defaultPaymentTerms = 'Faturado.';
      }
      if (!parsed.defaultWarrantyTerms || parsed.defaultWarrantyTerms.includes('contra eventuais problemas de fabricação') || parsed.defaultWarrantyTerms.includes('12 (doze) meses')) {
        parsed.defaultWarrantyTerms = defaultCompanySettings.defaultWarrantyTerms;
      }
      if (parsed.defaultMarkupPercent === undefined || parsed.defaultMarkupPercent === 35 || parsed.defaultMarkupPercent === 20 || parsed.defaultMarkupPercent === 25) {
        parsed.defaultMarkupPercent = 23.5;
      }
      if (!parsed.email || parsed.email.includes('infodesk.com.br')) {
        parsed.email = 'lucas@infodesk.net.br';
      }
      if (!parsed.googleAccountEmail || parsed.googleAccountEmail.includes('infodesk.com.br')) {
        parsed.googleAccountEmail = 'lucas@infodesk.net.br';
      }
      if (!parsed.dailyDollarRate || isNaN(Number(parsed.dailyDollarRate)) || Number(parsed.dailyDollarRate) <= 0) {
        parsed.dailyDollarRate = defaultCompanySettings.dailyDollarRate || 5.60;
      }
      return parsed;
    } catch (e) { console.error(e); }
  }
  return defaultCompanySettings;
};

export const saveSettings = (settings: CompanySettings, syncToCloud: boolean = false): void => {
  const cleanEmail = (settings.email || 'lucas@infodesk.net.br').toLowerCase().trim().replace('@infodesk.com.br', '@infodesk.net.br');
  const cleanGoogleEmail = (settings.googleAccountEmail || cleanEmail || 'lucas@infodesk.net.br').toLowerCase().trim().replace('@infodesk.com.br', '@infodesk.net.br');
  const normalized: CompanySettings = {
    ...settings,
    defaultPaymentTerms: (!settings.defaultPaymentTerms || settings.defaultPaymentTerms.trim() === '30 dias' || settings.defaultPaymentTerms.trim() === '30 dias.') ? 'Faturado.' : settings.defaultPaymentTerms,
    defaultWarrantyTerms: (!settings.defaultWarrantyTerms || settings.defaultWarrantyTerms.includes('12 (doze) meses') || settings.defaultWarrantyTerms.includes('contra eventuais problemas')) ? '06 (seis) meses balcão para defeitos de fabricação.' : settings.defaultWarrantyTerms,
    defaultMarkupPercent: (settings.defaultMarkupPercent === undefined || settings.defaultMarkupPercent === 35 || settings.defaultMarkupPercent === 20 || settings.defaultMarkupPercent === 25) ? 23.5 : settings.defaultMarkupPercent,
    email: cleanEmail,
    googleAccountEmail: cleanGoogleEmail,
    dailyDollarRate: Number(settings.dailyDollarRate) > 0 ? Number(settings.dailyDollarRate) : 5.60
  };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
  } catch (err) {
    console.warn('[Storage] Quota excedida ao salvar configurações. Pruning...', err);
    pruneLocalStorage();
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
    } catch (e2) {
      console.error('[Storage] Falha ao salvar configurações no localStorage:', e2);
    }
  }

  // Apenas sincroniza com a nuvem quando explicitamente solicitado (ex: ao salvar no formulário)
  // Isso evita que renderizações iniciais locais sobrescrevam os dados reais do Supabase
  if (syncToCloud) {
    syncCompanySettingsToSupabase(normalized).catch(err => {
      console.warn('[Storage] Erro ao sincronizar configurações no Supabase:', err);
    });
  }
};

const MOCK_SKUS_SET = new Set([
  'tra-plu-01',
  'del-mon-27',
  'log-mxk-01',
  'apc-nob-1500',
  'kng-ssd-1tb',
  'fur-cab-cat6',
  'cis-sw-24p'
]);

/**
 * Deduplica rigorosamente uma lista de produtos unificando por:
 * 1. ID único (se presente)
 * 2. Part Number oficial (mínimo 3 caracteres)
 * 3. SKU oficial
 * 4. Nome normalizado do produto (sempre mantendo e enriquecendo o registro mais completo)
 */
export const deduplicateProductsList = (products: Product[]): Product[] => {
  if (!products || !Array.isArray(products) || products.length === 0) return [];

  const seenIds = new Set<string>();
  const seenSkus = new Set<string>();
  const seenPartNumbers = new Set<string>();
  const seenNames = new Set<string>();
  const result: Product[] = [];

  for (const p of products) {
    if (!p || !p.name) continue;

    const idKey = (p.id || '').trim();
    const rawSku = (p.sku || '').trim().toLowerCase();
    const rawPn = (p.partNumber || '').trim().toLowerCase();
    const cleanSkuAlphaNum = rawSku.replace(/[^a-z0-9]/gi, '');
    const cleanPnAlphaNum = rawPn.replace(/[^a-z0-9]/gi, '');
    const normName = normalizeSearchText(p.name);

    // Ignora mock SKUs antigos
    if (rawSku && MOCK_SKUS_SET.has(rawSku)) continue;

    const isIdDuplicate = Boolean(idKey && seenIds.has(idKey));
    const isPnDuplicate = Boolean(rawPn && rawPn.length >= 3 && seenPartNumbers.has(rawPn));
    const isSkuDuplicate = Boolean(rawSku && !rawSku.startsWith('inf-auto-') && !rawSku.startsWith('sku-') && seenSkus.has(rawSku));
    const isNameDuplicate = Boolean(normName && normName.length >= 3 && seenNames.has(normName));

    // Busca se já existe um produto equivalente: funde para preservar o mais completo
    const existingIdx = result.findIndex(ex => {
      const exId = (ex.id || '').trim();
      const exPn = (ex.partNumber || '').trim().toLowerCase();
      const exSku = (ex.sku || '').trim().toLowerCase();
      const exName = normalizeSearchText(ex.name);
      const exCleanSku = exSku.replace(/[^a-z0-9]/gi, '');
      const exCleanPn = exPn.replace(/[^a-z0-9]/gi, '');

      const matchId = Boolean(idKey && exId && exId === idKey);
      const matchPn = Boolean(rawPn && rawPn.length >= 3 && exPn && exPn === rawPn);
      const matchCleanPn = Boolean(cleanPnAlphaNum && cleanPnAlphaNum.length >= 3 && exCleanPn && exCleanPn === cleanPnAlphaNum);
      const matchSku = Boolean(rawSku && !rawSku.startsWith('inf-auto-') && !rawSku.startsWith('sku-') && exSku && exSku === rawSku);
      const matchCleanSku = Boolean(cleanSkuAlphaNum && cleanSkuAlphaNum.length >= 3 && !cleanSkuAlphaNum.startsWith('infauto') && exCleanSku && exCleanSku === cleanSkuAlphaNum);
      const matchName = Boolean(normName && normName.length >= 3 && exName && exName === normName);

      return matchId || matchPn || matchCleanPn || matchSku || matchCleanSku || matchName;
    });

    if (existingIdx >= 0) {
      const existing = result[existingIdx];
      const pTime = p.lastUpdated ? new Date(p.lastUpdated).getTime() : 0;
      const exTime = existing.lastUpdated ? new Date(existing.lastUpdated).getTime() : 0;
      // Quando os timestamps são iguais ou ausentes, 'existing' (que veio primeiro na lista, ex: recém-salvo no topo) vence!
      const isPNewer = pTime > exTime;
      const winner = isPNewer ? p : existing;
      const loser = isPNewer ? existing : p;

      const chosenCategory = winner.category
        ? normalizeToOfficialCategory(winner.category)
        : normalizeToOfficialCategory(loser.category || 'Diversos & Sazonais');

      const chosenLastUpdated = winner.lastUpdated || loser.lastUpdated || new Date().toISOString();
      const chosenCreatedAt = existing.createdAt || p.createdAt || existing.lastUpdated || p.lastUpdated || new Date().toISOString();

      const chosenImageUrl = (winner.imageUrl && winner.imageUrl.trim())
        ? winner.imageUrl.trim()
        : (loser.imageUrl && loser.imageUrl.trim())
        ? loser.imageUrl.trim()
        : (findProductImageInCache(winner.name, winner.partNumber, winner.sku) || '');

      result[existingIdx] = {
        ...loser,
        ...winner,
        id: existing.id || p.id,
        name: (winner.name && winner.name.trim() ? winner.name : (loser.name || '')).trim(),
        description: '',
        partNumber: (winner.partNumber !== undefined && winner.partNumber !== null && winner.partNumber.trim() !== '')
          ? winner.partNumber.trim()
          : (loser.partNumber || ''),
        sku: (winner.sku !== undefined && winner.sku !== null && winner.sku.trim() !== '')
          ? winner.sku.trim()
          : (loser.sku || ''),
        ncm: (winner.ncm !== undefined && winner.ncm !== null && winner.ncm.trim() !== '')
          ? winner.ncm.trim()
          : (loser.ncm || ''),
        imageUrl: chosenImageUrl,
        sourceUrl: (winner.sourceUrl !== undefined && winner.sourceUrl !== null && winner.sourceUrl.trim() !== '')
          ? winner.sourceUrl.trim()
          : (loser.sourceUrl || ''),
        supplier: (winner.supplier !== undefined && winner.supplier !== null && winner.supplier.trim() !== '')
          ? winner.supplier.trim()
          : (loser.supplier || ''),
        category: chosenCategory,
        costPrice: Number(winner.costPrice) > 0 ? Number(winner.costPrice) : (Number(loser.costPrice) || 0),
        dollarPrice: (winner.dollarPrice !== undefined && Number(winner.dollarPrice) > 0)
          ? Number(winner.dollarPrice)
          : ((loser.dollarPrice !== undefined && Number(loser.dollarPrice) > 0) ? Number(loser.dollarPrice) : undefined),
        dollarSurchargePercent: (winner.dollarSurchargePercent !== undefined && Number(winner.dollarSurchargePercent) > 0)
          ? Number(winner.dollarSurchargePercent)
          : ((loser.dollarSurchargePercent !== undefined && Number(loser.dollarSurchargePercent) > 0) ? Number(loser.dollarSurchargePercent) : undefined),
        unit: winner.unit || loser.unit || 'Un.',
        stock: winner.stock !== undefined ? Number(winner.stock) : (loser.stock ?? 10),
        createdAt: chosenCreatedAt,
        lastUpdated: chosenLastUpdated
      };

      if (result[existingIdx].imageUrl) {
        saveProductImageToCache(
          { name: result[existingIdx].name, partNumber: result[existingIdx].partNumber, sku: result[existingIdx].sku },
          result[existingIdx].imageUrl!,
          true
        );
      }
      continue;
    }

    if (idKey) seenIds.add(idKey);
    if (rawPn && rawPn.length >= 3) seenPartNumbers.add(rawPn);
    if (rawSku) seenSkus.add(rawSku);
    if (normName && normName.length >= 3) seenNames.add(normName);

    const resolvedInitialImg = (p.imageUrl && p.imageUrl.trim())
      ? p.imageUrl.trim()
      : (findProductImageInCache(p.name, p.partNumber, p.sku) || '');

    if (resolvedInitialImg) {
      saveProductImageToCache({ name: p.name, partNumber: p.partNumber, sku: p.sku }, resolvedInitialImg, true);
    }

    result.push({
      ...p,
      description: '',
      imageUrl: resolvedInitialImg,
      createdAt: p.createdAt || p.lastUpdated || new Date().toISOString(),
      category: normalizeToOfficialCategory(p.category)
    });
  }

  return result;
};

/**
 * Realiza a mesclagem bidirecional inteligente entre produtos remotos (Supabase)
 * e o cache local (localStorage), garantindo que modificações feitas localmente
 * (como troca de categoria, maiúsculas/minúsculas, fotos, preços ou dados) NUNCA sejam sobrescritas por um dado remoto mais antigo.
 */
export const mergeRemoteProductsWithLocal = (remote: Product[], local: Product[]): Product[] => {
  if (!remote || !Array.isArray(remote) || remote.length === 0) return local || [];
  if (!local || !Array.isArray(local) || local.length === 0) return deduplicateProductsList(remote).filter(p => !isProductDeleted(p));

  const localMap = new Map<string, Product>();
  const localPnMap = new Map<string, Product>();
  const localSkuMap = new Map<string, Product>();
  const localNameMap = new Map<string, Product>();

  for (const lp of local) {
    if (!lp) continue;
    if (lp.id) localMap.set(lp.id, lp);
    const pn = (lp.partNumber || '').trim().toLowerCase();
    if (pn && pn.length >= 3) localPnMap.set(pn, lp);
    const sku = (lp.sku || '').trim().toLowerCase();
    if (sku && !sku.startsWith('inf-auto-')) localSkuMap.set(sku, lp);
    const name = normalizeSearchText(lp.name);
    if (name && name.length >= 3) localNameMap.set(name, lp);
  }

  const mergedRemotes = remote.map(rp => {
    if (!rp) return rp;
    const rpPn = (rp.partNumber || '').trim().toLowerCase();
    const rpSku = (rp.sku || '').trim().toLowerCase();
    const rpName = normalizeSearchText(rp.name);

    const localMatch = localMap.get(rp.id) ||
      (rpPn && rpPn.length >= 3 ? localPnMap.get(rpPn) : undefined) ||
      (rpSku && !rpSku.startsWith('inf-auto-') ? localSkuMap.get(rpSku) : undefined) ||
      (rpName && rpName.length >= 3 ? localNameMap.get(rpName) : undefined);

    if (!localMatch) {
      const fallbackImg = (rp.imageUrl && rp.imageUrl.trim())
        ? rp.imageUrl.trim()
        : (findProductImageInCache(rp.name, rp.partNumber, rp.sku) || '');
      if (fallbackImg) {
        saveProductImageToCache({ name: rp.name, partNumber: rp.partNumber, sku: rp.sku }, fallbackImg, true);
        return { ...rp, imageUrl: fallbackImg };
      }
      return rp;
    }

    const localTime = localMatch.lastUpdated ? new Date(localMatch.lastUpdated).getTime() : 0;
    const remoteTime = rp.lastUpdated ? new Date(rp.lastUpdated).getTime() : 0;
    const isLocalNewer = (localTime + 5000) >= remoteTime;

    // PRESERVAÇÃO ABSOLUTA DE FOTOS E DADOS MAIS RECENTES:
    const effectiveImageUrl = isLocalNewer
      ? ((localMatch.imageUrl && localMatch.imageUrl.trim())
          ? localMatch.imageUrl.trim()
          : (rp.imageUrl && rp.imageUrl.trim())
          ? rp.imageUrl.trim()
          : (findProductImageInCache(localMatch.name, localMatch.partNumber, localMatch.sku) || ''))
      : ((rp.imageUrl && rp.imageUrl.trim())
          ? rp.imageUrl.trim()
          : (localMatch.imageUrl && localMatch.imageUrl.trim())
          ? localMatch.imageUrl.trim()
          : (findProductImageInCache(rp.name, rp.partNumber, rp.sku) || ''));

    if (effectiveImageUrl) {
      saveProductImageToCache({ name: localMatch.name || rp.name, partNumber: localMatch.partNumber || rp.partNumber, sku: localMatch.sku || rp.sku }, effectiveImageUrl, true);
    }

    // Se o produto local for mais recente (ou tiver sido modificado recentemente), preserva a versão local!
    if (isLocalNewer) {
      return {
        ...rp,
        ...localMatch,
        name: localMatch.name || rp.name,
        description: '',
        imageUrl: effectiveImageUrl,
        category: localMatch.category ? normalizeToOfficialCategory(localMatch.category) : normalizeToOfficialCategory(rp.category),
        lastUpdated: localMatch.lastUpdated || rp.lastUpdated
      };
    }

    const fallbackDollar = findProductDollarMetaInCache({
      id: rp.id || localMatch.id,
      sku: rp.sku || localMatch.sku,
      partNumber: rp.partNumber || localMatch.partNumber,
      name: rp.name || localMatch.name
    });

    return {
      ...localMatch,
      ...rp,
      description: '',
      imageUrl: effectiveImageUrl,
      sourceUrl: (rp.sourceUrl && rp.sourceUrl.trim()) ? rp.sourceUrl.trim() : (localMatch.sourceUrl || ''),
      supplier: (rp.supplier && rp.supplier.trim()) ? rp.supplier.trim() : (localMatch.supplier || ''),
      costPrice: Number(rp.costPrice) > 0 ? Number(rp.costPrice) : (Number(localMatch.costPrice) || 0),
      dollarPrice: (rp.dollarPrice !== undefined && Number(rp.dollarPrice) > 0)
        ? Number(rp.dollarPrice)
        : ((localMatch.dollarPrice !== undefined && Number(localMatch.dollarPrice) > 0)
            ? Number(localMatch.dollarPrice)
            : fallbackDollar?.dollarPrice),
      dollarSurchargePercent: (rp.dollarSurchargePercent !== undefined && Number(rp.dollarSurchargePercent) > 0)
        ? Number(rp.dollarSurchargePercent)
        : ((localMatch.dollarSurchargePercent !== undefined && Number(localMatch.dollarSurchargePercent) > 0)
            ? Number(localMatch.dollarSurchargePercent)
            : fallbackDollar?.dollarSurchargePercent),
      category: rp.category ? normalizeToOfficialCategory(rp.category) : (localMatch.category ? normalizeToOfficialCategory(localMatch.category) : 'Diversos & Sazonais')
    };
  });

  // Também inclui produtos que existem apenas localmente
  const remoteIds = new Set(remote.map(r => r.id).filter(Boolean));
  const remotePns = new Set(remote.map(r => (r.partNumber || '').trim().toLowerCase()).filter(p => p.length >= 3));
  const remoteSkus = new Set(remote.map(r => (r.sku || '').trim().toLowerCase()).filter(s => !s.startsWith('inf-auto-')));
  const remoteNames = new Set(remote.map(r => normalizeSearchText(r.name)).filter(n => n.length >= 3));

  const localOnly = local.filter(lp => {
    if (!lp || isProductDeleted(lp)) return false;
    const lpPn = (lp.partNumber || '').trim().toLowerCase();
    const lpSku = (lp.sku || '').trim().toLowerCase();
    const lpName = normalizeSearchText(lp.name);

    const hasId = lp.id && remoteIds.has(lp.id);
    const hasPn = lpPn && lpPn.length >= 3 && remotePns.has(lpPn);
    const hasSku = lpSku && !lpSku.startsWith('inf-auto-') && remoteSkus.has(lpSku);
    const hasName = lpName && lpName.length >= 3 && remoteNames.has(lpName);

    return !hasId && !hasPn && !hasSku && !hasName;
  });

  return deduplicateProductsList([...mergedRemotes, ...localOnly]).filter(p => !isProductDeleted(p));
};

// ==========================================
// CONTROLE DE PRODUTOS DELETADOS (TOMBSTONES)
// ==========================================
const DELETED_PRODUCTS_KEY = 'infodesk_deleted_products';

export const getDeletedProductIdentifiers = (): Set<string> => {
  const result = new Set<string>();
  // Garantia preventiva de itens já excluídos pelo usuário que não devem ser ressuscitados
  result.add('076463');
  result.add('076463 – ctm');
  result.add('076463 - ctm');
  result.add('076463-ctm');

  try {
    const raw = localStorage.getItem(DELETED_PRODUCTS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        arr.forEach((s: string) => result.add(String(s).toLowerCase().trim()));
      }
    }
  } catch { /* noop */ }
  return result;
};

export const recordDeletedProduct = (product: Product | { id?: string; name?: string; sku?: string; partNumber?: string }): void => {
  if (!product) return;
  try {
    const set = getDeletedProductIdentifiers();
    if (product.id) set.add(product.id.toLowerCase().trim());
    if (product.sku) set.add(product.sku.toLowerCase().trim());
    if (product.partNumber) set.add(product.partNumber.toLowerCase().trim());
    if (product.name) {
      set.add(product.name.toLowerCase().trim());
      set.add(normalizeSearchText(product.name));
    }
    localStorage.setItem(DELETED_PRODUCTS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const unrecordDeletedProduct = (product: Product | { id?: string; name?: string; sku?: string; partNumber?: string }): void => {
  if (!product) return;
  try {
    const set = getDeletedProductIdentifiers();
    if (product.id) set.delete(product.id.toLowerCase().trim());
    if (product.sku) set.delete(product.sku.toLowerCase().trim());
    if (product.partNumber) set.delete(product.partNumber.toLowerCase().trim());
    if (product.name) {
      set.delete(product.name.toLowerCase().trim());
      set.delete(normalizeSearchText(product.name));
    }
    localStorage.setItem(DELETED_PRODUCTS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const isProductDeleted = (product: Product | { id?: string; name?: string; sku?: string; partNumber?: string }): boolean => {
  if (!product) return false;
  const set = getDeletedProductIdentifiers();
  if (set.size === 0) return false;

  if (product.id && set.has(product.id.toLowerCase().trim())) return true;
  if (product.sku && set.has(product.sku.toLowerCase().trim())) return true;
  if (product.partNumber && set.has(product.partNumber.toLowerCase().trim())) return true;
  if (product.name) {
    if (set.has(product.name.toLowerCase().trim())) return true;
    if (set.has(normalizeSearchText(product.name))) return true;
  }
  return false;
};

export const clearDeletedProducts = (): void => {
  try {
    localStorage.removeItem(DELETED_PRODUCTS_KEY);
  } catch { /* noop */ }
};

export const getProducts = (): Product[] => {
  const saved = localStorage.getItem(PRODUCTS_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return deduplicateProductsList(parsed)
          .filter(p => !isProductDeleted(p))
          .map(p => {
            let cleanP: Product = { ...p, description: '' };
            if (!cleanP.imageUrl || !cleanP.imageUrl.trim()) {
              const cached = findProductImageInCache(cleanP.name, cleanP.partNumber, cleanP.sku);
              if (cached) {
                cleanP = { ...cleanP, imageUrl: cached };
              }
            }
            if (!(cleanP.dollarPrice && cleanP.dollarPrice > 0)) {
              const cachedDollar = findProductDollarMetaInCache(cleanP);
              if (cachedDollar?.dollarPrice && cachedDollar.dollarPrice > 0) {
                cleanP = {
                  ...cleanP,
                  dollarPrice: cachedDollar.dollarPrice,
                  dollarSurchargePercent: cleanP.dollarSurchargePercent ?? cachedDollar.dollarSurchargePercent
                };
              }
            }
            return cleanP;
          });
      }
    } catch (e) { console.error(e); }
  }
  return [];
};

export const saveProducts = (products: Product[]): void => {
  if (!products || !Array.isArray(products)) return;

  const deduped = deduplicateProductsList(products)
    .filter(p => !isProductDeleted(p))
    .map(p => ({ ...p, description: '' }));

  // Proteção preventiva de fotos e metadados de dólar: indexa nos caches persistentes
  deduped.forEach(p => {
    if (p.imageUrl && p.imageUrl.trim()) {
      saveProductImageToCache({ name: p.name, partNumber: p.partNumber, sku: p.sku }, p.imageUrl.trim());
    }
    if (p.dollarPrice !== undefined && Number(p.dollarPrice) > 0) {
      saveProductDollarMetaToCache(p, Number(p.dollarPrice), p.dollarSurchargePercent);
    }
  });

  try {
    localStorage.setItem(PRODUCTS_KEY, JSON.stringify(deduped));
  } catch (quotaErr) {
    console.warn('[Storage] Quota excedida ao salvar produtos. Executando limpeza preventiva...', quotaErr);
    pruneLocalStorage();

    try {
      localStorage.setItem(PRODUCTS_KEY, JSON.stringify(deduped));
    } catch (retryErr) {
      console.warn('[Storage] Quota ainda excedida. Aplicando higienização de fotos base64 do catálogo...', retryErr);

      // Nível 3: As fotos continuam preservadas 100% no cache persistente infodesk_product_images_cache_v1
      // e são recuperadas automaticamente por findProductImageInCache
      const lightweight = deduped.map(p => {
        if (p.imageUrl && p.imageUrl.startsWith('data:image/') && p.imageUrl.length > 35000) {
          saveProductImageToCache({ name: p.name, partNumber: p.partNumber, sku: p.sku }, p.imageUrl);
          return { ...p, imageUrl: '' };
        }
        return p;
      });

      try {
        localStorage.setItem(PRODUCTS_KEY, JSON.stringify(lightweight));
      } catch (err3) {
        console.warn('[Storage] Removendo todas as strings base64 residuais do cache local de produtos para preservar 100% dos itens cadastrados...', err3);
        const allProductsCompact = lightweight.map(p => ({
          ...p,
          imageUrl: (p.imageUrl && p.imageUrl.startsWith('data:')) ? '' : p.imageUrl
        }));
        try {
          localStorage.setItem(PRODUCTS_KEY, JSON.stringify(allProductsCompact));
        } catch (errFinal) {
          console.error('[Storage] Falha ao persistir produtos no localStorage. Dados preservados em memória/Supabase:', errFinal);
        }
      }
    }
  }

  // Notifica imediatamente toda a aplicação sobre a atualização dos produtos no catálogo
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('infodesk_products_changed'));
    } catch { /* noop */ }
  }
};

// ==========================================
// MEMÓRIA DE EXPORTAÇÃO DO CATÁLOGO (XLS)
// ==========================================
const LAST_CATALOG_EXPORT_AT_KEY = 'infodesk_last_catalog_export_at';

export const getLastCatalogExportDate = (): string | null => {
  try {
    return localStorage.getItem(LAST_CATALOG_EXPORT_AT_KEY);
  } catch {
    return null;
  }
};

export const saveLastCatalogExportDate = (dateStr?: string): void => {
  try {
    const val = dateStr || new Date().toISOString();
    localStorage.setItem(LAST_CATALOG_EXPORT_AT_KEY, val);
  } catch (e) {
    console.warn('Erro ao salvar data da última exportação do catálogo:', e);
  }
};

export const sanitizeEmailObject = (e: any): IncomingEmail => {
  return {
    id: String(e?.id || `mail-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`),
    senderName: String(e?.senderName || 'Cliente / Solicitante'),
    senderEmail: String(e?.senderEmail || 'cliente@empresa.com.br').toLowerCase().trim(),
    senderCompany: String(e?.senderCompany || 'Empresa / Solicitante'),
    subject: String(e?.subject || '(Sem Assunto)'),
    date: String(e?.date || 'Recente'),
    snippet: String(e?.snippet || ''),
    body: String(e?.body || ''),
    bodyHtml: typeof e?.bodyHtml === 'string' ? e.bodyHtml : undefined,
    senderPhone: e?.senderPhone ? String(e.senderPhone) : '',
    deliveryLocation: e?.deliveryLocation ? String(e.deliveryLocation) : 'Brasília - DF',
    unread: Boolean(e?.unread),
    status: ['new', 'parsed', 'quoted', 'ignored'].includes(e?.status) ? e.status : 'new',
    suggestedItems: Array.isArray(e?.suggestedItems)
      ? e.suggestedItems.filter(Boolean).map((it: any) => {
          const rawName = String(it?.name || 'Item Solicitado').trim();
          const rawDesc = String(it?.description || '').trim();
          let unifiedName = rawName;
          if (rawDesc && rawDesc !== rawName && !rawName.toLowerCase().includes(rawDesc.toLowerCase())) {
            unifiedName = `${rawName} — ${rawDesc}`;
          }
          return {
            name: unifiedName,
            description: '',
            rawSearchQuery: String(it?.rawSearchQuery || unifiedName),
            partNumber: it?.partNumber ? String(it.partNumber) : undefined,
            itemCode: it?.itemCode ? String(it.itemCode) : undefined,
            ncm: it?.ncm ? String(it.ncm) : undefined,
            imageUrl: it?.imageUrl ? String(it.imageUrl) : undefined,
            quantity: Number(it?.quantity) > 0 ? Number(it.quantity) : 1,
            unit: String(it?.unit || 'Un.'),
            estimatedCost: it?.estimatedCost !== undefined ? Number(it.estimatedCost) : undefined,
            sourceUrl: it?.sourceUrl ? String(it.sourceUrl) : undefined
          };
        })
      : []
  };
};

function stripHeavyDataUrls(html?: string): string | undefined {
  if (!html) return undefined;
  // Substitui dados pesados de imagens em base64 (> 100 caracteres) por marcador leve
  return html.replace(/src=["']data:image\/[^;]+;base64,[^"']{100,}["']/gi, 'src="" alt="[imagem]"');
}

export const getEmails = (): IncomingEmail[] => {
  try {
    const saved = localStorage.getItem(EMAILS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map(sanitizeEmailObject);
      }
    }
  } catch (e) {
    console.warn('Erro ao carregar infodesk_emails do localStorage:', e);
  }
  return initialEmails.map(sanitizeEmailObject);
};

export const saveEmails = (emails: IncomingEmail[], syncToCloud: boolean = true): void => {
  if (!emails || !Array.isArray(emails)) return;

  try {
    // 1. Prepara lista leve (máximo 15 e-mails recentes, sem bodyHtml pesado e texto de corpo limitado a 5000 chars)
    const lightweight = emails.slice(0, 15).map(e => {
      const sanitized = sanitizeEmailObject(e);
      return {
        ...sanitized,
        senderEmail: (sanitized.senderEmail || '').toLowerCase().trim(),
        bodyHtml: undefined,
        body: (sanitized.body || '').slice(0, 5000)
      };
    });

    try {
      localStorage.setItem(EMAILS_KEY, JSON.stringify(lightweight));
    } catch (quotaErr) {
      console.warn('Limite de quota do localStorage atingido ao salvar e-mails. Aplicando compressão compacta...', quotaErr);
      const compact = lightweight.slice(0, 5).map(e => ({
        ...e,
        body: (e.body || '').slice(0, 1000)
      }));
      try {
        localStorage.setItem(EMAILS_KEY, JSON.stringify(compact));
      } catch (quotaErr2) {
        console.warn('Quota esgotada, descartando e-mails do localStorage para priorizar cotações:', quotaErr2);
        try { localStorage.removeItem(EMAILS_KEY); } catch {}
      }
    }
  } catch (err) {
    console.error('Erro ao processar saveEmails:', err);
  }

  // Cloud-First: Sincroniza com o Supabase apenas quando solicitado (evita re-upload no F5)
  if (syncToCloud) {
    syncIncomingEmailsToSupabase(emails).catch(err => {
      console.warn('[Storage] Erro ao sincronizar e-mails no Supabase:', err);
    });
  }
};

export const getQuotes = (): Quote[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    unblockQuoteCode('SC 006342');
    unblockQuoteCode('006342');
    const saved = localStorage.getItem(QUOTES_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        let hasFixedAny = false;
        const cleaned = parsed
          .filter(q => !isQuoteDeleted(q))
          .map(q => {
            let nextQ = q;
            if (doesQuoteNeedDraftSanitization(nextQ)) {
              hasFixedAny = true;
              nextQ = sanitizeDraftQuote(nextQ);
            }
            if (Array.isArray(nextQ.items)) {
              nextQ = {
                ...nextQ,
                items: nextQ.items.map((it: QuoteItem) => {
                  let updatedIt = it;
                  if (updatedIt && (!updatedIt.imageUrl || !updatedIt.imageUrl.trim()) && (updatedIt.name || updatedIt.partNumber)) {
                    const cachedImg = findProductImageInCache(updatedIt.name, updatedIt.partNumber, updatedIt.sku);
                    if (cachedImg) {
                      hasFixedAny = true;
                      updatedIt = { ...updatedIt, imageUrl: cachedImg, showImage: updatedIt.showImage !== false };
                    }
                  }
                  if (updatedIt && updatedIt.imageUrl && updatedIt.imageUrl.trim() && updatedIt.showImage === false) {
                    hasFixedAny = true;
                    updatedIt = { ...updatedIt, showImage: true };
                  }
                  if (updatedIt && !(updatedIt.dollarPrice && updatedIt.dollarPrice > 0)) {
                    const cachedDollar = findProductDollarMetaInCache({
                      id: updatedIt.productId,
                      partNumber: updatedIt.partNumber,
                      name: updatedIt.name
                    });
                    if (cachedDollar?.dollarPrice && cachedDollar.dollarPrice > 0) {
                      updatedIt = {
                        ...updatedIt,
                        dollarPrice: cachedDollar.dollarPrice,
                        dollarSurchargePercent: updatedIt.dollarSurchargePercent ?? cachedDollar.dollarSurchargePercent
                      };
                    }
                  }
                  return updatedIt;
                })
              };
            }
            return nextQ;
          });
        if (hasFixedAny) {
          saveQuotes(cleaned);
        }
        return cleaned;
      }
    }
  } catch (e) {
    console.error(e);
  }
  return [];
};

function safeEmailString(val: any): string | undefined {
  if (!val) return undefined;
  if (Array.isArray(val)) {
    const s = val.map(x => String(x || '').trim().toLowerCase()).filter(Boolean).join(', ');
    return s || undefined;
  }
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    return s || undefined;
  }
  return undefined;
}

export const saveQuotes = (quotes: Quote[]): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    const normalized = quotes
      .filter(q => !isQuoteDeleted(q))
      .map(q => ({
        ...q,
        clientEmail: (q.clientEmail || '').toLowerCase().trim(),
        recipientEmails: safeEmailString(q.recipientEmails),
        ccEmails: safeEmailString(q.ccEmails),
        items: (q.items || []).map(it => {
          if (it.imageUrl && it.imageUrl.trim()) {
            // Usa onlyIfMissing=true para que orçamentos antigos no final da lista nunca sobrescrevam fotos novas no cache!
            saveProductImageToCache({ name: it.name, partNumber: it.partNumber }, it.imageUrl.trim(), true);
          }
          if (it.dollarPrice !== undefined && Number(it.dollarPrice) > 0) {
            saveProductDollarMetaToCache(
              { id: it.productId, partNumber: it.partNumber, name: it.name },
              Number(it.dollarPrice),
              it.dollarSurchargePercent
            );
          }
          return {
            ...it,
            // Mantém imagens HTTP/HTTPS e imagens base64 compactas (< 350KB)
            imageUrl: (it.imageUrl && it.imageUrl.startsWith('data:') && it.imageUrl.length > 350000) ? '' : it.imageUrl
          };
        })
      }));
    try {
      localStorage.setItem(QUOTES_KEY, JSON.stringify(normalized));
      // Indexa imediatamente todas as compras realizadas em LOTE único de alto desempenho
      const purchasedRecords: ProcurementPurchaseRecord[] = [];
      normalized.forEach(q => {
        (q.items || []).forEach(it => {
          if (it.purchaseStatus === 'purchased' || it.purchaseStatus === 'delivered') {
            purchasedRecords.push({
              itemId: it.id,
              itemNumber: it.itemNumber,
              quoteId: q.id,
              quoteCode: q.code,
              productId: it.productId,
              clientOrderNumber: it.clientOrderNumber || q.clientOrderNumber,
              imageUrl: it.imageUrl,
              name: it.name,
              purchaseStatus: it.purchaseStatus,
              actualCostPrice: it.actualCostPrice,
              actualUnitCostPrice: it.actualUnitCostPrice,
              actualPurchaseUrl: it.actualPurchaseUrl,
              actualSupplier: it.actualSupplier,
              supplier: it.supplier,
              quotedSupplier: it.quotedSupplier,
              actualShippingCost: it.actualShippingCost,
              shippingPending: it.shippingPending,
              paymentMethod: it.paymentMethod,
              purchasedAt: it.purchasedAt,
              purchaseNotes: it.purchaseNotes,
              actualTaxPercent: it.actualTaxPercent
            });
          }
        });
      });
      if (purchasedRecords.length > 0) {
        savePurchasedProcurementRecordsBatch(purchasedRecords);
      }
    } catch (quotaErr) {
      console.warn('Quota excedida ao salvar propostas. Executando limpeza automática...', quotaErr);
      pruneLocalStorage();
      try { localStorage.removeItem(EMAILS_KEY); } catch {}
      try {
        localStorage.setItem(QUOTES_KEY, JSON.stringify(normalized));
      } catch (retryErr) {
        console.warn('Não foi possível persistir todas as propostas no localStorage, tentando versão sem fotos base64:', retryErr);
        try {
          const lightweightQuotes = normalized.map(q => ({
            ...q,
            items: (q.items || []).map(it => ({
              ...it,
              imageUrl: (it.imageUrl && it.imageUrl.startsWith('data:') && it.imageUrl.length > 5000) ? '' : it.imageUrl
            }))
          }));
          localStorage.setItem(QUOTES_KEY, JSON.stringify(lightweightQuotes));
        } catch (finalErr) {
          console.error('Falha crítica ao persistir propostas no localStorage:', finalErr);
        }
      }
    }
  } catch (err) {
    console.warn('Erro ao salvar propostas no localStorage:', err);
  }
};

const COMPANY_PREFIXES_KEY = 'infodesk_company_prefixes';

export const getCompanyPrefixesMap = (): Record<string, 'À' | 'Ao'> => {
  try {
    const saved = localStorage.getItem(COMPANY_PREFIXES_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch {
    return {};
  }
};

export const saveCompanyPrefixPreference = (id: string, name: string, prefix: 'À' | 'Ao'): void => {
  try {
    const map = getCompanyPrefixesMap();
    if (id) map[id] = prefix;
    if (name) {
      const clean = name.replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
      map[clean] = prefix;
    }
    localStorage.setItem(COMPANY_PREFIXES_KEY, JSON.stringify(map));
    syncAppSyncKeyToCloud('company_prefixes_v1', map);
  } catch { /* noop */ }
};

const DELETED_CONTACT_IDS_KEY = 'infodesk_deleted_contact_ids';
const DELETED_COMPANY_IDS_KEY = 'infodesk_deleted_company_ids';

export const isBlockedOrTestCompany = (comp: { id?: string; name?: string } | null | undefined): boolean => {
  if (!comp || !comp.name) return true;
  if (comp.id === 'comp-terraco') return true;
  if (comp.id?.startsWith('comp-test')) return true;
  const lower = comp.name.toLowerCase();
  if (lower.includes('empresa teste')) return true;
  if (lower.includes('shopping terraço') || lower.includes('shopping terraco') || lower.includes('condomínio shopping terraço')) return true;
  return false;
};

export const getDeletedCompanyIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DELETED_COMPANY_IDS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        const set = new Set(arr);
        set.add('comp-terraco');
        return set;
      }
    }
  } catch { /* noop */ }
  const defaultSet = new Set<string>();
  defaultSet.add('comp-terraco');
  return defaultSet;
};

export const recordDeletedCompanyId = (companyId: string): void => {
  if (!companyId) return;
  try {
    const set = getDeletedCompanyIds();
    set.add(companyId);
    localStorage.setItem(DELETED_COMPANY_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const getDeletedContactIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DELETED_CONTACT_IDS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch { /* noop */ }
  return new Set();
};

export const recordDeletedContactId = (contactId: string): void => {
  if (!contactId) return;
  try {
    const set = getDeletedContactIds();
    set.add(contactId);
    localStorage.setItem(DELETED_CONTACT_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const deduplicateCompanyContacts = (contacts: ClientContact[]): ClientContact[] => {
  if (!Array.isArray(contacts)) return [];
  const seenNames = new Set<string>();
  const seenEmails = new Set<string>();
  const deletedIds = getDeletedContactIds();
  const result: ClientContact[] = [];

  for (const ct of contacts) {
    if (!ct || !ct.name || deletedIds.has(ct.id)) continue;
    const cleanName = ct.name.trim().toLowerCase();
    const cleanEmail = (ct.email || '').trim().toLowerCase();

    // Se já vimos este comprador exatamente pelo nome nesta empresa, ignora a duplicata
    if (cleanName && seenNames.has(cleanName)) {
      continue;
    }
    // Se o e-mail for preenchido e já vimos o mesmo e-mail, ignora
    if (cleanEmail && seenEmails.has(cleanEmail)) {
      continue;
    }

    if (cleanName) seenNames.add(cleanName);
    if (cleanEmail) seenEmails.add(cleanEmail);
    result.push(ct);
  }

  return result;
};

export const getClientCompanies = (): ClientCompany[] => {
  try {
    const prefixMap = getCompanyPrefixesMap();
    const deletedCompanyIds = getDeletedCompanyIds();
    const saved = localStorage.getItem(CLIENT_COMPANIES_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
          .filter(c => !isBlockedOrTestCompany(c) && !deletedCompanyIds.has(c.id))
          .map(c => {
          let locs = Array.isArray(c.locations) && c.locations.length > 0 
            ? c.locations 
            : (c.defaultDeliveryLocation ? [c.defaultDeliveryLocation] : ['Brasília']);
          
          // Garantir que UBEC use as cidades de destino do frete (Brasília, Coronel Fabriciano, Joinville)
          if (c.name.toLowerCase().includes('ubec')) {
            const hasCampus = locs.some((l: string) => l.toLowerCase().includes('campus'));
            if (hasCampus) {
              locs = ['Brasília', 'Coronel Fabriciano', 'Joinville', 'Itabira'];
              c.defaultDeliveryLocation = 'Brasília';
            }
          }
          if (c.name.toLowerCase().includes('pauloctavio') || c.name.toLowerCase().includes('paulo oct')) {
            const hasShopping = locs.some((l: string) => l.toLowerCase().includes('shopping') && !l.toLowerCase().includes('casa'));
            if (hasShopping) {
              locs = ['Brasília', 'Taguatinga', 'Águas Claras'];
              c.defaultDeliveryLocation = 'Brasília';
            }
          }

          const cleanName = (c.name || '').replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
          const resolvedPrefix = c.prefix || prefixMap[c.id] || prefixMap[cleanName] || (c.name.trim().toLowerCase().startsWith('ao ') ? 'Ao' : 'À');

          const rawContacts = Array.isArray(c.contacts) ? c.contacts : [];
          const dedupedContacts = deduplicateCompanyContacts(rawContacts)
            .sort((a: ClientContact, b: ClientContact) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));

          return {
            ...c,
            prefix: resolvedPrefix as 'À' | 'Ao',
            defaultDeliveryLocation: c.defaultDeliveryLocation || locs[0] || 'Brasília',
            locations: locs,
            locationCeps: c.locationCeps || {},
            contacts: dedupedContacts
          };
        }).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));
      }
    }
  } catch (e) {
    console.error(e);
  }
  return initialClientCompanies
    .filter(comp => !isBlockedOrTestCompany(comp) && !getDeletedCompanyIds().has(comp.id))
    .map(comp => ({
      ...comp,
      contacts: deduplicateCompanyContacts(comp.contacts || []).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }))
    }))
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));
};

export const saveClientCompanies = (companies: ClientCompany[], syncToCloud: boolean = true): void => {
  try {
    const prefixMap = getCompanyPrefixesMap();
    companies.forEach(c => {
      if (c.prefix) {
        if (c.id) prefixMap[c.id] = c.prefix as 'À' | 'Ao';
        if (c.name) {
          const clean = c.name.replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
          prefixMap[clean] = c.prefix as 'À' | 'Ao';
        }
      }
    });
    try {
      localStorage.setItem(COMPANY_PREFIXES_KEY, JSON.stringify(prefixMap));
    } catch { /* noop */ }

    const deletedCompanyIds = getDeletedCompanyIds();
    const normalized = companies
      .filter(comp => !isBlockedOrTestCompany(comp) && !deletedCompanyIds.has(comp.id))
      .map(comp => {
        const clean = (comp.name || '').replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
        const pref = comp.prefix || prefixMap[comp.id] || prefixMap[clean] || (comp.name.trim().toLowerCase().startsWith('ao ') ? 'Ao' : 'À');
        const sortedContacts = (comp.contacts || [])
          .map(ct => ({
            ...ct,
            email: (ct.email || '').toLowerCase().trim()
          }))
          .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));

        return {
          ...comp,
          prefix: pref as 'À' | 'Ao',
          locations: Array.isArray(comp.locations) && comp.locations.length > 0
            ? Array.from(new Set(comp.locations.filter(Boolean).map(l => l.trim())))
            : (comp.defaultDeliveryLocation ? [comp.defaultDeliveryLocation] : ['Brasília - DF']),
          locationCeps: comp.locationCeps || {},
          contacts: sortedContacts
        };
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));

    localStorage.setItem(CLIENT_COMPANIES_KEY, JSON.stringify(normalized));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('infodesk_companies_changed', { detail: normalized }));
    }
    if (syncToCloud) {
      syncClientCompaniesToSupabase(normalized).catch(() => {});
    }
  } catch (err) {
    console.warn('Erro ao salvar empresas no localStorage:', err);
  }
};

export const registerOrUpdateClient = (
  companyName: string,
  contactName: string,
  email?: string,
  phone?: string,
  deliveryLocation?: string,
  paymentTerms?: string,
  deliveryDays?: string,
  warrantyTerms?: string
): ClientCompany[] => {
  if (!companyName || !companyName.trim()) return getClientCompanies();

  const cleanCompanyName = companyName.replace(/^(ao|à|a|para)\s+/i, '').trim();
  if (cleanCompanyName.toLowerCase().includes('empresa teste')) {
    return getClientCompanies();
  }
  
  const companies = getClientCompanies();
  let comp = companies.find(c => 
    c.name.toLowerCase() === cleanCompanyName.toLowerCase() ||
    c.name.toLowerCase().includes(cleanCompanyName.toLowerCase()) ||
    cleanCompanyName.toLowerCase().includes(c.name.toLowerCase())
  );

  const loc = deliveryLocation?.trim();

  const prefixMatch = companyName.trim().match(/^(ao|à)\s+/i);
  const detectedPrefix = prefixMatch ? (prefixMatch[1].toLowerCase() === 'ao' ? 'Ao' : 'À') : undefined;

  const prefixMap = getCompanyPrefixesMap();
  const cleanLower = cleanCompanyName.toLowerCase();

  if (!comp) {
    const resolvedPrefix = detectedPrefix || prefixMap[cleanLower] || 'À';
    comp = {
      id: `comp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: cleanCompanyName,
      prefix: resolvedPrefix,
      defaultDeliveryLocation: loc || 'Brasília - DF',
      locations: loc ? [loc] : ['Brasília - DF'],
      contacts: [],
      defaultPaymentTerms: paymentTerms?.trim() || undefined,
      defaultDeliveryDays: deliveryDays?.trim() || undefined,
      defaultWarrantyTerms: warrantyTerms?.trim() || undefined,
      lastUsed: new Date().toISOString()
    };
    companies.push(comp);
    saveCompanyPrefixPreference(comp.id, comp.name, resolvedPrefix as 'À' | 'Ao');
  } else {
    // Se explicitamente informado na digitação (ex: digitou "Ao Empresa"), atualiza;
    // Se a empresa já tinha prefixo próprio configurado, preserva fielmente.
    if (detectedPrefix) {
      comp.prefix = detectedPrefix;
      saveCompanyPrefixPreference(comp.id, comp.name, detectedPrefix as 'À' | 'Ao');
    } else if (!comp.prefix) {
      comp.prefix = prefixMap[comp.id] || prefixMap[cleanLower] || 'À';
    }
    comp.lastUsed = new Date().toISOString();
    comp.locations = Array.isArray(comp.locations) ? comp.locations : (comp.defaultDeliveryLocation ? [comp.defaultDeliveryLocation] : []);
    if (loc && !comp.locations.includes(loc)) {
      comp.locations.push(loc);
    }
    if (loc && !comp.defaultDeliveryLocation) {
      comp.defaultDeliveryLocation = loc;
    }
    if (paymentTerms?.trim()) {
      comp.defaultPaymentTerms = paymentTerms.trim();
    }
    if (deliveryDays?.trim()) {
      comp.defaultDeliveryDays = deliveryDays.trim();
    }
    if (warrantyTerms?.trim()) {
      comp.defaultWarrantyTerms = warrantyTerms.trim();
    }
  }

  if (contactName && contactName.trim().length > 0) {
    const cleanContact = contactName
      .replace(/^a\/c\s*/i, '')
      .replace(/^(sr\.|sra\.|srta\.|dr\.|dra\.)\s+/i, '')
      .trim();

    if (cleanContact.length > 1 && !['responsavel', 'responsável', 'cliente'].includes(cleanContact.toLowerCase())) {
      let contact = comp.contacts.find(ct => 
        ct.name.toLowerCase() === cleanContact.toLowerCase() ||
        ct.name.toLowerCase().includes(cleanContact.toLowerCase()) ||
        cleanContact.toLowerCase().includes(ct.name.toLowerCase())
      );

      if (!contact) {
        contact = {
          id: `cont-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          name: cleanContact,
          email: (email || '').toLowerCase().trim(),
          phone: phone || '',
          location: loc || comp.defaultDeliveryLocation,
          lastUsed: new Date().toISOString()
        };
        comp.contacts.push(contact);
      } else {
        if (email && (!contact.email || contact.email.includes('cliente.com.br'))) {
          contact.email = email.toLowerCase().trim();
        }
        if (phone && !contact.phone) {
          contact.phone = phone;
        }
        if (loc) {
          contact.location = loc;
        }
        contact.lastUsed = new Date().toISOString();
      }
    }
  }

  saveClientCompanies(companies);
  return companies;
};

// ─── Unidades e Categorias Dinâmicas Registradas ─────────────────────────────

export const DEFAULT_REGISTERED_UNITS = [
  'Cx.',
  'Kg',
  'Kit',
  'Metro',
  'm²',
  'Par',
  'Pct.',
  'Pote',
  'Rolo',
  'Un.'
].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));

export const DEFAULT_REGISTERED_CATEGORIES = [
  'Áudio, Vídeo & Apresentação',
  'Construção, Acabamento & Marcenaria',
  'Diversos & Sazonais',
  'Eletrodomésticos, Refrigeração & Copa',
  'Elétrica & Iluminação Tática',
  'Energia, Nobreaks & Baterias',
  'Equipamentos & Insumos Industriais',
  'Ferramentas & Instrumentos de Medição',
  'Impressão & Automação Comercial',
  'Informática, Hardware & Periféricos',
  'Limpeza, Higiene & Descartáveis',
  'Monitores, Displays & TVs',
  'Papelaria, Artes & Material de Escritório',
  'Pet Shop & Veterinária',
  'Redes, Conectividade & Telefonia'
].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));

const notifyMetadataChanged = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('infodesk_metadata_changed'));
  }
};

// ==========================================
// CONTROLE DE ITENS DELETADOS (TOMBSTONES ANTI-RESSURREIÇÃO)
// ==========================================
const DELETED_CATEGORIES_KEY = 'infodesk_deleted_categories';
const DELETED_UNITS_KEY = 'infodesk_deleted_units';
const DELETED_PAYMENT_METHODS_KEY = 'infodesk_deleted_payment_methods';

export const getDeletedCategories = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DELETED_CATEGORIES_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.map((s: string) => String(s).toLowerCase().trim()));
    }
  } catch { /* noop */ }
  return new Set();
};

export const recordDeletedCategory = (category: string): void => {
  if (!category) return;
  try {
    const set = getDeletedCategories();
    set.add(category.toLowerCase().trim());
    localStorage.setItem(DELETED_CATEGORIES_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const unrecordDeletedCategory = (category: string): void => {
  if (!category) return;
  try {
    const set = getDeletedCategories();
    set.delete(category.toLowerCase().trim());
    localStorage.setItem(DELETED_CATEGORIES_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const clearDeletedCategories = (): void => {
  try {
    localStorage.removeItem(DELETED_CATEGORIES_KEY);
  } catch { /* noop */ }
};

export const getDeletedUnits = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DELETED_UNITS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.map((s: string) => String(s).toLowerCase().trim()));
    }
  } catch { /* noop */ }
  return new Set();
};

export const recordDeletedUnit = (unit: string): void => {
  if (!unit) return;
  try {
    const set = getDeletedUnits();
    set.add(unit.toLowerCase().trim());
    localStorage.setItem(DELETED_UNITS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const unrecordDeletedUnit = (unit: string): void => {
  if (!unit) return;
  try {
    const set = getDeletedUnits();
    set.delete(unit.toLowerCase().trim());
    localStorage.setItem(DELETED_UNITS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const clearDeletedUnits = (): void => {
  try {
    localStorage.removeItem(DELETED_UNITS_KEY);
  } catch { /* noop */ }
};

export const getDeletedPaymentMethods = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DELETED_PAYMENT_METHODS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.map((s: string) => String(s).toLowerCase().trim()));
    }
  } catch { /* noop */ }
  return new Set();
};

export const recordDeletedPaymentMethod = (method: string): void => {
  if (!method) return;
  try {
    const set = getDeletedPaymentMethods();
    set.add(method.toLowerCase().trim());
    localStorage.setItem(DELETED_PAYMENT_METHODS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const unrecordDeletedPaymentMethod = (method: string): void => {
  if (!method) return;
  try {
    const set = getDeletedPaymentMethods();
    set.delete(method.toLowerCase().trim());
    localStorage.setItem(DELETED_PAYMENT_METHODS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const clearDeletedPaymentMethods = (): void => {
  try {
    localStorage.removeItem(DELETED_PAYMENT_METHODS_KEY);
  } catch { /* noop */ }
};

// ==========================================
// 1. UNIDADES DE MEDIDA
// ==========================================
export const getRegisteredUnits = (): string[] => {
  const deleted = getDeletedUnits();
  try {
    const saved = localStorage.getItem('infodesk_registered_units');
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(Boolean)
          .map((u: string) => u.trim())
          .filter((u: string) => !deleted.has(u.toLowerCase()) && !['Frasco', 'Galão', 'Tubo', 'Lata', 'Peça'].includes(u))
          .sort((a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
      }
    }
  } catch (e) {
    console.warn('Erro ao carregar unidades salvas:', e);
  }
  return DEFAULT_REGISTERED_UNITS.filter(u => !deleted.has(u.toLowerCase()));
};

export const saveRegisteredUnitsList = (units: string[]): string[] => {
  const deleted = getDeletedUnits();
  const cleanList = Array.from(new Set(units.map(u => u.trim()).filter(Boolean)))
    .filter(u => !deleted.has(u.toLowerCase()) && !['Frasco', 'Galão', 'Tubo', 'Lata', 'Peça'].includes(u))
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  try {
    localStorage.setItem('infodesk_registered_units', JSON.stringify(cleanList));
  } catch (e) {
    console.warn('Erro ao salvar lista de unidades:', e);
  }
  notifyMetadataChanged();
  try {
    syncRegisteredMetadataToSupabase(getRegisteredCategories(), cleanList).catch(() => {});
  } catch { /* noop */ }
  return cleanList;
};

export const saveRegisteredUnit = (unit: string): string[] => {
  if (!unit || !unit.trim()) return getRegisteredUnits();
  const clean = unit.trim();
  unrecordDeletedUnit(clean);
  const current = getRegisteredUnits();
  const exists = current.some(u => u.toLowerCase() === clean.toLowerCase());
  if (!exists) {
    const updated = [...current, clean];
    return saveRegisteredUnitsList(updated);
  }
  return current;
};

export const updateRegisteredUnit = (oldUnit: string, newUnit: string): string[] => {
  const cleanOld = oldUnit.trim();
  const cleanNew = newUnit.trim();
  if (!cleanNew) return getRegisteredUnits();
  const current = getRegisteredUnits();
  recordDeletedUnit(cleanOld);
  unrecordDeletedUnit(cleanNew);
  deleteUnitFromSupabase(cleanOld).catch(() => {});
  const updated = current.map(u => u.toLowerCase() === cleanOld.toLowerCase() ? cleanNew : u);
  if (!updated.some(u => u.toLowerCase() === cleanNew.toLowerCase())) {
    updated.push(cleanNew);
  }
  return saveRegisteredUnitsList(updated);
};

export const deleteRegisteredUnit = (unit: string): string[] => {
  const clean = unit.trim();
  recordDeletedUnit(clean);
  deleteUnitFromSupabase(clean).catch(() => {});
  const current = getRegisteredUnits();
  const updated = current.filter(u => u.trim().toLowerCase() !== clean.toLowerCase());
  return saveRegisteredUnitsList(updated);
};

export const resetRegisteredUnits = (): string[] => {
  clearDeletedUnits();
  return saveRegisteredUnitsList(DEFAULT_REGISTERED_UNITS);
};

// ==========================================
// 2. CATEGORIAS DE PRODUTO
// ==========================================
export const getRegisteredCategories = (): string[] => {
  const deleted = getDeletedCategories();
  try {
    const saved = localStorage.getItem('infodesk_registered_categories');
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(Boolean)
          .map((c: string) => c.trim())
          .filter((c: string) => !deleted.has(c.toLowerCase()))
          .sort((a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
      }
    }
  } catch (e) {
    console.warn('Erro ao carregar categorias salvas:', e);
  }
  return DEFAULT_REGISTERED_CATEGORIES.filter(c => !deleted.has(c.toLowerCase()));
};

export const saveRegisteredCategoriesList = (categories: string[]): string[] => {
  const deleted = getDeletedCategories();
  const cleanList = Array.from(new Set(categories.map(c => c.trim()).filter(Boolean)))
    .filter(c => !deleted.has(c.toLowerCase()))
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  try {
    localStorage.setItem('infodesk_registered_categories', JSON.stringify(cleanList));
  } catch (e) {
    console.warn('Erro ao salvar lista de categorias:', e);
  }
  notifyMetadataChanged();
  try {
    syncRegisteredMetadataToSupabase(cleanList, getRegisteredUnits()).catch(() => {});
  } catch { /* noop */ }
  return cleanList;
};

export const saveRegisteredCategory = (category: string): string[] => {
  if (!category || !category.trim()) return getRegisteredCategories();
  const clean = category.trim();
  unrecordDeletedCategory(clean);
  const current = getRegisteredCategories();
  const exists = current.some(c => c.toLowerCase() === clean.toLowerCase());
  if (!exists) {
    const updated = [...current, clean];
    return saveRegisteredCategoriesList(updated);
  }
  return current;
};

export const updateRegisteredCategory = (oldCategory: string, newCategory: string): string[] => {
  const cleanOld = oldCategory.trim();
  const cleanNew = newCategory.trim();
  if (!cleanNew) return getRegisteredCategories();
  const current = getRegisteredCategories();
  recordDeletedCategory(cleanOld);
  unrecordDeletedCategory(cleanNew);
  deleteCategoryFromSupabase(cleanOld).catch(() => {});
  const updated = current.map(c => c.toLowerCase() === cleanOld.toLowerCase() ? cleanNew : c);
  if (!updated.some(c => c.toLowerCase() === cleanNew.toLowerCase())) {
    updated.push(cleanNew);
  }
  return saveRegisteredCategoriesList(updated);
};

export const deleteRegisteredCategory = (category: string): string[] => {
  const clean = category.trim();
  recordDeletedCategory(clean);
  deleteCategoryFromSupabase(clean).catch(() => {});
  const current = getRegisteredCategories();
  const updated = current.filter(c => c.trim().toLowerCase() !== clean.toLowerCase());
  return saveRegisteredCategoriesList(updated);
};

export const resetRegisteredCategories = (): string[] => {
  clearDeletedCategories();
  return saveRegisteredCategoriesList(DEFAULT_REGISTERED_CATEGORIES);
};

// ==========================================
// 3. FORMAS DE PAGAMENTO (100% dinâmicas - sem lista padrão)
// ==========================================
export const DEFAULT_PAYMENT_METHODS: string[] = [];

export const getRegisteredPaymentMethods = (): string[] => {
  const deleted = getDeletedPaymentMethods();
  try {
    const saved = localStorage.getItem('infodesk_registered_payment_methods');
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(Boolean)
          .map((m: string) => m.trim())
          .filter((m: string) => !deleted.has(m.toLowerCase()))
          .sort((a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
      }
    }
  } catch (e) {
    console.warn('Erro ao carregar formas de pagamento salvas:', e);
  }
  return [];
};

export const saveRegisteredPaymentMethodsList = (methods: string[]): string[] => {
  const deleted = getDeletedPaymentMethods();
  const cleanList = Array.from(new Set(methods.map(m => m.trim()).filter(Boolean)))
    .filter(m => !deleted.has(m.toLowerCase()))
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  try {
    localStorage.setItem('infodesk_registered_payment_methods', JSON.stringify(cleanList));
  } catch (e) {
    console.warn('Erro ao salvar lista de formas de pagamento:', e);
  }
  notifyMetadataChanged();
  syncPaymentMethodsToSupabase(cleanList).catch(err => {
    console.warn('[Storage] Erro ao sincronizar payment_methods no Supabase:', err);
  });
  return cleanList;
};

export const saveRegisteredPaymentMethod = (method: string): string[] => {
  if (!method || !method.trim()) return getRegisteredPaymentMethods();
  const clean = method.trim();
  unrecordDeletedPaymentMethod(clean);
  const current = getRegisteredPaymentMethods();
  const exists = current.some(m => m.toLowerCase() === clean.toLowerCase());
  if (!exists) {
    const updated = [...current, clean];
    return saveRegisteredPaymentMethodsList(updated);
  }
  return current;
};

export const updateRegisteredPaymentMethod = (oldMethod: string, newMethod: string): string[] => {
  const cleanOld = oldMethod.trim();
  const cleanNew = newMethod.trim();
  if (!cleanNew) return getRegisteredPaymentMethods();
  const current = getRegisteredPaymentMethods();
  recordDeletedPaymentMethod(cleanOld);
  unrecordDeletedPaymentMethod(cleanNew);
  deletePaymentMethodFromSupabase(cleanOld).catch(() => {});
  const updated = current.map(m => m.toLowerCase() === cleanOld.toLowerCase() ? cleanNew : m);
  if (!updated.some(m => m.toLowerCase() === cleanNew.toLowerCase())) {
    updated.push(cleanNew);
  }
  return saveRegisteredPaymentMethodsList(updated);
};

export const deleteRegisteredPaymentMethod = (method: string): string[] => {
  const clean = method.trim();
  recordDeletedPaymentMethod(clean);
  deletePaymentMethodFromSupabase(clean).catch(() => {});
  const current = getRegisteredPaymentMethods();
  const updated = current.filter(m => m.trim().toLowerCase() !== clean.toLowerCase());
  return saveRegisteredPaymentMethodsList(updated);
};

export const resetRegisteredPaymentMethods = (): string[] => {
  clearDeletedPaymentMethods();
  return saveRegisteredPaymentMethodsList([]);
};

// ==========================================
// COMPRAS DIRETAS / AVULSAS (FORA DE PROPOSTA)
// ==========================================
const DIRECT_PURCHASES_KEY = 'infodesk_direct_purchases';

export const deduplicateDirectPurchases = (
  items: import('../types').ProcurementItem[],
  removedCloneIdsOut?: string[]
): import('../types').ProcurementItem[] => {
  if (!items || !Array.isArray(items)) return [];
  const deletedIds = getDeletedDirectPurchaseIds();
  const byId = new Map<string, import('../types').ProcurementItem>();
  const bySignature = new Map<string, string>(); // signature -> winning cleanId

  const rankItem = (it: import('../types').ProcurementItem): number => {
    let score = 0;
    if (it.purchaseStatus === 'delivered') score += 200;
    else if (it.purchaseStatus === 'purchased') score += 100;
    if (it.actualCostPrice && it.actualCostPrice > 0) score += 20;
    if (it.purchasedAt) score += 10;
    if (it.clientOrderNumber) score += 5;
    if (it.imageUrl) score += 2;
    return score;
  };

  for (const raw of items) {
    if (!raw) continue;
    const cleanId = sanitizeToUuid(raw.id);
    const cleanItemId = sanitizeToUuid(raw.itemId || cleanId);
    if (deletedIds.has(raw.id) || deletedIds.has(cleanId) || deletedIds.has(cleanItemId)) {
      continue;
    }

    const candidate: import('../types').ProcurementItem = {
      ...raw,
      id: cleanId,
      itemId: cleanItemId,
      description: ''
    };

    const existingById = byId.get(cleanId);
    if (existingById) {
      if (normalizeSearchText(existingById.name || '') === normalizeSearchText(candidate.name || '')) {
        if (rankItem(candidate) >= rankItem(existingById)) {
          byId.set(cleanId, { ...existingById, ...candidate, id: cleanId, itemId: cleanItemId });
        }
        continue;
      } else {
        // Itens com nomes distintos colidindo no mesmo ID: gera UUID único para preservar ambos sem erro 21000
        let newUniqueId = generateUuid();
        while (byId.has(newUniqueId)) newUniqueId = generateUuid();
        candidate.id = newUniqueId;
        candidate.itemId = sanitizeToUuid(raw.itemId && raw.itemId !== cleanId ? raw.itemId : newUniqueId);
        byId.set(newUniqueId, candidate);
        continue;
      }
    }

    // Detecta clones gerados anteriormente com UUIDs diferentes para a mesma compra avulsa idêntica
    const sig = !candidate.splitFromId
      ? `${normalizeSearchText(candidate.name || '')}:::${normalizeSearchText(candidate.clientCompany || '')}:::${Number(candidate.quantity || 1)}:::${Number(candidate.quotedUnitPrice || 0).toFixed(2)}:::${String(candidate.approvedAt || '').slice(0, 10)}`
      : '';

    if (sig && bySignature.has(sig)) {
      const winnerId = bySignature.get(sig)!;
      const winner = byId.get(winnerId)!;
      if (rankItem(candidate) > rankItem(winner)) {
        byId.delete(winnerId);
        byId.set(cleanId, candidate);
        bySignature.set(sig, cleanId);
        if (removedCloneIdsOut) removedCloneIdsOut.push(winnerId);
      } else {
        if (removedCloneIdsOut) removedCloneIdsOut.push(cleanId);
      }
      continue;
    }

    byId.set(cleanId, candidate);
    if (sig) bySignature.set(sig, cleanId);
  }

  return Array.from(byId.values());
};

export const getDirectPurchases = (): import('../types').ProcurementItem[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DIRECT_PURCHASES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return deduplicateDirectPurchases(parsed);
      }
    }
  } catch (e) {
    console.warn('Erro ao carregar compras diretas:', e);
  }
  return [];
};

export const saveDirectPurchases = (items: import('../types').ProcurementItem[], syncToCloud: boolean = true): void => {
  const removedCloneIds: string[] = [];
  const deduped = deduplicateDirectPurchases(items, removedCloneIds);
  if (removedCloneIds.length > 0 && syncToCloud) {
    removedCloneIds.forEach(cloneId => {
      recordDeletedDirectPurchaseId(cloneId);
      deleteDirectPurchaseFromSupabase(cloneId).catch(() => {});
    });
  }
  try {
    localStorage.setItem(DIRECT_PURCHASES_KEY, JSON.stringify(deduped));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('infodesk_direct_purchases_changed', { detail: deduped }));
    }
  } catch (e) {
    console.warn('Erro ao salvar compras diretas:', e);
  }
  // Sincroniza em nuvem no Supabase apenas quando solicitado
  if (syncToCloud) {
    syncDirectPurchasesToSupabase(deduped).catch(err => {
      console.warn('[Storage] Erro ao sincronizar compras diretas com Supabase:', err);
    });
  }
};

const DELETED_DIRECT_PURCHASE_IDS_KEY = 'infodesk_deleted_direct_purchase_ids';

export const getDeletedDirectPurchaseIds = (): Set<string> => {
  if (typeof localStorage === 'undefined') return new Set<string>();
  try {
    const raw = localStorage.getItem(DELETED_DIRECT_PURCHASE_IDS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        return new Set(arr.map((id: string) => String(id).trim()));
      }
    }
  } catch { /* noop */ }
  return new Set<string>();
};

export const recordDeletedDirectPurchaseId = (id: string): void => {
  if (!id) return;
  try {
    const set = getDeletedDirectPurchaseIds();
    set.add(String(id).trim());
    const uuid = sanitizeToUuid(id);
    if (uuid) set.add(uuid);
    localStorage.setItem(DELETED_DIRECT_PURCHASE_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const saveOrUpdateDirectPurchase = (item: import('../types').ProcurementItem): import('../types').ProcurementItem[] => {
  const sanitizedItem = {
    ...item,
    id: sanitizeToUuid(item.id),
    itemId: sanitizeToUuid(item.itemId || item.id),
    description: ''
  };
  const current = getDirectPurchases();
  const index = current.findIndex(i => i.id === sanitizedItem.id);
  let updated: import('../types').ProcurementItem[];
  if (index >= 0) {
    updated = [...current];
    updated[index] = sanitizedItem;
  } else {
    updated = [sanitizedItem, ...current];
  }
  saveDirectPurchases(updated);
  if (sanitizedItem.purchaseStatus === 'purchased' || sanitizedItem.purchaseStatus === 'delivered') {
    savePurchasedProcurementRecord({
      itemId: sanitizedItem.itemId || sanitizedItem.id,
      name: sanitizedItem.name,
      productId: sanitizedItem.productId,
      purchaseStatus: sanitizedItem.purchaseStatus,
      actualCostPrice: sanitizedItem.actualCostPrice,
      actualUnitCostPrice: sanitizedItem.actualUnitCostPrice,
      actualPurchaseUrl: sanitizedItem.actualPurchaseUrl,
      actualShippingCost: sanitizedItem.actualShippingCost,
      shippingPending: sanitizedItem.shippingPending,
      paymentMethod: sanitizedItem.paymentMethod,
      purchasedAt: sanitizedItem.purchasedAt,
      purchaseNotes: sanitizedItem.purchaseNotes,
      actualTaxPercent: sanitizedItem.taxPercent
    });
  }
  return updated;
};

export const deleteDirectPurchaseItem = (itemId: string): import('../types').ProcurementItem[] => {
  recordDeletedDirectPurchaseId(itemId);
  const uuid = sanitizeToUuid(itemId);
  const current = getDirectPurchases();
  const updated = current.filter(i => i.id !== itemId && i.itemId !== itemId && i.id !== uuid && i.itemId !== uuid);
  saveDirectPurchases(updated);
  removePurchasedProcurementRecord(itemId);
  if (uuid && uuid !== itemId) removePurchasedProcurementRecord(uuid);
  deleteDirectPurchaseFromSupabase(itemId).catch(err => {
    console.warn('[Storage] Erro ao deletar compra direta no Supabase:', err);
  });
  if (uuid && uuid !== itemId) {
    deleteDirectPurchaseFromSupabase(uuid).catch(() => {});
  }
  return updated;
};

// ==============================================================================
// 14. REGISTRO DEDICADO DE COMPRAS REALIZADAS (BLINDAGEM CONTRA PERDAS NO F5)
// ==============================================================================
export interface ProcurementPurchaseRecord {
  itemId: string;
  itemNumber?: number;
  productId?: string;
  quoteId?: string;
  quoteCode?: string;
  clientOrderNumber?: string;
  imageUrl?: string;
  name?: string;
  purchaseStatus: 'purchased' | 'delivered';
  actualCostPrice?: number;
  actualUnitCostPrice?: number;
  actualPurchaseUrl?: string;
  actualSupplier?: string;
  supplier?: string;
  quotedSupplier?: string;
  actualShippingCost?: number;
  shippingPending?: boolean;
  paymentMethod?: string;
  purchasedAt?: string;
  purchaseNotes?: string;
  actualTaxPercent?: number;
}

const PROCUREMENT_PURCHASES_KEY = 'infodesk_procurement_purchases_v1';
let inMemoryProcurementPurchases: Record<string, ProcurementPurchaseRecord> | null = null;

const sanitizePurchaseRecordForStorage = (record: ProcurementPurchaseRecord): ProcurementPurchaseRecord => {
  if (!record || typeof record !== 'object') return record;
  const cleaned = { ...record };
  if (typeof cleaned.imageUrl === 'string' && cleaned.imageUrl.startsWith('data:')) {
    delete cleaned.imageUrl;
  }
  return cleaned;
};

export const getPurchasedProcurementRecords = (): Record<string, ProcurementPurchaseRecord> => {
  try {
    const raw = localStorage.getItem(PROCUREMENT_PURCHASES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      inMemoryProcurementPurchases = parsed;
      return parsed;
    }
  } catch {
    // fallback para memória
  }
  return inMemoryProcurementPurchases ? { ...inMemoryProcurementPurchases } : {};
};

const persistProcurementPurchasesMap = (map: Record<string, ProcurementPurchaseRecord>): void => {
  const sanitizedMap: Record<string, ProcurementPurchaseRecord> = {};
  for (const [k, v] of Object.entries(map)) {
    if (v) sanitizedMap[k] = sanitizePurchaseRecordForStorage(v);
  }
  inMemoryProcurementPurchases = sanitizedMap;
  try {
    localStorage.setItem(PROCUREMENT_PURCHASES_KEY, JSON.stringify(sanitizedMap));
  } catch (storageErr) {
    console.warn('localStorage cheio ao salvar compras (mantendo em memória e enviando à nuvem):', storageErr);
    if (typeof window !== 'undefined') {
      reportError('Armazenamento local cheio ao salvar compra (enviando direto à nuvem)', storageErr, 'storage - persistProcurementPurchasesMap');
    }
  }
  syncAppSyncKeyToCloud('procurement_purchases_v1', sanitizedMap);
};

export const savePurchasedProcurementRecord = (record: ProcurementPurchaseRecord): void => {
  if (!record || (!record.itemId && !record.name)) return;
  try {
    const map = getPurchasedProcurementRecords();

    // 1. Chave direta por itemId
    if (record.itemId) {
      map[record.itemId] = record;
    }

    // Se for lote fracionado (_split_), salva estritamente pela chave única do lote para não sobrescrever nem vazar para o lote irmão
    const isSplitLot = Boolean(record.itemId && record.itemId.includes('_split_'));
    if (!isSplitLot) {
      // 2. Chave composta por quoteId + itemId
      if (record.quoteId && record.itemId) {
        map[`${record.quoteId}_${record.itemId}`] = record;
      }

      // 3. Chave resiliente por quoteCode + itemNumber (o número do item NUNCA muda mesmo ao re-gerar UUID no banco!)
      if (record.quoteCode && record.itemNumber !== undefined) {
        const codeUpper = record.quoteCode.trim().toUpperCase();
        map[`${codeUpper}#item_${record.itemNumber}`] = record;
        map[`${codeUpper}#${record.itemNumber}`] = record;
      }

      // 4. Chave resiliente por quoteId + itemNumber
      if (record.quoteId && record.itemNumber !== undefined) {
        map[`${record.quoteId}#item_${record.itemNumber}`] = record;
      }

      // 5. Chave por quoteCode + nome normalizado
      if (record.quoteCode && record.name) {
        const codeUpper = record.quoteCode.trim().toUpperCase();
        const rawSig = `${record.quoteCode}_${record.name}`.trim().toLowerCase();
        const normSig = `${codeUpper}:::${normalizeSearchText(record.name)}`;
        const cleanNameSig = `${codeUpper}:::${record.name.trim().toLowerCase()}`;
        map[rawSig] = record;
        map[normSig] = record;
        map[cleanNameSig] = record;
      }

      // 6. Chave por quoteId + nome normalizado
      if (record.quoteId && record.name) {
        map[`${record.quoteId}:::${normalizeSearchText(record.name)}`] = record;
      }
    }

    persistProcurementPurchasesMap(map);
  } catch (err) {
    reportError('Falha ao Registrar Compra Localmente', err, `savePurchasedProcurementRecord: ${record.name}`);
  }
};

export const savePurchasedProcurementRecordsBatch = (records: ProcurementPurchaseRecord[]): void => {
  if (!records || records.length === 0) return;
  try {
    const map = getPurchasedProcurementRecords();
    let hasChanges = false;

    for (const record of records) {
      if (!record || (!record.itemId && !record.name)) continue;
      hasChanges = true;

      if (record.itemId) {
        map[record.itemId] = record;
      }
      if (record.quoteId && record.itemId) {
        map[`${record.quoteId}_${record.itemId}`] = record;
      }
      if (record.quoteCode && record.itemNumber !== undefined) {
        const codeUpper = record.quoteCode.trim().toUpperCase();
        map[`${codeUpper}#item_${record.itemNumber}`] = record;
        map[`${codeUpper}#${record.itemNumber}`] = record;
      }
      if (record.quoteId && record.itemNumber !== undefined) {
        map[`${record.quoteId}#item_${record.itemNumber}`] = record;
      }
      if (record.quoteCode && record.name) {
        const codeUpper = record.quoteCode.trim().toUpperCase();
        const rawSig = `${record.quoteCode}_${record.name}`.trim().toLowerCase();
        const normSig = `${codeUpper}:::${normalizeSearchText(record.name)}`;
        const cleanNameSig = `${codeUpper}:::${record.name.trim().toLowerCase()}`;
        map[rawSig] = record;
        map[normSig] = record;
        map[cleanNameSig] = record;
      }
      if (record.quoteId && record.name) {
        map[`${record.quoteId}:::${normalizeSearchText(record.name)}`] = record;
      }
    }

    if (hasChanges) {
      persistProcurementPurchasesMap(map);
    }
  } catch (err) {
    console.warn('Erro ao salvar lote de compras persistentes:', err);
  }
};

export const findPurchasedProcurementRecord = (
  map: Record<string, ProcurementPurchaseRecord>,
  opts: {
    itemId?: string;
    quoteId?: string;
    quoteCode?: string;
    itemNumber?: number;
    name?: string;
  }
): ProcurementPurchaseRecord | undefined => {
  if (!map || Object.keys(map).length === 0) return undefined;

  const codeUpper = opts.quoteCode?.trim().toUpperCase();
  const normName = opts.name ? normalizeSearchText(opts.name) : '';
  const cleanName = opts.name?.trim().toLowerCase();

  // 1. Para itens fracionados em lote (_split_), busca pelo ID exato do lote e, em fallback, por sufixo + proposta + nome
  if (opts.itemId && opts.itemId.includes('_split_')) {
    if (map[opts.itemId]) return map[opts.itemId];
    const splitMatch = opts.itemId.match(/(_split_\d+)$/);
    if (splitMatch && (codeUpper || opts.quoteId) && normName) {
      const suffix = splitMatch[1];
      const fallbackSplit = Object.values(map).find(r => {
        if (!r || !r.itemId || !r.itemId.endsWith(suffix)) return false;
        const rCode = r.quoteCode?.trim().toUpperCase();
        const sameQuote = (codeUpper && rCode === codeUpper) || (opts.quoteId && r.quoteId === opts.quoteId);
        return sameQuote && r.name && normalizeSearchText(r.name) === normName;
      });
      if (fallbackSplit) return fallbackSplit;
    }
    return undefined;
  }

  // 2. Busca direta por itemId
  if (opts.itemId && map[opts.itemId]) {
    return map[opts.itemId];
  }

  // 3. Busca por quoteId_itemId
  if (opts.quoteId && opts.itemId && map[`${opts.quoteId}_${opts.itemId}`]) {
    return map[`${opts.quoteId}_${opts.itemId}`];
  }

  // 4. Busca por quoteCode + itemNumber (máxima confiabilidade contra novas UUIDs)
  if (codeUpper && opts.itemNumber !== undefined) {
    if (map[`${codeUpper}#item_${opts.itemNumber}`]) return map[`${codeUpper}#item_${opts.itemNumber}`];
    if (map[`${codeUpper}#${opts.itemNumber}`]) return map[`${codeUpper}#${opts.itemNumber}`];
  }

  // 5. Busca por quoteId + itemNumber
  if (opts.quoteId && opts.itemNumber !== undefined && map[`${opts.quoteId}#item_${opts.itemNumber}`]) {
    return map[`${opts.quoteId}#item_${opts.itemNumber}`];
  }

  // 6. Busca por quoteCode + nome normalizado
  if (codeUpper && normName) {
    if (map[`${codeUpper}:::${normName}`]) return map[`${codeUpper}:::${normName}`];
  }
  if (codeUpper && cleanName) {
    if (map[`${codeUpper}:::${cleanName}`]) return map[`${codeUpper}:::${cleanName}`];
  }
  if (opts.quoteCode && cleanName) {
    const rawSig = `${opts.quoteCode}_${opts.name}`.trim().toLowerCase();
    if (map[rawSig]) return map[rawSig];
  }

  // 7. Varredura nos valores caso as chaves diretas não tenham casado
  const records = Object.values(map);
  const match = records.find(r => {
    const rCode = r.quoteCode?.trim().toUpperCase();
    const isSameQuote = (codeUpper && rCode && codeUpper === rCode) || (opts.quoteId && r.quoteId && opts.quoteId === r.quoteId);
    if (!isSameQuote) return false;

    // Se a proposta é a mesma, verifica itemNumber
    if (opts.itemNumber !== undefined && r.itemNumber !== undefined && opts.itemNumber === r.itemNumber) {
      return true;
    }

    // Ou nome normalizado
    if (normName && r.name && normalizeSearchText(r.name) === normName) {
      return true;
    }

    return false;
  });

  return match;
};

export const removePurchasedProcurementRecord = (
  itemId?: string, 
  quoteId?: string, 
  quoteCode?: string, 
  itemNumber?: number, 
  name?: string
): void => {
  try {
    const map = getPurchasedProcurementRecords();
    const codeUpper = quoteCode?.trim().toUpperCase();
    const normName = name ? normalizeSearchText(name) : '';
    const cleanName = name?.trim().toLowerCase();
    const isSplitLot = Boolean(itemId && itemId.includes('_split_'));

    const keysToDelete = Object.keys(map).filter(key => {
      const r = map[key];
      if (!r) return true;
      if (itemId && (key === itemId || r.itemId === itemId)) return true;
      if (quoteId && itemId && key === `${quoteId}_${itemId}`) return true;

      // Se for lote fracionado (_split_), NUNCA deleta chaves por nome/proposta para não apagar o lote irmão
      if (isSplitLot) return false;

      const rCode = r.quoteCode?.trim().toUpperCase();
      const isSameQuote = (codeUpper && rCode && codeUpper === rCode) || (quoteId && r.quoteId && quoteId === r.quoteId);
      if (isSameQuote) {
        if (itemNumber !== undefined && r.itemNumber !== undefined && itemNumber === r.itemNumber) return true;
        if (normName && r.name && normalizeSearchText(r.name) === normName) return true;
        if (cleanName && r.name && r.name.trim().toLowerCase() === cleanName) return true;
      }
      return false;
    });

    keysToDelete.forEach(k => delete map[k]);
    localStorage.setItem(PROCUREMENT_PURCHASES_KEY, JSON.stringify(map));
    syncAppSyncKeyToCloud('procurement_purchases_v1', map);
  } catch { /* noop */ }
};

// ==============================================================================
// 14.1 CONTROLE DE ITENS EXCLUÍDOS DA CENTRAL DE COMPRAS (TOMBSTONES)
// ==============================================================================
const DELETED_PROCUREMENT_ITEMS_KEY = 'infodesk_deleted_procurement_items';

export const getDeletedProcurementItemKeys = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DELETED_PROCUREMENT_ITEMS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.map((k: string) => String(k).trim().toLowerCase()));
    }
  } catch { /* noop */ }
  return new Set<string>();
};

export const recordDeletedProcurementItem = (itemKey: string): void => {
  if (!itemKey) return;
  try {
    const set = getDeletedProcurementItemKeys();
    set.add(itemKey.trim().toLowerCase());
    localStorage.setItem(DELETED_PROCUREMENT_ITEMS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* noop */ }
};

export const isProcurementItemDeleted = (item: { id?: string; itemId?: string; quoteId?: string; quoteCode?: string; itemNumber?: number; name?: string }): boolean => {
  const set = getDeletedProcurementItemKeys();
  if (set.size === 0) return false;
  if (item.id && set.has(item.id.toLowerCase())) return true;
  if (item.itemId && set.has(item.itemId.toLowerCase())) return true;
  if (item.quoteId && item.itemId && set.has(`${item.quoteId}_${item.itemId}`.toLowerCase())) return true;
  if (item.quoteCode && item.itemNumber !== undefined && set.has(`${item.quoteCode}#${item.itemNumber}`.toLowerCase())) return true;
  if (item.quoteCode && item.name && set.has(`${item.quoteCode}:::${normalizeSearchText(item.name)}`.toLowerCase())) return true;
  return false;
};

// ==============================================================================
// 15. GESTÃO DE DIVISÃO / FRACIONAMENTO DE COMPRAS (SPLIT PURCHASES)
// Permite desmembrar um item com quantidade > 1 em múltiplos lotes com fornecedores e fretes diferentes
// ==============================================================================

export interface ProcurementSplitPart {
  id: string; // ex: `${originalItemId}_split_1`
  quantity: number;
  batchNumber: number;
  quotedUnitPrice?: number;
  quotedTotalPrice?: number;
  quotedCostPrice?: number;
}

export interface ProcurementSplitConfig {
  originalItemId: string; // id do item base
  originalQuantity: number;
  quoteId?: string;
  quoteCode?: string;
  itemNumber?: number;
  itemName?: string;
  totalCostPrice?: number;
  totalSellingPrice?: number;
  parts: ProcurementSplitPart[];
  createdAt: string;
}

const PROCUREMENT_SPLITS_KEY = 'infodesk_procurement_splits_v1';

export const getProcurementSplits = (): Record<string, ProcurementSplitConfig> => {
  try {
    const raw = localStorage.getItem(PROCUREMENT_SPLITS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const saveProcurementSplit = (
  originalItemId: string,
  originalQuantity: number,
  firstPartQty: number,
  customPartsData?: {
    part1Cost?: number;
    part1Revenue?: number;
    part2Cost?: number;
    part2Revenue?: number;
    quoteId?: string;
    quoteCode?: string;
    itemNumber?: number;
    itemName?: string;
  },
  targetPartId?: string
): boolean => {
  if (!originalItemId || originalQuantity <= 0) return false;
  const firstQty = Number.isInteger(firstPartQty) ? firstPartQty : Number(firstPartQty.toFixed(3));
  const secondQty = Number((originalQuantity - firstQty).toFixed(3));
  if (firstQty <= 0 || secondQty <= 0) return false;

  try {
    const current = getProcurementSplits();
    const existing = current[originalItemId];

    if (targetPartId && existing && Array.isArray(existing.parts) && existing.parts.length > 0) {
      const targetIdx = existing.parts.findIndex(p => p.id === targetPartId);
      if (targetIdx === -1) return false;

      const targetPart = existing.parts[targetIdx];
      if (targetPart.quantity <= 1 || firstQty >= targetPart.quantity) return false;
      const remainingQty = targetPart.quantity - firstQty;

      // Gera sufixos únicos para nunca colidir com lotes já existentes ou já comprados
      let maxSuffix = existing.parts.reduce((max, p) => {
        const match = p.id.match(/_split_(\d+)$/);
        const num = match ? parseInt(match[1], 10) : 0;
        return num > max ? num : max;
      }, existing.parts.length);

      const newPart1: ProcurementSplitPart = {
        id: `${originalItemId}_split_${++maxSuffix}`,
        quantity: firstQty,
        batchNumber: 0,
        quotedCostPrice: customPartsData?.part1Cost !== undefined ? (firstQty > 0 ? Number((customPartsData.part1Cost / firstQty).toFixed(2)) : undefined) : targetPart.quotedCostPrice,
        quotedTotalPrice: customPartsData?.part1Revenue !== undefined ? Number(customPartsData.part1Revenue.toFixed(2)) : undefined,
        quotedUnitPrice: customPartsData?.part1Revenue !== undefined ? (firstQty > 0 ? Number((customPartsData.part1Revenue / firstQty).toFixed(2)) : undefined) : targetPart.quotedUnitPrice
      };

      const newPart2: ProcurementSplitPart = {
        id: `${originalItemId}_split_${++maxSuffix}`,
        quantity: remainingQty,
        batchNumber: 0,
        quotedCostPrice: customPartsData?.part2Cost !== undefined ? (remainingQty > 0 ? Number((customPartsData.part2Cost / remainingQty).toFixed(2)) : undefined) : targetPart.quotedCostPrice,
        quotedTotalPrice: customPartsData?.part2Revenue !== undefined ? Number(customPartsData.part2Revenue.toFixed(2)) : undefined,
        quotedUnitPrice: customPartsData?.part2Revenue !== undefined ? (remainingQty > 0 ? Number((customPartsData.part2Revenue / remainingQty).toFixed(2)) : undefined) : targetPart.quotedUnitPrice
      };

      const updatedParts = [
        ...existing.parts.slice(0, targetIdx),
        newPart1,
        newPart2,
        ...existing.parts.slice(targetIdx + 1)
      ].map((part, idx) => ({
        ...part,
        batchNumber: idx + 1
      }));

      current[originalItemId] = {
        ...existing,
        quoteId: existing.quoteId || customPartsData?.quoteId,
        quoteCode: existing.quoteCode || customPartsData?.quoteCode,
        itemNumber: existing.itemNumber ?? customPartsData?.itemNumber,
        itemName: existing.itemName || customPartsData?.itemName,
        parts: updatedParts
      };
    } else {
      current[originalItemId] = {
        originalItemId,
        originalQuantity,
        quoteId: customPartsData?.quoteId,
        quoteCode: customPartsData?.quoteCode,
        itemNumber: customPartsData?.itemNumber,
        itemName: customPartsData?.itemName,
        parts: [
          {
            id: `${originalItemId}_split_1`,
            quantity: firstQty,
            batchNumber: 1,
            quotedCostPrice: customPartsData?.part1Cost !== undefined ? (firstQty > 0 ? Number((customPartsData.part1Cost / firstQty).toFixed(2)) : undefined) : undefined,
            quotedTotalPrice: customPartsData?.part1Revenue !== undefined ? Number(customPartsData.part1Revenue.toFixed(2)) : undefined,
            quotedUnitPrice: customPartsData?.part1Revenue !== undefined ? (firstQty > 0 ? Number((customPartsData.part1Revenue / firstQty).toFixed(2)) : undefined) : undefined
          },
          {
            id: `${originalItemId}_split_2`,
            quantity: secondQty,
            batchNumber: 2,
            quotedCostPrice: customPartsData?.part2Cost !== undefined ? (secondQty > 0 ? Number((customPartsData.part2Cost / secondQty).toFixed(2)) : undefined) : undefined,
            quotedTotalPrice: customPartsData?.part2Revenue !== undefined ? Number(customPartsData.part2Revenue.toFixed(2)) : undefined,
            quotedUnitPrice: customPartsData?.part2Revenue !== undefined ? (secondQty > 0 ? Number((customPartsData.part2Revenue / secondQty).toFixed(2)) : undefined) : undefined
          }
        ],
        createdAt: new Date().toISOString()
      };
    }

    localStorage.setItem(PROCUREMENT_SPLITS_KEY, JSON.stringify(current));
    syncAppSyncKeyToCloud('procurement_splits_v1', current);
    window.dispatchEvent(new CustomEvent('infodesk_procurement_splits_changed'));
    return true;
  } catch (err) {
    console.error('Erro ao salvar split de compra:', err);
    return false;
  }
};

export const removeProcurementSplit = (originalItemId: string): void => {
  try {
    const current = getProcurementSplits();
    if (current[originalItemId]) {
      const parts = current[originalItemId].parts;
      delete current[originalItemId];
      localStorage.setItem(PROCUREMENT_SPLITS_KEY, JSON.stringify(current));
      syncAppSyncKeyToCloud('procurement_splits_v1', current);
      
      // Limpa registros de compra dos sub-itens fracionados caso existam
      parts.forEach(p => {
        removePurchasedProcurementRecord(p.id);
      });

      window.dispatchEvent(new CustomEvent('infodesk_procurement_splits_changed'));
    }
  } catch (err) {
    console.error('Erro ao remover split de compra:', err);
  }
};

// ==============================================================================
// 16. CACHE GLOBAL PERSISTENTE DE IMAGENS DE PRODUTOS (ALTO DESEMPENHO)
// ==============================================================================
const PRODUCT_IMAGES_CACHE_KEY = 'infodesk_product_images_cache_v1';
const MAX_IMAGE_CACHE_ENTRIES = 2500;

let inMemoryProductImageCache: Record<string, string> | null = null;
let imageCachePersistTimer: ReturnType<typeof setTimeout> | null = null;
let imageUpdateEventTimer: ReturnType<typeof setTimeout> | null = null;
let lastDispatchedImageDetail: any = null;

const persistImageCacheToDisk = () => {
  if (!inMemoryProductImageCache || typeof localStorage === 'undefined') return;
  try {
    const keys = Object.keys(inMemoryProductImageCache);
    if (keys.length > MAX_IMAGE_CACHE_ENTRIES) {
      // Poda os 20% mais antigos para manter o heap leve e evitar estouro de quota
      const trimmed: Record<string, string> = {};
      const keepKeys = keys.slice(Math.floor(keys.length * 0.2));
      keepKeys.forEach(k => {
        trimmed[k] = inMemoryProductImageCache![k];
      });
      inMemoryProductImageCache = trimmed;
    }
    localStorage.setItem(PRODUCT_IMAGES_CACHE_KEY, JSON.stringify(inMemoryProductImageCache));
  } catch (qErr) {
    console.warn('[Storage] Quota de imagens atingida. Aplicando poda forçada...', qErr);
    try {
      const keys = Object.keys(inMemoryProductImageCache);
      const trimmed: Record<string, string> = {};
      keys.slice(Math.floor(keys.length * 0.5)).forEach(k => {
        trimmed[k] = inMemoryProductImageCache![k];
      });
      inMemoryProductImageCache = trimmed;
      localStorage.setItem(PRODUCT_IMAGES_CACHE_KEY, JSON.stringify(trimmed));
    } catch {}
  }
};

export const getProductImageCache = (): Record<string, string> => {
  if (inMemoryProductImageCache) {
    return inMemoryProductImageCache;
  }
  try {
    const raw = (typeof localStorage !== 'undefined') ? localStorage.getItem(PRODUCT_IMAGES_CACHE_KEY) : null;
    inMemoryProductImageCache = raw ? JSON.parse(raw) : {};
    return inMemoryProductImageCache || {};
  } catch {
    inMemoryProductImageCache = {};
    return {};
  }
};

export const saveProductImageToCache = (
  identifier: { name?: string; partNumber?: string; sku?: string },
  imageUrl: string,
  onlyIfMissing: boolean = false
): void => {
  if (!imageUrl || (!identifier.name && !identifier.partNumber && !identifier.sku)) return;
  const cleanUrl = imageUrl.trim();
  // Aceita URLs de imagem e Data URLs de até 1.5MB (garantindo que qualquer foto colada seja indexada)
  if (!cleanUrl || (cleanUrl.startsWith('data:image/') && cleanUrl.length > 1500000)) return;

  try {
    const cache = getProductImageCache();
    let hasChanges = false;

    // 1. Chave por Part Number
    if (identifier.partNumber && identifier.partNumber.trim()) {
      const pnKey = `pn:${identifier.partNumber.trim().toLowerCase()}`;
      if ((!onlyIfMissing || !cache[pnKey]) && cache[pnKey] !== cleanUrl) {
        cache[pnKey] = cleanUrl;
        hasChanges = true;
      }
    }

    // 2. Chave por SKU
    if (identifier.sku && identifier.sku.trim()) {
      const skuKey = `sku:${identifier.sku.trim().toLowerCase()}`;
      if ((!onlyIfMissing || !cache[skuKey]) && cache[skuKey] !== cleanUrl) {
        cache[skuKey] = cleanUrl;
        hasChanges = true;
      }
    }

    // 3. Chave por Nome Normalizado
    if (identifier.name && identifier.name.trim()) {
      const normName = normalizeSearchText(identifier.name);
      if (normName && normName.length >= 3) {
        const nameKey = `name:${normName}`;
        if ((!onlyIfMissing || !cache[nameKey]) && cache[nameKey] !== cleanUrl) {
          cache[nameKey] = cleanUrl;
          hasChanges = true;
        }
      }
    }

    if (hasChanges) {
      // Se a imagem for Base64 (print colado), tenta offload assíncrono para o Supabase Storage
      // para substituí-la por uma URL pública HTTP permanente, economizando 99.9% de quota local
      if (cleanUrl.startsWith('data:image/') && cleanUrl.length > 5000) {
        const hint = identifier.partNumber || identifier.sku || identifier.name || 'print';
        uploadBase64ImageToSupabaseStorage(cleanUrl, hint).then(publicUrl => {
          if (publicUrl) {
            saveProductImageToCache(identifier, publicUrl, false);
          }
        }).catch(() => {});
      }

      // Debounce do salvamento em disco para evitar dezenas de I/O por segundo
      if (imageCachePersistTimer) clearTimeout(imageCachePersistTimer);
      imageCachePersistTimer = setTimeout(() => {
        persistImageCacheToDisk();
        imageCachePersistTimer = null;
      }, 250);

      // Debounce do evento global para evitar cascatas de re-render de componentes
      lastDispatchedImageDetail = {
        imageUrl: cleanUrl,
        name: identifier.name,
        partNumber: identifier.partNumber,
        sku: identifier.sku
      };

      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        if (imageUpdateEventTimer) clearTimeout(imageUpdateEventTimer);
        imageUpdateEventTimer = setTimeout(() => {
          try {
            window.dispatchEvent(new CustomEvent('infodesk_product_images_updated', {
              detail: lastDispatchedImageDetail
            }));
          } catch { /* noop */ }
          imageUpdateEventTimer = null;
        }, 200);
      }
    }
  } catch (err) {
    console.warn('Erro ao salvar imagem no cache persistente:', err);
  }
};

export const findProductImageInCache = (
  name?: string,
  partNumber?: string,
  sku?: string
): string | undefined => {
  try {
    const cache = getProductImageCache();
    if (!cache || Object.keys(cache).length === 0) return undefined;

    // 1. Prioridade máxima: Part Number exato
    if (partNumber) {
      const pnKey = `pn:${partNumber.trim().toLowerCase()}`;
      if (cache[pnKey]) return cache[pnKey];
    }

    // 2. Prioridade 2: SKU
    if (sku) {
      const skuKey = `sku:${sku.trim().toLowerCase()}`;
      if (cache[skuKey]) return cache[skuKey];
    }

    // 3. Prioridade 3: Nome Normalizado
    if (name) {
      const normName = normalizeSearchText(name);
      if (normName && normName.length >= 3) {
        const nameKey = `name:${normName}`;
        if (cache[nameKey]) return cache[nameKey];
      }
    }

    return undefined;
  } catch {
    return undefined;
  }
};

let hasRecoveredImagesThisSession = false;

/**
 * Resgate Ativo de Fotos de Orçamentos:
 * Vasculha propostas salvas, rascunhos em tela e backups para recuperar fotos coladas
 * de prints que porventura não tenham chegado ao catálogo geral.
 * Otimizado para executar apenas 1 vez por sessão da aba para economizar memória e I/O,
 * usando onlyIfMissing=true para NUNCA sobrescrever uma foto nova com foto de orçamento antigo.
 */
export const recoverProductImagesFromQuotes = (force: boolean = false): number => {
  if (hasRecoveredImagesThisSession && !force) return 0;
  hasRecoveredImagesThisSession = true;

  let recoveredCount = 0;
  try {
    // 1. Rascunho atual de tela (mais recente: prioridade máxima)
    const draft = getCurrentDraftQuote();
    if (draft && Array.isArray(draft.items)) {
      draft.items.forEach(it => {
        if (it.imageUrl && it.imageUrl.trim() && (it.name || it.partNumber)) {
          saveProductImageToCache({ name: it.name, partNumber: it.partNumber }, it.imageUrl.trim(), true);
          recoveredCount++;
        }
      });
    }

    // 2. Cotações salvas no histórico (apenas preenche se ainda não houver foto no cache)
    const quotes = getQuotes();
    if (Array.isArray(quotes)) {
      quotes.forEach(q => {
        (q.items || []).forEach(it => {
          if (it.imageUrl && it.imageUrl.trim() && (it.name || it.partNumber)) {
            saveProductImageToCache({ name: it.name, partNumber: it.partNumber }, it.imageUrl.trim(), true);
            recoveredCount++;
          }
        });
      });
    }

    // 3. Backups locais de itens de propostas (apenas preenche se ainda não houver foto no cache)
    if (typeof localStorage !== 'undefined') {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('infodesk_backup_items_')) {
          try {
            const raw = localStorage.getItem(k);
            if (raw) {
              const items = JSON.parse(raw);
              if (Array.isArray(items)) {
                items.forEach((it: any) => {
                  if (it && it.imageUrl && it.imageUrl.trim() && (it.name || it.partNumber)) {
                    saveProductImageToCache({ name: it.name, partNumber: it.partNumber }, it.imageUrl.trim(), true);
                    recoveredCount++;
                  }
                });
              }
            }
          } catch {}
        }
      }
    }
  } catch (err) {
    console.warn('Erro ao recuperar fotos dos orçamentos:', err);
  }
  return recoveredCount;
};

/**
 * Sincronização Retroativa & Permanente de Fotos de Cotações para o Catálogo:
 * Varre todos os produtos do catálogo que estão sem foto e injeta fotos
 * correspondentes encontradas em orçamentos anteriores ou no cache de prints.
 */
export const syncCatalogProductImagesFromQuotes = (
  products: Product[],
  quotes: Quote[]
): { updatedProducts: Product[]; updatedCount: number } => {
  if (!Array.isArray(products) || products.length === 0) {
    return { updatedProducts: products, updatedCount: 0 };
  }

  const imagesByPn = new Map<string, string>();
  const imagesBySku = new Map<string, string>();
  const imagesByName = new Map<string, string>();

  const registerImageCandidate = (name?: string, pn?: string, sku?: string, img?: string) => {
    if (!img || !img.trim()) return;
    const cleanImg = img.trim();
    if (pn && pn.trim()) {
      const k = pn.trim().toLowerCase();
      if (!imagesByPn.has(k)) imagesByPn.set(k, cleanImg);
    }
    if (sku && sku.trim()) {
      const k = sku.trim().toLowerCase();
      if (!imagesBySku.has(k)) imagesBySku.set(k, cleanImg);
    }
    if (name && name.trim()) {
      const norm = normalizeSearchText(name);
      if (norm && norm.length >= 3 && !imagesByName.has(norm)) {
        imagesByName.set(norm, cleanImg);
      }
    }
  };

  // 1. Coleta fotos existentes nas propostas do histórico
  if (Array.isArray(quotes)) {
    quotes.forEach(q => {
      (q.items || []).forEach(it => {
        if (it.imageUrl && it.imageUrl.trim()) {
          registerImageCandidate(it.name, it.partNumber, it.productId, it.imageUrl);
        }
      });
    });
  }

  // 2. Coleta fotos do cache de imagens indexadas
  try {
    const cache = getProductImageCache();
    Object.entries(cache).forEach(([k, imgUrl]) => {
      if (typeof imgUrl === 'string' && imgUrl.trim()) {
        const clean = imgUrl.trim();
        if (k.startsWith('pn:')) {
          const pn = k.replace('pn:', '');
          if (!imagesByPn.has(pn)) imagesByPn.set(pn, clean);
        } else if (k.startsWith('sku:')) {
          const sku = k.replace('sku:', '');
          if (!imagesBySku.has(sku)) imagesBySku.set(sku, clean);
        } else if (k.startsWith('name:')) {
          const nm = k.replace('name:', '');
          if (!imagesByName.has(nm)) imagesByName.set(nm, clean);
        }
      }
    });
  } catch { /* noop */ }

  let updatedCount = 0;
  const updatedProducts = products.map(p => {
    if (p.imageUrl && p.imageUrl.trim()) {
      saveProductImageToCache({ name: p.name, partNumber: p.partNumber, sku: p.sku }, p.imageUrl.trim(), true);
      return p;
    }

    const pnKey = (p.partNumber || '').trim().toLowerCase();
    const skuKey = (p.sku || '').trim().toLowerCase();
    const nameNorm = normalizeSearchText(p.name || '');

    const foundImage =
      (pnKey && imagesByPn.get(pnKey)) ||
      (skuKey && imagesBySku.get(skuKey)) ||
      (nameNorm && imagesByName.get(nameNorm)) ||
      findProductImageInCache(p.name, p.partNumber, p.sku);

    if (foundImage && foundImage.trim()) {
      updatedCount++;
      const resolvedImg = foundImage.trim();
      saveProductImageToCache({ name: p.name, partNumber: p.partNumber, sku: p.sku }, resolvedImg, false);
      return {
        ...p,
        imageUrl: resolvedImg,
        lastUpdated: new Date().toISOString()
      };
    }

    return p;
  });

  return { updatedProducts, updatedCount };
};

/**
 * Restauração & Reconstituição Automática do Catálogo Completo:
 * Vasculha propostas salvas no histórico, rascunhos em tela, compras diretas e backups locais
 * para recuperar e reinjetar no catálogo todos os produtos que já foram orçados, com fotos,
 * part numbers, custos e categorias originais.
 */
export const restoreCatalogFromQuotesAndBackups = (
  existingProducts: Product[] = []
): { products: Product[]; addedCount: number } => {
  const currentList = Array.isArray(existingProducts) ? [...existingProducts] : [];
  const seenPns = new Set<string>();
  const seenNames = new Set<string>();
  const seenSkus = new Set<string>();

  currentList.forEach(p => {
    const pn = (p.partNumber || '').trim().toLowerCase();
    const sku = (p.sku || '').trim().toLowerCase();
    const name = normalizeSearchText(p.name || '');
    if (pn && pn.length >= 3) seenPns.add(pn);
    if (sku && !sku.startsWith('inf-auto-')) seenSkus.add(sku);
    if (name && name.length >= 3) seenNames.add(name);
  });

  let addedCount = 0;
  const newProducts: Product[] = [];

  const processItem = (it: any) => {
    if (!it || !it.name || typeof it.name !== 'string' || !it.name.trim()) return;
    const cleanName = it.name.trim();
    if (cleanName.length < 3) return;

    // Se o produto foi excluído pelo usuário, NUNCA restaura!
    if (isProductDeleted({
      id: it.productId || it.id,
      name: cleanName,
      sku: it.sku,
      partNumber: it.partNumber
    })) {
      return;
    }

    const nameKey = normalizeSearchText(cleanName);
    const pn = (it.partNumber || '').trim().toLowerCase();
    const sku = (it.sku || '').trim().toLowerCase();

    // Se já existe no catálogo pelo Part Number, SKU ou Nome normalizado, ignora
    if (pn && pn.length >= 3 && seenPns.has(pn)) return;
    if (sku && !sku.startsWith('inf-auto-') && seenSkus.has(sku)) return;
    if (nameKey && nameKey.length >= 3 && seenNames.has(nameKey)) return;

    // Resgata foto do item ou do cache persistente
    const img = it.imageUrl || findProductImageInCache(cleanName, it.partNumber, it.sku);

    const safeNameHash = cleanName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
    const safeSku = it.sku || (it.partNumber ? it.partNumber.toUpperCase() : `INF-${safeNameHash || 'AUTO'}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`);

    const newProd: Product = {
      id: it.productId && it.productId.length >= 10 ? it.productId : (it.id && it.id.length >= 10 ? it.id : `prod-recov-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`),
      sku: safeSku,
      partNumber: it.partNumber || '',
      ncm: it.ncm || '',
      name: cleanName,
      description: '',
      category: normalizeToOfficialCategory(it.category || 'Informática, Hardware & Periféricos'),
      costPrice: Number(it.costPrice) || Number(it.unitPrice) || Number(it.actualCostPrice) || Number(it.actualUnitCostPrice) || 0,
      unit: it.unit || 'Un.',
      supplier: it.supplier || '',
      sourceUrl: it.sourceUrl || '',
      dollarPrice: it.dollarPrice,
      dollarSurchargePercent: it.dollarSurchargePercent,
      stock: 0,
      imageUrl: (typeof img === 'string') ? img.trim() : '',
      lastUpdated: it.lastUpdated || new Date().toISOString()
    };

    if (isProductDeleted(newProd)) return;

    if (pn && pn.length >= 3) seenPns.add(pn);
    if (sku && !sku.startsWith('inf-auto-')) seenSkus.add(sku);
    if (nameKey && nameKey.length >= 3) seenNames.add(nameKey);

    newProducts.push(newProd);
    addedCount++;
  };

  // 1. Vasculha propostas salvas no histórico local
  try {
    const quotes = getQuotes();
    if (Array.isArray(quotes)) {
      quotes.forEach(q => {
        if (Array.isArray(q.items)) {
          q.items.forEach(processItem);
        }
      });
    }
  } catch (err) {
    console.warn('[Storage] Falha ao recuperar produtos de orçamentos:', err);
  }

  // 2. Vasculha rascunho atual de tela
  try {
    const draft = getCurrentDraftQuote();
    if (draft && Array.isArray(draft.items)) {
      draft.items.forEach(processItem);
    }
  } catch {}

  // 3. Vasculha compras diretas salvas
  try {
    const directPurchases = getDirectPurchases();
    if (Array.isArray(directPurchases)) {
      directPurchases.forEach(dp => {
        const itemAny = dp as any;
        processItem({
          id: dp.id,
          productId: dp.productId,
          name: dp.name,
          partNumber: dp.partNumber,
          category: itemAny.category,
          costPrice: itemAny.costPrice || dp.quotedCostPrice || dp.actualCostPrice || dp.actualUnitCostPrice,
          unit: dp.unit,
          imageUrl: dp.imageUrl,
          supplier: dp.supplier
        });
      });
    }
  } catch {}

  // 4. Vasculha chaves de backup infodesk_backup_items_* no localStorage
  if (typeof localStorage !== 'undefined') {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('infodesk_backup_items_')) {
          const raw = localStorage.getItem(k);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              parsed.forEach(processItem);
            }
          }
        }
      }
    } catch {}
  }

  if (addedCount > 0) {
    const combined = [...currentList, ...newProducts];
    saveProducts(combined);
    syncBatchProductsToSupabase(newProducts).catch(() => {});
    console.log(`[Storage] 🎉 Restauração concluída: ${addedCount} produto(s) histórico(s) resgatados para o catálogo! Total agora: ${combined.length}`);
    return { products: combined, addedCount };
  }

  return { products: currentList, addedCount: 0 };
};

// ==============================================================================
// 17. KITS COMERCIAIS & MEMÓRIA DE PREÇO POR CLIENTE
// ==============================================================================
const KITS_KEY = 'infodesk_quote_kits_v1';

export const getQuoteKits = (): QuoteKit[] => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KITS_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.warn('Erro ao carregar kits comerciais:', err);
  }
  return [];
};

export const saveQuoteKit = (kit: QuoteKit): void => {
  if (!kit || !kit.name) return;
  if (typeof localStorage === 'undefined') return;
  try {
    const kits = getQuoteKits();
    const idx = kits.findIndex(k => k.id === kit.id);
    let next: QuoteKit[];
    if (idx >= 0) {
      next = [...kits];
      next[idx] = { ...kit, updatedAt: new Date().toISOString() };
    } else {
      next = [{ ...kit, createdAt: kit.createdAt || new Date().toISOString() }, ...kits];
    }
    localStorage.setItem(KITS_KEY, JSON.stringify(next));
    syncAppSyncKeyToCloud('quote_kits_v1', next);
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('infodesk_kits_changed'));
    }
  } catch (err) {
    console.warn('Erro ao salvar kit comercial:', err);
  }
};

export const deleteQuoteKit = (kitId: string): void => {
  if (!kitId) return;
  if (typeof localStorage === 'undefined') return;
  try {
    const kits = getQuoteKits().filter(k => k.id !== kitId);
    localStorage.setItem(KITS_KEY, JSON.stringify(kits));
    syncAppSyncKeyToCloud('quote_kits_v1', kits);
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('infodesk_kits_changed'));
    }
  } catch (err) {
    console.warn('Erro ao excluir kit comercial:', err);
  }
};

/**
 * Consulta o último preço praticado para um produto específico para determinado cliente
 */
export const getLastPriceForClient = (
  clientCompany: string,
  identifier: { name?: string; partNumber?: string; sku?: string },
  sourceQuotes?: Quote[]
): { unitPrice: number; markupPercent: number; date: string; quoteCode: string; quantity: number } | null => {
  if (!clientCompany || !clientCompany.trim()) return null;
  const cleanClient = normalizeSearchText(clientCompany);
  if (!cleanClient) return null;

  const targetPn = (identifier.partNumber || '').trim().toLowerCase();
  const targetSku = (identifier.sku || '').trim().toLowerCase();
  const targetName = normalizeSearchText(identifier.name || '');

  if (!targetPn && !targetSku && (!targetName || targetName.length < 3)) return null;

  try {
    const allQuotes = (sourceQuotes && sourceQuotes.length > 0) ? sourceQuotes : getQuotes();
    // Filtra propostas daquele cliente ordenadas da mais recente para a mais antiga
    const clientQuotes = allQuotes
      .filter(q => {
        if (!q.clientCompany) return false;
        const qClient = normalizeSearchText(q.clientCompany);
        return qClient === cleanClient || qClient.includes(cleanClient) || cleanClient.includes(qClient);
      })
      .sort((a, b) => new Date(b.date || b.updatedAt || 0).getTime() - new Date(a.date || a.updatedAt || 0).getTime());

    for (const q of clientQuotes) {
      if (!q.items || !Array.isArray(q.items)) continue;
      for (const it of q.items) {
        if (!it.unitPrice || it.unitPrice <= 0) continue;

        const itPn = (it.partNumber || '').trim().toLowerCase();
        const itName = normalizeSearchText(it.name || '');

        let match = false;
        if (targetPn && itPn && targetPn.length >= 3 && itPn === targetPn) {
          match = true;
        } else if (targetName && itName && targetName.length >= 4 && (itName === targetName || itName.includes(targetName) || targetName.includes(itName))) {
          match = true;
        }

        if (match) {
          return {
            unitPrice: it.unitPrice,
            markupPercent: it.markupPercent ?? 23.5,
            date: q.date || (q.updatedAt ? q.updatedAt.split('T')[0] : 'Recente'),
            quoteCode: q.code || '',
            quantity: it.quantity || 1
          };
        }
      }
    }
  } catch (err) {
    console.warn('Erro ao consultar histórico de preço do cliente:', err);
  }

  return null;
};

// ==============================================================================
// 18. RECUPERAÇÃO DE PROPOSTAS E RASCUNHOS EXCLUÍDOS / LIXEIRA DE SEGURANÇA
// ==============================================================================
export interface RecoveredCandidate {
  id: string;
  code: string;
  clientCompany: string;
  clientName?: string;
  date: string;
  itemsCount: number;
  totalAmount: number;
  source: 'backup_items' | 'draft_memory' | 'tombstone_quotes' | 'manual_analyses';
  sourceLabel: string;
  quote: Quote;
}

export const scanAndRecoverDeletedQuotes = (searchTerm?: string): RecoveredCandidate[] => {
  if (typeof localStorage === 'undefined') return [];
  const results: RecoveredCandidate[] = [];
  const seenIds = new Set<string>();
  const cleanTerm = (searchTerm || '').trim().toLowerCase();

  const matchesTerm = (text: any): boolean => {
    if (!cleanTerm) return true;
    if (!text) return false;
    return String(text).toLowerCase().includes(cleanTerm);
  };

  // 1. Vasculha infodesk_current_draft_quote
  try {
    const rawDraft = localStorage.getItem(CURRENT_DRAFT_QUOTE_KEY);
    if (rawDraft) {
      const draft = JSON.parse(rawDraft);
      if (draft && (draft.clientCompany || (draft.items && draft.items.length > 0))) {
        const matches = matchesTerm(draft.clientCompany) ||
          matchesTerm(draft.contactPerson) ||
          matchesTerm(draft.code) ||
          (draft.items || []).some((it: any) => matchesTerm(it.name) || matchesTerm(it.description));

        if (matches) {
          const qId = draft.id || 'draft-recovered';
          if (!seenIds.has(qId)) {
            seenIds.add(qId);
            results.push({
              id: qId,
              code: draft.code || 'Rascunho do Editor',
              clientCompany: draft.clientCompany || 'Cliente Não Informado',
              clientName: draft.contactPerson,
              date: draft.date || draft.updatedAt || new Date().toISOString(),
              itemsCount: (draft.items || []).length,
              totalAmount: draft.totalAmount || (draft.items || []).reduce((acc: number, it: any) => acc + (it.totalPrice || 0), 0),
              source: 'draft_memory',
              sourceLabel: 'Rascunho Ativo em Memória',
              quote: draft
            });
          }
        }
      }
    }
  } catch {}

  // 2. Vasculha infodesk_quotes mesmo que filtrado por tombstone
  try {
    const rawQuotes = localStorage.getItem(QUOTES_KEY);
    if (rawQuotes) {
      const list = JSON.parse(rawQuotes);
      if (Array.isArray(list)) {
        list.forEach(q => {
          const isDeleted = isQuoteDeleted(q);
          const matches = matchesTerm(q.clientCompany) ||
            matchesTerm(q.contactPerson) ||
            matchesTerm(q.code) ||
            (q.items || []).some((it: any) => matchesTerm(it.name) || matchesTerm(it.description));

          if (matches) {
            const qId = q.id || q.code || Math.random().toString();
            if (!seenIds.has(qId)) {
              seenIds.add(qId);
              results.push({
                id: qId,
                code: q.code || 'Sem Código',
                clientCompany: q.clientCompany || 'Cliente Não Informado',
                clientName: q.contactPerson,
                date: q.date || q.updatedAt || new Date().toISOString(),
                itemsCount: (q.items || []).length,
                totalAmount: q.totalAmount || 0,
                source: 'tombstone_quotes',
                sourceLabel: isDeleted ? 'Proposta Excluída (Marcada para Descarte)' : 'Proposta no Histórico',
                quote: q
              });
            }
          }
        });
      }
    }
  } catch {}

  // 3. Vasculha chaves infodesk_backup_items_*
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('infodesk_backup_items_')) {
        const raw = localStorage.getItem(k);
        if (raw) {
          const items: QuoteItem[] = JSON.parse(raw);
          if (Array.isArray(items) && items.length > 0) {
            const rawKey = k.replace('infodesk_backup_items_', '');
            const cleanKeyFormatted = rawKey.replace(/_/g, ' ');
            const matchesKey = matchesTerm(cleanKeyFormatted);
            const matchesItems = items.some(it => matchesTerm(it.name) || matchesTerm(it.description) || matchesTerm(it.supplier));

            if (matchesKey || matchesItems) {
              const qId = `backup-${rawKey}`;
              if (!seenIds.has(qId)) {
                seenIds.add(qId);
                const totalAmt = items.reduce((acc, it) => acc + (it.totalPrice || (it.unitPrice || 0) * (it.quantity || 1)), 0);
                
                const reconstituted: Quote = {
                  id: `recov-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                  code: cleanKeyFormatted.startsWith('SC') ? cleanKeyFormatted : `REC ${cleanKeyFormatted}`,
                  clientCompany: cleanTerm ? cleanTerm.toUpperCase() : 'Cliente Recuperado',
                  date: new Date().toISOString().split('T')[0],
                  status: 'draft',
                  items,
                  totalAmount: Number(totalAmt.toFixed(2)),
                  paymentTerms: '28 DDL',
                  deliveryTime: '5 a 7 dias úteis',
                  validityDays: '10 dias',
                  updatedAt: new Date().toISOString()
                } as any;

                results.push({
                  id: qId,
                  code: reconstituted.code || cleanKeyFormatted,
                  clientCompany: reconstituted.clientCompany,
                  date: reconstituted.date,
                  itemsCount: items.length,
                  totalAmount: reconstituted.totalAmount,
                  source: 'backup_items',
                  sourceLabel: `Backup Local de Itens (${cleanKeyFormatted})`,
                  quote: reconstituted
                });
              }
            }
          }
        }
      }
    }
  } catch {}

  // 4. Vasculha infodesk_manual_analyses
  try {
    const rawAnalyses = localStorage.getItem(MANUAL_ANALYSES_KEY);
    if (rawAnalyses) {
      const analyses = JSON.parse(rawAnalyses);
      if (Array.isArray(analyses)) {
        analyses.forEach((a, aIdx) => {
          const matches = matchesTerm(a.clientName) ||
            matchesTerm(a.clientCompany) ||
            matchesTerm(a.rawText) ||
            (a.items || []).some((it: any) => matchesTerm(it.name) || matchesTerm(it.description));

          if (matches) {
            const qId = a.id || `analysis-${aIdx}`;
            if (!seenIds.has(qId)) {
              seenIds.add(qId);
              const items = a.items || [];
              const totalAmt = items.reduce((acc: number, it: any) => acc + (it.totalPrice || 0), 0);
              
              const reconstituted: Quote = {
                id: `recov-analysis-${Date.now()}-${aIdx}`,
                code: a.quoteCode || `RASC ${aIdx + 1}`,
                clientCompany: a.clientCompany || (cleanTerm ? cleanTerm.toUpperCase() : 'Cliente Análise'),
                contactPerson: a.clientName || '',
                date: a.createdAt ? a.createdAt.split('T')[0] : new Date().toISOString().split('T')[0],
                status: 'draft',
                items,
                totalAmount: Number(totalAmt.toFixed(2)),
                updatedAt: new Date().toISOString()
              } as any;

              results.push({
                id: qId,
                code: reconstituted.code,
                clientCompany: reconstituted.clientCompany,
                clientName: a.clientName || '',
                date: reconstituted.date,
                itemsCount: items.length,
                totalAmount: reconstituted.totalAmount,
                source: 'manual_analyses',
                sourceLabel: 'Análise de Entrada / Solicitação',
                quote: reconstituted
              });
            }
          }
        });
      }
    }
  } catch {}

  return results;
};

export const restoreRecoveredQuote = (quoteToRestore: Quote): Quote => {
  if (typeof localStorage === 'undefined') return quoteToRestore;
  try {
    if (quoteToRestore.code) unblockQuoteCode(quoteToRestore.code);
    if (quoteToRestore.id) unblockQuoteCode(undefined, quoteToRestore.id);

    const cleanQuote: Quote = {
      ...quoteToRestore,
      status: 'draft',
      updatedAt: new Date().toISOString()
    };

    if (cleanQuote.code) saveQuoteItemsBackup(cleanQuote.code, cleanQuote.items || []);
    if (cleanQuote.id) saveQuoteItemsBackup(cleanQuote.id, cleanQuote.items || []);

    const raw = localStorage.getItem(QUOTES_KEY);
    let existingList: Quote[] = [];
    if (raw) {
      try { existingList = JSON.parse(raw); } catch {}
    }
    
    const filtered = existingList.filter(q => q.id !== cleanQuote.id && (!cleanQuote.code || q.code !== cleanQuote.code));
    const nextList = [cleanQuote, ...filtered];
    saveQuotes(nextList);

    return cleanQuote;
  } catch (err) {
    console.error('Erro ao restaurar orçamento recuperado:', err);
    return quoteToRestore;
  }
};

export const permanentlyDeleteRecoveredCandidate = async (candidate: RecoveredCandidate): Promise<void> => {
  if (typeof localStorage === 'undefined') return;
  try {
    const q = candidate.quote;
    const code = q?.code || candidate.code;
    const id = q?.id || candidate.id;

    // 1. Garante que fique gravado no tombstone permanente para evitar ressurreição por sincronização
    if (code) recordDeletedQuoteCode(code, id);
    if (id) recordDeletedQuoteId(id);

    // 2. Remove de infodesk_quotes
    const rawQuotes = localStorage.getItem(QUOTES_KEY);
    if (rawQuotes) {
      try {
        const list: Quote[] = JSON.parse(rawQuotes);
        if (Array.isArray(list)) {
          const next = list.filter(item => {
            if (id && item.id === id) return false;
            if (code && item.code && item.code.trim().toUpperCase() === code.trim().toUpperCase()) return false;
            return true;
          });
          localStorage.setItem(QUOTES_KEY, JSON.stringify(next));
        }
      } catch {}
    }

    // 3. Remove chaves de backup infodesk_backup_items_*
    if (code) {
      const cleanCode = code.trim();
      localStorage.removeItem(`infodesk_backup_items_${cleanCode}`);
      localStorage.removeItem(`infodesk_backup_items_${cleanCode.replace(/\s+/g, '_')}`);
      localStorage.removeItem(`infodesk_backup_items_${cleanCode.replace(/[\s\-_]/g, '')}`);
    }
    if (id) {
      localStorage.removeItem(`infodesk_backup_items_${id}`);
    }
    if (candidate.id && candidate.id.startsWith('backup-')) {
      const rawKey = candidate.id.replace('backup-', '');
      localStorage.removeItem(`infodesk_backup_items_${rawKey}`);
    }

    // Varredura rigorosa para eliminar qualquer fragmento de backup local com o código ou ID
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('infodesk_backup_items_')) {
        const keySuffix = k.replace('infodesk_backup_items_', '');
        if ((code && keySuffix.toLowerCase().includes(code.trim().toLowerCase())) || 
            (id && keySuffix.includes(id))) {
          localStorage.removeItem(k);
        }
      }
    }

    // 4. Se for o rascunho em edição ativa no editor, limpa
    try {
      const rawDraft = localStorage.getItem(CURRENT_DRAFT_QUOTE_KEY);
      if (rawDraft) {
        const draft = JSON.parse(rawDraft);
        if ((id && draft?.id === id) || (code && draft?.code === code)) {
          localStorage.removeItem(CURRENT_DRAFT_QUOTE_KEY);
        }
      }
    } catch {}

    // 5. Se for proveniente de solicitações/análises de entrada, purga do armazenamento local
    try {
      const rawAnalyses = localStorage.getItem(MANUAL_ANALYSES_KEY);
      if (rawAnalyses) {
        const analyses = JSON.parse(rawAnalyses);
        if (Array.isArray(analyses)) {
          const next = analyses.filter((a: any) => {
            if (a.id === id || a.id === candidate.id) return false;
            if (code && a.quoteCode === code) return false;
            return true;
          });
          localStorage.setItem(MANUAL_ANALYSES_KEY, JSON.stringify(next));
        }
      }
    } catch {}

    // 6. Exclui de vez do banco de dados oficial (Supabase)
    await deleteQuoteFromSupabase(code, id);
    if (candidate.source === 'manual_analyses' || (id && id.startsWith('recov-analysis-'))) {
      await deleteIncomingEmailFromSupabase(id);
    }
  } catch (err) {
    console.error('Erro ao excluir permanentemente o candidato da lixeira:', err);
    throw err;
  }
};

export const permanentlyDeleteAllRecoveredCandidates = async (candidates: RecoveredCandidate[]): Promise<void> => {
  for (const cand of candidates) {
    await permanentlyDeleteRecoveredCandidate(cand);
  }
};

// ==============================================================================
// 23. CACHE PERSISTENTE DE ORIGEM EM DÓLAR (US$ + % ACRÉSCIMO)
// ==============================================================================
const PRODUCT_DOLLAR_META_KEY = 'infodesk_product_dollar_meta_v1';

export interface ProductDollarMeta {
  dollarPrice: number;
  dollarSurchargePercent?: number;
  updatedAt: string;
}

function buildDollarMetaKeys(prod: { id?: string; sku?: string; partNumber?: string; name?: string }): string[] {
  const keys: string[] = [];
  if (prod.id && String(prod.id).trim()) keys.push(`id:${String(prod.id).trim()}`);
  const pn = (prod.partNumber || '').trim().toLowerCase();
  if (pn && pn.length >= 3) keys.push(`pn:${pn}`);
  const sku = (prod.sku || '').trim().toLowerCase();
  if (sku && !sku.startsWith('inf-auto-')) keys.push(`sku:${sku}`);
  const normName = normalizeSearchText(prod.name || '');
  if (normName && normName.length >= 3) keys.push(`name:${normName}`);
  return keys;
}

export const saveProductDollarMetaToCache = (
  prod: { id?: string; sku?: string; partNumber?: string; name?: string },
  dollarPrice?: number,
  dollarSurchargePercent?: number
): void => {
  if (typeof localStorage === 'undefined' || !prod) return;
  const priceNum = Number(dollarPrice);
  if (!priceNum || priceNum <= 0) return;

  try {
    const raw = localStorage.getItem(PRODUCT_DOLLAR_META_KEY);
    const map: Record<string, ProductDollarMeta> = raw ? JSON.parse(raw) : {};
    const entry: ProductDollarMeta = {
      dollarPrice: Number(priceNum.toFixed(4)),
      dollarSurchargePercent: dollarSurchargePercent !== undefined && Number(dollarSurchargePercent) > 0
        ? Number(dollarSurchargePercent)
        : undefined,
      updatedAt: new Date().toISOString()
    };
    const keys = buildDollarMetaKeys(prod);
    if (keys.length === 0) return;
    keys.forEach(k => { map[k] = entry; });
    localStorage.setItem(PRODUCT_DOLLAR_META_KEY, JSON.stringify(map));
    syncAppSyncKeyToCloud('product_dollar_meta_v1', map);
  } catch { /* ignore */ }
};

const appSyncCloudTimers: Record<string, any> = {};

function syncAppSyncKeyToCloud(key: string, value: any): void {
  if (typeof window === 'undefined') return;
  if (appSyncCloudTimers[key]) {
    clearTimeout(appSyncCloudTimers[key]);
  }
  appSyncCloudTimers[key] = setTimeout(() => {
    import('../services/supabase')
      .then(({ saveAppSyncStateToSupabase }) => saveAppSyncStateToSupabase(key, value))
      .catch((err) => {
        if (key === 'procurement_purchases_v1' || key === 'procurement_splits_v1') {
          reportError('Falha ao Sincronizar Compras na Nuvem', err, `syncAppSyncKeyToCloud - ${key}`);
        }
      });
  }, 350);
}

export const applyRemoteAppSyncState = (remoteState: Record<string, any> | null | undefined): void => {
  if (!remoteState || typeof localStorage === 'undefined') return;
  try {
    if (remoteState.procurement_splits_v1 && typeof remoteState.procurement_splits_v1 === 'object') {
      const local = getProcurementSplits();
      const merged = { ...remoteState.procurement_splits_v1, ...local };
      localStorage.setItem(PROCUREMENT_SPLITS_KEY, JSON.stringify(merged));
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('infodesk_procurement_splits_changed'));
    }
    if (Array.isArray(remoteState.quote_kits_v1)) {
      const local = getQuoteKits();
      const map = new Map<string, QuoteKit>();
      remoteState.quote_kits_v1.forEach((k: QuoteKit) => { if (k?.id) map.set(k.id, k); });
      local.forEach(k => { if (k?.id) map.set(k.id, k); });
      localStorage.setItem(KITS_KEY, JSON.stringify(Array.from(map.values())));
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('infodesk_kits_changed'));
    }
    if (remoteState.company_prefixes_v1 && typeof remoteState.company_prefixes_v1 === 'object') {
      const local = getCompanyPrefixesMap();
      const merged = { ...remoteState.company_prefixes_v1, ...local };
      localStorage.setItem(COMPANY_PREFIXES_KEY, JSON.stringify(merged));
    }
    if (Array.isArray(remoteState.manual_analyses_v1)) {
      const local = getManualAnalyses();
      const map = new Map<string, IncomingEmail>();
      remoteState.manual_analyses_v1.forEach((a: IncomingEmail) => { if (a?.id) map.set(a.id, a); });
      local.forEach(a => { if (a?.id) map.set(a.id, a); });
      localStorage.setItem(MANUAL_ANALYSES_KEY, JSON.stringify(Array.from(map.values()).slice(0, 100)));
    }
    if (remoteState.procurement_purchases_v1 && typeof remoteState.procurement_purchases_v1 === 'object') {
      const local = getPurchasedProcurementRecords();
      const merged: Record<string, ProcurementPurchaseRecord> = {};
      Object.entries(remoteState.procurement_purchases_v1 as Record<string, ProcurementPurchaseRecord>).forEach(([k, r]) => {
        if (r) merged[k] = sanitizePurchaseRecordForStorage(r);
      });
      Object.entries(local).forEach(([k, locRec]) => {
        const remRec = merged[k];
        if (!remRec || locRec?.purchaseStatus === 'purchased' || locRec?.purchaseStatus === 'delivered' || remRec?.purchaseStatus !== 'purchased') {
          merged[k] = sanitizePurchaseRecordForStorage(locRec);
        }
      });
      inMemoryProcurementPurchases = merged;
      try {
        localStorage.setItem(PROCUREMENT_PURCHASES_KEY, JSON.stringify(merged));
      } catch { /* fallback em memória já atualizado */ }
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('infodesk_procurement_purchases_changed'));
    }
    if (remoteState.product_dollar_meta_v1 && typeof remoteState.product_dollar_meta_v1 === 'object') {
      const raw = localStorage.getItem(PRODUCT_DOLLAR_META_KEY);
      const local = raw ? JSON.parse(raw) : {};
      const merged = { ...remoteState.product_dollar_meta_v1, ...local };
      localStorage.setItem(PRODUCT_DOLLAR_META_KEY, JSON.stringify(merged));
    }
    if (remoteState.deleted_quotes_v1 && typeof remoteState.deleted_quotes_v1 === 'object') {
      const remoteIds: string[] = Array.isArray(remoteState.deleted_quotes_v1.ids) ? remoteState.deleted_quotes_v1.ids : [];
      const remoteCodes: string[] = Array.isArray(remoteState.deleted_quotes_v1.codes) ? remoteState.deleted_quotes_v1.codes : [];
      if (remoteIds.length > 0) {
        const mergedIds = Array.from(new Set([...Array.from(getDeletedQuoteIds()), ...remoteIds]));
        localStorage.setItem(DELETED_QUOTE_IDS_KEY, JSON.stringify(mergedIds));
      }
      if (remoteCodes.length > 0) {
        const mergedCodes = Array.from(new Set([
          ...Array.from(getDeletedQuoteCodes()),
          ...remoteCodes.map(c => String(c || '').trim().toUpperCase()).filter(c => c && !c.includes('006342') && !c.includes('6342'))
        ]));
        localStorage.setItem(DELETED_QUOTE_CODES_KEY, JSON.stringify(mergedCodes));
      }
    }
  } catch (err) {
    console.warn('Erro ao aplicar estado sincronizado da nuvem:', err);
  }
};

export const findProductDollarMetaInCache = (
  prod: { id?: string; sku?: string; partNumber?: string; name?: string }
): ProductDollarMeta | null => {
  if (typeof localStorage === 'undefined' || !prod) return null;
  try {
    const raw = localStorage.getItem(PRODUCT_DOLLAR_META_KEY);
    if (!raw) return null;
    const map: Record<string, ProductDollarMeta> = JSON.parse(raw);
    const keys = buildDollarMetaKeys(prod);
    for (const k of keys) {
      if (map[k] && map[k].dollarPrice > 0) {
        return map[k];
      }
    }
    return null;
  } catch {
    return null;
  }
};




