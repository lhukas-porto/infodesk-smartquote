import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { QuoteBuilder } from './components/QuoteBuilder';
import { EmailSendModal } from './components/EmailSendModal';
import { SettingsModal } from './components/SettingsModal';
import { GlobalCommandBarModal } from './components/GlobalCommandBarModal';
import { LoginView } from './components/LoginView';
import { 
  isSameDay, 
  parseQuoteTimestamp, 
  updateDraftQuotesToToday 
} from './utils/dateUtils';

import { lazyWithRetry, startAutoVersionWatcher } from './utils/lazyWithRetry';

// Code-Splitting dinâmico com lazyWithRetry para tolerância contra atualizações de versão (deploys)
const CatalogView = lazyWithRetry(() => import('./components/CatalogView').then(m => ({ default: m.CatalogView })));
const InboxView = lazyWithRetry(() => import('./components/InboxView').then(m => ({ default: m.InboxView })));
const QuotePreview = lazyWithRetry(() => import('./components/QuotePreview').then(m => ({ default: m.QuotePreview })));
const SentHistoryView = lazyWithRetry(() => import('./components/SentHistoryView').then(m => ({ default: m.SentHistoryView })));
const PriceScannerView = lazyWithRetry(() => import('./components/PriceScannerView').then(m => ({ default: m.PriceScannerView })));
const ClientManagementView = lazyWithRetry(() => import('./components/ClientManagementView').then(m => ({ default: m.ClientManagementView })));
const ManualAnalysesView = lazyWithRetry(() => import('./components/ManualAnalysesView').then(m => ({ default: m.ManualAnalysesView })));
const ProcurementView = lazyWithRetry(() => import('./components/ProcurementView').then(m => ({ default: m.ProcurementView })));
const DashboardView = lazyWithRetry(() => import('./components/DashboardView').then(m => ({ default: m.DashboardView })));

const TabLoadingFallback: React.FC = () => (
  <div className="flex flex-col items-center justify-center min-h-[45vh] p-8 text-center animate-in fade-in duration-150">
    <div className="w-9 h-9 border-3 border-sky-100 border-t-sky-600 rounded-full animate-spin mb-3 shadow-xs" />
    <span className="text-xs font-semibold text-slate-700 tracking-wide uppercase">Carregando Módulo</span>
    <span className="text-xs text-slate-400 mt-0.5">Infodesk SmartQuote</span>
  </div>
);
import { 
  CompanySettings, 
  IncomingEmail, 
  Product, 
  Quote, 
  QuoteItem,
  ClientCompany,
  ClientContact 
} from './types';
import { 
  getEmails, 
  getProducts, 
  deduplicateProductsList,
  getQuotes, 
  getSettings, 
  saveEmails, 
  saveProducts, 
  mergeRemoteProductsWithLocal,
  saveQuotes, 
  saveSettings,
  registerOrUpdateClient,
  sanitizeEmailObject,
  getClientCompanies,
  saveClientCompanies,
  getCurrentDraftQuote,
  saveCurrentDraftQuote,
  getSavedActiveTab,
  saveActiveTab,
  getManualAnalyses,
  saveManualAnalyses,
  applyRemoteAppSyncState,
  getQuoteItemsBackup,
  saveQuoteItemsBackup,
  getRegisteredCategories,
  saveRegisteredCategoriesList,
  getRegisteredUnits,
  saveRegisteredUnitsList,
  deduplicateCompanyContacts,
  getDeletedContactIds,
  recordDeletedContactId,
  getDeletedCompanyIds,
  recordDeletedCompanyId,
  isBlockedOrTestCompany,
  getRegisteredPaymentMethods,
  saveRegisteredPaymentMethodsList,
  getDirectPurchases,
  saveDirectPurchases,
  getDeletedDirectPurchaseIds,
  getDeletedCategories,
  getDeletedUnits,
  getDeletedPaymentMethods,
  isProductDeleted,
  unrecordDeletedProduct,
  isBlockedOrTestQuote,
  isQuoteDeleted,
  getDeletedQuoteCodes,
  getDeletedQuoteIds,
  recordDeletedQuoteCode,
  recordDeletedQuoteId,
  getPurchasedProcurementRecords,
  savePurchasedProcurementRecord,
  findPurchasedProcurementRecord,
  sanitizeQuoteItemForDuplication,
  sanitizeDraftQuote,
  doesQuoteNeedDraftSanitization,
  saveProductImageToCache,
  findProductImageInCache,
  recoverProductImagesFromQuotes,
  syncCatalogProductImagesFromQuotes,
  restoreCatalogFromQuotesAndBackups
} from './utils/storage';
import { defaultCompanySettings } from './utils/mockData';
import { 
  getStoredAccessToken, 
  getStoredUserEmail, 
  requestGmailAccessToken, 
  fetchRealGmailMessages, 
  sendRealGmailMessage, 
  disconnectGmailAccount, 
  EmailPeriodFilter 
} from './services/gmailService';
import { 
  extractItemsFromEmailContent, 
  extractDeliveryLocation, 
  extractFullCompanyName, 
  resolveProductDetails,
  formatCompanyPrefix,
  formatContactPerson,
  formatProposalValidityText,
  extractContactPhone,
  isExactProductUrl,
  reconcileSupplierAndProductUrl,
  extractEmailFromText,
  extractContactPersonFromText,
  generateQuoteCode,
  getNextUniqueQuoteCode,
  formatProductSentenceCase,
  generateProposalEmailHtml,
  normalizeSearchText,
  normalizeQuoteCode,
  extractStoreNameFromUrl,
  isSameQuote,
  isBrasiliaDelivery,
  shouldDisplayShippingInProposal,
  normalizeToOfficialCategory
} from './utils/aiEmailParser';
import {
  learnSuppliersFromProducts,
  learnSuppliersFromQuotes
} from './services/supplierLearningService';
import { resolveClientLogoBase64, generateInitialsAvatarPngDataUrl } from './utils/clientLogoEmailHelper';
import { embedProductImagesForEmail } from './utils/productImageEmailHelper';
import {
  learnDollarSurchargesFromProducts,
  learnDollarSurchargesFromQuotes
} from './services/dollarSurchargeLearningService';
import {
  isSupabaseConfigured,
  fetchCompanySettingsFromSupabase,
  syncCompanySettingsToSupabase,
  fetchQuotesFromSupabase,
  fetchAllQuotesFromSupabaseFull,
  fetchQuoteItemsByQuoteId,
  syncQuoteToSupabase,
  fetchProductsFromSupabase,
  syncProductToSupabase,
  syncBatchProductsToSupabase,
  fetchClientCompaniesFromSupabase,
  syncClientCompaniesToSupabase,
  deleteCompanyFromSupabase,
  deleteContactFromSupabase,
  deleteQuoteFromSupabase,
  fetchIncomingEmailsFromSupabase,
  syncIncomingEmailsToSupabase,
  deleteIncomingEmailFromSupabase,
  fetchRegisteredMetadataFromSupabase,
  syncRegisteredMetadataToSupabase,
  fetchAllAppSyncStateFromSupabase,
  fetchPaymentMethodsFromSupabase,
  syncPaymentMethodsToSupabase,
  fetchDirectPurchasesFromSupabase,
  syncDirectPurchasesToSupabase,
  deleteDirectPurchaseFromSupabase,
  deleteCategoryFromSupabase,
  deleteUnitFromSupabase,
  deletePaymentMethodFromSupabase,
  deleteProductFromSupabase,
  clearAllProductDescriptionsInSupabase,
  ensurePersistedImageUrl,
  getCorporateSession,
  signOutCorporateUser,
  onCorporateAuthStateChange,
  subscribeToRealtimeSync
} from './services/supabase';
import { isValidUuid } from './utils/uuidUtils';
import {
  healAndRecoverQuote,
  healAllQuotesBatch,
  areLegitimateQuoteItems,
  areOnlySyntheticConsolidatedItems,
  isLegitimateQuoteItem
} from './services/quoteHealingService';
import { 
  calculateCommercialUnitPrice, 
  calculateMarkupFromUnitPrice, 
  recalculateQuoteTotals,
  getScannerTieredMarkup
} from './services/pricingEngine';
import { resolveFreshestProductData } from './utils/freshestProductResolver';
import { findRecentPriceByPartNumber } from './services/priceCacheService';
import { reportError } from './services/errorReporter';

export type TabType = 'inbox' | 'builder' | 'preview' | 'catalog' | 'history' | 'websearch' | 'analyses' | 'clients' | 'dashboard' | 'purchases';

const VALID_TABS: TabType[] = ['inbox', 'builder', 'preview', 'catalog', 'history', 'websearch', 'analyses', 'clients', 'dashboard', 'purchases'];

const getTabFromHash = (): TabType | null => {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace('#', '').trim().toLowerCase();
  return VALID_TABS.includes(hash as TabType) ? (hash as TabType) : null;
};

export const App: React.FC = () => {
  const [activeTab, setActiveTabState] = useState<TabType>(() => {
    const hashTab = getTabFromHash();
    if (hashTab && hashTab !== 'inbox') return hashTab;
    const saved = getSavedActiveTab('builder');
    return (VALID_TABS.includes(saved as TabType) ? saved : 'builder') as TabType;
  });

  // Rastreamento de varredura ou identificação em andamento no Scanner de Preços
  const [isScannerBusy, setIsScannerBusy] = useState(false);
  const isScannerBusyRef = useRef(false);
  isScannerBusyRef.current = isScannerBusy;

  const activeTabRef = useRef<TabType>(activeTab);
  activeTabRef.current = activeTab;

  const onLeaveBuilderRef = useRef<(() => void) | null>(null);

  // Interceptador de segurança: confirmação antes de sair do Scanner durante pesquisa ativa
  const confirmScannerExitIfNeeded = useCallback((): boolean => {
    const isBusy = isScannerBusyRef.current || (typeof window !== 'undefined' && Boolean((window as any).__INFODESK_SCANNER_BUSY__));
    if (activeTabRef.current === 'websearch' && isBusy) {
      return window.confirm(
        'Uma identificação de produto ou busca de preços está em andamento no Scanner.\n\nSe você sair agora para outra aba, o progresso da pesquisa poderá ser cancelado.\n\nDeseja realmente sair da pesquisa?'
      );
    }
    return true;
  }, []);

  const setActiveTab = useCallback((target: TabType | ((prev: TabType) => TabType)) => {
    setActiveTabState(prev => {
      const nextTab = typeof target === 'function' ? target(prev) : target;
      if (VALID_TABS.includes(nextTab) && nextTab !== prev) {
        if (!confirmScannerExitIfNeeded()) {
          return prev; // Impede a saída da aba de pesquisa se o usuário cancelar
        }
        // Diretriz do Lucas: Ao sair da Cotação para outra aba, encerra edição de propostas do histórico
        if (prev === 'builder' && nextTab !== 'builder' && nextTab !== 'preview' && onLeaveBuilderRef.current) {
          onLeaveBuilderRef.current();
        }
        window.history.pushState({ tab: nextTab }, '', `#${nextTab}`);
        saveActiveTab(nextTab);
      }
      return nextTab;
    });
  }, [confirmScannerExitIfNeeded]);

  const isSettingsHydratedRef = useRef(false);
  const [settings, setSettings] = useState<CompanySettings>(getSettings());
  const [products, setProducts] = useState<Product[]>(getProducts());
  const [emails, setEmails] = useState<IncomingEmail[]>(getEmails());
  const [quotes, setQuotes] = useState<Quote[]>(() => {
    const raw = getQuotes();
    // Expurga imediatamente quaisquer propostas deletadas ou bloqueadas
    const active = raw.filter(q => !isQuoteDeleted(q));
    const sanitized = active.map(q => {
      const code = (q.code || '').trim().toUpperCase();
      const isSeptember = /\b\d{2}0926\b/.test(code) || /setembro/i.test(q.date || '');
      if (isSeptember && q.sentAt && q.sentAt.includes('2026-10-06')) {
        return {
          ...q,
          sentAt: q.createdAt && !q.createdAt.includes('2026-10-06') ? q.createdAt : undefined
        };
      }
      return q;
    });
    const healed = sanitized.map(q => {
      const isConfirmedSent = Boolean(q.sentAt) || (q.code && q.code.trim().toUpperCase() === 'CNC 210926-3');
      let targetQ = q;
      if (isConfirmedSent && (targetQ.status === 'draft' || !targetQ.status)) {
        targetQ = {
          ...targetQ,
          status: 'sent' as const,
          sentAt: targetQ.sentAt || targetQ.createdAt || undefined
        };
      }
      if (doesQuoteNeedDraftSanitization(targetQ)) {
        targetQ = sanitizeDraftQuote(targetQ);
      }
      // Cura automática de imagens de produtos (garante fotos ativas para Sabin 345734 e propostas similares)
      if (Array.isArray(targetQ.items)) {
        targetQ = {
          ...targetQ,
          items: targetQ.items.map(it => {
            if (!it) return it;
            let updated = it;
            if (updated.imageUrl && updated.imageUrl.trim() && updated.showImage === false) {
              updated = { ...updated, showImage: true };
            }
            if ((!updated.imageUrl || !updated.imageUrl.trim()) && (updated.name || updated.partNumber)) {
              const cached = findProductImageInCache(updated.name, updated.partNumber, updated.sku);
              if (cached) {
                updated = { ...updated, imageUrl: cached, showImage: updated.showImage !== false };
              }
            }
            return updated;
          })
        };
      }
      return targetQ;
    });
    const { updatedQuotes, hasChanges } = updateDraftQuotesToToday(healed);
    if (hasChanges || JSON.stringify(healed) !== JSON.stringify(raw)) {
      saveQuotes(updatedQuotes);
    }
    return updatedQuotes;
  });
  const [historyStageFilter, setHistoryStageFilter] = useState<'all' | 'draft' | 'sent' | 'negotiating' | 'approved' | 'lost'>('all');
  const [draftsFilterTrigger, setDraftsFilterTrigger] = useState<number>(0);
  const [previewSourceTab, setPreviewSourceTab] = useState<'builder' | 'history' | 'purchases' | 'dashboard'>('builder');
  const [syncNotice, setSyncNotice] = useState<{ message: string; type: 'success' | 'warning' } | null>(null);
  const [authenticatedUserEmail, setAuthenticatedUserEmail] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  useEffect(() => {
    let mounted = true;
    getCorporateSession().then(session => {
      if (!mounted) return;
      if (session?.user?.email) {
        setAuthenticatedUserEmail(session.user.email);
      } else {
        setAuthenticatedUserEmail(null);
      }
      setIsCheckingAuth(false);
    }).catch((err) => {
      console.warn('[Auth Check Error]:', err);
      if (mounted) {
        setAuthenticatedUserEmail(null);
        setIsCheckingAuth(false);
      }
    });

    const subscription = onCorporateAuthStateChange((session) => {
      if (mounted) {
        const email = session?.user?.email || null;
        setAuthenticatedUserEmail(email);
      }
    });

    return () => {
      mounted = false;
      if (subscription && typeof (subscription as any).unsubscribe === 'function') {
        (subscription as any).unsubscribe();
      }
    };
  }, []);

  const handleLogout = async () => {
    try { localStorage.removeItem('infodesk_auth_user'); } catch {}
    await signOutCorporateUser();
    setAuthenticatedUserEmail(null);
  };

  const handleLoginSuccess = (userEmail: string) => {
    setAuthenticatedUserEmail(userEmail);
  };

  const notifySync = useCallback((message: string, type: 'success' | 'warning' = 'warning') => {
    setSyncNotice({ message, type });
    setTimeout(() => {
      setSyncNotice(prev => (prev?.message === message ? null : prev));
    }, 6000);
  }, []);

  // Quantidade de produtos aprovados pendentes de compra para o badge na Navbar
  const pendingPurchasesCount = useMemo(() => {
    let count = 0;
    (quotes || []).forEach(q => {
      const isApproved = q.status === 'approved';
      (q.items || []).forEach(it => {
        const isItemApproved = it.approved === true || (isApproved && it.approved !== false);
        if (isItemApproved && it.purchaseStatus !== 'purchased' && it.purchaseStatus !== 'delivered') {
          count++;
        }
      });
    });
    return count;
  }, [quotes]);

  // Garante que qualquer rascunho com data anterior seja atualizado para a data de hoje localmente
  useEffect(() => {
    const { updatedQuotes, hasChanges } = updateDraftQuotesToToday(quotes);
    if (hasChanges) {
      setQuotes(updatedQuotes);
      saveQuotes(updatedQuotes);
    }
  }, [quotes]);

  // APRENDIZADO CONTÍNUO DE FORNECEDORES E TAXAS DE DÓLAR: Executa com debounce espaçado para nunca bloquear digitação
  useEffect(() => {
    if (!products || products.length === 0) return;
    const t = setTimeout(() => {
      learnSuppliersFromProducts(products);
      learnDollarSurchargesFromProducts(products);
    }, 3000);
    return () => clearTimeout(t);
  }, [products]);

  useEffect(() => {
    if (!quotes || quotes.length === 0) return;
    const t = setTimeout(() => {
      learnSuppliersFromQuotes(quotes);
      learnDollarSurchargesFromQuotes(quotes);
    }, 3000);
    return () => clearTimeout(t);
  }, [quotes]);

  // AUTO-CURA DE INTEGRIDADE: Recupera, blinda e persiste qualquer cotação histórica que tenha ficado sem itens
  useEffect(() => {
    let isCancelled = false;
    const hasUnhealed = quotes.some(q => 
      (!q.items || q.items.length === 0) && (Number(q.totalCost || 0) > 0 || Number(q.totalAmount || 0) > 0)
    );

    if (hasUnhealed) {
      healAllQuotesBatch(quotes, emails).then(({ quotes: healedList, healedCount }) => {
        if (!isCancelled && healedCount > 0) {
          setQuotes(healedList);
          saveQuotes(healedList);
          notifySync(`✅ ${healedCount} proposta(s) com itens ausentes foram recuperadas e consolidadas no histórico!`, 'success');
        }
      }).catch(err => {
        console.warn('Erro ao auto-curar propostas históricas:', err);
      });
    }

    return () => { isCancelled = true; };
  }, [quotes, emails, notifySync]);

  const draftQuotesCount = useMemo(() => {
    return quotes.filter(q => (q.status || 'draft') === 'draft' && Array.isArray(q.items) && q.items.length > 0).length;
  }, [quotes]);

  const [isScannerOpen, setIsScannerOpen] = useState<boolean>(() => {
    const saved = localStorage.getItem('infodesk_scanner_panel_open');
    return saved !== null ? saved === 'true' : true;
  });
  const [webSearchQuery, setWebSearchQuery] = useState('');
  const [webSearchTargetIndex, setWebSearchTargetIndex] = useState<number | null>(null);
  const [webSearchExistingItem, setWebSearchExistingItem] = useState<Partial<QuoteItem> | null>(null);
  const [scannerInitialPhotos, setScannerInitialPhotos] = useState<string[]>([]);
  const [scannerAutoStart, setScannerAutoStart] = useState<boolean>(false);
  const [scannerTriggerKey, setScannerTriggerKey] = useState<number>(0);
  const [pendingScannerClient, setPendingScannerClient] = useState<{
    clientCompany?: string;
    contactPerson?: string;
    clientEmail?: string;
    clientPhone?: string;
    deliveryLocation?: string;
    subject?: string;
  } | null>(null);

  const handleToggleScanner = (open?: boolean) => {
    setIsScannerOpen(prev => {
      const next = open !== undefined ? open : !prev;
      localStorage.setItem('infodesk_scanner_panel_open', String(next));
      return next;
    });
  };
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [previewClientLogoUrl, setPreviewClientLogoUrl] = useState<string | undefined>();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCommandBarOpen, setIsCommandBarOpen] = useState(false);
  const [clientCompanies, setClientCompanies] = useState<ClientCompany[]>(() => getClientCompanies());

  // Atalho global do teclado: Ctrl + K ou Cmd + K abre a Command Bar
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandBarOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);
  const [manualAnalyses, setManualAnalyses] = useState<IncomingEmail[]>(() => getManualAnalyses());

  const handleSaveCompanies = async (updated: ClientCompany[]) => {
    setClientCompanies(updated);
    saveClientCompanies(updated);
    try {
      await syncClientCompaniesToSupabase(updated);
    } catch (err) {
      reportError('Falha ao Sincronizar Empresas no Banco', err, 'App - handleSaveCompanies');
    }
  };

  const handleAddManualAnalysis = (email: IncomingEmail) => {
    setManualAnalyses(prev => {
      // evitar duplicatas por id
      const exists = prev.some(a => a.id === email.id);
      if (exists) return prev;
      const next = [email, ...prev];
      saveManualAnalyses(next);
      syncIncomingEmailsToSupabase(next).catch(err => {
        reportError('Falha ao Sincronizar Análise Avulsa no Banco', err, 'App - handleAddManualAnalysis');
      });
      return next;
    });
  };

  const handleDeleteManualAnalysis = (id: string) => {
    setManualAnalyses(prev => {
      const next = prev.filter(a => a.id !== id);
      saveManualAnalyses(next);
      deleteIncomingEmailFromSupabase(id).catch(err => {
        reportError('Falha ao Excluir Análise Avulsa do Banco', err, 'App - handleDeleteManualAnalysis');
      });
      return next;
    });
  };

  const handleUpdateManualAnalysis = (id: string, updates: Partial<IncomingEmail>) => {
    setManualAnalyses(prev => {
      const next = prev.map(a => a.id === id ? { ...a, ...updates } : a);
      saveManualAnalyses(next);
      syncIncomingEmailsToSupabase(next).catch(err => {
        reportError('Falha ao Atualizar Análise Avulsa no Banco', err, 'App - handleUpdateManualAnalysis');
      });
      return next;
    });
  };

  const handleDeleteCompany = async (companyId: string) => {
    recordDeletedCompanyId(companyId);
    const updated = clientCompanies.filter(c => c.id !== companyId);
    setClientCompanies(updated);
    saveClientCompanies(updated);
    await deleteCompanyFromSupabase(companyId);
  };

  const handleDeleteContact = async (contactId: string, companyId: string) => {
    const targetComp = clientCompanies.find(c => c.id === companyId);
    const targetContact = targetComp?.contacts.find(ct => ct.id === contactId);
    
    // 1. Grava no cofre de exclusões para impedir que qualquer cache ressuscite este contato
    recordDeletedContactId(contactId);

    // 2. Deleta no Supabase por ID e também por nome dentro da empresa
    await deleteContactFromSupabase(contactId, companyId, targetContact?.name);

    // 3. Atualiza estado e cache local
    const updated = clientCompanies.map(c => {
      if (c.id === companyId) {
        return {
          ...c,
          contacts: deduplicateCompanyContacts(c.contacts.filter(ct => ct.id !== contactId && ct.name.trim().toLowerCase() !== targetContact?.name?.trim().toLowerCase()))
        };
      }
      return c;
    });
    setClientCompanies(updated);
    saveClientCompanies(updated);
    try {
      await syncClientCompaniesToSupabase(updated);
    } catch (err) {
      reportError('Falha ao Atualizar Contatos no Banco', err, 'App - handleDeleteContact');
    }
  };

  const handleSaveSettings = async (newSettings: CompanySettings) => {
    setSettings(newSettings);
    saveSettings(newSettings);
    await syncCompanySettingsToSupabase(newSettings);
  };

  // Carregamento e sincronização com banco de dados do Supabase
  useEffect(() => {
    async function hydrateFromSupabase() {
      if (!isSupabaseConfigured || !authenticatedUserEmail) return;
      try {
        // Resgata preventivamente fotos de produtos que estejam em orçamentos ou backups
        recoverProductImagesFromQuotes();

        // Dispara o carregamento paralelo de todas as tabelas (ultra rápido, sem gargalos em cascata)
        let quotesLoadError: unknown = null;
        const [
          remoteSettings,
          remoteMeta,
          remoteMethods,
          remoteDirectPurchases,
          remoteQuotes,
          remoteProducts,
          remoteCompanies,
          remoteAppSyncState
        ] = await Promise.all([
          fetchCompanySettingsFromSupabase().catch(() => null),
          fetchRegisteredMetadataFromSupabase().catch(() => null),
          fetchPaymentMethodsFromSupabase().catch(() => null),
          fetchDirectPurchasesFromSupabase().catch(() => null),
          fetchQuotesFromSupabase().catch((err) => {
            quotesLoadError = err;
            return null;
          }),
          fetchProductsFromSupabase().catch(() => null),
          fetchClientCompaniesFromSupabase().catch(() => null),
          fetchAllAppSyncStateFromSupabase().catch(() => null)
        ]);

        if (quotesLoadError) {
          reportError('Falha ao Sincronizar Orçamentos da Nuvem', quotesLoadError, 'App - hydrateFromSupabase');
        }

        if (remoteAppSyncState) {
          applyRemoteAppSyncState(remoteAppSyncState);
        }

        // 1. Configurações
        // Lê o valor local ANTES de qualquer sobrescrita remota para preservar campos
        // que podem não existir ainda na coluna do Supabase (ex: daily_dollar_rate)
        const localSettingsBeforeHydrate = getSettings();
        if (remoteSettings) {
          if (!remoteSettings.defaultOpeningText || remoteSettings.defaultOpeningText.trim() === 'Em atenção...' || remoteSettings.defaultOpeningText.trim() === 'Em atenção' || remoteSettings.defaultOpeningText.trim().startsWith('Em atenção ao que foi solicitado')) {
            remoteSettings.defaultOpeningText = defaultCompanySettings.defaultOpeningText;
          }
          if (!remoteSettings.defaultPaymentTerms || remoteSettings.defaultPaymentTerms.trim() === '30 dias' || remoteSettings.defaultPaymentTerms.trim() === '30 dias.') {
            remoteSettings.defaultPaymentTerms = 'Faturado.';
          }
          if (!remoteSettings.defaultWarrantyTerms || remoteSettings.defaultWarrantyTerms.includes('12 (doze) meses') || remoteSettings.defaultWarrantyTerms.includes('contra eventuais problemas')) {
            remoteSettings.defaultWarrantyTerms = '06 (seis) meses balcão para defeitos de fabricação.';
          }
          if (remoteSettings.defaultMarkupPercent === undefined || remoteSettings.defaultMarkupPercent === 35 || remoteSettings.defaultMarkupPercent === 20 || remoteSettings.defaultMarkupPercent === 25) {
            remoteSettings.defaultMarkupPercent = 23.5;
          }
          if (remoteSettings.email && remoteSettings.email.includes('infodesk.com.br')) {
            remoteSettings.email = remoteSettings.email.replace('@infodesk.com.br', '@infodesk.net.br');
          }
          if (remoteSettings.googleAccountEmail && remoteSettings.googleAccountEmail.includes('infodesk.com.br')) {
            remoteSettings.googleAccountEmail = remoteSettings.googleAccountEmail.replace('@infodesk.com.br', '@infodesk.net.br');
          }
          // Prioriza cotação do dólar da nuvem (company_settings ou app_sync_state) para unificar entre dispositivos
          const remoteAppDollar = Number(remoteAppSyncState?.daily_dollar_rate_v1?.rate);
          if ((!remoteSettings.dailyDollarRate || remoteSettings.dailyDollarRate === 5.60) && remoteAppDollar > 0) {
            remoteSettings.dailyDollarRate = remoteAppDollar;
          } else {
            const localDollarRate = localSettingsBeforeHydrate?.dailyDollarRate;
            if (
              localDollarRate &&
              localDollarRate !== 5.60 &&
              (!remoteSettings.dailyDollarRate || remoteSettings.dailyDollarRate === 5.60)
            ) {
              remoteSettings.dailyDollarRate = localDollarRate;
            }
          }
          setSettings(remoteSettings);
          saveSettings(remoteSettings, false);
          isSettingsHydratedRef.current = true;
        } else {
          isSettingsHydratedRef.current = true;
        }

        // Sincronização e unificação de Categorias & Unidades com Supabase
        if (remoteMeta) {
          const deletedCats = getDeletedCategories();
          const deletedUnits = getDeletedUnits();

          if (remoteMeta.categories && remoteMeta.categories.length > 0) {
            const cleanRemoteCats = remoteMeta.categories.filter(c => !deletedCats.has(c.toLowerCase()));
            const ghostCats = remoteMeta.categories.filter(c => deletedCats.has(c.toLowerCase()));
            for (const g of ghostCats) {
              deleteCategoryFromSupabase(g).catch(() => {});
            }
            saveRegisteredCategoriesList(cleanRemoteCats);
          }
          if (remoteMeta.units && remoteMeta.units.length > 0) {
            const cleanRemoteUnits = remoteMeta.units.filter(u => !deletedUnits.has(u.toLowerCase()));
            const ghostUnits = remoteMeta.units.filter(u => deletedUnits.has(u.toLowerCase()));
            for (const g of ghostUnits) {
              deleteUnitFromSupabase(g).catch(() => {});
            }
            saveRegisteredUnitsList(cleanRemoteUnits);
          }
        }

        // Sincronização e unificação de Formas de Pagamento com Supabase
        try {
          const deletedMethods = getDeletedPaymentMethods();

          if (remoteMethods && remoteMethods.length > 0) {
            const cleanRemoteMethods = remoteMethods.filter(m => !deletedMethods.has(m.toLowerCase()));
            const ghostMethods = remoteMethods.filter(m => deletedMethods.has(m.toLowerCase()));
            for (const g of ghostMethods) {
              deletePaymentMethodFromSupabase(g).catch(() => {});
            }
            saveRegisteredPaymentMethodsList(cleanRemoteMethods);
          } else {
            const localMethods = getRegisteredPaymentMethods();
            if (localMethods && localMethods.length > 0) {
              syncPaymentMethodsToSupabase(localMethods).catch(() => {});
            }
          }
        } catch (err) {
          console.warn('Aviso ao sincronizar formas de pagamento na inicialização:', err);
        }

        // Sincronização e unificação de Compras Avulsas / Diretas com Supabase (Blindada contra perda no F5)
        try {
          const deletedDirectIds = getDeletedDirectPurchaseIds();
          const localDirectPurchases = getDirectPurchases().filter(item => !deletedDirectIds.has(item.id) && !deletedDirectIds.has(item.itemId || ''));
          
          if (remoteDirectPurchases && remoteDirectPurchases.length > 0) {
            const map = new Map<string, typeof remoteDirectPurchases[0]>();
            
            // Filtra e expurga do Supabase qualquer item que o usuário já tenha deletado
            remoteDirectPurchases.forEach(item => {
              if (deletedDirectIds.has(item.id) || deletedDirectIds.has(item.itemId || '')) {
                deleteDirectPurchaseFromSupabase(item.id).catch(() => {});
              } else {
                map.set(item.id, item);
              }
            });

            localDirectPurchases.forEach(localItem => {
              if (deletedDirectIds.has(localItem.id) || deletedDirectIds.has(localItem.itemId || '')) return;

              const remoteItem = map.get(localItem.id);
              if (!remoteItem) {
                // Item existe apenas no dispositivo: preserva e sincroniza
                map.set(localItem.id, localItem);
              } else {
                // Item existe em ambos: se o item local foi comprado ('purchased'), o local VENCE para não reverter no F5
                if (localItem.purchaseStatus === 'purchased' || localItem.purchaseStatus === 'delivered') {
                  const mergedItem = {
                    ...remoteItem,
                    ...localItem,
                    purchaseStatus: localItem.purchaseStatus,
                    shippingPending: localItem.shippingPending ?? remoteItem.shippingPending
                  };
                  map.set(localItem.id, mergedItem);
                } else if (remoteItem.purchaseStatus === 'purchased' || remoteItem.purchaseStatus === 'delivered') {
                  const mergedItem = {
                    ...localItem,
                    ...remoteItem,
                    purchaseStatus: remoteItem.purchaseStatus,
                    shippingPending: remoteItem.shippingPending ?? localItem.shippingPending
                  };
                  map.set(localItem.id, mergedItem);
                } else {
                  map.set(localItem.id, {
                    ...remoteItem,
                    ...localItem,
                    shippingPending: localItem.shippingPending ?? remoteItem.shippingPending
                  });
                }
              }
            });
            const mergedList = Array.from(map.values());
            saveDirectPurchases(mergedList, false);
            syncDirectPurchasesToSupabase(mergedList).catch(() => {});
          }
        } catch (err) {
          console.warn('Aviso ao sincronizar compras diretas na inicialização:', err);
        }

        // 2. Orçamentos
        if (remoteQuotes && remoteQuotes.length > 0) {
          // Descarta apenas rascunhos fantasmas totalmente vazios (sem itens, sem código, sem cliente e sem valor)
          const validRemoteQuotes = remoteQuotes.filter(rq => {
            if (isQuoteDeleted(rq)) {
              return false;
            }
            const hasItems = Array.isArray(rq.items) && rq.items.length > 0;
            const hasIdentity = Boolean(
              (rq.code && rq.code.trim()) ||
              (rq.clientCompany && rq.clientCompany.trim()) ||
              Number(rq.totalAmount || 0) > 0
            );
            if ((rq.status || 'draft') === 'draft' && !hasItems && !hasIdentity) {
              return false;
            }
            return true;
          });

          // Apenas expurga do Supabase propostas que sejam comprovadamente mocks de teste
          remoteQuotes.forEach(rq => {
            if (isBlockedOrTestQuote(rq)) {
              deleteQuoteFromSupabase(rq.code, rq.id).catch(() => {});
            }
          });

          // Merge seguro: se o banco retornar a cotação sem itens, preserva os itens salvos localmente ou do backup
          setQuotes(prevQuotes => {
            const mergedRemote = validRemoteQuotes.map(rq => {
              const isConfirmedSent = Boolean(rq.sentAt) || (rq.code && rq.code.trim().toUpperCase() === 'CNC 210926-3');
              if (isConfirmedSent && (rq.status === 'draft' || !rq.status)) {
                rq = { ...rq, status: 'sent', sentAt: rq.sentAt || rq.createdAt || undefined };
              }
              const isBeingEditedNow = Boolean(
                currentQuoteRef.current &&
                isSameQuote(currentQuoteRef.current, rq) &&
                Array.isArray(currentQuoteRef.current.items) &&
                currentQuoteRef.current.items.length > 0
              );
              const localMatch = isBeingEditedNow
                ? currentQuoteRef.current
                : prevQuotes.find(lq => isSameQuote(lq, rq));
              const isValidRealItems = (itList?: QuoteItem[] | null): boolean => {
                return areLegitimateQuoteItems(itList);
              };

              // BLINDAGEM CONTRA REGRESSÃO NO F5:
              // Compara os timestamps de modificação para decidir se a versão local é mais recente
              const localUpdatedAt = localMatch?.updatedAt || localMatch?.createdAt;
              const remoteUpdatedAt = rq.updatedAt || rq.createdAt;
              const localTime = localUpdatedAt ? new Date(localUpdatedAt).getTime() : 0;
              const remoteTime = remoteUpdatedAt ? new Date(remoteUpdatedAt).getTime() : 0;

              // Versão local é autoritativa se estiver sendo editada agora, se for mais recente (com 5s de tolerância),
              // ou se o local já tiver avançado além de draft enquanto o remoto ainda está em draft
              const isLocalAuthoritative = Boolean(
                isBeingEditedNow ||
                (localMatch && (
                  (localTime + 5000) >= remoteTime ||
                  (localMatch.status && localMatch.status !== 'draft' && rq.status === 'draft')
                ))
              );

              let items = (isLocalAuthoritative && isValidRealItems(localMatch?.items))
                ? localMatch!.items
                : (isValidRealItems(rq.items) ? rq.items : (localMatch?.items || []));

              // Se o localMatch tiver itens reais e o banco não veio com itens reais ou o local for mais recente:
              if (localMatch && isValidRealItems(localMatch.items)) {
                if (!isValidRealItems(rq.items) || isLocalAuthoritative) {
                  items = localMatch.items;
                }
              }
              if (!isValidRealItems(items)) {
                const bCode = rq.code ? getQuoteItemsBackup(rq.code) : null;
                const bId = rq.id ? getQuoteItemsBackup(rq.id) : null;
                const blmCode = localMatch?.code ? getQuoteItemsBackup(localMatch.code) : null;
                const blmId = localMatch?.id ? getQuoteItemsBackup(localMatch.id) : null;

                if (isValidRealItems(bCode)) items = bCode!;
                else if (isValidRealItems(bId)) items = bId!;
                else if (isValidRealItems(blmCode)) items = blmCode!;
                else if (isValidRealItems(blmId)) items = blmId!;
              }

              // BLINDAGEM DE STATUS NO F5:
              // NUNCA regride de sent, negotiating, approved ou lost para draft se o usuário já avançou localmente!
              let finalStatus = rq.status;
              if (localMatch?.status === 'approved') {
                finalStatus = 'approved';
              } else if (localMatch?.status === 'negotiating' && rq.status !== 'approved') {
                finalStatus = 'negotiating';
              } else if (localMatch?.status === 'sent' && (rq.status === 'draft' || !rq.status)) {
                finalStatus = 'sent';
              } else if (localMatch?.status === 'lost' && (rq.status === 'draft' || !rq.status)) {
                finalStatus = 'lost';
              } else if (isLocalAuthoritative && localMatch?.status) {
                finalStatus = localMatch.status;
              }

              const finalApprovedAt = finalStatus === 'approved'
                ? (rq.approvedAt || localMatch?.approvedAt || rq.createdAt || localMatch?.createdAt)
                : undefined;
              const finalSentAt = finalStatus === 'draft'
                ? undefined
                : (rq.sentAt || (localMatch?.sentAt && !localMatch.sentAt.includes('2026-10-06') ? localMatch.sentAt : undefined) || rq.createdAt || localMatch?.createdAt);

              // BLINDAGEM DE COMPRAS NO F5:
              // Recupera registros de compras salvos localmente e no storage dedicado
              const purchasesMap = getPurchasedProcurementRecords();

              items = items.map(remIt => {
                // 1. Tenta correspondência local do item na memória anterior
                const locIt = localMatch?.items?.find(li => 
                  (li.id && remIt.id && li.id === remIt.id) ||
                  (li.itemNumber !== undefined && remIt.itemNumber !== undefined && li.itemNumber === remIt.itemNumber) ||
                  (li.name && remIt.name && normalizeSearchText(li.name) === normalizeSearchText(remIt.name))
                );

                // 2. Tenta correspondência no registro permanente de compras com algoritmo inteligente multi-chave
                const purchaseRecord = findPurchasedProcurementRecord(purchasesMap, {
                  itemId: remIt.id,
                  quoteId: rq.id,
                  quoteCode: rq.code,
                  itemNumber: remIt.itemNumber,
                  name: remIt.name
                }) || (locIt?.id ? purchasesMap[locIt.id] : undefined);

                const isParentQuoteApproved = finalStatus === 'approved';
                const isExcluded = (remIt.approved === false && remIt.approvedQuantity === 0) ||
                                   (locIt?.approved === false && locIt?.approvedQuantity === 0);
                const approved = isParentQuoteApproved && !isExcluded;

                // Se a proposta mãe NÃO estiver aprovada (ex: draft, sent), dados de compra NÃO se aplicam
                const isPurchased = isParentQuoteApproved && (
                  remIt.purchaseStatus === 'purchased' ||
                  locIt?.purchaseStatus === 'purchased' ||
                  purchaseRecord?.purchaseStatus === 'purchased'
                );

                const purchaseStatus = isParentQuoteApproved
                  ? (isPurchased ? ('purchased' as const) : (remIt.purchaseStatus || locIt?.purchaseStatus))
                  : undefined;

                const effectiveActualUrl = isParentQuoteApproved ? (locIt?.actualPurchaseUrl || purchaseRecord?.actualPurchaseUrl || remIt.actualPurchaseUrl) : undefined;
                const detectedFromActualUrl = extractStoreNameFromUrl(effectiveActualUrl);

                const effectiveActualSupplier = isPurchased
                  ? (locIt?.actualSupplier ?? purchaseRecord?.actualSupplier ?? (detectedFromActualUrl || undefined) ?? remIt.actualSupplier)
                  : undefined;

                const effectiveSupplier = isPurchased
                  ? (effectiveActualSupplier || locIt?.supplier || purchaseRecord?.supplier || remIt.supplier)
                  : (remIt.quotedSupplier || remIt.supplier || locIt?.supplier || purchaseRecord?.supplier);

                const effectiveQuotedSupplier = isParentQuoteApproved
                  ? (locIt?.quotedSupplier ?? purchaseRecord?.quotedSupplier ?? remIt.quotedSupplier ?? (isPurchased && effectiveSupplier !== remIt.supplier ? remIt.supplier : undefined))
                  : undefined;

                const resolvedItemImage = (isLocalAuthoritative && locIt?.imageUrl && locIt.imageUrl.trim())
                  ? locIt.imageUrl
                  : ((remIt.imageUrl && remIt.imageUrl.trim())
                      ? remIt.imageUrl
                      : (locIt?.imageUrl || findProductImageInCache(remIt.name, remIt.partNumber) || ''));

                const resolvedItemSourceUrl = (isLocalAuthoritative && locIt?.sourceUrl && locIt.sourceUrl.trim())
                  ? locIt.sourceUrl.trim()
                  : ((remIt.sourceUrl && remIt.sourceUrl.trim())
                      ? remIt.sourceUrl.trim()
                      : (locIt?.sourceUrl?.trim() || ''));

                const resolvedItemCost = (isLocalAuthoritative && locIt && Number(locIt.costPrice) > 0)
                  ? Number(locIt.costPrice)
                  : (Number(remIt.costPrice) > 0 ? Number(remIt.costPrice) : (Number(locIt?.costPrice) || 0));

                const resolvedItemUnitPrice = (isLocalAuthoritative && locIt && Number(locIt.unitPrice) > 0)
                  ? Number(locIt.unitPrice)
                  : (Number(remIt.unitPrice) > 0 ? Number(remIt.unitPrice) : (Number(locIt?.unitPrice) || 0));

                const resolvedItemTotalPrice = (isLocalAuthoritative && locIt && Number(locIt.totalPrice) > 0)
                  ? Number(locIt.totalPrice)
                  : (Number(remIt.totalPrice) > 0 ? Number(remIt.totalPrice) : (Number(locIt?.totalPrice) || 0));

                const resolvedItemDollarPrice = (isLocalAuthoritative && locIt && Number(locIt.dollarPrice) > 0)
                  ? Number(locIt.dollarPrice)
                  : (Number(remIt.dollarPrice) > 0 ? Number(remIt.dollarPrice) : (Number(locIt?.dollarPrice) > 0 ? Number(locIt?.dollarPrice) : undefined));

                const resolvedItemDollarSurcharge = (isLocalAuthoritative && locIt && Number(locIt.dollarSurchargePercent) > 0)
                  ? Number(locIt.dollarSurchargePercent)
                  : (Number(remIt.dollarSurchargePercent) > 0 ? Number(remIt.dollarSurchargePercent) : (Number(locIt?.dollarSurchargePercent) > 0 ? Number(locIt?.dollarSurchargePercent) : undefined));

                return {
                  ...remIt,
                  name: (isLocalAuthoritative && locIt?.name) ? locIt.name : remIt.name,
                  description: (isLocalAuthoritative && locIt?.description?.trim()) ? locIt.description : (remIt.description || locIt?.description || ''),
                  partNumber: (isLocalAuthoritative && locIt?.partNumber?.trim()) ? locIt.partNumber : (remIt.partNumber || locIt?.partNumber || ''),
                  ncm: (isLocalAuthoritative && locIt?.ncm?.trim()) ? locIt.ncm : (remIt.ncm || locIt?.ncm || ''),
                  costPrice: resolvedItemCost,
                  dollarPrice: resolvedItemDollarPrice,
                  dollarSurchargePercent: resolvedItemDollarSurcharge,
                  unitPrice: resolvedItemUnitPrice,
                  totalPrice: resolvedItemTotalPrice,
                  markupPercent: (isLocalAuthoritative && locIt?.markupPercent !== undefined) ? locIt.markupPercent : remIt.markupPercent,
                  shippingCost: (isLocalAuthoritative && locIt?.shippingCost !== undefined) ? locIt.shippingCost : remIt.shippingCost,
                  taxPercent: (isLocalAuthoritative && locIt?.taxPercent !== undefined) ? locIt.taxPercent : remIt.taxPercent,
                  sourceUrl: resolvedItemSourceUrl,
                  imageUrl: resolvedItemImage,
                  showImage: Boolean(resolvedItemImage),
                  purchaseStatus,
                  approved,
                  approvedQuantity: isParentQuoteApproved ? (remIt.approvedQuantity !== undefined ? remIt.approvedQuantity : locIt?.approvedQuantity) : undefined,
                  actualCostPrice: isPurchased
                    ? ((remIt.purchaseStatus === 'purchased' && locIt?.purchaseStatus !== 'purchased')
                        ? (remIt.actualCostPrice ?? purchaseRecord?.actualCostPrice ?? locIt?.actualCostPrice)
                        : (locIt?.actualCostPrice ?? purchaseRecord?.actualCostPrice ?? remIt.actualCostPrice))
                    : undefined,
                  actualUnitCostPrice: isPurchased
                    ? ((remIt.purchaseStatus === 'purchased' && locIt?.purchaseStatus !== 'purchased')
                        ? (remIt.actualUnitCostPrice ?? purchaseRecord?.actualUnitCostPrice ?? locIt?.actualUnitCostPrice)
                        : (locIt?.actualUnitCostPrice ?? purchaseRecord?.actualUnitCostPrice ?? remIt.actualUnitCostPrice))
                    : undefined,
                  actualPurchaseUrl: (remIt.purchaseStatus === 'purchased' && locIt?.purchaseStatus !== 'purchased')
                    ? (remIt.actualPurchaseUrl || purchaseRecord?.actualPurchaseUrl || locIt?.actualPurchaseUrl)
                    : effectiveActualUrl,
                  actualSupplier: effectiveActualSupplier,
                  supplier: effectiveSupplier,
                  quotedSupplier: effectiveQuotedSupplier,
                  actualShippingCost: isPurchased
                    ? ((remIt.purchaseStatus === 'purchased' && locIt?.purchaseStatus !== 'purchased')
                        ? (remIt.actualShippingCost ?? purchaseRecord?.actualShippingCost ?? locIt?.actualShippingCost)
                        : (locIt?.actualShippingCost ?? purchaseRecord?.actualShippingCost ?? remIt.actualShippingCost))
                    : undefined,
                  shippingPending: isPurchased
                    ? ((remIt.purchaseStatus === 'purchased' && locIt?.purchaseStatus !== 'purchased')
                        ? (remIt.shippingPending ?? purchaseRecord?.shippingPending ?? locIt?.shippingPending)
                        : (locIt?.shippingPending ?? purchaseRecord?.shippingPending ?? remIt.shippingPending))
                    : undefined,
                  paymentMethod: isPurchased
                    ? ((remIt.purchaseStatus === 'purchased' && locIt?.purchaseStatus !== 'purchased')
                        ? (remIt.paymentMethod || purchaseRecord?.paymentMethod || locIt?.paymentMethod)
                        : (locIt?.paymentMethod || purchaseRecord?.paymentMethod || remIt.paymentMethod))
                    : undefined,
                  purchasedAt: isPurchased
                    ? ((remIt.purchaseStatus === 'purchased' && locIt?.purchaseStatus !== 'purchased')
                        ? (remIt.purchasedAt || purchaseRecord?.purchasedAt || locIt?.purchasedAt)
                        : (locIt?.purchasedAt || purchaseRecord?.purchasedAt || remIt.purchasedAt))
                    : undefined,
                  purchaseNotes: isPurchased
                    ? ((remIt.purchaseStatus === 'purchased' && locIt?.purchaseStatus !== 'purchased')
                        ? (remIt.purchaseNotes || purchaseRecord?.purchaseNotes || locIt?.purchaseNotes)
                        : (locIt?.purchaseNotes || purchaseRecord?.purchaseNotes || remIt.purchaseNotes))
                    : undefined,
                  actualTaxPercent: isPurchased
                    ? ((remIt.purchaseStatus === 'purchased' && locIt?.purchaseStatus !== 'purchased')
                        ? (remIt.actualTaxPercent ?? purchaseRecord?.actualTaxPercent ?? locIt?.actualTaxPercent)
                        : (locIt?.actualTaxPercent ?? purchaseRecord?.actualTaxPercent ?? remIt.actualTaxPercent))
                    : undefined,
                  clientOrderNumber: isParentQuoteApproved ? (remIt.clientOrderNumber || locIt?.clientOrderNumber) : undefined
                };
              });

              let resultQuote: Quote = {
                ...rq,
                status: finalStatus,
                clientOrderNumber: finalStatus === 'approved' ? (rq.clientOrderNumber || localMatch?.clientOrderNumber) : undefined,
                approvedAt: finalApprovedAt,
                approvedTotalAmount: finalStatus === 'approved' ? (rq.approvedTotalAmount ?? localMatch?.approvedTotalAmount) : undefined,
                sentAt: finalSentAt,
                followUpAt: finalStatus === 'draft' ? undefined : (rq.followUpAt || localMatch?.followUpAt),
                lastFollowUpSentAt: finalStatus === 'draft' ? undefined : (rq.lastFollowUpSentAt || localMatch?.lastFollowUpSentAt),
                items,
                totalAmount: (isLocalAuthoritative && localMatch?.totalAmount !== undefined) ? localMatch.totalAmount : rq.totalAmount,
                totalCost: (isLocalAuthoritative && localMatch?.totalCost !== undefined) ? localMatch.totalCost : rq.totalCost,
                totalProfit: (isLocalAuthoritative && localMatch?.totalProfit !== undefined) ? localMatch.totalProfit : rq.totalProfit,
                totalShipping: (isLocalAuthoritative && localMatch?.totalShipping !== undefined) ? localMatch.totalShipping : rq.totalShipping,
                totalTaxes: (isLocalAuthoritative && localMatch?.totalTaxes !== undefined) ? localMatch.totalTaxes : rq.totalTaxes,
                averageMargin: (isLocalAuthoritative && localMatch?.averageMargin !== undefined) ? localMatch.averageMargin : rq.averageMargin,
                updatedAt: isLocalAuthoritative ? (localMatch?.updatedAt || new Date().toISOString()) : (rq.updatedAt || rq.createdAt)
              };

              if (resultQuote.status === 'draft' && doesQuoteNeedDraftSanitization(resultQuote)) {
                resultQuote = sanitizeDraftQuote(resultQuote);
                syncQuoteToSupabase(resultQuote).catch(() => {});
              }
              return resultQuote;
            });

            // Preserva apenas rascunhos locais que ainda NÃO existem no banco (ID local 'quote-...').
            // Se já tinha UUID do Supabase e não veio mais do banco, foi excluído em outro dispositivo e deve sair daqui também!
            const localOnlyQuotes = prevQuotes.filter(lq => 
              !isQuoteDeleted(lq) &&
              !isValidUuid(lq.id) &&
              !mergedRemote.some(rq => isSameQuote(rq, lq))
            );
            localOnlyQuotes.forEach(lq => {
              const hasRealData = (Array.isArray(lq.items) && lq.items.length > 0) || Boolean(lq.code?.trim() && lq.clientCompany?.trim());
              if (hasRealData && !isBlockedOrTestQuote(lq)) {
                syncQuoteToSupabase(lq).catch(() => {});
              }
            });

            const combined = [...mergedRemote, ...localOnlyQuotes].filter(q => 
              !isQuoteDeleted(q)
            );
            const { updatedQuotes: normalizedMerged } = updateDraftQuotesToToday(combined);
            saveQuotes(normalizedMerged);
            return normalizedMerged;
          });

          setCurrentQuote(prev => {
            // BLINDAGEM TOTAL DA COTAÇÃO ATIVA EM EDIÇÃO:
            // Se `prev` já possui itens na memória, NUNCA sobrescreve `prev` com `draft` do localStorage,
            // pois o usuário pode ter acabado de editar maiúsculas/minúsculas ou colado uma foto!
            let chosen: Quote = prev;
            if (Array.isArray(prev.items) && prev.items.length > 0 && !isQuoteDeleted(prev)) {
              chosen = {
                ...prev,
                items: prev.items.map(it => {
                  if (it.imageUrl && it.imageUrl.trim()) return it;
                  const cachedImg = findProductImageInCache(it.name, it.partNumber);
                  return cachedImg ? { ...it, imageUrl: cachedImg, showImage: true } : it;
                })
              };
            } else {
              const draft = getCurrentDraftQuote();
              if (draft && Array.isArray(draft.items) && draft.items.length > 0 && !isQuoteDeleted(draft)) {
                chosen = draft;
              } else if (isQuoteDeleted(prev) && validRemoteQuotes[0]) {
                chosen = validRemoteQuotes[0];
              }
            }
            if (!chosen.openingText || chosen.openingText.trim() === 'Em atenção...' || chosen.openingText.trim() === 'Em atenção') {
              chosen = {
                ...chosen,
                openingText: remoteSettings?.defaultOpeningText || defaultCompanySettings.defaultOpeningText
              };
            }
            return chosen;
          });
        }

        // 3. Catálogo de Produtos
        if (remoteProducts && remoteProducts.length > 0) {
          const sanitizedRemote = remoteProducts.filter(p => !isProductDeleted(p));
          const ghostProducts = remoteProducts.filter(p => isProductDeleted(p));
          for (const gp of ghostProducts) {
            deleteProductFromSupabase(gp.id, gp.sku, gp.partNumber, gp.name).catch(() => {});
          }
          setProducts(prev => {
            let merged = mergeRemoteProductsWithLocal(sanitizedRemote, prev);

            // Reconstituição e Restauração Automática do Catálogo Completo:
            // Se o catálogo tiver menos produtos do que o histórico total ou houver itens de propostas ausentes,
            // ressuscita todos os produtos e fotos dos orçamentos históricos e backups!
            const restored = restoreCatalogFromQuotesAndBackups(merged);
            if (restored.addedCount > 0) {
              merged = restored.products;
            }

            // Sincronização Retroativa & Permanente: injeta fotos de orçamentos e do cache nos produtos sem foto
            const quotesToSearch = remoteQuotes || getQuotes() || [];
            const { updatedProducts, updatedCount } = syncCatalogProductImagesFromQuotes(merged, quotesToSearch);
            if (updatedCount > 0) {
              console.log(`[Storage] ${updatedCount} produto(s) do catálogo enriquecidos com fotos permanentes de orçamentos.`);
              saveProducts(updatedProducts);
              // Sincroniza os produtos enriquecidos com fotos no Supabase em segundo plano
              syncBatchProductsToSupabase(updatedProducts.filter(p => p.imageUrl)).catch(() => {});
              return updatedProducts;
            }
            saveProducts(merged);
            return merged;
          });

          // Higienização de Fichas Técnicas: limpa descrições legadas permanentemente no banco Supabase
          clearAllProductDescriptionsInSupabase().catch(() => {});
        } else {
          // Se o Supabase estiver indisponível ou retornar vazio, reconstitui o catálogo local a partir dos orçamentos históricos
          const currentLocal = getProducts();
          const restored = restoreCatalogFromQuotesAndBackups(currentLocal);
          if (restored.addedCount > 0) {
            setProducts(restored.products);
            saveProducts(restored.products);
          }
        }

        // 4. Empresas e Cidades de Frete
        if (remoteCompanies && remoteCompanies.length > 0) {
          const localCompanies = getClientCompanies();
          const localById = new Map<string, ClientCompany>();
          const localByName = new Map<string, ClientCompany>();
          const deletedContactIds = getDeletedContactIds();
          const deletedCompanyIds = getDeletedCompanyIds();

          localCompanies.forEach(c => {
            localById.set(c.id, c);
            const clean = c.name.replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
            localByName.set(clean, c);
          });

          // Filtra empresas remotas contra IDs excluídos e dados de teste ou mock bloqueados
          const sanitizedRemote = remoteCompanies.filter(rc => {
            if (!rc || !rc.name) return false;
            return !isBlockedOrTestCompany(rc) && !deletedCompanyIds.has(rc.id);
          });

          const mergedCompanies = sanitizedRemote.map(rc => {
            const clean = rc.name.replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
            const local = localById.get(rc.id) || localByName.get(clean);

            // Contatos vindos da nuvem (já saneados contra IDs deletados)
            const cleanRemoteContacts = deduplicateCompanyContacts(
              (rc.contacts || []).filter(ct => !deletedContactIds.has(ct.id))
            );
            const remoteContactIds = new Set(cleanRemoteContacts.map(ct => ct.id));
            const remoteContactNames = new Set(cleanRemoteContacts.map(ct => (ct.name || '').trim().toLowerCase()));

            // Apenas adiciona contatos locais se forem criados offline e não existirem na nuvem por ID ou Nome
            const localOnlyContacts = (local?.contacts || []).filter(ct => {
              if (!ct || !ct.name) return false;
              if (deletedContactIds.has(ct.id)) return false;
              if (remoteContactIds.has(ct.id)) return false;
              if (remoteContactNames.has(ct.name.trim().toLowerCase())) return false;
              return true;
            });

            const mergedContacts = deduplicateCompanyContacts([...cleanRemoteContacts, ...localOnlyContacts]);
            const preservedPrefix = rc.prefix || local?.prefix;
            const mergedLocationCeps: Record<string, string> = {
              ...(local?.locationCeps || {}),
              ...(rc.locationCeps || {})
            };

            return {
              ...rc,
              prefix: (preservedPrefix as 'À' | 'Ao') || (rc.name.trim().toLowerCase().startsWith('ao ') ? 'Ao' : 'À'),
              website: rc.website || local?.website,
              logoUrl: rc.logoUrl || local?.logoUrl,
              locationCeps: mergedLocationCeps,
              contacts: mergedContacts
            };
          });

          // Preservar novas empresas criadas localmente que ainda não estão no banco (ignorando testes, mocks e deletadas)
          const remoteIds = new Set(sanitizedRemote.map(r => r.id));
          const localOnlyCompanies = localCompanies.filter(lc => {
            if (!lc || !lc.name) return false;
            return !remoteIds.has(lc.id) && !deletedCompanyIds.has(lc.id) && !isBlockedOrTestCompany(lc);
          });
          const finalCompanies = [...mergedCompanies, ...localOnlyCompanies];

          setClientCompanies(finalCompanies);
          saveClientCompanies(finalCompanies, false);

          if (
            localOnlyCompanies.length > 0 ||
            finalCompanies.some(c => 
              (c.website && !sanitizedRemote.find(rc => rc.id === c.id)?.website) ||
              (c.locationCeps && Object.keys(c.locationCeps).length > 0 && 
                JSON.stringify(c.locationCeps) !== JSON.stringify(sanitizedRemote.find(rc => rc.id === c.id)?.locationCeps || {})
              )
            )
          ) {
            syncClientCompaniesToSupabase(finalCompanies).catch(() => {});
          }
        }

        // 5. E-mails e Cotações Capturadas
        const remoteEmails = await fetchIncomingEmailsFromSupabase();
        if (remoteEmails && remoteEmails.length > 0) {
          setEmails(remoteEmails);
          saveEmails(remoteEmails, false);
        }
      } catch (err) {
        console.error('[Supabase] Erro ao sincronizar dados iniciais:', err);
        reportError('Falha ao Carregar Dados do Supabase', err, 'App - hydrateFromSupabase');
      }
    }

    hydrateFromSupabase();
  }, [authenticatedUserEmail]);

  // Atualizador Inteligente de Nova Versão (Deploy na Vercel -> Refresh Único Automático)
  useEffect(() => {
    const stopWatcher = startAutoVersionWatcher(() => {
      if (currentQuoteRef.current) {
        saveCurrentDraftQuote(currentQuoteRef.current);
      }
      if (quotesRef.current && quotesRef.current.length > 0) {
        saveQuotes(quotesRef.current);
      }
    });
    return () => stopWatcher();
  }, []);

  // Manter estado de clientCompanies sincronizado quando houver alterações em qualquer componente
  useEffect(() => {
    const handleCompaniesChanged = (e: any) => {
      if (e.detail && Array.isArray(e.detail)) {
        setClientCompanies(e.detail);
      }
    };
    window.addEventListener('infodesk_companies_changed', handleCompaniesChanged);
    return () => window.removeEventListener('infodesk_companies_changed', handleCompaniesChanged);
  }, []);

  // Google Workspace / Gmail Real Integration State
  const [isGoogleConnected, setIsGoogleConnected] = useState<boolean>(() => !!getStoredAccessToken());
  const [connectedUserEmail, setConnectedUserEmail] = useState<string | null>(() => getStoredUserEmail() || 'lucas@infodesk.net.br');
  const [isSyncingEmails, setIsSyncingEmails] = useState(false);
  const [emailSyncError, setEmailSyncError] = useState<string | null>(null);
  const [emailPeriod, setEmailPeriod] = useState<EmailPeriodFilter>('7d');

  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '219637540127-tle29vean1bmjgm5irhs1n3eer1iqiep.apps.googleusercontent.com';

  const [editingHistoricalQuoteId, setEditingHistoricalQuoteId] = useState<string | null>(null);
  const editingHistoricalQuoteIdRef = useRef<string | null>(null);
  editingHistoricalQuoteIdRef.current = editingHistoricalQuoteId;

  const createCleanBlankQuote = useCallback((customQuotes?: Quote[], customSettings?: CompanySettings): Quote => {
    const s = customSettings || settings;
    const qList = customQuotes || quotes;
    const defaultMarkup = s.defaultMarkupPercent ?? 23.5;
    const defaultTax = s.defaultTaxPercent ?? 9.1;
    const defaultShipping = s.defaultShippingCost ?? 0;

    return {
      id: `quote-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      code: generateQuoteCode('COTACAO', new Date(), qList),
      clientCompany: '',
      contactPerson: '',
      clientEmail: '',
      clientPhone: '',
      subject: 'Fornecimento de Materiais',
      city: 'Brasília',
      date: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }),
      validityDays: formatProposalValidityText(s.defaultValidityDays),
      paymentTerms: s.defaultPaymentTerms,
      deliveryDays: s.defaultDeliveryDays,
      warrantyTerms: s.defaultWarrantyTerms,
      openingText: s.defaultOpeningText,
      items: [],
      totalCost: 0,
      totalProfit: 0,
      totalAmount: 0,
      averageMargin: defaultMarkup,
      globalMarkupPercent: defaultMarkup,
      globalTaxPercent: defaultTax,
      globalShipping: defaultShipping,
      showShippingInProposal: false,
      status: 'draft',
      createdAt: new Date().toISOString()
    };
  }, [settings, quotes]);

  const [currentQuote, setCurrentQuote] = useState<Quote>(() => {
    const draft = getCurrentDraftQuote();
    // Diretriz do Lucas: Só restaura se for rascunho de verdade, NUNCA cotação salva do histórico
    if (draft && !isBlockedOrTestQuote(draft) && (draft.status || 'draft') === 'draft' && !draft.sentAt && (
      (Array.isArray(draft.items) && draft.items.length > 0) ||
      (draft.clientCompany && draft.clientCompany.trim())
    )) {
      const isHistorical = quotes.some(q => (q.id === draft.id || q.code === draft.code) && (q.status === 'sent' || q.status === 'approved'));
      if (!isHistorical) {
        return draft;
      }
    }
    // Sempre inicia em branco se não houver um rascunho real em digitação
    const defaultMarkup = settings.defaultMarkupPercent ?? 23.5;
    const defaultTax = settings.defaultTaxPercent ?? 9.1;
    const defaultShipping = settings.defaultShippingCost ?? 0;
    return {
      id: `quote-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      code: generateQuoteCode('COTACAO', new Date(), quotes),
      clientCompany: '',
      contactPerson: '',
      clientEmail: '',
      clientPhone: '',
      subject: 'Fornecimento de Materiais',
      city: 'Brasília',
      date: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }),
      validityDays: formatProposalValidityText(settings.defaultValidityDays),
      paymentTerms: settings.defaultPaymentTerms,
      deliveryDays: settings.defaultDeliveryDays,
      warrantyTerms: settings.defaultWarrantyTerms,
      openingText: settings.defaultOpeningText,
      items: [],
      totalCost: 0,
      totalProfit: 0,
      totalAmount: 0,
      averageMargin: defaultMarkup,
      globalMarkupPercent: defaultMarkup,
      globalTaxPercent: defaultTax,
      globalShipping: defaultShipping,
      showShippingInProposal: false,
      status: 'draft',
      createdAt: new Date().toISOString()
    };
  });

  useEffect(() => {
    onLeaveBuilderRef.current = () => {
      if (editingHistoricalQuoteIdRef.current) {
        const existingInList = quotesRef.current.find(q => isSameQuote(q, currentQuoteRef.current));
        const qToPersist = preservePurchaseDataOnQuote({
          ...currentQuoteRef.current,
          updatedAt: new Date().toISOString()
        }, existingInList);

        if (qToPersist.items && qToPersist.items.length > 0) {
          if (qToPersist.code) saveQuoteItemsBackup(qToPersist.code, qToPersist.items);
          if (qToPersist.id) saveQuoteItemsBackup(qToPersist.id, qToPersist.items);

          setQuotes(prev => {
            const idx = prev.findIndex(q => isSameQuote(q, qToPersist));
            let next: Quote[];
            if (idx >= 0) {
              next = [...prev];
              next[idx] = qToPersist;
            } else {
              next = [qToPersist, ...prev];
            }
            saveQuotes(next);
            return next;
          });

          syncQuoteToSupabase(qToPersist).catch(err => {
            reportError('Erro ao Sincronizar Proposta ao Sair do Editor', err, 'App - syncQuoteToSupabase');
          });
        }

        setEditingHistoricalQuoteId(null);
        editingHistoricalQuoteIdRef.current = null;
        const blank = createCleanBlankQuote();
        setCurrentQuote(blank);
        saveCurrentDraftQuote(blank);
      }
    };
  }, [createCleanBlankQuote]);

  useEffect(() => { 
    if (isSettingsHydratedRef.current) {
      saveSettings(settings, false); 
    }
  }, [settings]);

  const currentQuoteRef = useRef(currentQuote);
  currentQuoteRef.current = currentQuote;

  const quotesRef = useRef(quotes);
  quotesRef.current = quotes;

  const productsRef = useRef(products);
  productsRef.current = products;

  const isInitialStorageMountRef = useRef(true);

  useEffect(() => {
    if (isInitialStorageMountRef.current) return;
    const t = setTimeout(() => saveProducts(products), 1200);
    return () => clearTimeout(t);
  }, [products]);

  useEffect(() => {
    if (isInitialStorageMountRef.current) return;
    const t = setTimeout(() => saveEmails(emails, false), 1200);
    return () => clearTimeout(t);
  }, [emails]);

  useEffect(() => {
    if (isInitialStorageMountRef.current) {
      isInitialStorageMountRef.current = false;
      return;
    }
    const t = setTimeout(() => saveQuotes(quotes), 1200);
    return () => clearTimeout(t);
  }, [quotes]);

  // Debounce de 800ms para salvar rascunho de tela e espelhar edições em memória sem bloquear a thread de digitação
  useEffect(() => {
    const timer = setTimeout(() => {
      saveCurrentDraftQuote(currentQuote);
      if (currentQuote && currentQuote.items && currentQuote.items.length > 0) {
        setQuotes(prev => {
          const idx = prev.findIndex(q => isSameQuote(q, currentQuote));
          if (idx >= 0) {
            const existing = prev[idx];
            if (
              existing.totalAmount === currentQuote.totalAmount &&
              existing.items?.length === currentQuote.items?.length &&
              existing.clientCompany === currentQuote.clientCompany &&
              existing.status === currentQuote.status &&
              existing.updatedAt === currentQuote.updatedAt
            ) {
              return prev;
            }
            const next = [...prev];
            next[idx] = { ...existing, ...currentQuote, updatedAt: currentQuote.updatedAt || new Date().toISOString() };
            return next;
          }
          return prev;
        });
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [currentQuote]);

  // Listener estável único de beforeunload (F5 instantâneo sem perda de dados)
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (currentQuoteRef.current) {
        const cur = currentQuoteRef.current;
        saveCurrentDraftQuote(cur);
        if (cur.items && cur.items.length > 0) {
          if (cur.code) saveQuoteItemsBackup(cur.code, cur.items);
          if (cur.id) saveQuoteItemsBackup(cur.id, cur.items);
          const savedQuotes = getQuotes();
          const idx = savedQuotes.findIndex(sq => isSameQuote(sq, cur));
          if (idx >= 0) {
            const updatedSq = { ...savedQuotes[idx], ...cur, updatedAt: new Date().toISOString() };
            savedQuotes[idx] = updatedSq;
            saveQuotes(savedQuotes);
            if (quotesRef.current) {
              const qRefIdx = quotesRef.current.findIndex(sq => isSameQuote(sq, cur));
              if (qRefIdx >= 0) quotesRef.current[qRefIdx] = updatedSq;
            }
          }
        }
      }
      if (quotesRef.current && quotesRef.current.length > 0) {
        saveQuotes(quotesRef.current);
      }
      const isBusy = isScannerBusyRef.current || (typeof window !== 'undefined' && Boolean((window as any).__INFODESK_SCANNER_BUSY__));
      if (activeTabRef.current === 'websearch' && isBusy) {
        e.preventDefault();
        e.returnValue = 'Uma pesquisa de produto está em andamento no Scanner. Se sair ou recarregar agora, o progresso será perdido.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  useEffect(() => { saveActiveTab(activeTab); }, [activeTab]);

  // Integração ERP -> SmartQuote: pré-preenche nova cotação ao receber parâmetros via URL
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.search) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') !== 'new_quote') return;

    const companyParam = (params.get('company') || '').trim();
    const contactParam = (params.get('contact') || '').trim();
    const emailParam = (params.get('email') || '').trim().toLowerCase();
    const phoneParam = (params.get('phone') || '').trim();
    const cityParam = (params.get('city') || '').trim();

    if (companyParam) {
      const blank = createCleanBlankQuote();
      const formattedCompany = formatCompanyPrefix(companyParam);
      const prefilledQuote: Quote = {
        ...blank,
        code: generateQuoteCode(formattedCompany, new Date(), quotesRef.current),
        clientCompany: formattedCompany,
        contactPerson: contactParam ? formatContactPerson(contactParam) : '',
        clientEmail: emailParam,
        clientPhone: phoneParam,
        city: cityParam || blank.city,
        deliveryLocation: cityParam || blank.deliveryLocation,
        shippingTerms: cityParam ? `Frete incluso p/ ${cityParam}.` : blank.shippingTerms,
      };
      setEditingHistoricalQuoteId(null);
      editingHistoricalQuoteIdRef.current = null;
      setCurrentQuote(prefilledQuote);
      saveCurrentDraftQuote(prefilledQuote);
      setActiveTabState('builder');
      saveActiveTab('builder');
    }
  }, [createCleanBlankQuote]);

  // Sincroniza o histórico do navegador (permite que o botão Voltar/Avançar retorne para a tela anterior da aplicação)
  useEffect(() => {
    // 1. Inicializa o estado atual no histórico com a hash correspondente
    const initialHashTab = getTabFromHash();
    const currentInitial = initialHashTab || activeTab;
    window.history.replaceState({ tab: currentInitial }, '', `#${currentInitial}`);

    // 2. Intercepta os eventos de voltar/avançar do navegador (popstate)
    const handlePopState = (event: PopStateEvent) => {
      // Fecha modais flutuantes se estiverem abertos
      setIsEmailModalOpen(false);
      setIsSettingsOpen(false);

      let targetTab: TabType | null = null;
      if (event.state && typeof event.state.tab === 'string' && VALID_TABS.includes(event.state.tab as TabType)) {
        targetTab = event.state.tab as TabType;
      } else {
        const hashTab = getTabFromHash();
        if (hashTab) targetTab = hashTab;
      }

      if (targetTab && targetTab !== activeTabRef.current) {
        if (!confirmScannerExitIfNeeded()) {
          // Re-adiciona a hash do websearch para que a URL e histórico do navegador permaneçam no scanner
          window.history.pushState({ tab: 'websearch' }, '', '#websearch');
          return;
        }
        setActiveTabState(targetTab);
        saveActiveTab(targetTab);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [confirmScannerExitIfNeeded]);

  const handleConnectGoogle = async () => {
    try {
      setEmailSyncError(null);
      setIsSyncingEmails(true);
      const targetEmail = connectedUserEmail || 'lucas@infodesk.net.br';
      const { token, email } = await requestGmailAccessToken(googleClientId, false, targetEmail);
      const cleanEmail = (email || 'lucas@infodesk.net.br').replace('@infodesk.com.br', '@infodesk.net.br');
      setIsGoogleConnected(true);
      setConnectedUserEmail(cleanEmail);
      setSettings(prev => {
        const updated = { ...prev, googleAccountEmail: cleanEmail, email: cleanEmail, googleWorkspaceConnected: true };
        saveSettings(updated);
        return updated;
      });

      const realMessages = await fetchRealGmailMessages(token, emailPeriod);
      if (realMessages && realMessages.length > 0) {
        const sanitized = realMessages.map(sanitizeEmailObject);
        setEmails(sanitized);
        saveEmails(sanitized);
      }
    } catch (err: any) {
      setEmailSyncError(err.message || 'Não foi possível autenticar com o Google. Verifique se o pop-up foi autorizado.');
    } finally {
      setIsSyncingEmails(false);
    }
  };

  const handleSwitchGoogleAccount = async () => {
    disconnectGmailAccount();
    setIsGoogleConnected(false);
    setConnectedUserEmail(null);
    try {
      const auth = await requestGmailAccessToken(googleClientId, true);
      const cleanEmail = (auth.email || 'lucas@infodesk.net.br').replace('@infodesk.com.br', '@infodesk.net.br');
      setIsGoogleConnected(true);
      setConnectedUserEmail(cleanEmail);
      setSettings(prev => {
        const updated = { ...prev, googleAccountEmail: cleanEmail, email: cleanEmail, googleWorkspaceConnected: true };
        saveSettings(updated);
        return updated;
      });
    } catch (err: any) {
      console.warn('Troca de conta cancelada ou falhou:', err);
    }
  };

  const handleRefreshEmails = async (period?: EmailPeriodFilter) => {
    const targetPeriod = period || emailPeriod;
    if (period) {
      setEmailPeriod(period);
    }
    const token = getStoredAccessToken();
    if (!token) {
      // Quando não estiver conectado ao Google, apenas ajusta o filtro visual sem forçar pop-up
      return;
    }
    try {
      setEmailSyncError(null);
      setIsSyncingEmails(true);
      const realMessages = await fetchRealGmailMessages(token, targetPeriod);
      if (realMessages && realMessages.length > 0) {
        const sanitized = realMessages.map(sanitizeEmailObject);
        setEmails(sanitized);
        saveEmails(sanitized);
      }
    } catch (err: any) {
      setEmailSyncError(err.message || 'Erro ao buscar e-mails do Gmail.');
      if (String(err.message).toLowerCase().includes('expirada')) {
        setIsGoogleConnected(false);
      }
    } finally {
      setIsSyncingEmails(false);
    }
  };

  const handleDisconnectGoogle = () => {
    disconnectGmailAccount();
    setIsGoogleConnected(false);
    setConnectedUserEmail(null);
    setSettings(prev => ({ ...prev, googleWorkspaceConnected: false }));
  };

  const handleSelectEmailToQuote = (email: IncomingEmail) => {
    const markup = settings.defaultMarkupPercent ?? 23.5;
    const tax = settings.defaultTaxPercent ?? 9.02;
    const shipping = settings.defaultShippingCost ?? 0;

    const items: QuoteItem[] = email.suggestedItems.map((item, idx) => {
      // 1. Exact catalog search
      const matchedProd = products.find(p => p.name.toLowerCase() === item.name.toLowerCase() || p.name.toLowerCase().includes(item.name.toLowerCase()));
      
      // 2. Automated search using the exact product description from the email/table
      const exactSearchRef = item.rawSearchQuery || [item.name, item.description].filter(Boolean).join(' - ');
      const resolved = resolveProductDetails(exactSearchRef, item.description);

      // Cost price: catalog > resolved marketplace cost > suggested estimated cost
      const cost = matchedProd ? matchedProd.costPrice : (resolved.estimatedCost || item.estimatedCost || 0);
      const unitPrice = item.unitPrice || calculateCommercialUnitPrice(cost, shipping, markup, tax);
      const markupPercent = (item.unitPrice && cost > 0)
        ? calculateMarkupFromUnitPrice(item.unitPrice, cost, shipping, tax)
        : (item.markupPercent || markup);
      const totalPrice = Number((unitPrice * item.quantity).toFixed(2));

      // Image: inline image from table > catalog photo > resolved web photo
      const finalImageUrl = item.imageUrl || matchedProd?.imageUrl || resolved.imageUrl;

      // Part Number & NCM (clean codes)
      const finalPartNumber = item.partNumber || item.itemCode || matchedProd?.partNumber || resolved.partNumber;
      const finalNcm = item.ncm || matchedProd?.ncm || resolved.ncm;

      // Exact marketplace URL (apenas se for link exato do produto)
      const itemUrl = (item.sourceUrl && isExactProductUrl(item.sourceUrl)) 
        ? item.sourceUrl 
        : (isExactProductUrl(resolved.sourceUrl) ? resolved.sourceUrl : (isExactProductUrl(matchedProd?.sourceUrl) ? matchedProd?.sourceUrl : ''));

      return {
        id: `item-${Date.now()}-${idx}`,
        itemNumber: idx + 1,
        productId: matchedProd?.id,
        name: formatProductSentenceCase(resolved.standardizedName || item.name),
        description: '',
        rawSearchQuery: exactSearchRef,
        partNumber: finalPartNumber,
        ncm: finalNcm,
        imageUrl: finalImageUrl,
        showImage: false,
        quantity: item.quantity,
        unit: item.unit || 'Un.',
        costPrice: cost,
        shippingCost: shipping,
        taxPercent: tax,
        markupPercent,
        unitPrice,
        totalPrice,
        sourceUrl: itemUrl
      };
    });

    let totalCost = 0;
    let totalShipping = 0;
    let totalAmount = 0;
    let totalTaxes = 0;

    items.forEach(i => {
      const qty = i.quantity || 1;
      const itemCost = i.costPrice * qty;
      const itemShipping = (i.shippingCost || 0) * qty;
      const itemTotal = i.totalPrice;
      const itemTax = itemTotal * ((i.taxPercent || tax) / 100);

      totalCost += itemCost;
      totalShipping += itemShipping;
      totalAmount += itemTotal;
      totalTaxes += itemTax;
    });

    const totalProfit = totalAmount - totalCost - totalShipping - totalTaxes;
    const directCosts = totalCost + totalShipping;
    const averageMargin = directCosts > 0 ? (totalProfit / directCosts) * 100 : 0;
    const detectedLocation = email.deliveryLocation || extractDeliveryLocation(email.body, `${email.snippet} ${email.senderCompany}`);
    const shippingTerms = `Frete incluso p/ ${detectedLocation}.`;

    const newQuote: Quote = {
      id: `quote-${Date.now()}`,
      code: generateQuoteCode(email.senderCompany),
      clientCompany: formatCompanyPrefix(email.senderCompany),
      contactPerson: formatContactPerson(email.senderName),
      clientEmail: (email.senderEmail || '').toLowerCase().trim(),
      clientPhone: email.senderPhone || extractContactPhone(email.body) || extractContactPhone(email.bodyHtml || '') || '',
      subject: email.subject,
      city: 'Brasília',
      date: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }),
      validityDays: formatProposalValidityText(settings.defaultValidityDays),
      paymentTerms: settings.defaultPaymentTerms,
      deliveryDays: settings.defaultDeliveryDays,
      warrantyTerms: settings.defaultWarrantyTerms,
      deliveryLocation: detectedLocation,
      shippingTerms,
      openingText: settings.defaultOpeningText,
      items,
      totalCost: Number(totalCost.toFixed(2)),
      totalShipping: Number(totalShipping.toFixed(2)),
      totalTaxes: Number(totalTaxes.toFixed(2)),
      totalProfit: Number(totalProfit.toFixed(2)),
      totalAmount: Number(totalAmount.toFixed(2)),
      averageMargin: Number(averageMargin.toFixed(1)),
      globalMarkupPercent: markup,
      globalTaxPercent: tax,
      globalShipping: shipping,
      showShippingInProposal: !isBrasiliaDelivery(detectedLocation),
      showProductImages: true,
      status: 'draft',
      createdAt: new Date().toISOString()
    };

    const updatedComps = registerOrUpdateClient(
      newQuote.clientCompany,
      newQuote.contactPerson,
      newQuote.clientEmail,
      newQuote.clientPhone,
      newQuote.deliveryLocation
    );
    setClientCompanies(updatedComps);

    setCurrentQuote(newQuote);
    setActiveTab('builder');
  };

  const handleSendInboxToScanner = useCallback((
    items: IncomingEmail['suggestedItems'],
    options?: {
      photoUrl?: string;
      senderCompany?: string;
      senderName?: string;
      senderEmail?: string;
      senderPhone?: string;
      deliveryLocation?: string;
      subject?: string;
    }
  ) => {
    if (!items || items.length === 0) return;

    const formattedLines = items.map(it => {
      const cleanName = (it.name || '').trim();
      const codePart = it.partNumber ? ` [Ref: ${it.partNumber}]` : '';
      const qtyPart = ` | Qtd: ${it.quantity || 1} ${it.unit || 'Un.'}`;
      return `${cleanName}${codePart}${qtyPart}`.trim();
    }).filter(Boolean);

    const fullText = formattedLines.join('\n');
    const photos = options?.photoUrl ? [options.photoUrl] : [];

    if (options?.senderCompany || options?.senderName) {
      setPendingScannerClient({
        clientCompany: options.senderCompany,
        contactPerson: options.senderName,
        clientEmail: options.senderEmail,
        clientPhone: options.senderPhone,
        deliveryLocation: options.deliveryLocation,
        subject: options.subject
      });
      registerOrUpdateClient(
        options.senderCompany || '',
        options.senderName || '',
        options.senderEmail,
        options.senderPhone,
        options.deliveryLocation
      );
    }

    setWebSearchQuery(fullText);
    setWebSearchTargetIndex(null);
    setWebSearchExistingItem(null);
    setScannerInitialPhotos(photos);
    setScannerAutoStart(true);
    setScannerTriggerKey(Date.now());

    setActiveTab('websearch');
  }, [setActiveTab]);

  const handleParseCustomEmail = (rawText: string) => {
    const parsedItems = extractItemsFromEmailContent(rawText);
    const markup = settings.defaultMarkupPercent ?? 23.5;
    const tax = settings.defaultTaxPercent ?? 9.02;
    const shipping = settings.defaultShippingCost ?? 0;

    const items: QuoteItem[] = parsedItems.map((item, idx) => {
      const matchedProd = products.find(p => p.name.toLowerCase() === item.name.toLowerCase() || p.name.toLowerCase().includes(item.name.toLowerCase()));
      const exactSearchRef = item.rawSearchQuery || [item.name, item.description].filter(Boolean).join(' - ');
      const resolved = resolveProductDetails(exactSearchRef, item.description);

      const cost = matchedProd ? matchedProd.costPrice : (resolved.estimatedCost || item.estimatedCost || 0);
      const unitPrice = calculateCommercialUnitPrice(cost, shipping, markup, tax);
      const totalPrice = Number((unitPrice * item.quantity).toFixed(2));

      const finalImageUrl = item.imageUrl || matchedProd?.imageUrl || resolved.imageUrl;
      const finalPartNumber = item.partNumber || item.itemCode || matchedProd?.partNumber || resolved.partNumber;
      const finalNcm = item.ncm || matchedProd?.ncm || resolved.ncm;
      const itemUrl = (item.sourceUrl && isExactProductUrl(item.sourceUrl))
        ? item.sourceUrl
        : (isExactProductUrl(resolved.sourceUrl) ? resolved.sourceUrl : (isExactProductUrl(matchedProd?.sourceUrl) ? matchedProd?.sourceUrl : ''));

      return {
        id: `item-${Date.now()}-${idx}`,
        itemNumber: idx + 1,
        productId: matchedProd?.id,
        name: formatProductSentenceCase(resolved.standardizedName || item.name),
        description: '',
        rawSearchQuery: exactSearchRef,
        partNumber: finalPartNumber,
        ncm: finalNcm,
        imageUrl: finalImageUrl,
        showImage: false,
        quantity: item.quantity,
        unit: item.unit || 'Un.',
        costPrice: cost,
        shippingCost: shipping,
        taxPercent: tax,
        markupPercent: markup,
        unitPrice,
        totalPrice,
        sourceUrl: itemUrl
      };
    });

    let totalCost = 0;
    let totalShipping = 0;
    let totalAmount = 0;
    let totalTaxes = 0;

    items.forEach(i => {
      const qty = i.quantity || 1;
      const itemCost = i.costPrice * qty;
      const itemShipping = (i.shippingCost || 0) * qty;
      const itemTotal = i.totalPrice;
      const itemTax = itemTotal * ((i.taxPercent || tax) / (100 + (i.taxPercent || tax)));

      totalCost += itemCost;
      totalShipping += itemShipping;
      totalAmount += itemTotal;
      totalTaxes += itemTax;
    });

    const totalProfit = totalAmount - totalCost - totalShipping - totalTaxes;
    const directCosts = totalCost + totalShipping;
    const averageMargin = directCosts > 0 ? (totalProfit / directCosts) * 100 : 0;
    const detectedLocation = extractDeliveryLocation(rawText);
    const shippingTerms = `Frete incluso p/ ${detectedLocation}.`;
    const detectedCompany = extractFullCompanyName('', '', '', rawText);
    const companyName = detectedCompany || '';
    const cleanPrefix = companyName ? companyName.replace(/[^A-Za-z0-9]/g, ' ').trim().split(/\s+/)[0].toUpperCase() : 'COT';
    const code = `${cleanPrefix} ${new Date().toLocaleDateString('pt-BR').replace(/\//g, '')}`;

    const detectedContactPerson = extractContactPersonFromText(rawText);
    const detectedEmail = extractEmailFromText(rawText);
    const detectedPhone = extractContactPhone(rawText) || '';

    const newQuote: Quote = {
      id: `quote-${Date.now()}`,
      code,
      clientCompany: companyName ? formatCompanyPrefix(companyName) : '',
      contactPerson: detectedContactPerson ? formatContactPerson(detectedContactPerson) : '',
      clientEmail: detectedEmail,
      clientPhone: detectedPhone,
      subject: companyName ? `Proposta Comercial — ${companyName}` : 'Proposta Comercial',
      city: 'Brasília',
      date: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }),
      validityDays: formatProposalValidityText(settings.defaultValidityDays),
      paymentTerms: settings.defaultPaymentTerms,
      deliveryDays: settings.defaultDeliveryDays,
      warrantyTerms: settings.defaultWarrantyTerms,
      deliveryLocation: detectedLocation,
      shippingTerms,
      openingText: settings.defaultOpeningText,
      items,
      totalCost: Number(totalCost.toFixed(2)),
      totalShipping: Number(totalShipping.toFixed(2)),
      totalTaxes: Number(totalTaxes.toFixed(2)),
      totalProfit: Number(totalProfit.toFixed(2)),
      totalAmount: Number(totalAmount.toFixed(2)),
      averageMargin: Number(averageMargin.toFixed(1)),
      globalMarkupPercent: markup,
      globalTaxPercent: tax,
      globalShipping: shipping,
      showShippingInProposal: !isBrasiliaDelivery(detectedLocation),
      status: 'draft',
      createdAt: new Date().toISOString()
    };

    setCurrentQuote(newQuote);
    setActiveTab('builder');
  };

  const handleNewQuote = () => {
    setEditingHistoricalQuoteId(null);
    editingHistoricalQuoteIdRef.current = null;
    const blank = createCleanBlankQuote();
    setCurrentQuote(blank);
    saveCurrentDraftQuote(blank);
    setActiveTab('builder');
  };

  const handleNavigateToBuilder = () => {
    // Diretriz do Lucas: Ao clicar em "Cotação" na Navbar superior:
    // Se o usuário estava editando cotação do histórico ou se a atual já está salva/enviada,
    // sempre abre uma nova proposta limpa em branco!
    const isHistorical = Boolean(editingHistoricalQuoteId) || 
      (currentQuote.status && currentQuote.status !== 'draft') || 
      Boolean(currentQuote.sentAt) ||
      quotes.some(q => (q.id === currentQuote.id || q.code === currentQuote.code) && (q.status === 'sent' || q.status === 'approved'));

    if (isHistorical) {
      handleNewQuote();
    } else {
      setActiveTab('builder');
    }
  };

  const handleSaveProductToCatalog = async (p: Product) => {
    const nowIso = new Date().toISOString();
    let savedProduct: Product = {
      ...p,
      lastUpdated: nowIso
    };
    let oldProductSnapshot: Product | undefined;

    setProducts(prev => {
      const normName = normalizeSearchText(p.name);
      const normPn = (p.partNumber || '').trim().toLowerCase();
      const normSku = (p.sku || '').trim().toLowerCase();

      const existingIdx = prev.findIndex(item => {
        const itemSku = (item.sku || '').trim().toLowerCase();
        const itemPn = (item.partNumber || '').trim().toLowerCase();
        const itemName = normalizeSearchText(item.name);

        if (p.id && item.id === p.id) return true;
        if (normPn && normPn.length >= 3 && itemPn === normPn) return true;
        if (normSku && !normSku.startsWith('inf-auto-') && itemSku === normSku) return true;
        if (normName && normName.length >= 3 && itemName === normName) return true;
        return false;
      });

      const resolvedImg = (p.imageUrl && p.imageUrl.trim()) ||
        (existingIdx >= 0 && prev[existingIdx].imageUrl && prev[existingIdx].imageUrl.trim()) ||
        findProductImageInCache(p.name, p.partNumber, p.sku) ||
        '';

      if (resolvedImg) {
        saveProductImageToCache(
          { name: p.name, partNumber: p.partNumber, sku: p.sku },
          resolvedImg,
          false
        );
      }

      let next: Product[];
      if (existingIdx >= 0) {
        const existing = prev[existingIdx];
        oldProductSnapshot = existing;
        savedProduct = { 
          ...existing, 
          ...p, 
          id: existing.id,
          sku: (p.sku && p.sku.trim()) || existing.sku || '',
          partNumber: (p.partNumber && p.partNumber.trim()) || existing.partNumber || '',
          costPrice: Number(p.costPrice) > 0 ? Number(p.costPrice) : (Number(existing.costPrice) || 0),
          dollarPrice: (p.dollarPrice !== undefined && Number(p.dollarPrice) > 0) ? Number(p.dollarPrice) : existing.dollarPrice,
          dollarSurchargePercent: (p.dollarSurchargePercent !== undefined && Number(p.dollarSurchargePercent) > 0) ? Number(p.dollarSurchargePercent) : existing.dollarSurchargePercent,
          sourceUrl: (p.sourceUrl && p.sourceUrl.trim()) ? p.sourceUrl.trim() : (existing.sourceUrl || ''),
          supplier: (p.supplier && p.supplier.trim()) || existing.supplier || '',
          imageUrl: resolvedImg,
          lastUpdated: nowIso
        };
        next = [...prev];
        next[existingIdx] = savedProduct;
      } else {
        savedProduct = {
          ...p,
          imageUrl: resolvedImg,
          lastUpdated: nowIso
        };
        next = [savedProduct, ...prev];
      }
      const deduped = deduplicateProductsList(next);
      saveProducts(deduped);
      return deduped;
    });

    unrecordDeletedProduct(savedProduct);
    await syncProductToSupabase(savedProduct);

    if (oldProductSnapshot) {
      handleCascadeProductUpdate(savedProduct, oldProductSnapshot).catch(() => {});
    }
  };

  const handleCascadeProductUpdate = useCallback(async (updatedProduct: Product, oldProduct?: Product) => {
    const normUpdatedName = normalizeSearchText(updatedProduct.name || '');
    const normOldName = oldProduct?.name ? normalizeSearchText(oldProduct.name) : '';
    const normUpdatedPn = (updatedProduct.partNumber || '').trim().toLowerCase();
    const normOldPn = (oldProduct?.partNumber || '').trim().toLowerCase();
    const normUpdatedSku = (updatedProduct.sku || '').trim().toLowerCase();
    const normOldSku = (oldProduct?.sku || '').trim().toLowerCase();

    const checkMatches = (it: { productId?: string; partNumber?: string; sku?: string; name?: string }) => {
      const itPn = (it.partNumber || '').trim().toLowerCase();
      const itSku = (it.sku || '').trim().toLowerCase();
      const itName = normalizeSearchText(it.name || '');

      if (it.productId && (it.productId === updatedProduct.id || (oldProduct && it.productId === oldProduct.id))) return true;
      if (normUpdatedPn && normUpdatedPn.length >= 3 && itPn === normUpdatedPn) return true;
      if (normOldPn && normOldPn.length >= 3 && itPn === normOldPn) return true;
      if (normUpdatedSku && !normUpdatedSku.startsWith('inf-auto-') && itSku === normUpdatedSku) return true;
      if (normOldSku && !normOldSku.startsWith('inf-auto-') && itSku === normOldSku) return true;
      if (normOldName && normOldName.length >= 3 && itName === normOldName) return true;
      if (normUpdatedName && normUpdatedName.length >= 3 && itName === normUpdatedName) return true;
      return false;
    };

    // 1. Atualizar quotes em memória e salvar
    let hasQuotesChanged = false;
    const quotesToSync: Quote[] = [];

    setQuotes(prevQuotes => {
      const next = prevQuotes.map(q => {
        if (!Array.isArray(q.items) || q.items.length === 0) return q;
        let itemsChanged = false;
        const newItems = q.items.map(it => {
          if (!checkMatches(it)) return it;
          itemsChanged = true;
          return {
            ...it,
            productId: updatedProduct.id,
            name: updatedProduct.name,
            partNumber: updatedProduct.partNumber || it.partNumber,
            sku: updatedProduct.sku || it.sku,
            ncm: updatedProduct.ncm || it.ncm,
            category: updatedProduct.category || it.category,
            imageUrl: updatedProduct.imageUrl || it.imageUrl,
            showImage: updatedProduct.imageUrl ? true : it.showImage,
            sourceUrl: (updatedProduct.sourceUrl && updatedProduct.sourceUrl.trim()) ? updatedProduct.sourceUrl.trim() : it.sourceUrl,
            supplier: (updatedProduct.supplier && updatedProduct.supplier.trim()) ? updatedProduct.supplier.trim() : it.supplier,
            dollarPrice: (updatedProduct.dollarPrice !== undefined && Number(updatedProduct.dollarPrice) > 0) ? Number(updatedProduct.dollarPrice) : it.dollarPrice,
            dollarSurchargePercent: (updatedProduct.dollarSurchargePercent !== undefined && Number(updatedProduct.dollarSurchargePercent) > 0) ? Number(updatedProduct.dollarSurchargePercent) : it.dollarSurchargePercent,
            description: updatedProduct.description?.trim() ? updatedProduct.description : it.description
          };
        });

        if (itemsChanged) {
          hasQuotesChanged = true;
          const updatedQ = { ...q, items: newItems };
          if (updatedQ.code) saveQuoteItemsBackup(updatedQ.code, newItems);
          if (updatedQ.id) saveQuoteItemsBackup(updatedQ.id, newItems);
          quotesToSync.push(updatedQ);
          return updatedQ;
        }
        return q;
      });

      if (hasQuotesChanged) {
        saveQuotes(next);
      }
      return next;
    });

    // 2. Atualizar currentQuote (se estiver aberta no QuoteBuilder)
    setCurrentQuote(prev => {
      if (!prev || !Array.isArray(prev.items) || prev.items.length === 0) return prev;
      let itemsChanged = false;
      const newItems = prev.items.map(it => {
        if (!checkMatches(it)) return it;
        itemsChanged = true;
        return {
          ...it,
          productId: updatedProduct.id,
          name: updatedProduct.name,
          partNumber: updatedProduct.partNumber || it.partNumber,
          sku: updatedProduct.sku || it.sku,
          ncm: updatedProduct.ncm || it.ncm,
          category: updatedProduct.category || it.category,
          imageUrl: updatedProduct.imageUrl || it.imageUrl,
          showImage: updatedProduct.imageUrl ? true : it.showImage,
          sourceUrl: (updatedProduct.sourceUrl && updatedProduct.sourceUrl.trim()) ? updatedProduct.sourceUrl.trim() : it.sourceUrl,
          supplier: (updatedProduct.supplier && updatedProduct.supplier.trim()) ? updatedProduct.supplier.trim() : it.supplier,
          dollarPrice: (updatedProduct.dollarPrice !== undefined && Number(updatedProduct.dollarPrice) > 0) ? Number(updatedProduct.dollarPrice) : it.dollarPrice,
          dollarSurchargePercent: (updatedProduct.dollarSurchargePercent !== undefined && Number(updatedProduct.dollarSurchargePercent) > 0) ? Number(updatedProduct.dollarSurchargePercent) : it.dollarSurchargePercent,
          description: updatedProduct.description?.trim() ? updatedProduct.description : it.description
        };
      });

      if (itemsChanged) {
        const updatedDraft = { ...prev, items: newItems };
        saveCurrentDraftQuote(updatedDraft);
        if (updatedDraft.code) saveQuoteItemsBackup(updatedDraft.code, newItems);
        if (updatedDraft.id) saveQuoteItemsBackup(updatedDraft.id, newItems);
        return updatedDraft;
      }
      return prev;
    });

    // 3. Atualizar Compras Diretas Avulsas (directPurchases)
    try {
      const dps = getDirectPurchases();
      let dpsChanged = false;
      const updatedDps = dps.map(dp => {
        if (!checkMatches(dp)) return dp;
        dpsChanged = true;
        return {
          ...dp,
          productId: updatedProduct.id,
          name: updatedProduct.name,
          partNumber: updatedProduct.partNumber || dp.partNumber,
          imageUrl: updatedProduct.imageUrl || dp.imageUrl,
          description: updatedProduct.description?.trim() ? updatedProduct.description : dp.description
        };
      });
      if (dpsChanged) {
        saveDirectPurchases(updatedDps);
      }
    } catch (dpErr) {
      console.warn('[Cascade Product] Erro ao atualizar compras diretas:', dpErr);
    }

    // 4. Sincronizar quotes alteradas com o Supabase em segundo plano
    if (quotesToSync.length > 0) {
      quotesToSync.forEach(q => {
        syncQuoteToSupabase(q).catch(err => {
          console.warn('[Cascade Product] Erro ao sincronizar proposta alterada com Supabase:', q.code, err);
        });
      });
    }
  }, []);

  /**
   * Trava de Segurança de Catálogo & Mídia:
   * Garante que TODOS os produtos de um orçamento salvo/enviado fiquem permanentemente
   * cadastrados e atualizados no catálogo (com foto no Storage, preço de custo e link de compra).
   */
  const ensureQuoteItemsRegisteredInCatalog = useCallback(async (items: QuoteItem[]): Promise<QuoteItem[]> => {
    if (!Array.isArray(items) || items.length === 0) return items;

    const nowIso = new Date().toISOString();
    const persistedImages = await Promise.all(
      items.map((it, idx) =>
        ensurePersistedImageUrl(it.imageUrl, it.partNumber || it.name || `quote-item-${idx + 1}`)
      )
    );

    const currentCatalog = [...(productsRef.current || [])];
    const touchedProducts: Product[] = [];
    let catalogChanged = false;

    const updatedItems: QuoteItem[] = items.map((item, idx) => {
      const cleanName = (item.name || '').trim();
      if (cleanName.length < 2) return item;

      const finalImg = persistedImages[idx] || (item.imageUrl || '').trim();
      const cleanSourceUrl = (item.sourceUrl || '').trim();
      const cleanSupplier = (item.supplier || '').trim();
      const cleanPn = (item.partNumber || '').trim();
      const cleanCost = Number(item.costPrice) || 0;

      if (finalImg) {
        saveProductImageToCache(
          { name: cleanName, partNumber: cleanPn },
          finalImg,
          false
        );
      }

      const normName = normalizeSearchText(cleanName);
      const normPn = cleanPn.toLowerCase();

      const existingIdx = currentCatalog.findIndex(p => {
        if (item.productId && p.id === item.productId) return true;
        if (normPn && normPn.length >= 3 && (p.partNumber || '').trim().toLowerCase() === normPn) return true;
        if (normName && normName.length >= 3 && normalizeSearchText(p.name) === normName) return true;
        return false;
      });

      let linkedProductId = item.productId;

      if (existingIdx >= 0) {
        const existing = currentCatalog[existingIdx];
        linkedProductId = existing.id;

        const nextImg = finalImg || existing.imageUrl || '';
        const nextSource = cleanSourceUrl || existing.sourceUrl || '';
        const nextSupplier = cleanSupplier || existing.supplier || '';
        const nextCost = cleanCost > 0 ? cleanCost : (Number(existing.costPrice) || 0);
        const nextDollarPrice = (item.dollarPrice !== undefined && Number(item.dollarPrice) > 0)
          ? Number(item.dollarPrice)
          : existing.dollarPrice;
        const nextDollarSurcharge = (item.dollarSurchargePercent !== undefined && Number(item.dollarSurchargePercent) > 0)
          ? Number(item.dollarSurchargePercent)
          : existing.dollarSurchargePercent;
        const nextNcm = (item.ncm || '').trim() || existing.ncm || '';
        const nextPn = cleanPn || existing.partNumber || '';

        const hasMeaningfulChange =
          (finalImg && finalImg !== existing.imageUrl) ||
          (cleanSourceUrl && cleanSourceUrl !== existing.sourceUrl) ||
          (cleanSupplier && cleanSupplier !== existing.supplier) ||
          (cleanCost > 0 && cleanCost !== Number(existing.costPrice || 0)) ||
          (nextDollarPrice && nextDollarPrice !== existing.dollarPrice) ||
          (nextDollarSurcharge && nextDollarSurcharge !== existing.dollarSurchargePercent) ||
          (nextNcm && nextNcm !== existing.ncm) ||
          (nextPn && nextPn !== existing.partNumber);

        if (hasMeaningfulChange) {
          const updatedProd: Product = {
            ...existing,
            partNumber: nextPn,
            ncm: nextNcm,
            costPrice: nextCost,
            dollarPrice: nextDollarPrice,
            dollarSurchargePercent: nextDollarSurcharge,
            supplier: nextSupplier,
            sourceUrl: nextSource,
            imageUrl: nextImg,
            lastUpdated: nowIso
          };
          currentCatalog[existingIdx] = updatedProd;
          touchedProducts.push(updatedProd);
          catalogChanged = true;
        }
      } else {
        const safeHash = cleanName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10).toUpperCase() || 'PROD';
        const newProdId = `prod-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`;
        const newProd: Product = {
          id: newProdId,
          sku: cleanPn || `INF-${safeHash}-${newProdId.slice(-4)}`,
          partNumber: cleanPn,
          ncm: (item.ncm || '').trim(),
          name: cleanName,
          description: '',
          category: normalizeToOfficialCategory((item as any).category || 'Informática, Hardware & Periféricos'),
          costPrice: cleanCost,
          dollarPrice: (item.dollarPrice !== undefined && Number(item.dollarPrice) > 0) ? Number(item.dollarPrice) : undefined,
          dollarSurchargePercent: (item.dollarSurchargePercent !== undefined && Number(item.dollarSurchargePercent) > 0) ? Number(item.dollarSurchargePercent) : undefined,
          unit: item.unit || 'Un.',
          supplier: cleanSupplier,
          sourceUrl: cleanSourceUrl,
          imageUrl: finalImg,
          stock: 0,
          lastUpdated: nowIso
        };
        unrecordDeletedProduct(newProd);
        currentCatalog.unshift(newProd);
        touchedProducts.push(newProd);
        linkedProductId = newProdId;
        catalogChanged = true;
      }

      return {
        ...item,
        productId: linkedProductId,
        imageUrl: finalImg || item.imageUrl
      };
    });

    if (catalogChanged) {
      const dedupedCatalog = deduplicateProductsList(currentCatalog);
      setProducts(dedupedCatalog);
      saveProducts(dedupedCatalog);
      if (touchedProducts.length > 0) {
        syncBatchProductsToSupabase(touchedProducts).catch(err => {
          console.warn('[Catálogo Auto-Sync] Aviso ao sincronizar itens da proposta no Supabase:', err);
        });
      }
    }

    return updatedItems;
  }, []);

  const handleSaveQuote = async (customQuote?: Quote) => {
    const baseQuote = customQuote || currentQuote;
    if (!baseQuote.clientCompany || !baseQuote.clientCompany.trim()) {
      alert('Por favor, informe a empresa / cliente antes de salvar.');
      return;
    }

    if (!baseQuote.items || !Array.isArray(baseQuote.items) || baseQuote.items.length === 0) {
      alert('Por favor, adicione ao menos um produto antes de salvar a proposta comercial.');
      return;
    }

    const updatedComps = registerOrUpdateClient(
      baseQuote.clientCompany,
      baseQuote.contactPerson,
      baseQuote.clientEmail,
      baseQuote.clientPhone,
      baseQuote.deliveryLocation
    );
    setClientCompanies(updatedComps);

    let quoteToSave: Quote = { ...baseQuote };

    // 1. Busca cotação existente por ID ou por Código
    const existing = quotes.find(q => isSameQuote(q, quoteToSave));

    // Se encontrou cotação existente (por exemplo, UUID do Supabase), unifica ID e preserva status/sentAt
    if (existing) {
      if (existing.id) {
        quoteToSave.id = existing.id;
      }
      if (existing.code) {
        quoteToSave.code = existing.code;
      }
      if (existing.status && existing.status !== 'draft' && quoteToSave.status === 'draft') {
        quoteToSave.status = existing.status;
      }
      if (existing.sentAt && !quoteToSave.sentAt) {
        quoteToSave.sentAt = existing.sentAt;
      }
    } else if (!quoteToSave.id) {
      quoteToSave.id = `quote-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    }

    const nowIso = new Date().toISOString();
    quoteToSave.updatedAt = nowIso;

    const isSpecificallySent = Boolean(quoteToSave.sentAt) || (quoteToSave.code && normalizeQuoteCode(quoteToSave.code) === 'CNC 210926-3');
    if (isSpecificallySent && quoteToSave.status === 'draft') {
      quoteToSave.status = 'sent';
      if (!quoteToSave.sentAt) quoteToSave.sentAt = nowIso;
    }

    const todayFormatted = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    if (!quoteToSave.date || quoteToSave.status === 'draft') {
      quoteToSave.date = todayFormatted;
    }

    // Se o código colidir com outro orçamento já existente com ID diferente (que não seja a própria proposta editada), gera código incremental
    const codeCollision = quotes.find(q => 
      !isSameQuote(q, quoteToSave) && 
      (existing ? !isSameQuote(q, existing) : true) &&
      normalizeQuoteCode(q.code) === normalizeQuoteCode(quoteToSave.code)
    );
    if (codeCollision) {
      quoteToSave.code = generateQuoteCode(quoteToSave.clientCompany, new Date(), quotes);
    }

    // Trava de segurança: garante fotos persistentes no Storage e todos os itens cadastrados/atualizados no catálogo + backup imediato
    if (quoteToSave.items && quoteToSave.items.length > 0) {
      quoteToSave.items = await ensureQuoteItemsRegisteredInCatalog(quoteToSave.items);
      const existingQuoteForSend = quotesRef.current.find(q => isSameQuote(q, quoteToSave));
      quoteToSave = preservePurchaseDataOnQuote(quoteToSave, existingQuoteForSend);
      if (quoteToSave.code) saveQuoteItemsBackup(quoteToSave.code, quoteToSave.items);
      if (quoteToSave.id) saveQuoteItemsBackup(quoteToSave.id, quoteToSave.items);
    }

    saveCurrentDraftQuote(quoteToSave);
    setCurrentQuote(quoteToSave);

    setQuotes(prev => {
      // Atualiza a proposta correspondente no array local (por ID ou código)
      const idx = prev.findIndex(q => isSameQuote(q, quoteToSave));
      let next: Quote[];
      if (idx >= 0) {
        next = [...prev];
        next[idx] = quoteToSave;
      } else {
        next = [quoteToSave, ...prev];
      }
      saveQuotes(next);
      return next;
    });

    try {
      await syncQuoteToSupabase(quoteToSave);
      alert('Orçamento salvo com sucesso!');
    } catch (err: any) {
      console.warn('Aviso: erro na sincronização com Supabase:', err);
      alert(`Orçamento salvo localmente com segurança!\n(Aviso de nuvem: ${err?.message || 'sincronização remota pendente'})`);
    }
  };

  const handleSaveAsNewQuote = async (customQuote?: Quote) => {
    const baseQuote = customQuote || currentQuote;
    if (!baseQuote.clientCompany || !baseQuote.clientCompany.trim()) {
      alert('Por favor, informe a empresa / cliente antes de salvar como nova cotação.');
      return;
    }

    if (!baseQuote.items || !Array.isArray(baseQuote.items) || baseQuote.items.length === 0) {
      alert('Por favor, adicione ao menos um produto antes de salvar como nova cotação.');
      return;
    }

    const updatedComps = registerOrUpdateClient(
      baseQuote.clientCompany,
      baseQuote.contactPerson,
      baseQuote.clientEmail,
      baseQuote.clientPhone,
      baseQuote.deliveryLocation
    );
    setClientCompanies(updatedComps);

    // 1. Gera código exclusivo garantido sem colisão (incrementa automaticamente se CNC 210926 e CNC 210926-2 já existirem)
    const newCode = getNextUniqueQuoteCode(
      baseQuote.clientCompany,
      quotes,
      baseQuote.code
    );

    // 2. Gera novo ID exclusivo para a cotação (garante que não sobrescreva a original)
    const newQuoteId = `quote-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    // 3. Clona os itens gerando IDs novos para cada um e expurgando dados de OC e compras
    const clonedItems = (baseQuote.items || []).map((it, idx) => 
      sanitizeQuoteItemForDuplication(it, idx)
    );

    const todayFormatted = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });

    // 4. Monta a nova cotação independente
    const newQuote: Quote = {
      ...baseQuote,
      id: newQuoteId,
      code: newCode,
      date: todayFormatted,
      status: 'draft',
      clientOrderNumber: undefined,
      approvedAt: undefined,
      approvedTotalAmount: undefined,
      sentAt: undefined,
      followUpAt: undefined,
      lastFollowUpSentAt: undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: clonedItems
    };

    // 5. Trava de segurança no catálogo + backups imediatos
    if (newQuote.items && newQuote.items.length > 0) {
      newQuote.items = await ensureQuoteItemsRegisteredInCatalog(newQuote.items);
      saveQuoteItemsBackup(newQuote.code, newQuote.items);
      saveQuoteItemsBackup(newQuote.id, newQuote.items);
    }

    // 6. Atualiza o rascunho ativo e o estado da proposta atual
    saveCurrentDraftQuote(newQuote);
    setCurrentQuote(newQuote);

    // 7. Insere a nova proposta no topo da lista sem alterar a anterior
    setQuotes(prev => {
      const next = [newQuote, ...prev];
      saveQuotes(next);
      return next;
    });

    // 8. Sincroniza com Supabase
    try {
      await syncQuoteToSupabase(newQuote);
    } catch (err: any) {
      console.warn('Aviso de sincronização remota ao criar nova cotação:', err);
    }

    // 9. Feedback claro e amigável ao usuário
    alert(`✅ Salvo como nova cotação com sucesso!\n\n📋 Novo Código: ${newQuote.code}\n📁 A cotação anterior permanece intacta no seu histórico.`);
  };

  const handleDuplicateQuoteFromHistory = async (q: Quote, updateCosts: boolean = true) => {
    const itemsToUse = await resolveQuoteItems(q, quotes);
    const newCode = getNextUniqueQuoteCode(
      q.clientCompany,
      quotes,
      q.code
    );
    const newQuoteId = `quote-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    
    // Se selecionou atualizar custos e links com base nos dados mais recentes (compras, catálogo, histórico)
    const catalogProducts = updateCosts ? getProducts() : [];
    const procurementRecords = updateCosts ? getPurchasedProcurementRecords() : {};

    let updatedCostCount = 0;
    let updatedLinkCount = 0;

    const clonedItems = await Promise.all(itemsToUse.map(async (it, idx) => {
      // Higieniza rigorosamente cada item para que nasça como item comercial limpo (sem OC, dados de compra ou aprovação)
      const cleanItem = sanitizeQuoteItemForDuplication(it, idx);

      let currentCost = cleanItem.costPrice;
      let currentUnitPrice = cleanItem.unitPrice;
      let currentSourceUrl = cleanItem.sourceUrl;
      let currentSupplier = cleanItem.supplier;
      const currentShipping = cleanItem.shippingCost ?? 0;
      const currentMarkup = cleanItem.markupPercent ?? 23.5;
      const currentTax = cleanItem.taxPercent ?? settings.defaultTaxPercent ?? 9.1;

      if (updateCosts) {
        // Busca no cache de preços recente caso tenha Part Number
        let cachedPrice = null;
        if (cleanItem.partNumber) {
          try {
            cachedPrice = await findRecentPriceByPartNumber(cleanItem.partNumber);
          } catch {
            // cache fallback silencioso
          }
        }

        const resolved = resolveFreshestProductData({
          item: it,
          originalQuoteDate: q.createdAt || q.date,
          catalogProducts,
          procurementRecords,
          allQuotes: quotes,
          cachedPrice
        });

        if (resolved.costUpdated && resolved.costPrice > 0) {
          currentCost = resolved.costPrice;
          currentUnitPrice = calculateCommercialUnitPrice(currentCost, currentShipping, currentMarkup, currentTax);
          updatedCostCount++;
        }

        if (resolved.linkUpdated && resolved.sourceUrl) {
          currentSourceUrl = resolved.sourceUrl;
          updatedLinkCount++;
        }

        if (resolved.supplier) {
          currentSupplier = resolved.supplier;
        }
      }

      const qty = cleanItem.quantity || 1;
      const totalPrice = Number((currentUnitPrice * qty).toFixed(2));
      const profit = Number(((currentUnitPrice - currentCost - currentShipping) * qty).toFixed(2));

      return {
        ...cleanItem,
        costPrice: currentCost,
        unitPrice: currentUnitPrice,
        sourceUrl: currentSourceUrl,
        supplier: currentSupplier,
        totalPrice,
        profit
      };
    }));

    const todayFormatted = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    
    // Recalcula totais da proposta
    const totals = recalculateQuoteTotals(clonedItems);

    const newQuote: Quote = {
      ...q,
      id: newQuoteId,
      code: newCode,
      date: todayFormatted,
      status: 'draft',
      clientOrderNumber: undefined,
      approvedAt: undefined,
      approvedTotalAmount: undefined,
      sentAt: undefined,
      followUpAt: undefined,
      lastFollowUpSentAt: undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: clonedItems,
      totalAmount: totals.totalAmount,
      totalProfit: totals.totalProfit,
      averageMargin: totals.averageMargin
    };

    if (newQuote.items && newQuote.items.length > 0) {
      saveQuoteItemsBackup(newQuote.code, newQuote.items);
      saveQuoteItemsBackup(newQuote.id, newQuote.items);
    }
    saveCurrentDraftQuote(newQuote);
    setCurrentQuote(newQuote);
    setQuotes(prev => {
      const next = [newQuote, ...prev];
      saveQuotes(next);
      return next;
    });
    try {
      await syncQuoteToSupabase(newQuote);
    } catch (err: any) {
      console.warn('Aviso de sincronização remota ao duplicar cotação:', err);
    }
    setActiveTab('builder');

    if (updateCosts) {
      if (updatedCostCount > 0 || updatedLinkCount > 0) {
        notifySync(
          `✅ Cotação duplicada como ${newCode}! Atualizados: ${updatedCostCount} custo(s) e ${updatedLinkCount} link(s) mais recentes.`,
          'success'
        );
      } else {
        notifySync(
          `✅ Cotação duplicada como ${newCode}! Custos e links verificados e conferidos.`,
          'success'
        );
      }
    } else {
      notifySync(`✅ Cotação duplicada como ${newCode} com valores e links originais preservados.`, 'success');
    }
  };

  const handleDeleteQuote = async (quoteToDelete: Quote) => {
    // Verifica se há outra proposta duplicada com o mesmo código para nunca apagar as duas juntas
    const targetNormCode = quoteToDelete.code ? normalizeQuoteCode(quoteToDelete.code) : '';
    const hasDuplicateSameCode = Boolean(
      targetNormCode &&
      quotes.some(q => q.id !== quoteToDelete.id && normalizeQuoteCode(q.code) === targetNormCode)
    );

    // 1. Grava no tombstone permanente (se for duplicada, registra apenas o ID específico)
    if (hasDuplicateSameCode) {
      if (quoteToDelete.id) {
        recordDeletedQuoteId(quoteToDelete.id);
      }
    } else {
      if (quoteToDelete.code) {
        recordDeletedQuoteCode(quoteToDelete.code, quoteToDelete.id);
      }
      if (quoteToDelete.id) {
        recordDeletedQuoteId(quoteToDelete.id);
      }
    }

    setQuotes(prev => {
      const next = hasDuplicateSameCode
        ? prev.filter(q => q.id !== quoteToDelete.id)
        : prev.filter(q => q.id !== quoteToDelete.id && (!quoteToDelete.code || q.code !== quoteToDelete.code));
      saveQuotes(next);
      return next;
    });

    // Se o orçamento excluído for o que estava ativo no rascunho/editor, reinicia para um novo
    if (currentQuote.id === quoteToDelete.id || (!hasDuplicateSameCode && quoteToDelete.code && currentQuote.code === quoteToDelete.code)) {
      handleNewQuote();
    }

    // 2. Remove permanentemente do Supabase (se houver duplicada com mesmo código, remove só pelo ID)
    try {
      await deleteQuoteFromSupabase(
        hasDuplicateSameCode ? undefined : quoteToDelete.code,
        quoteToDelete.id
      );
    } catch (err: any) {
      reportError(
        'Falha ao excluir orçamento do banco de dados',
        err,
        `Código: ${quoteToDelete.code || 'N/A'}, ID: ${quoteToDelete.id || 'N/A'}`
      );
    }
  };

  const handleConfirmSendEmail = async (
    sentQuote: Quote,
    options?: {
      attachments?: Array<{
        filename: string;
        mimeType: string;
        contentBase64: string;
      }>;
      customBodyHtml?: string;
      customBodyText?: string;
    }
  ) => {
    const updatedComps = registerOrUpdateClient(
      sentQuote.clientCompany,
      sentQuote.contactPerson,
      sentQuote.clientEmail,
      sentQuote.clientPhone,
      sentQuote.deliveryLocation
    );
    setClientCompanies(updatedComps);

    let token = getStoredAccessToken();

    // Se não estiver conectado ou token expirado, conecta automaticamente com o Google usando a conta preferida
    if (!token) {
      try {
        const targetEmail = connectedUserEmail || 'lucas@infodesk.net.br';
        const auth = await requestGmailAccessToken(googleClientId, false, targetEmail);
        token = auth.token;
        setIsGoogleConnected(true);
        setConnectedUserEmail(auth.email);
        setSettings(prev => {
          const updated = { ...prev, googleAccountEmail: auth.email, googleWorkspaceConnected: true };
          saveSettings(updated);
          return updated;
        });
      } catch (authErr: any) {
        console.error('Falha na autenticação do Gmail:', authErr);
        disconnectGmailAccount();
        setIsGoogleConnected(false);
        setConnectedUserEmail(null);
        throw new Error(authErr?.message || 'Não foi possível conectar ao Google Workspace para enviar o e-mail. Por favor, autorize a janela do Google.');
      }
    }

    // Com o token ativo, realiza o disparo oficial via API do Gmail
    try {
      // Resolve a logomarca do cliente (garantindo formato Base64 para embutir via CID inline no Outlook)
      let clientLogoDataUrl: string | undefined = sentQuote.clientLogoUrl;
      if (!clientLogoDataUrl || !clientLogoDataUrl.startsWith('data:')) {
        try {
          const resolvedLogo = await resolveClientLogoBase64({
            name: sentQuote.clientCompany,
            logoUrl: sentQuote.clientLogoUrl,
            contacts: sentQuote.clientEmail ? [{ email: sentQuote.clientEmail }] : []
          });
          if (resolvedLogo && resolvedLogo.startsWith('data:')) {
            clientLogoDataUrl = resolvedLogo;
          } else if (sentQuote.clientCompany) {
            clientLogoDataUrl = generateInitialsAvatarPngDataUrl(sentQuote.clientCompany) || undefined;
          }
        } catch (logoErr) {
          console.warn('Aviso: falha ao resolver logo do cliente para e-mail:', logoErr);
          if (sentQuote.clientCompany) {
            clientLogoDataUrl = generateInitialsAvatarPngDataUrl(sentQuote.clientCompany) || undefined;
          }
        }
      }

      // Otimiza e incrusta as fotos dos produtos ativos em Base64 leve (MIME CID) para o Outlook
      let quoteWithEmbeddedAssets = sentQuote;
      try {
        const embeddedItems = await embedProductImagesForEmail(sentQuote.items);
        quoteWithEmbeddedAssets = {
          ...sentQuote,
          items: embeddedItems
        };
      } catch (embedErr) {
        console.warn('Aviso: falha ao incrustar fotos dos produtos para e-mail:', embedErr);
      }

      // Para envio oficial por e-mail pelo Gmail:
      // Se options?.customBodyHtml foi fornecido (ex: modo Apenas PDF anexo), utiliza-o diretamente.
      // Caso contrário, gera a proposta completa com a tabela de produtos no corpo.
      const proposalHtml = options?.customBodyHtml || generateProposalEmailHtml(quoteWithEmbeddedAssets, settings, { 
        forEmailSend: true,
        clientLogoUrl: clientLogoDataUrl
      });
      const recipient = (
        typeof sentQuote.recipientEmails === 'string'
          ? sentQuote.recipientEmails
          : (Array.isArray(sentQuote.recipientEmails) ? (sentQuote.recipientEmails as string[]).join(', ') : (sentQuote.clientEmail || ''))
      ).trim();
      if (!recipient) {
        throw new Error('Nenhum e-mail de destinatário informado.');
      }

      const ccList = (
        typeof sentQuote.ccEmails === 'string'
          ? sentQuote.ccEmails
          : (Array.isArray(sentQuote.ccEmails) ? (sentQuote.ccEmails as string[]).join(', ') : '')
      ).trim();

      // Nome do remetente solicitado: "primeiro nome do responsavel que está salvo nas configuraçoes" - "Nome fantasia salvo nas configurações"
      const repFirstName = (settings.representativeName || '').trim().split(/\s+/)[0] || 'Lucas';
      const tradeName = (settings.tradeName || 'Infodesk').trim();
      const senderDisplayName = `${repFirstName} - ${tradeName}`;

      // O Gmail exige que o campo From corresponda à conta autenticada (ou um alias configurado nela).
      // Usar a conta conectada garante 100% de entrega e gravação imediata nos "Itens Enviados" do Gmail.
      const senderAddress = connectedUserEmail || getStoredUserEmail() || 'lucas@infodesk.net.br';
      const replyToAddress = senderAddress;
      const finalSubject = (sentQuote.subject || '').trim() || `Proposta Comercial ${sentQuote.code} — Infodesk — Fornecimento de Materiais`;

      const defaultPlainText = `Prezada(o) ${sentQuote.contactPerson || 'Cliente'},\n\nEm atenção à solicitação de Vossa Senhoria, encaminhamos a proposta comercial ${sentQuote.code} para ${sentQuote.clientCompany}.\n\nValor Total: R$ ${sentQuote.totalAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\nCondições de Pagamento: ${sentQuote.paymentTerms}\nPrazo de Entrega: ${sentQuote.deliveryDays}\nGarantia: ${sentQuote.warrantyTerms}\n\nAtenciosamente,\n${settings.representativeName}\n${tradeName}\nTelefone: ${settings.phone}\nWhatsApp: ${settings.whatsapp}\n${settings.address} – ${settings.cityState}`;

      await sendRealGmailMessage(token, {
        to: recipient,
        cc: ccList || undefined,
        from: senderAddress,
        fromName: senderDisplayName,
        replyTo: replyToAddress,
        subject: finalSubject,
        bodyText: options?.customBodyText || defaultPlainText,
        bodyHtml: proposalHtml,
        attachments: options?.attachments
      });
    } catch (err: any) {
      console.error('Erro no envio via Gmail API:', err);
      // Se deu erro de token/autenticação 401, limpa a sessão para permitir escolher a certa
      const errMsg = String(err?.message || '').toLowerCase();
      if (errMsg.includes('401') || errMsg.includes('token') || errMsg.includes('invalid credentials') || errMsg.includes('auth')) {
        disconnectGmailAccount();
        setIsGoogleConnected(false);
        setConnectedUserEmail(null);
      }
      throw new Error(`Falha no envio do Gmail: ${err.message || 'Verifique se você selecionou a conta correta do Google'}`);
    }

    const finalSubject = (sentQuote.subject || '').trim() || `Proposta Comercial ${sentQuote.code} — Infodesk — Fornecimento de Materiais`;
    let quoteToSave: Quote = {
      ...sentQuote,
      status: 'sent',
      sentAt: sentQuote.sentAt || new Date().toISOString(),
      subject: finalSubject
    };

    if (!quoteToSave.id) {
      quoteToSave.id = `quote-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    }

    // Se o código colidir com outro orçamento com ID diferente, garante sufixo incremental
    const codeCollision = quotes.find(q => 
      q.id !== quoteToSave.id && 
      q.code && quoteToSave.code && 
      q.code.trim().toUpperCase() === quoteToSave.code.trim().toUpperCase()
    );
    if (codeCollision) {
      quoteToSave.code = generateQuoteCode(quoteToSave.clientCompany, new Date(), quotes);
    }

    if (quoteToSave.items && quoteToSave.items.length > 0) {
      quoteToSave.items = await ensureQuoteItemsRegisteredInCatalog(quoteToSave.items);
      const existingQuoteForSend = quotesRef.current.find(q => isSameQuote(q, quoteToSave));
      quoteToSave = preservePurchaseDataOnQuote(quoteToSave, existingQuoteForSend);
      if (quoteToSave.code) saveQuoteItemsBackup(quoteToSave.code, quoteToSave.items);
      if (quoteToSave.id) saveQuoteItemsBackup(quoteToSave.id, quoteToSave.items);
    }
    setQuotes(prev => {
      const filtered = prev.filter(q => q.id !== quoteToSave.id && q.code !== quoteToSave.code);
      const next = [quoteToSave, ...filtered];
      saveQuotes(next);
      return next;
    });

    // Limpa a cotação ativa para um novo rascunho em branco após envio por e-mail
    // (impede que próximos produtos do Scanner IA ou Catálogo sejam inseridos na proposta já enviada)
    setEditingHistoricalQuoteId(null);
    editingHistoricalQuoteIdRef.current = null;
    const freshBlank = createCleanBlankQuote();
    setCurrentQuote(freshBlank);
    saveCurrentDraftQuote(freshBlank);

    try {
      await syncQuoteToSupabase(quoteToSave);
    } catch (err) {
      console.warn('Aviso: falha na sincronização do envio ao Supabase:', err);
    }
    setActiveTab('history');
  };

  const buildQuoteItemsFromPartial = (
    itemsToBuild: Partial<QuoteItem>[],
    startItemNumber: number,
    quoteGlobalMarkup?: number,
    quoteGlobalTax?: number,
    quoteGlobalShipping?: number
  ): QuoteItem[] => {
    const defaultSettingsMarkup = settings.defaultMarkupPercent ?? 23.5;
    const tax = (quoteGlobalTax !== undefined && quoteGlobalTax > 0)
      ? quoteGlobalTax
      : (settings.defaultTaxPercent || 9.1);
    const shipping = (quoteGlobalShipping !== undefined && quoteGlobalShipping > 0)
      ? quoteGlobalShipping
      : (settings.defaultShippingCost || 0);
    const activeMarkup = (quoteGlobalMarkup !== undefined && quoteGlobalMarkup > 0)
      ? quoteGlobalMarkup
      : defaultSettingsMarkup;
    const batchTs = Date.now();

    return itemsToBuild.map((item, idx) => {
      const cost = item.costPrice || 0;
      const tieredMarkup = getScannerTieredMarkup(cost);
      const markup = (item.markupPercent !== undefined && item.markupPercent > 0)
        ? item.markupPercent
        : (cost > 0 ? tieredMarkup : activeMarkup);
      const unitPrice = cost > 0
        ? calculateCommercialUnitPrice(cost, shipping, markup, tax)
        : (item.unitPrice || 0);
      const qty = item.quantity || 1;
      const totalPrice = Number((unitPrice * qty).toFixed(2));

      const reconciled = reconcileSupplierAndProductUrl(
        item.name || '',
        item.supplier,
        item.sourceUrl
      );

      return {
        id: `item-${batchTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        productId: item.productId,
        category: item.category,
        itemNumber: startItemNumber + idx,
        name: item.name || '',
        description: item.description || '',
        partNumber: item.partNumber || '',
        ncm: item.ncm || '',
        imageUrl: item.imageUrl || '',
        showImage: item.showImage ?? (item.imageUrl ? true : false),
        quantity: qty,
        unit: item.unit || 'Un.',
        costPrice: cost,
        dollarPrice: item.dollarPrice,
        dollarSurchargePercent: item.dollarSurchargePercent,
        shippingCost: shipping,
        taxPercent: tax,
        markupPercent: markup,
        unitPrice,
        totalPrice,
        sourceUrl: reconciled.sourceUrl,
        supplier: reconciled.supplier
      };
    });
  };

  const handleAddMultipleWebSearchItemsToQuote = (itemsToAppend: Partial<QuoteItem>[]) => {
    if (!itemsToAppend || itemsToAppend.length === 0) return;

    const isFinalizedAndNotEditing = !editingHistoricalQuoteIdRef.current && (
      (currentQuote.status && currentQuote.status !== 'draft') ||
      Boolean(currentQuote.sentAt)
    );

    if (currentQuote.items.length === 0 || isFinalizedAndNotEditing) {
      handleStartNewQuoteWithItems(itemsToAppend);
      return;
    }

    setCurrentQuote(prev => {
      if (prev.items.length === 0) {
        const newItems = buildQuoteItemsFromPartial(itemsToAppend, 1);
        const tax = settings.defaultTaxPercent || 9.1;
        let totalCost = 0;
        let totalShipping = 0;
        let totalAmount = 0;
        let totalTaxes = 0;
        newItems.forEach(i => {
          const q = i.quantity || 1;
          totalCost += i.costPrice * q;
          totalShipping += (i.shippingCost || 0) * q;
          totalAmount += i.totalPrice;
          totalTaxes += i.totalPrice * ((i.taxPercent || tax) / 100);
        });
        const totalProfit = totalAmount - totalCost - totalShipping - totalTaxes;
        const directCosts = totalCost + totalShipping;
        const averageMargin = directCosts > 0 ? (totalProfit / directCosts) * 100 : (settings.defaultMarkupPercent ?? 23.5);
        return {
          ...prev,
          items: newItems,
          totalCost,
          totalProfit,
          totalAmount,
          averageMargin
        };
      }

      const appended = buildQuoteItemsFromPartial(
        itemsToAppend,
        prev.items.length + 1,
        prev.globalMarkupPercent,
        prev.globalTaxPercent,
        prev.globalShipping
      );
      const updatedItems = [...prev.items, ...appended];
      const tax = (prev.globalTaxPercent !== undefined && prev.globalTaxPercent > 0)
        ? prev.globalTaxPercent
        : (settings.defaultTaxPercent || 9.1);
      let totalCost = 0;
      let totalShipping = 0;
      let totalAmount = 0;
      let totalTaxes = 0;

      updatedItems.forEach(i => {
        const q = i.quantity || 1;
        totalCost += i.costPrice * q;
        totalShipping += (i.shippingCost || 0) * q;
        totalAmount += i.totalPrice;
        totalTaxes += i.totalPrice * ((i.taxPercent || tax) / 100);
      });

      const totalProfit = totalAmount - totalCost - totalShipping - totalTaxes;
      const directCosts = totalCost + totalShipping;
      const averageMargin = directCosts > 0 ? (totalProfit / directCosts) * 100 : (prev.globalMarkupPercent ?? settings.defaultMarkupPercent ?? 23.5);

      return {
        ...prev,
        items: updatedItems,
        totalCost,
        totalProfit,
        totalAmount,
        averageMargin
      };
    });
    setActiveTab('builder');
  };

  const handleAddWebSearchItemToQuote = (item: Partial<QuoteItem>) => {
    handleAddMultipleWebSearchItemsToQuote([item]);
  };

  const handleStartNewQuoteWithItems = (itemsToAdd: Partial<QuoteItem>[]) => {
    const defaultSettingsMarkup = settings.defaultMarkupPercent ?? 23.5;
    const tax = settings.defaultTaxPercent || 9.1;
    const shipping = settings.defaultShippingCost || 0;

    const items: QuoteItem[] = itemsToAdd.map((item, idx) => {
      const cost = item.costPrice || 0;
      const tieredMarkup = getScannerTieredMarkup(cost);
      const markupPercent = (item.markupPercent !== undefined && item.markupPercent > 0)
        ? item.markupPercent
        : (cost > 0 ? tieredMarkup : defaultSettingsMarkup);
      const unitPrice = cost > 0 
        ? calculateCommercialUnitPrice(cost, shipping, markupPercent, tax)
        : (item.unitPrice || 0);
      const qty = item.quantity || 1;
      const totalPrice = Number((unitPrice * qty).toFixed(2));

      const reconciled = reconcileSupplierAndProductUrl(
        item.name || '',
        item.supplier,
        item.sourceUrl
      );

      return {
        id: `item-${Date.now()}-${idx}`,
        productId: item.productId,
        category: item.category,
        itemNumber: idx + 1,
        name: item.name || '',
        description: item.description || '',
        partNumber: item.partNumber || '',
        ncm: item.ncm || '',
        imageUrl: item.imageUrl || '',
        showImage: item.showImage ?? (item.imageUrl ? true : false),
        quantity: qty,
        unit: item.unit || 'Un.',
        costPrice: cost,
        dollarPrice: item.dollarPrice,
        dollarSurchargePercent: item.dollarSurchargePercent,
        shippingCost: shipping,
        taxPercent: tax,
        markupPercent,
        unitPrice,
        totalPrice,
        sourceUrl: reconciled.sourceUrl,
        supplier: reconciled.supplier
      };
    });

    let totalCost = 0;
    let totalShipping = 0;
    let totalAmount = 0;
    let totalTaxes = 0;

    items.forEach(i => {
      const q = i.quantity || 1;
      const itemCost = i.costPrice * q;
      const itemShipping = (i.shippingCost || 0) * q;
      const itemTotal = i.totalPrice;
      const itemTax = itemTotal * ((i.taxPercent || tax) / 100);

      totalCost += itemCost;
      totalShipping += itemShipping;
      totalAmount += itemTotal;
      totalTaxes += itemTax;
    });

    const totalProfit = totalAmount - totalCost - totalShipping - totalTaxes;
    const directCosts = totalCost + totalShipping;
    const averageMargin = directCosts > 0 ? (totalProfit / directCosts) * 100 : defaultSettingsMarkup;

    const clientCompany = pendingScannerClient?.clientCompany || '';
    const contactPerson = pendingScannerClient?.contactPerson || '';
    const clientEmail = (pendingScannerClient?.clientEmail || '').toLowerCase().trim();
    const clientPhone = pendingScannerClient?.clientPhone || '';
    const deliveryLocation = pendingScannerClient?.deliveryLocation || '';
    const subject = pendingScannerClient?.subject || 'Fornecimento de Materiais';

    const newQuote: Quote = {
      id: `quote-${Date.now()}`,
      code: generateQuoteCode(clientCompany || 'COTACAO', new Date(), quotes),
      clientCompany: formatCompanyPrefix(clientCompany),
      contactPerson: formatContactPerson(contactPerson),
      clientEmail,
      clientPhone,
      deliveryLocation: deliveryLocation || undefined,
      subject,
      city: 'Brasília',
      date: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }),
      validityDays: formatProposalValidityText(settings.defaultValidityDays),
      paymentTerms: settings.defaultPaymentTerms,
      deliveryDays: settings.defaultDeliveryDays,
      warrantyTerms: settings.defaultWarrantyTerms,
      openingText: settings.defaultOpeningText,
      items,
      totalCost: Number(totalCost.toFixed(2)),
      totalShipping: Number(totalShipping.toFixed(2)),
      totalTaxes: Number(totalTaxes.toFixed(2)),
      totalProfit: Number(totalProfit.toFixed(2)),
      totalAmount: Number(totalAmount.toFixed(2)),
      averageMargin: Number(averageMargin.toFixed(1)),
      globalMarkupPercent: defaultSettingsMarkup,
      globalTaxPercent: tax,
      globalShipping: shipping,
      showShippingInProposal: !isBrasiliaDelivery(deliveryLocation),
      showProductImages: true,
      status: 'draft',
      createdAt: new Date().toISOString()
    };

    setPendingScannerClient(null);

    setCurrentQuote(newQuote);
    saveCurrentDraftQuote(newQuote);
    setActiveTab('builder');
  };

  const handleAddProductToQuote = (product: Product) => {
    const isFinalizedAndNotEditing = !editingHistoricalQuoteIdRef.current && (
      (currentQuote.status && currentQuote.status !== 'draft') ||
      Boolean(currentQuote.sentAt)
    );

    if (isFinalizedAndNotEditing) {
      handleStartNewQuoteWithItems([{
        productId: product.id,
        name: product.name,
        description: product.description,
        partNumber: product.partNumber || '',
        ncm: product.ncm || '',
        imageUrl: product.imageUrl || '',
        showImage: Boolean(product.imageUrl),
        quantity: 1,
        unit: product.unit || 'Un.',
        costPrice: product.costPrice,
        dollarPrice: product.dollarPrice,
        dollarSurchargePercent: product.dollarSurchargePercent,
        sourceUrl: product.sourceUrl || `https://www.google.com/search?q=${encodeURIComponent(product.name)}`
      }]);
      return;
    }

    const markup = settings.defaultMarkupPercent ?? 23.5;
    const tax = settings.defaultTaxPercent ?? 9.02;
    const shipping = settings.defaultShippingCost ?? 0;
    const unitPrice = calculateCommercialUnitPrice(product.costPrice, shipping, markup, tax);

    // Se o produto já estiver na cotação (mesmo ID, mesmo Part Number ou mesmo Nome), incrementa a quantidade
    const normProdName = normalizeSearchText(product.name);
    const normProdPn = (product.partNumber || '').trim().toLowerCase();

    const existingIdx = currentQuote.items.findIndex(it => {
      if (product.id && it.productId === product.id) return true;
      if (normProdPn && normProdPn.length >= 3 && (it.partNumber || '').trim().toLowerCase() === normProdPn) return true;
      if (normProdName && normProdName.length >= 3 && normalizeSearchText(it.name) === normProdName) return true;
      return false;
    });

    let updatedItems: QuoteItem[];
    if (existingIdx >= 0) {
      updatedItems = currentQuote.items.map((it, idx) => {
        if (idx !== existingIdx) return it;
        const newQty = (it.quantity || 1) + 1;
        const newTotal = Number((it.unitPrice * newQty).toFixed(2));
        return { ...it, quantity: newQty, totalPrice: newTotal };
      });
    } else {
      const newItem: QuoteItem = {
        id: `item-${Date.now()}`,
        productId: product.id,
        itemNumber: currentQuote.items.length + 1,
        name: product.name,
        description: product.description,
        partNumber: product.partNumber || '',
        ncm: product.ncm || '',
        imageUrl: product.imageUrl || '',
        showImage: Boolean(product.imageUrl),
        quantity: 1,
        unit: product.unit || 'Un.',
        costPrice: product.costPrice,
        dollarPrice: product.dollarPrice,
        dollarSurchargePercent: product.dollarSurchargePercent,
        markupPercent: markup,
        unitPrice,
        totalPrice: unitPrice,
        sourceUrl: product.sourceUrl || `https://www.google.com/search?q=${encodeURIComponent(product.name)}`
      };
      updatedItems = [...currentQuote.items, newItem];
    }

    let totalCost = 0;
    let totalAmount = 0;
    updatedItems.forEach(i => {
      totalCost += i.costPrice * (i.quantity || 1);
      totalAmount += i.totalPrice;
    });
    const totalProfit = totalAmount - totalCost;
    const averageMargin = totalCost > 0 ? (totalProfit / totalCost) * 100 : 0;

    setCurrentQuote(prev => ({
      ...prev,
      items: updatedItems,
      totalCost,
      totalProfit,
      totalAmount,
      averageMargin
    }));
    setActiveTab('builder');
  };

  const resolveQuoteItems = async (q: Quote, localQuotes: Quote[]): Promise<QuoteItem[]> => {
    const isValidRealItems = (itList?: QuoteItem[] | null): boolean => {
      return areLegitimateQuoteItems(itList) && !areOnlySyntheticConsolidatedItems(itList);
    };

    // 1. Já possui itens reais na memória
    if (isValidRealItems(q.items)) {
      if (q.code) saveQuoteItemsBackup(q.code, q.items);
      if (q.id) saveQuoteItemsBackup(q.id, q.items);
      return q.items;
    }

    // 2. Tentar recuperar da lista de cotações em memória
    const matched = localQuotes.find(item => isSameQuote(item, q));
    if (matched && isValidRealItems(matched.items)) {
      if (q.code) saveQuoteItemsBackup(q.code, matched.items);
      if (q.id) saveQuoteItemsBackup(q.id, matched.items);
      return matched.items;
    }

    // 3. Tentar recuperar do rascunho salvo no localStorage
    const draft = getCurrentDraftQuote();
    if (draft && isSameQuote(draft, q) && isValidRealItems(draft.items)) {
      if (q.code) saveQuoteItemsBackup(q.code, draft.items);
      if (q.id) saveQuoteItemsBackup(q.id, draft.items);
      return draft.items;
    }

    // 4. Tentar recuperar do backup persistente por código e id
    const bCode = q.code ? getQuoteItemsBackup(q.code) : null;
    if (isValidRealItems(bCode)) return bCode!;

    const bId = q.id ? getQuoteItemsBackup(q.id) : null;
    if (isValidRealItems(bId)) return bId!;

    // 5. Buscar diretamente no Supabase em tempo real pelo ID e pelo Código
    if ((q.id || q.code) && isSupabaseConfigured) {
      try {
        const remoteItems = await fetchQuoteItemsByQuoteId(q.id, q.code);
        if (isValidRealItems(remoteItems)) {
          if (q.code) saveQuoteItemsBackup(q.code, remoteItems);
          if (q.id) saveQuoteItemsBackup(q.id, remoteItems);
          return remoteItems;
        }
      } catch (e) {
        console.warn('Erro ao carregar itens do Supabase para quote:', q.id || q.code, e);
      }
    }

    // 6. Salvaguarda de Auto-Cura: se a cotação tem valor financeiro, cura imediatamente
    const hasFinancials = Number(q.totalCost || 0) > 0 || Number(q.totalAmount || 0) > 0;
    if (hasFinancials) {
      try {
        const healedRes = await healAndRecoverQuote(q, localQuotes, emails);
        if (areLegitimateQuoteItems(healedRes.quote.items)) {
          return healedRes.quote.items;
        }
      } catch (healErr) {
        console.warn('Erro na auto-cura de itens:', healErr);
      }
    }

    // 7. Retorna itens existentes originais caso não haja recuperação melhor
    return Array.isArray(q.items) ? q.items : [];
  };

  const handleUpdateQuoteItemFromScanner = useCallback((idx: number, updatedData: Partial<QuoteItem>) => {
    setCurrentQuote(prev => {
      const updatedItems = [...prev.items];
      if (updatedItems[idx]) {
        const current = updatedItems[idx];
        const costPrice = updatedData.costPrice !== undefined ? updatedData.costPrice : current.costPrice;
        const shipping = current.shippingCost ?? prev.globalShipping ?? settings.defaultShippingCost ?? 0;
        const tieredMarkup = getScannerTieredMarkup(costPrice);
        const markup = (updatedData.markupPercent !== undefined && updatedData.markupPercent > 0)
          ? updatedData.markupPercent
          : (costPrice > 0 ? tieredMarkup : (current.markupPercent ?? prev.globalMarkupPercent ?? settings.defaultMarkupPercent ?? 23.5));
        const tax = current.taxPercent ?? prev.globalTaxPercent ?? settings.defaultTaxPercent ?? 9.1;
        const unitPrice = calculateCommercialUnitPrice(costPrice, shipping, markup, tax);
        const qty = updatedData.quantity || current.quantity || 1;
        const totalPrice = Number((unitPrice * qty).toFixed(2));

        // Se o item veio vinculado a um produto do catálogo (com productId), usa o nome e a foto oficiais do catálogo.
        // Caso contrário, preserva o nome e foto já existentes se não vazios.
        const preservedName = (updatedData.productId || !current.name?.trim())
          ? (updatedData.name || current.name || '')
          : current.name;
        const preservedImage = (updatedData.productId || !current.imageUrl?.trim())
          ? (updatedData.imageUrl || current.imageUrl || '')
          : current.imageUrl;

        if (preservedImage) {
          saveProductImageToCache(
            { name: preservedName, partNumber: current.partNumber || updatedData.partNumber },
            preservedImage,
            false
          );
        }

        updatedItems[idx] = {
          ...current,
          ...updatedData,
          name: preservedName,
          imageUrl: preservedImage,
          showImage: Boolean(preservedImage),
          costPrice,
          markupPercent: markup,
          unitPrice,
          totalPrice
        };
      }
      const totals = recalculateQuoteTotals(updatedItems, {
        globalShipping: prev.globalShipping ?? settings.defaultShippingCost ?? 0,
        globalMarkup: prev.globalMarkupPercent ?? settings.defaultMarkupPercent ?? 23.5,
        globalTax: prev.globalTaxPercent ?? settings.defaultTaxPercent ?? 9.1
      });
      return {
        ...prev,
        items: updatedItems,
        ...totals,
        updatedAt: new Date().toISOString()
      };
    });
  }, [settings.defaultShippingCost, settings.defaultMarkupPercent, settings.defaultTaxPercent]);

  const handleOpenQuoteFromHistory = useCallback(async (q: Quote) => {
    const matched = quotes.find(item => isSameQuote(item, q));
    let itemsToUse = await resolveQuoteItems(q, quotes);
    if ((!itemsToUse || itemsToUse.length === 0) && (Number(q.totalCost || 0) > 0 || Number(q.totalAmount || 0) > 0)) {
      const healedRes = await healAndRecoverQuote(q, quotes, emails);
      itemsToUse = healedRes.quote.items;
    }
    const fullQuote = { ...matched, ...q, items: itemsToUse };
    if ((fullQuote.status || 'draft') === 'draft') {
      const todayFormatted = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
      fullQuote.date = todayFormatted;
      fullQuote.createdAt = new Date().toISOString();
    }
    setCurrentQuote(fullQuote);
    setPreviewSourceTab('history');
    setActiveTab('preview');
  }, [quotes, emails, setActiveTab]);

  const handleEditQuoteFromHistory = useCallback(async (q: Quote) => {
    const matched = quotes.find(item => isSameQuote(item, q));
    let itemsToUse = await resolveQuoteItems(q, quotes);
    if ((!itemsToUse || itemsToUse.length === 0) && (Number(q.totalCost || 0) > 0 || Number(q.totalAmount || 0) > 0)) {
      const healedRes = await healAndRecoverQuote(q, quotes, emails);
      itemsToUse = healedRes.quote.items;
    }
    const quoteToEdit = { ...matched, ...q, items: itemsToUse };
    if ((quoteToEdit.status || 'draft') === 'draft') {
      const todayFormatted = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
      quoteToEdit.date = todayFormatted;
    }
    const quoteKey = quoteToEdit.id || quoteToEdit.code;
    setEditingHistoricalQuoteId(quoteKey);
    editingHistoricalQuoteIdRef.current = quoteKey;
    setCurrentQuote(quoteToEdit);
    saveCurrentDraftQuote(quoteToEdit);
    setActiveTab('builder');
  }, [quotes, emails, setActiveTab]);

  const handleUpdateQuoteStatusFromHistory = useCallback((quoteId: string, newStatus: Quote['status'], quoteCode?: string) => {
    setQuotes(prev => {
      const nowIso = new Date().toISOString();
      const todayFormatted = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });

      const isTarget = (q: Quote) => isSameQuote(q, { id: quoteId, code: quoteCode });

      const next = prev.map(q => {
        if (isTarget(q)) {
          const isMovingFromDraft = (q.status || 'draft') === 'draft';

          let newSentAt: string | undefined;
          if (newStatus === 'draft') {
            newSentAt = undefined;
          } else if (newStatus === 'sent') {
            newSentAt = isMovingFromDraft ? nowIso : (q.sentAt || nowIso);
          } else {
            newSentAt = q.sentAt || nowIso;
          }

          const updatedItems = newStatus === 'approved'
            ? (q.items || []).map((it, idx) => {
                const qty = (it.approvedQuantity !== undefined && it.approvedQuantity > 0) ? it.approvedQuantity : (it.quantity > 0 ? it.quantity : 1);
                const itemUnitShipping = it.shippingCost !== undefined ? it.shippingCost : (q.globalShipping ?? 0);
                const itemTotalShipping = Number((itemUnitShipping * qty).toFixed(2));
                return {
                  ...it,
                  id: it.id || `item_${q.id || q.code}_${it.itemNumber || idx}`,
                  approved: true,
                  approvedQuantity: qty,
                  shippingCost: itemUnitShipping,
                  actualShippingCost: it.actualShippingCost !== undefined ? it.actualShippingCost : itemTotalShipping,
                  purchaseStatus: it.purchaseStatus || 'pending'
                };
              })
            : q.items;

          const updated: Quote = {
            ...q,
            status: newStatus,
            items: updatedItems,
            approvedAt: newStatus === 'approved' ? (q.approvedAt || nowIso) : q.approvedAt,
            sentAt: newSentAt,
            updatedAt: nowIso,
            date: (isMovingFromDraft && newStatus === 'sent') ? todayFormatted : (q.date || todayFormatted)
          };
          return updated;
        }
        return q;
      });
      saveQuotes(next);
      const updated = next.find(isTarget);
      if (updated) {
        if (updated.items && updated.items.length > 0) {
          if (updated.code) saveQuoteItemsBackup(updated.code, updated.items);
          if (updated.id) saveQuoteItemsBackup(updated.id, updated.items);
        }
        const cur = currentQuoteRef.current;
        if (cur && isSameQuote(cur, updated)) {
          setCurrentQuote(updated);
          saveCurrentDraftQuote(updated);
        }
        syncQuoteToSupabase(updated).catch(err => {
          reportError('Falha ao Sincronizar Status da Proposta no Banco', err, 'App - syncQuoteToSupabase');
          notifySync(`Status de "${updated.code}" salvo no navegador. Sincronização com o banco falhou.`);
        });
      }
      return next;
    });
  }, [notifySync]);

  const handleUpdateStatusFromBuilder = useCallback((newStatus: Quote['status']) => {
    const nowIso = new Date().toISOString();
    const todayFormatted = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    const isMovingFromDraft = (currentQuote.status || 'draft') === 'draft';

    const updatedItems = newStatus === 'approved'
      ? (currentQuote.items || []).map((it, idx) => {
          const qty = (it.approvedQuantity !== undefined && it.approvedQuantity > 0) ? it.approvedQuantity : (it.quantity > 0 ? it.quantity : 1);
          const itemUnitShipping = it.shippingCost !== undefined ? it.shippingCost : (currentQuote.globalShipping ?? 0);
          const itemTotalShipping = Number((itemUnitShipping * qty).toFixed(2));
          return {
            ...it,
            id: it.id || `item_${currentQuote.id || currentQuote.code}_${it.itemNumber || idx}`,
            approved: true,
            approvedQuantity: qty,
            shippingCost: itemUnitShipping,
            actualShippingCost: it.actualShippingCost !== undefined ? it.actualShippingCost : itemTotalShipping,
            purchaseStatus: it.purchaseStatus || 'pending'
          };
        })
      : currentQuote.items;

    const updated: Quote = {
      ...currentQuote,
      status: newStatus,
      items: updatedItems,
      updatedAt: nowIso,
      sentAt: (newStatus === 'sent' || newStatus === 'negotiating') ? (currentQuote.sentAt || nowIso) : currentQuote.sentAt,
      approvedAt: newStatus === 'approved' ? (currentQuote.approvedAt || nowIso) : currentQuote.approvedAt,
      date: (isMovingFromDraft && newStatus === 'sent') ? todayFormatted : (currentQuote.date || todayFormatted)
    };

    setCurrentQuote(updated);
    saveCurrentDraftQuote(updated);

    if (updated.items && updated.items.length > 0) {
      if (updated.code) saveQuoteItemsBackup(updated.code, updated.items);
      if (updated.id) saveQuoteItemsBackup(updated.id, updated.items);
    }

    setQuotes(prev => {
      const idx = prev.findIndex(q => isSameQuote(q, updated));
      let next: Quote[];
      if (idx >= 0) {
        next = [...prev];
        next[idx] = updated;
      } else {
        next = [updated, ...prev];
      }
      saveQuotes(next);
      return next;
    });

    syncQuoteToSupabase(updated).catch(err => {
      reportError('Falha ao Sincronizar Status da Proposta', err, 'App - syncQuoteToSupabase');
    });
  }, [currentQuote]);

  const handlePrepareQuoteForApproval = useCallback(async (q: Quote): Promise<Quote> => {
    const cur = currentQuoteRef.current;
    let bestItems: QuoteItem[] | undefined;

    if (
      cur &&
      isSameQuote(cur, q) &&
      areLegitimateQuoteItems(cur.items) &&
      !areOnlySyntheticConsolidatedItems(cur.items)
    ) {
      bestItems = cur.items;
    } else {
      const resolved = await resolveQuoteItems(q, quotes);
      bestItems = (resolved && resolved.length > 0) ? resolved : q.items;
    }

    const enrichedItems = (bestItems || []).map(it => {
      const stockMatch = (productsRef.current || []).find(p =>
        (it.productId && p.id === it.productId) ||
        (it.partNumber && p.partNumber && it.partNumber.trim().toLowerCase() === p.partNumber.trim().toLowerCase()) ||
        (it.name && p.name && normalizeSearchText(p.name) === normalizeSearchText(it.name))
      );
      const cachedImg = findProductImageInCache(it.name, it.partNumber);
      const resolvedImageUrl = (it.imageUrl && it.imageUrl.trim())
        ? it.imageUrl
        : (stockMatch?.imageUrl || cachedImg || '');
      const resolvedSourceUrl = (it.sourceUrl && it.sourceUrl.trim())
        ? it.sourceUrl
        : (stockMatch?.sourceUrl || '');
      const resolvedSupplier = (it.supplier && it.supplier.trim())
        ? it.supplier
        : (stockMatch?.supplier || '');

      return {
        ...it,
        productId: it.productId || stockMatch?.id,
        partNumber: (it.partNumber && it.partNumber.trim()) ? it.partNumber : (stockMatch?.partNumber || ''),
        ncm: (it.ncm && it.ncm.trim()) ? it.ncm : (stockMatch?.ncm || ''),
        imageUrl: resolvedImageUrl,
        showImage: Boolean(resolvedImageUrl),
        sourceUrl: resolvedSourceUrl,
        supplier: resolvedSupplier
      };
    });

    return {
      ...q,
      items: enrichedItems
    };
  }, [quotes]);

  const handleUpdateQuoteFromHistory = useCallback((updatedQuote: Quote) => {
    const nowIso = new Date().toISOString();
    const quoteToPersist: Quote = {
      ...updatedQuote,
      updatedAt: updatedQuote.updatedAt || nowIso
    };
    if (quoteToPersist.items && quoteToPersist.items.length > 0) {
      if (quoteToPersist.code) saveQuoteItemsBackup(quoteToPersist.code, quoteToPersist.items);
      if (quoteToPersist.id) saveQuoteItemsBackup(quoteToPersist.id, quoteToPersist.items);
      quoteToPersist.items.forEach(it => {
        if (it.imageUrl && it.imageUrl.trim()) {
          saveProductImageToCache({ name: it.name, partNumber: it.partNumber }, it.imageUrl.trim(), false);
        }
      });
    }
    setQuotes(prev => {
      const exists = prev.some(q => isSameQuote(q, quoteToPersist));
      const next = exists
        ? prev.map(q => isSameQuote(q, quoteToPersist) ? quoteToPersist : q)
        : [quoteToPersist, ...prev];
      saveQuotes(next);
      syncQuoteToSupabase(quoteToPersist).catch(err => {
        reportError('Falha ao Sincronizar Proposta Aprovada no Banco', err, 'App - syncQuoteToSupabase');
        notifySync(`Aprovação de "${quoteToPersist.code}" salva localmente. Sincronização com o banco falhou.`);
      });
      return next;
    });
    if (isSameQuote(currentQuoteRef.current, quoteToPersist)) {
      setCurrentQuote(quoteToPersist);
      saveCurrentDraftQuote(quoteToPersist);
    }
  }, [notifySync]);

  const handleNavigateToPurchases = useCallback(() => {
    setActiveTab('purchases');
  }, [setActiveTab]);

  const lastAutoCloudSyncRef = useRef<number>(0);

  const preservePurchaseDataOnQuote = (targetQuote: Quote, existingQuote?: Quote): Quote => {
    const isApprovedQuote = targetQuote.status === 'approved' || existingQuote?.status === 'approved';
    const purchasesMap = isApprovedQuote ? getPurchasedProcurementRecords() : {};
    const mergedItems = (targetQuote.items || []).map(it => {
      const exIt = existingQuote?.items?.find(x =>
        (it.id && x.id === it.id) ||
        (it.itemNumber !== undefined && x.itemNumber === it.itemNumber && it.name && x.name === it.name) ||
        (it.name && x.name === it.name)
      );
      const rec = isApprovedQuote ? findPurchasedProcurementRecord(purchasesMap, {
        itemId: it.id || exIt?.id,
        quoteId: targetQuote.id || existingQuote?.id,
        quoteCode: targetQuote.code || existingQuote?.code,
        itemNumber: it.itemNumber,
        name: it.name
      }) : undefined;

      const isAlreadyPurchased =
        it.purchaseStatus === 'purchased' ||
        it.purchaseStatus === 'delivered' ||
        exIt?.purchaseStatus === 'purchased' ||
        exIt?.purchaseStatus === 'delivered' ||
        rec?.purchaseStatus === 'purchased';

      if (!isApprovedQuote && !isAlreadyPurchased) return it;

      return {
        ...it,
        approved: it.approved ?? exIt?.approved,
        approvedQuantity: it.approvedQuantity ?? exIt?.approvedQuantity,
        clientOrderNumber: it.clientOrderNumber || exIt?.clientOrderNumber || rec?.clientOrderNumber,
        purchaseStatus: isAlreadyPurchased
          ? ((it.purchaseStatus === 'delivered' || exIt?.purchaseStatus === 'delivered') ? 'delivered' as const : 'purchased' as const)
          : (it.purchaseStatus || exIt?.purchaseStatus),
        actualCostPrice: it.actualCostPrice ?? exIt?.actualCostPrice ?? rec?.actualCostPrice,
        actualUnitCostPrice: it.actualUnitCostPrice ?? exIt?.actualUnitCostPrice ?? rec?.actualUnitCostPrice,
        actualPurchaseUrl: it.actualPurchaseUrl || exIt?.actualPurchaseUrl || rec?.actualPurchaseUrl,
        actualSupplier: it.actualSupplier || exIt?.actualSupplier || rec?.actualSupplier,
        quotedSupplier: it.quotedSupplier || exIt?.quotedSupplier || rec?.quotedSupplier,
        actualShippingCost: it.actualShippingCost ?? exIt?.actualShippingCost ?? rec?.actualShippingCost,
        shippingPending: it.shippingPending ?? exIt?.shippingPending ?? rec?.shippingPending,
        paymentMethod: it.paymentMethod || exIt?.paymentMethod || rec?.paymentMethod,
        purchasedAt: it.purchasedAt || exIt?.purchasedAt || rec?.purchasedAt,
        purchaseNotes: it.purchaseNotes || exIt?.purchaseNotes || rec?.purchaseNotes,
        actualTaxPercent: it.actualTaxPercent ?? exIt?.actualTaxPercent ?? rec?.actualTaxPercent
      };
    });

    return {
      ...targetQuote,
      status: existingQuote?.status === 'approved' ? 'approved' : targetQuote.status,
      approvedAt: targetQuote.approvedAt || existingQuote?.approvedAt,
      approvedTotalAmount: targetQuote.approvedTotalAmount ?? existingQuote?.approvedTotalAmount,
      clientOrderNumber: targetQuote.clientOrderNumber || existingQuote?.clientOrderNumber,
      items: mergedItems
    };
  };

  const mergeRemoteQuoteSafely = (rq: Quote, existing: Quote): Quote => {
    const existingTs = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
    const remoteTs = rq.updatedAt ? new Date(rq.updatedAt).getTime() : 0;
    const existingHasRealItems = Boolean(existing.items && existing.items.length > 0 && !areOnlySyntheticConsolidatedItems(existing.items));
    if (existingTs > remoteTs && existingHasRealItems) {
      return existing;
    }
    const remoteHasRealItems = Boolean(rq.items && rq.items.length > 0 && !areOnlySyntheticConsolidatedItems(rq.items));
    const purchasesMap = (rq.status === 'approved' || existing.status === 'approved') ? getPurchasedProcurementRecords() : {};
    const mergedItems = remoteHasRealItems
      ? rq.items.map(remIt => {
          const locIt = existing.items?.find(x =>
            (remIt.id && x.id === remIt.id) ||
            (remIt.itemNumber !== undefined && x.itemNumber === remIt.itemNumber && remIt.name && x.name === remIt.name) ||
            (remIt.name && x.name === remIt.name)
          );
          const rec = (rq.status === 'approved' || existing.status === 'approved')
            ? findPurchasedProcurementRecord(purchasesMap, {
                itemId: remIt.id || locIt?.id,
                quoteId: rq.id || existing.id,
                quoteCode: rq.code || existing.code,
                itemNumber: remIt.itemNumber,
                name: remIt.name
              })
            : undefined;
          const img = (remIt.imageUrl && remIt.imageUrl.trim()) ? remIt.imageUrl : (locIt?.imageUrl || '');
          const remPurchased = remIt.purchaseStatus === 'purchased' || remIt.purchaseStatus === 'delivered';
          const locPurchased = locIt?.purchaseStatus === 'purchased' || locIt?.purchaseStatus === 'delivered';
          const recPurchased = rec?.purchaseStatus === 'purchased';
          const keepPurchase = remPurchased || locPurchased || recPurchased;

          return {
            ...remIt,
            imageUrl: img,
            showImage: Boolean(img),
            sourceUrl: (remIt.sourceUrl && remIt.sourceUrl.trim()) ? remIt.sourceUrl : (locIt?.sourceUrl || ''),
            supplier: (remIt.supplier && remIt.supplier.trim()) ? remIt.supplier : (locIt?.supplier || ''),
            partNumber: (remIt.partNumber && remIt.partNumber.trim()) ? remIt.partNumber : (locIt?.partNumber || ''),
            ncm: (remIt.ncm && remIt.ncm.trim()) ? remIt.ncm : (locIt?.ncm || ''),
            dollarPrice: remIt.dollarPrice ?? locIt?.dollarPrice,
            dollarSurchargePercent: remIt.dollarSurchargePercent ?? locIt?.dollarSurchargePercent,
            purchaseStatus: keepPurchase
              ? ((remIt.purchaseStatus === 'delivered' || locIt?.purchaseStatus === 'delivered') ? 'delivered' as const : 'purchased' as const)
              : remIt.purchaseStatus,
            actualCostPrice: keepPurchase ? (remPurchased ? (remIt.actualCostPrice ?? locIt?.actualCostPrice ?? rec?.actualCostPrice) : (locIt?.actualCostPrice ?? rec?.actualCostPrice ?? remIt.actualCostPrice)) : remIt.actualCostPrice,
            actualUnitCostPrice: keepPurchase ? (remPurchased ? (remIt.actualUnitCostPrice ?? locIt?.actualUnitCostPrice ?? rec?.actualUnitCostPrice) : (locIt?.actualUnitCostPrice ?? rec?.actualUnitCostPrice ?? remIt.actualUnitCostPrice)) : remIt.actualUnitCostPrice,
            actualPurchaseUrl: keepPurchase ? (remPurchased ? (remIt.actualPurchaseUrl || locIt?.actualPurchaseUrl || rec?.actualPurchaseUrl) : (locIt?.actualPurchaseUrl || rec?.actualPurchaseUrl || remIt.actualPurchaseUrl)) : remIt.actualPurchaseUrl,
            actualSupplier: keepPurchase ? (remPurchased ? (remIt.actualSupplier || locIt?.actualSupplier || rec?.actualSupplier) : (locIt?.actualSupplier || rec?.actualSupplier || remIt.actualSupplier)) : remIt.actualSupplier,
            actualShippingCost: keepPurchase ? (remPurchased ? (remIt.actualShippingCost ?? locIt?.actualShippingCost ?? rec?.actualShippingCost) : (locIt?.actualShippingCost ?? rec?.actualShippingCost ?? remIt.actualShippingCost)) : remIt.actualShippingCost,
            paymentMethod: keepPurchase ? (remPurchased ? (remIt.paymentMethod || locIt?.paymentMethod || rec?.paymentMethod) : (locIt?.paymentMethod || rec?.paymentMethod || remIt.paymentMethod)) : remIt.paymentMethod,
            purchasedAt: keepPurchase ? (remPurchased ? (remIt.purchasedAt || locIt?.purchasedAt || rec?.purchasedAt) : (locIt?.purchasedAt || rec?.purchasedAt || remIt.purchasedAt)) : remIt.purchasedAt,
            purchaseNotes: keepPurchase ? (remPurchased ? (remIt.purchaseNotes || locIt?.purchaseNotes || rec?.purchaseNotes) : (locIt?.purchaseNotes || rec?.purchaseNotes || remIt.purchaseNotes)) : remIt.purchaseNotes,
            actualTaxPercent: keepPurchase ? (remPurchased ? (remIt.actualTaxPercent ?? locIt?.actualTaxPercent ?? rec?.actualTaxPercent) : (locIt?.actualTaxPercent ?? rec?.actualTaxPercent ?? remIt.actualTaxPercent)) : remIt.actualTaxPercent
          };
        })
      : existing.items;

    let finalStatus = rq.status;
    if (existing.status === 'approved') finalStatus = 'approved';
    else if (existing.status === 'negotiating' && rq.status !== 'approved') finalStatus = 'negotiating';
    else if (existing.status === 'sent' && (rq.status === 'draft' || !rq.status)) finalStatus = 'sent';

    return {
      ...existing,
      ...rq,
      status: finalStatus,
      approvedAt: finalStatus === 'approved' ? (rq.approvedAt || existing.approvedAt) : rq.approvedAt,
      approvedTotalAmount: finalStatus === 'approved' ? (rq.approvedTotalAmount ?? existing.approvedTotalAmount) : rq.approvedTotalAmount,
      clientOrderNumber: finalStatus === 'approved' ? (rq.clientOrderNumber || existing.clientOrderNumber) : rq.clientOrderNumber,
      items: mergedItems
    };
  };

  const syncQuotesAutoInBackground = useCallback(async () => {
    if (!authenticatedUserEmail || !isSupabaseConfigured) return;
    const now = Date.now();
    if (now - lastAutoCloudSyncRef.current < 30000) return; // Cooldown de 30s
    lastAutoCloudSyncRef.current = now;

    try {
      const remoteQuotes = await fetchQuotesFromSupabase();
      if (!remoteQuotes || remoteQuotes.length === 0) return;

      setQuotes(prev => {
        const cur = currentQuoteRef.current;
        let next = [...prev];
        let hasAnyDiff = false;

        remoteQuotes.forEach(rq => {
          if (isQuoteDeleted(rq)) return;
          // Não sobrescreve a proposta que o usuário está editando ativamente no momento
          if (cur && isSameQuote(cur, rq)) return;

          const existingIdx = next.findIndex(q => isSameQuote(q, rq));
          if (existingIdx < 0) {
            next.unshift(rq);
            hasAnyDiff = true;
          } else {
            const existing = next[existingIdx];
            const merged = mergeRemoteQuoteSafely(rq, existing);
            if (merged !== existing) {
              next[existingIdx] = merged;
              hasAnyDiff = true;
            }
          }
        });

        if (!hasAnyDiff) return prev;
        saveQuotes(next);
        return next;
      });
    } catch (err) {
      console.warn('[AutoSync] Falha ao sincronizar propostas em background:', err);
    }
  }, [authenticatedUserEmail]);

  // Sincroniza automaticamente ao entrar nas abas de Histórico, Compras ou Dashboard
  useEffect(() => {
    if (activeTab === 'history' || activeTab === 'purchases' || activeTab === 'dashboard') {
      syncQuotesAutoInBackground();
    }
  }, [activeTab, syncQuotesAutoInBackground]);

  // Sincroniza automaticamente ao retornar para a aba do navegador
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncQuotesAutoInBackground();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [syncQuotesAutoInBackground]);

  // Sincronização em tempo real (Supabase Realtime + fallback periódico) entre todos os dispositivos
  useEffect(() => {
    if (!authenticatedUserEmail || !isSupabaseConfigured) return;

    let lastAuthoritativeRefreshMs = 0;
    let pendingRefreshTimer: ReturnType<typeof setTimeout> | null = null;
    const refreshQuotesAuthoritative = async () => {
      const now = Date.now();
      const elapsed = now - lastAuthoritativeRefreshMs;
      if (elapsed < 20000) {
        if (!pendingRefreshTimer) {
          pendingRefreshTimer = setTimeout(() => {
            pendingRefreshTimer = null;
            refreshQuotesAuthoritative();
          }, 20000 - elapsed + 100);
        }
        return;
      }
      if (pendingRefreshTimer) {
        clearTimeout(pendingRefreshTimer);
        pendingRefreshTimer = null;
      }
      lastAuthoritativeRefreshMs = now;
      try {
        const remoteQuotes = await fetchQuotesFromSupabase();
        if (!remoteQuotes) return;
        setQuotes(prev => {
          const cur = currentQuoteRef.current;
          const validRemote = remoteQuotes.filter(rq => !isQuoteDeleted(rq));
          const remoteIds = new Set(validRemote.map(r => r.id).filter(Boolean));
          const remoteCodes = new Set(validRemote.map(r => normalizeQuoteCode(r.code)).filter(Boolean));

          const nextList: Quote[] = validRemote.map(rq => {
            const existing = prev.find(lq => isSameQuote(lq, rq));
            if (cur && isSameQuote(cur, rq)) {
              return existing || cur;
            }
            if (!existing) return rq;
            return mergeRemoteQuoteSafely(rq, existing);
          });

          // Mantém apenas rascunhos locais que ainda não têm UUID no Supabase
          prev.forEach(lq => {
            const lqCode = normalizeQuoteCode(lq.code);
            if (!isQuoteDeleted(lq) && !isValidUuid(lq.id) && !remoteIds.has(lq.id) && (!lqCode || !remoteCodes.has(lqCode))) {
              nextList.push(lq);
            }
          });

          saveQuotes(nextList);
          return nextList;
        });
      } catch (err) {
        console.warn('[Realtime] Falha ao atualizar orçamentos:', err);
      }
    };

    const unsubscribe = subscribeToRealtimeSync({
      onQuotesChanged: refreshQuotesAuthoritative,
      onDirectPurchasesChanged: async () => {
        try {
          const remoteDirect = await fetchDirectPurchasesFromSupabase();
          if (remoteDirect) {
            const deletedIds = getDeletedDirectPurchaseIds();
            const filtered = remoteDirect.filter(i => !deletedIds.has(i.id) && !deletedIds.has(i.itemId || ''));
            saveDirectPurchases(filtered, false);
            window.dispatchEvent(new CustomEvent('infodesk_direct_purchases_changed'));
          }
        } catch (err) {
          console.warn('[Realtime] Falha ao atualizar compras diretas:', err);
        }
      },
      onProductsChanged: async () => {
        try {
          const remoteProds = await fetchProductsFromSupabase();
          if (remoteProds && remoteProds.length > 0) {
            setProducts(prev => {
              const merged = mergeRemoteProductsWithLocal(remoteProds.filter(p => !isProductDeleted(p)), prev);
              saveProducts(merged);
              return merged;
            });
          }
        } catch (err) {
          console.warn('[Realtime] Falha ao atualizar produtos:', err);
        }
      },
      onSettingsChanged: async () => {
        try {
          const remoteSet = await fetchCompanySettingsFromSupabase();
          if (remoteSet) {
            setSettings(remoteSet);
            saveSettings(remoteSet, false);
          }
        } catch (err) {
          console.warn('[Realtime] Falha ao atualizar configurações:', err);
        }
      },
      onCompaniesChanged: async () => {
        try {
          const remoteComps = await fetchClientCompaniesFromSupabase();
          if (remoteComps) {
            setClientCompanies(remoteComps);
            saveClientCompanies(remoteComps);
          }
        } catch (err) {
          console.warn('[Realtime] Falha ao atualizar empresas:', err);
        }
      },
      onAppSyncChanged: async () => {
        try {
          const state = await fetchAllAppSyncStateFromSupabase();
          if (state) {
            applyRemoteAppSyncState(state);
            const rate = Number(state?.daily_dollar_rate_v1?.rate);
            if (rate > 0) {
              setSettings(prev => {
                if (prev.dailyDollarRate === rate) return prev;
                const next = { ...prev, dailyDollarRate: rate };
                saveSettings(next, false);
                return next;
              });
            }
          }
        } catch (err) {
          console.warn('[Realtime] Falha ao atualizar app_sync_state:', err);
        }
      }
    });

    // Fallback leve a cada 5 minutos caso alguma tabela ainda não esteja na publication Realtime
    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshQuotesAuthoritative();
      }
    }, 300000);

    return () => {
      if (pendingRefreshTimer) clearTimeout(pendingRefreshTimer);
      unsubscribe();
      clearInterval(intervalId);
    };
  }, [authenticatedUserEmail]);

  const handleRefreshQuotesFromCloud = useCallback(async () => {
    try {
      const fullRemote = await fetchAllQuotesFromSupabaseFull();
      if (fullRemote && fullRemote.length > 0) {
        setQuotes(prev => {
          const cur = currentQuoteRef.current;
          const next = [...prev];
          fullRemote.forEach(rq => {
            if (isQuoteDeleted(rq)) return;
            if (cur && isSameQuote(cur, rq)) return;
            const idx = next.findIndex(q => isSameQuote(q, rq));
            if (idx < 0) {
              next.unshift(rq);
            } else {
              next[idx] = mergeRemoteQuoteSafely(rq, next[idx]);
            }
          });
          saveQuotes(next);
          return next;
        });
        notifySync(`✅ ${fullRemote.length} proposta(s) sincronizadas da nuvem com sucesso!`, 'success');
      } else {
        notifySync('Nenhuma nova proposta encontrada na nuvem.', 'warning');
      }
    } catch (err: any) {
      reportError('Falha ao Atualizar Propostas da Nuvem', err, 'App - handleRefreshQuotesFromCloud');
    }
  }, [notifySync]);

  const handleAddFoundQuoteFromCloud = useCallback((quote: Quote) => {
    setQuotes(prev => {
      const exists = prev.some(q => isSameQuote(q, quote));
      if (exists) {
        const next = prev.map(q => isSameQuote(q, quote) ? { ...q, ...quote } : q);
        saveQuotes(next);
        return next;
      }
      const next = [quote, ...prev];
      saveQuotes(next);
      return next;
    });
    notifySync(`✅ Cotação "${quote.code}" recuperada da nuvem e adicionada ao histórico!`, 'success');
  }, [notifySync]);

  const unreadEmailsCount = useMemo(() => emails.filter(e => e.unread).length, [emails]);
  const handleOpenSettings = useCallback(() => setIsSettingsOpen(true), []);
  const handleCloseSettings = useCallback(() => setIsSettingsOpen(false), []);
  const handleCloseEmailModal = useCallback(() => setIsEmailModalOpen(false), []);
  const handleCloseCommandBar = useCallback(() => setIsCommandBarOpen(false), []);
  const handleOpenClientsTab = useCallback(() => setActiveTab('clients'), [setActiveTab]);
  const handleOpenWebSearchFromNav = useCallback(() => {
    if (activeTabRef.current !== 'builder') {
      setActiveTab('builder');
      handleToggleScanner(true);
    } else {
      handleToggleScanner();
    }
  }, [setActiveTab]);
  const handleOpenDraftsHistoryFromNav = useCallback(() => {
    setHistoryStageFilter('draft');
    setDraftsFilterTrigger(prev => prev + 1);
    setActiveTab('history');
  }, [setActiveTab]);
  const handlePreviewFromBuilder = useCallback(() => {
    setPreviewSourceTab('builder');
    setActiveTab('preview');
  }, [setActiveTab]);
  const handleSendEmailFromBuilder = useCallback((logoUrl?: string) => {
    setPreviewClientLogoUrl(logoUrl);
    setIsEmailModalOpen(true);
  }, []);
  const handleOpenWebSearchFromBuilder = useCallback((query?: string, itemIdx?: number | null, existingItem?: Partial<QuoteItem>) => {
    setWebSearchQuery(query || '');
    setWebSearchTargetIndex(itemIdx !== undefined ? itemIdx : null);
    setWebSearchExistingItem(existingItem || null);
    const photos = existingItem?.imageUrl ? [existingItem.imageUrl] : [];
    setScannerInitialPhotos(photos);
    setScannerAutoStart(photos.length > 0);
    setScannerTriggerKey(Date.now());
    setActiveTab('websearch');
  }, [setActiveTab]);
  const handleSendToScannerFromBuilder = useCallback((itemsText: string, photos: string[]) => {
    setWebSearchQuery(itemsText);
    setWebSearchTargetIndex(null);
    setWebSearchExistingItem(null);
    setScannerInitialPhotos(photos);
    setScannerAutoStart(photos.length > 0);
    setScannerTriggerKey(Date.now());
    setActiveTab('websearch');
  }, [setActiveTab]);

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
        <div className="w-10 h-10 border-3 border-sky-400 border-t-white rounded-full animate-spin mb-4" />
        <p className="text-xs font-semibold text-slate-300 tracking-wider uppercase font-mono">Validando Acesso Seguro</p>
      </div>
    );
  }

  if (!authenticatedUserEmail) {
    return (
      <LoginView onLoginSuccess={handleLoginSuccess} />
    );
  }

  return (
    <div className="min-h-screen bg-[#eceff3] text-slate-900 flex flex-col font-sans print:bg-white print:min-h-0">
      
      <div className="no-print">
        <Navbar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          unreadCount={unreadEmailsCount}
          openSettings={handleOpenSettings}
          authenticatedUserEmail={authenticatedUserEmail}
          onLogout={handleLogout}
          settings={settings}
          onNewQuote={handleNewQuote}
          analysesCount={manualAnalyses.length}
          draftsCount={draftQuotesCount}
          pendingPurchasesCount={pendingPurchasesCount}
          onOpenDraftsHistory={handleOpenDraftsHistoryFromNav}
          onNavigateToBuilder={handleNavigateToBuilder}
        />
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-28 lg:pb-8 print:p-0 print:m-0 print:max-w-none print:w-full">
        <React.Suspense fallback={<TabLoadingFallback />}>
        {activeTab === 'inbox' && (
          <InboxView
            emails={emails}
            onSelectEmailToQuote={handleSelectEmailToQuote}
            onParseCustomEmail={handleParseCustomEmail}
            onAddCustomEmail={(newEmail) => {
              setEmails(prev => {
                const next = [newEmail, ...prev];
                saveEmails(next);
                return next;
              });
            }}
            onAddManualAnalysis={handleAddManualAnalysis}
            isGoogleConnected={isGoogleConnected}
            connectedEmail={connectedUserEmail}
            isSyncing={isSyncingEmails}
            syncError={emailSyncError}
            currentPeriod={emailPeriod}
            onConnectGoogle={handleConnectGoogle}
            onDisconnectGoogle={handleDisconnectGoogle}
            onRefreshEmails={handleRefreshEmails}
            onOpenClientManagement={() => setActiveTab('clients')}
            onUpdateEmailDetails={(emailId, updates) => {
              setEmails(prev => {
                const next = prev.map(e => e.id === emailId ? { ...e, ...updates } : e);
                saveEmails(next);
                return next;
              });
              if (updates.senderCompany && updates.senderName) {
                const updatedComps = registerOrUpdateClient(
                  updates.senderCompany,
                  updates.senderName,
                  undefined,
                  updates.senderPhone,
                  updates.deliveryLocation
                );
                setClientCompanies(updatedComps);
                saveClientCompanies(updatedComps);
              }
            }}
            onSendToScanner={handleSendInboxToScanner}
          />
        )}

        {activeTab === 'builder' && (
          <QuoteBuilder
            currentQuote={currentQuote}
            setCurrentQuote={setCurrentQuote}
            products={products}
            settings={settings}
            quotes={quotes}
            clientCompanies={clientCompanies}
            onSaveCompanies={handleSaveCompanies}
            onDeleteCompany={handleDeleteCompany}
            onDeleteContact={handleDeleteContact}
            onPreview={handlePreviewFromBuilder}
            onSave={handleSaveQuote}
            onSaveAsNewQuote={handleSaveAsNewQuote}
            onSendEmail={handleSendEmailFromBuilder}
            onOpenWebSearch={handleOpenWebSearchFromBuilder}
            onSendToScanner={handleSendToScannerFromBuilder}
            onSaveToCatalog={handleSaveProductToCatalog}
            onUpdateSettings={handleSaveSettings}
            onNewQuote={handleNewQuote}
            isEditingHistoricalQuote={Boolean(editingHistoricalQuoteId)}
            onUpdateStatus={handleUpdateStatusFromBuilder}
          />
        )}

        {activeTab === 'preview' && (
          <QuotePreview
            quote={currentQuote}
            settings={settings}
            sourceTab={previewSourceTab}
            isEmailModalOpen={isEmailModalOpen}
            onBackToEdit={() => setActiveTab(previewSourceTab)}
            onSendEmail={(logoUrl) => {
              setPreviewClientLogoUrl(logoUrl);
              setIsEmailModalOpen(true);
            }}
          />
        )}

        {activeTab === 'catalog' && (
          <CatalogView
            products={products}
            setProducts={setProducts}
            onAddToQuote={handleAddProductToQuote}
            onUpdateProductCascade={handleCascadeProductUpdate}
            quotes={quotes}
          />
        )}

        <div style={{ display: activeTab === 'websearch' ? 'block' : 'none' }}>
          <PriceScannerView
            quotes={quotes}
            products={products}
            defaultMarkupPercent={settings.defaultMarkupPercent ?? 23.5}
            defaultTaxPercent={settings.defaultTaxPercent ?? 9.1}
            defaultShippingCost={settings.defaultShippingCost ?? 0}
            activeQuoteGlobalMarkup={currentQuote.globalMarkupPercent}
            initialQuery={webSearchQuery}
            initialPhotos={scannerInitialPhotos}
            autoStartPhase1={scannerAutoStart}
            scannerTriggerKey={scannerTriggerKey}
            targetItemIndex={webSearchTargetIndex}
            existingItem={webSearchExistingItem}
            onAddToQuote={handleAddWebSearchItemToQuote}
            onAddMultipleToQuote={handleAddMultipleWebSearchItemsToQuote}
            onStartNewQuoteWithItems={handleStartNewQuoteWithItems}
            onSaveToCatalog={handleSaveProductToCatalog}
            quoteItemsCount={(!editingHistoricalQuoteId && ((currentQuote.status && currentQuote.status !== 'draft') || Boolean(currentQuote.sentAt))) ? 0 : currentQuote.items.length}
            onNavigateToQuote={() => setActiveTab('builder')}
            onUpdateQuoteItem={handleUpdateQuoteItemFromScanner}
            isVisible={activeTab === 'websearch'}
          />
        </div>

        <div style={{ display: activeTab === 'history' ? 'block' : 'none' }}>
          <SentHistoryView
            isVisible={activeTab === 'history'}
            quotes={quotes}
            onOpenQuote={handleOpenQuoteFromHistory}
            onEditQuote={handleEditQuoteFromHistory}
            onDuplicateQuote={handleDuplicateQuoteFromHistory}
            onDeleteQuote={handleDeleteQuote}
            onUpdateQuoteStatus={handleUpdateQuoteStatusFromHistory}
            onUpdateQuote={handleUpdateQuoteFromHistory}
            onPrepareQuoteForApproval={handlePrepareQuoteForApproval}
            onNavigateToPurchases={handleNavigateToPurchases}
            initialStageFilter={historyStageFilter}
            onStageFilterChange={setHistoryStageFilter}
            stageFilterTrigger={draftsFilterTrigger}
            onRefreshQuotesFromCloud={handleRefreshQuotesFromCloud}
            onAddFoundQuoteFromCloud={handleAddFoundQuoteFromCloud}
          />
        </div>

        {activeTab === 'purchases' && (
          <ProcurementView
            quotes={quotes}
            settings={settings}
            onUpdateQuote={(updatedQuote) => {
              if (updatedQuote.items && updatedQuote.items.length > 0) {
                if (updatedQuote.code) saveQuoteItemsBackup(updatedQuote.code, updatedQuote.items);
                if (updatedQuote.id) saveQuoteItemsBackup(updatedQuote.id, updatedQuote.items);
              }
              setQuotes(prev => {
                const next = prev.map(q => isSameQuote(q, updatedQuote) ? updatedQuote : q);
                saveQuotes(next);
                syncQuoteToSupabase(updatedQuote).catch(err => {
                  reportError('Falha ao Sincronizar Compra no Banco', err, 'App - syncQuoteToSupabase');
                  notifySync(`Compra de "${updatedQuote.code}" salva no dispositivo. Sincronização na nuvem falhou.`);
                });
                return next;
              });
              if (isSameQuote(currentQuote, updatedQuote)) {
                setCurrentQuote(updatedQuote);
                saveCurrentDraftQuote(updatedQuote);
              }
            }}
            onOpenQuote={async (q) => {
              const matched = quotes.find(item => item.id === q.id || item.code === q.code);
              const itemsToUse = await resolveQuoteItems(q, quotes);
              const fullQuote = { ...matched, ...q, items: itemsToUse };
              setCurrentQuote(fullQuote);
              saveCurrentDraftQuote(fullQuote);
              setPreviewSourceTab('purchases');
              setActiveTab('preview');
            }}
          />
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            quotes={quotes}
            clientCompanies={clientCompanies}
            products={products}
            onNavigateToHistory={() => setActiveTab('history')}
            onNavigateToBuilder={() => setActiveTab('builder')}
            onOpenQuote={async (q) => {
              const matched = quotes.find(item => item.id === q.id || item.code === q.code);
              const itemsToUse = await resolveQuoteItems(q, quotes);
              const fullQuote = { ...matched, ...q, items: itemsToUse };
              setCurrentQuote(fullQuote);
              saveCurrentDraftQuote(fullQuote);
              setPreviewSourceTab('dashboard');
              setActiveTab('preview');
            }}
          />
        )}

        {activeTab === 'analyses' && (
          <ManualAnalysesView
            analyses={manualAnalyses}
            onSelectToQuote={(email) => {
              handleSelectEmailToQuote(email);
            }}
            onDelete={handleDeleteManualAnalysis}
            onUpdateAnalysis={handleUpdateManualAnalysis}
          />
        )}

        {activeTab === 'clients' && (
          <ClientManagementView
            companies={clientCompanies}
            quotes={quotes}
            onSaveCompanies={handleSaveCompanies}
            onDeleteCompany={handleDeleteCompany}
            onDeleteContact={handleDeleteContact}
            onSelectBuyerForQuote={(companyName, contact, location) => {
              const defaultMarkup = settings.defaultMarkupPercent ?? 23.5;
              const defaultTax = settings.defaultTaxPercent ?? 9.1;
              const defaultShipping = settings.defaultShippingCost ?? 0;
              const targetCompany = clientCompanies.find(c => c.name.trim().toLowerCase() === companyName.trim().toLowerCase());
              const companyPrefix = targetCompany?.prefix;
              const formattedCompany = formatCompanyPrefix(companyName, companyPrefix);
              const contactFullName = contact.title ? `${contact.title} ${contact.name}` : contact.name;
              const formattedContact = formatContactPerson(contactFullName);
              const deliveryLoc = location || targetCompany?.defaultDeliveryLocation || 'Brasília - DF';

              const newQuote: Quote = {
                id: `quote-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                code: generateQuoteCode(companyName, new Date(), quotes),
                clientCompany: formattedCompany,
                contactPerson: formattedContact,
                clientEmail: (contact.email || '').toLowerCase().trim(),
                clientPhone: contact.phone || '',
                deliveryLocation: deliveryLoc,
                shippingTerms: `Frete incluso p/ ${deliveryLoc}.`,
                subject: `Proposta Comercial — ${companyName}`,
                city: 'Brasília',
                date: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }),
                validityDays: formatProposalValidityText(settings.defaultValidityDays),
                paymentTerms: settings.defaultPaymentTerms || 'Faturado.',
                deliveryDays: settings.defaultDeliveryDays,
                warrantyTerms: settings.defaultWarrantyTerms || '6m',
                openingText: settings.defaultOpeningText,
                items: [],
                totalCost: 0,
                totalProfit: 0,
                totalAmount: 0,
                averageMargin: defaultMarkup,
                globalMarkupPercent: defaultMarkup,
                globalTaxPercent: defaultTax,
                globalShipping: defaultShipping,
                status: 'draft',
                createdAt: new Date().toISOString()
              };

              setCurrentQuote(newQuote);
              saveCurrentDraftQuote(newQuote);
              setActiveTab('builder');
            }}
          />
        )}
        </React.Suspense>
      </main>

      {isEmailModalOpen && (
        <EmailSendModal
          isOpen={isEmailModalOpen}
          onClose={handleCloseEmailModal}
          quote={currentQuote}
          settings={settings}
          onConfirmSend={handleConfirmSendEmail}
          connectedUserEmail={connectedUserEmail}
          onSwitchAccount={handleSwitchGoogleAccount}
          initialClientLogoUrl={previewClientLogoUrl}
        />
      )}

      {isSettingsOpen && (
        <SettingsModal
          isOpen={isSettingsOpen}
          onClose={handleCloseSettings}
          settings={settings}
          onSaveSettings={handleSaveSettings}
          products={products}
          onProductsUpdated={setProducts}
        />
      )}

      {isCommandBarOpen && (
        <GlobalCommandBarModal
          isOpen={isCommandBarOpen}
          onClose={handleCloseCommandBar}
          quotes={quotes}
          products={products}
          clientCompanies={clientCompanies}
          onSelectQuote={async (q) => {
            const matched = quotes.find(item => item.id === q.id || item.code === q.code);
            const itemsToUse = await resolveQuoteItems(q, quotes);
            const fullQuote = { ...matched, ...q, items: itemsToUse };
            setCurrentQuote(fullQuote);
            saveCurrentDraftQuote(fullQuote);
            setActiveTab('builder');
          }}
          onSelectProduct={() => {
            setActiveTab('catalog');
          }}
          onSelectCompany={() => {
            setActiveTab('clients');
          }}
          onNewQuote={handleNewQuote}
          onNavigateTab={(tab) => {
            if (tab === 'quote') {
              setActiveTab('builder');
            } else if (tab === 'procurement') {
              setActiveTab('purchases');
            } else {
              setActiveTab(tab as any);
            }
          }}
          onOpenSettings={handleOpenSettings}
        />
      )}

      {syncNotice && (
        <div 
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl border backdrop-blur-md text-xs font-medium transition-all duration-300 animate-in fade-in slide-in-from-bottom-3 ${
            syncNotice.type === 'warning'
              ? 'bg-amber-50/95 border-amber-200 text-amber-900 shadow-amber-500/10'
              : 'bg-emerald-50/95 border-emerald-200 text-emerald-900 shadow-emerald-500/10'
          }`}
        >
          <AlertCircle className={`w-4 h-4 shrink-0 ${syncNotice.type === 'warning' ? 'text-amber-600' : 'text-emerald-600'}`} />
          <span className="max-w-xs sm:max-w-md leading-relaxed">{syncNotice.message}</span>
          <button 
            type="button" 
            onClick={() => setSyncNotice(null)} 
            className="p-1 rounded-lg hover:bg-black/5 text-slate-500 hover:text-slate-800 transition-colors"
            title="Fechar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

    </div>
  );
};
