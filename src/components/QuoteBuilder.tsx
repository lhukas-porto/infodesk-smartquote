import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  Trash2,
  Search,
  Sparkles,
  Save,
  Send,
  Eye,
  Calculator,
  Percent,
  DollarSign,
  Building,
  Calendar,
  Layers,
  ExternalLink,
  BookmarkPlus,
  Check,
  Truck,
  Receipt,
  MapPin,
  Users,
  UserCheck,
  UserPlus,
  Edit3,
  FileSpreadsheet,
  Package,
  PackageCheck,
  X,
  Camera,
  ImagePlus,
  FileText,
  ChevronDown,
  ZoomIn,
  Copy,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  HelpCircle,
  ClipboardPaste,
  ChevronUp,
  Sliders,
  PlusCircle,
  Mail,
  MoreVertical,
  MessageSquare,
  Tag,
  Clock,
  ChevronRight,
  History,
  Target,
  Boxes,
  Phone,
  Share2,
  PackagePlus
} from 'lucide-react';
import { ClientCompany, ClientContact, CompanySettings, Product, Quote, QuoteItem } from '../types';
import { 
  formatDeliveryDaysText, 
  extractDeliveryDaysNumber, 
  formatDeliveryDaysWithException,
  extractDeliveryExceptionDetails,
  formatValidityDaysText,
  formatProposalValidityText,
  extractValidityDaysNumber,
  formatPaymentTermsDays,
  extractPaymentDaysNumber,
  formatWarrantyMonthsText,
  extractWarrantyMonthsNumber,
  extractWarrantyType,
  calculateCommercialUnitPrice, 
  formatCompanyPrefix, 
  formatContactPerson, 
  isExactProductUrl, 
  generateQuoteCode, 
  formatProductSentenceCase,
  maskPhone,
  applyTextCase,
  getNextTextCase,
  getWordOrSelectionRange,
  mergeSelectedRanges,
  applyCaseToRanges,
  WordCaseStyle,
  extractStoreNameFromUrl,
  getCategoryFromNcm,
  buildDirectPurchaseUrl,
  reconcileSupplierAndProductUrl,
  buildStoreSearchUrl,
  isUrlConsistentWithSupplier,
  buildCompleteProductDescription,
  normalizeSearchText,
  normalizeToOfficialCategory,
  isBrasiliaDelivery,
  shouldDisplayShippingInProposal,
  sanitizeSupplierName
} from '../utils/aiEmailParser';
import { 
  getClientCompanies, 
  saveClientCompanies, 
  registerOrUpdateClient,
  getRegisteredUnits, 
  saveRegisteredUnit, 
  getRegisteredCategories, 
  saveRegisteredCategory,
  sanitizeQuoteItemForDuplication,
  saveProductImageToCache,
  findProductImageInCache,
  getLastPriceForClient,
  saveCurrentDraftQuote,
  saveQuoteItemsBackup
} from '../utils/storage';
import { CreatableCombobox } from './CreatableCombobox';
import { UniversalListImportModal } from './UniversalListImportModal';
import { BatchPriceScanModal } from './BatchPriceScanModal';
import { WebImagePickerModal } from './WebImagePickerModal';
import { ProductEditModal } from './ProductEditModal';
import { validateNcm, formatNcm } from '../utils/ncmValidator';
import { compressImageDataUrl } from '../utils/imageCompressor';
import { PRICING_PROFILES, suggestMarkupForItem } from '../utils/pricingProfiles';
import { savePriceToCache } from '../services/priceCacheService';
import { recalculateQuoteTotals, calculateMarkupFromUnitPrice, getScannerTieredMarkup } from '../services/pricingEngine';
import { MultiSupplierMatrixModal } from './MultiSupplierMatrixModal';
import { ItemSupplierScanModal } from './ItemSupplierScanModal';
import { auditProductOfferCompatibility } from '../utils/specAuditService';
import { reportError } from '../services/errorReporter';
import { WhatsAppQuoteModal } from './WhatsAppQuoteModal';
import { healAndRecoverQuote } from '../services/quoteHealingService';
import { openInNewWindow, sanitizeExternalUrl } from '../utils/windowUtils';
import { DiscountSimulatorModal } from './DiscountSimulatorModal';
import { TargetPriceModal } from './TargetPriceModal';
import { KitsModal } from './KitsModal';
import { QuoteAuditModal, auditQuote } from './QuoteAuditModal';
import { QuoteApprovalModal } from './QuoteApprovalModal';
import { formatBRL } from '../utils/currencyFormatter';
import { WhatsAppProposalModal } from './WhatsAppProposalModal';
import { ProfitShieldSimulator } from './ProfitShieldSimulator';
import { SmartBatchImportModal } from './SmartBatchImportModal';

const BUILDER_LOSS_REASONS = [
  'Preço / Concorrente mais barato',
  'Prazo de entrega longo',
  'Falta de estoque / Produto indisponível',
  'Cancelamento / Desistência do cliente',
  'Cliente optou por outro modelo/marca',
  'Outro motivo'
];
import { buildSingleItemWhatsAppText, buildWhatsAppDistributorQuoteMessage } from '../utils/whatsappFormatter';
import { parseQuoteTimestamp } from '../utils/dateUtils';
import { learnSupplier, learnSuppliersFromProducts } from '../services/supplierLearningService';
import { resolveCompanyCandidates } from '../utils/companyLogoResolver';
import { findMatchingClientCompany } from '../utils/clientLogoEmailHelper';
import {
  resolveLocationCep,
  formatCep,
  setGlobalLocationCep,
  fetchCepFromViaCep,
  normalizeLocationKey,
  extractCityBaseKey
} from '../utils/cepHelper';

interface QuoteBuilderProps {
  currentQuote: Quote;
  setCurrentQuote: React.Dispatch<React.SetStateAction<Quote>>;
  products: Product[];
  settings: CompanySettings;
  quotes?: Quote[];
  onPreview: (customQuote?: Quote) => void;
  onSave: (customQuote?: Quote) => void;
  onSaveAsNewQuote?: (customQuote?: Quote) => void;
  onSendEmail: (logoUrl?: string) => void;
  onOpenWebSearch: (query?: string, itemIdx?: number | null, existingItem?: Partial<QuoteItem>) => void;
  onSendToScanner?: (itemsText: string, photos: string[]) => void;
  onSaveToCatalog?: (prod: Product) => void;
  clientCompanies?: ClientCompany[];
  onSaveCompanies?: (companies: ClientCompany[]) => void;
  onDeleteCompany?: (companyId: string) => void;
  onDeleteContact?: (contactId: string, companyId: string) => void;
  onUpdateSettings?: (newSettings: CompanySettings) => void;
  onNewQuote?: () => void;
  isEditingHistoricalQuote?: boolean;
  onUpdateStatus?: (newStatus: Quote['status']) => void;
}

interface ItemNameTextareaProps {
  itemId: string;
  itemIndex: number;
  initialValue: string;
  onCommit: (val: string) => void;
  onFocus: () => void;
  onPasteImage: (e: React.ClipboardEvent) => void;
  products: Product[];
  onApplyProduct: (targetIdx: number, p: Product) => void;
  setTextareaRef: (el: HTMLTextAreaElement | null) => void;
  adjustHeight: (el: HTMLTextAreaElement | null) => void;
}

const ItemNameTextarea: React.FC<ItemNameTextareaProps> = React.memo(({
  itemId,
  itemIndex,
  initialValue,
  onCommit,
  onFocus,
  onPasteImage,
  products,
  onApplyProduct,
  setTextareaRef,
  adjustHeight
}) => {
  const [localValue, setLocalValue] = useState(initialValue || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [isAutocompleteOpen, setIsAutocompleteOpen] = useState(false);
  const isFocusedRef = useRef(false);
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommittedRef = useRef(initialValue || '');
  const localValueRef = useRef(localValue);
  localValueRef.current = localValue;
  const textareaDomRef = useRef<HTMLTextAreaElement | null>(null);

  // Sincroniza quando o valor for atualizado externamente (ex: botão Aa, duplicação, etc.)
  useEffect(() => {
    if (initialValue !== lastCommittedRef.current) {
      setLocalValue(initialValue || '');
      lastCommittedRef.current = initialValue || '';
      if (textareaDomRef.current) {
        adjustHeight(textareaDomRef.current);
      }
    }
  }, [initialValue, adjustHeight]);

  // Flush ao desmontar: garante zero perda se o usuário trocar de aba ou salvar imediatamente
  useEffect(() => {
    return () => {
      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      if (localValueRef.current !== lastCommittedRef.current) {
        onCommit(localValueRef.current);
      }
    };
  }, [onCommit]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setLocalValue(val);
    adjustHeight(e.target);

    // Debounce de 250ms para persistir no estado global da cotação sem travar a digitação
    if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    commitTimerRef.current = setTimeout(() => {
      lastCommittedRef.current = val;
      onCommit(val);
    }, 250);

    // Debounce de 150ms para alimentar o autocomplete sem concorrência com o teclado
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      setSearchQuery(val.trim());
      setIsAutocompleteOpen(val.trim().length >= 2);
    }, 150);
  };

  const handleBlur = () => {
    isFocusedRef.current = false;
    if (commitTimerRef.current) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    if (localValue !== lastCommittedRef.current) {
      lastCommittedRef.current = localValue;
      onCommit(localValue);
    }
    // Fecha o autocomplete com pequeno delay para permitir clique nas opções
    setTimeout(() => {
      setIsAutocompleteOpen(false);
    }, 250);
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.toLowerCase();
    if (!q || q.length < 2) return [];
    return (products || [])
      .filter(p => {
        if ((p.name || '').trim().toLowerCase() === q) return false;
        const nameMatch = (p.name || '').toLowerCase().includes(q);
        const skuMatch = (p.sku || '').toLowerCase().includes(q);
        const partMatch = (p.partNumber || '').toLowerCase().includes(q);
        const catMatch = (p.category || '').toLowerCase().includes(q);
        return nameMatch || skuMatch || partMatch || catMatch;
      })
      .slice(0, 8);
  }, [searchQuery, products]);

  const assignTextareaRef = useCallback((el: HTMLTextAreaElement | null) => {
    textareaDomRef.current = el;
    setTextareaRef(el);
  }, [setTextareaRef]);

  return (
    <div className="flex-1 min-w-0 relative sq-item-autocomplete-container">
      <textarea
        ref={assignTextareaRef}
        rows={1}
        value={localValue}
        onFocus={() => {
          isFocusedRef.current = true;
          onFocus();
        }}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setIsAutocompleteOpen(false);
          }
        }}
        onPaste={(e) => {
          onPasteImage(e);
          setTimeout(() => {
            if (textareaDomRef.current) adjustHeight(textareaDomRef.current);
          }, 0);
        }}
        className="w-full min-h-[32px] bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white resize-none leading-snug overflow-hidden"
      />

      {isAutocompleteOpen && filteredProducts.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden flex flex-col animate-scaleIn max-h-72">
          <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            <span className="flex items-center gap-1.5 text-sky-700">
              <Package className="w-3.5 h-3.5 text-sky-600" />
              <span>Produtos no Catálogo ({filteredProducts.length})</span>
            </span>
            <span className="text-[10px] text-slate-400 font-normal lowercase">clique para preencher dados e custo</span>
          </div>

          <div className="p-1 overflow-y-auto divide-y divide-slate-100">
            {filteredProducts.map(p => (
              <button
                key={p.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onApplyProduct(itemIndex, p);
                  setIsAutocompleteOpen(false);
                }}
                className="w-full text-left p-2 hover:bg-sky-50 rounded-xl transition flex items-center gap-2.5 border border-transparent hover:border-sky-200 cursor-pointer group"
              >
                {p.imageUrl ? (
                  <img
                    src={p.imageUrl}
                    alt={p.name}
                    className="w-8 h-8 object-contain bg-white border border-slate-200 rounded-lg p-0.5 shrink-0"
                    onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                  />
                ) : (
                  <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-400">
                    <Package className="w-3.5 h-3.5" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-900 group-hover:text-sky-800 truncate">
                    {p.name}
                  </p>
                  <div className="flex items-center gap-2 text-[10px] text-slate-500 font-mono">
                    {p.partNumber && <span>Part: {p.partNumber}</span>}
                    {p.sku && <span>SKU: {p.sku}</span>}
                    {p.category && <span className="text-slate-400 font-sans">• {p.category}</span>}
                    <span className="text-slate-400 font-sans">• {p.unit || 'Un.'}</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-xs font-bold text-emerald-700 font-mono block">
                    R$ {Number(p.costPrice || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-[10px] text-slate-400">Custo Base</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

interface DebouncedFieldProps {
  value: string;
  onCommit: (val: string) => void;
  className?: string;
  disabled?: boolean;
  rows?: number;
}

const DebouncedTextInput: React.FC<DebouncedFieldProps> = React.memo(({ value, onCommit, className, disabled }) => {
  const [localVal, setLocalVal] = useState(value || '');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommittedRef = useRef(value || '');
  const localValRef = useRef(localVal);
  localValRef.current = localVal;
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  useEffect(() => {
    if ((value || '') !== lastCommittedRef.current) {
      setLocalVal(value || '');
      lastCommittedRef.current = value || '';
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (localValRef.current !== lastCommittedRef.current) {
        onCommitRef.current(localValRef.current);
      }
    };
  }, []);

  return (
    <input
      type="text"
      disabled={disabled}
      value={localVal}
      onChange={(e) => {
        const val = e.target.value;
        setLocalVal(val);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          lastCommittedRef.current = val;
          onCommitRef.current(val);
        }, 220);
      }}
      onBlur={() => {
        if (timerRef.current) clearTimeout(timerRef.current);
        if (localValRef.current !== lastCommittedRef.current) {
          lastCommittedRef.current = localValRef.current;
          onCommitRef.current(localValRef.current);
        }
      }}
      className={className}
    />
  );
});

const DebouncedTextarea: React.FC<DebouncedFieldProps> = React.memo(({ value, onCommit, className, disabled, rows = 3 }) => {
  const [localVal, setLocalVal] = useState(value || '');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommittedRef = useRef(value || '');
  const localValRef = useRef(localVal);
  localValRef.current = localVal;
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  useEffect(() => {
    if ((value || '') !== lastCommittedRef.current) {
      setLocalVal(value || '');
      lastCommittedRef.current = value || '';
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (localValRef.current !== lastCommittedRef.current) {
        onCommitRef.current(localValRef.current);
      }
    };
  }, []);

  return (
    <textarea
      rows={rows}
      disabled={disabled}
      value={localVal}
      onChange={(e) => {
        const val = e.target.value;
        setLocalVal(val);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          lastCommittedRef.current = val;
          onCommitRef.current(val);
        }, 220);
      }}
      onBlur={() => {
        if (timerRef.current) clearTimeout(timerRef.current);
        if (localValRef.current !== lastCommittedRef.current) {
          lastCommittedRef.current = localValRef.current;
          onCommitRef.current(localValRef.current);
        }
      }}
      className={className}
    />
  );
});

const QuoteBuilderComponent: React.FC<QuoteBuilderProps> = ({
  currentQuote,
  setCurrentQuote,
  products,
  settings,
  quotes: propsQuotes,
  onPreview,
  onSave,
  onSaveAsNewQuote,
  onSendEmail,
  onOpenWebSearch,
  onSendToScanner,
  onSaveToCatalog,
  clientCompanies: propsClientCompanies,
  onSaveCompanies: propsOnSaveCompanies,
  onDeleteCompany: propsOnDeleteCompany,
  onDeleteContact: propsOnDeleteContact,
  onUpdateSettings,
  onNewQuote,
  isEditingHistoricalQuote = false,
  onUpdateStatus
}) => {
  const [globalMarkup, setGlobalMarkup] = useState<number>(() => {
    return currentQuote.globalMarkupPercent ?? settings.defaultMarkupPercent ?? 23.5;
  });
  const [globalTax, setGlobalTax] = useState<number>(() => {
    return currentQuote.globalTaxPercent ?? settings.defaultTaxPercent ?? 9.1;
  });
  const [globalShipping, setGlobalShipping] = useState<number>(() => {
    return currentQuote.globalShipping ?? settings.defaultShippingCost ?? 0;
  });

  const [savedCatalogIds, setSavedCatalogIds] = useState<Record<string, boolean>>({});
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [productSearchQuery, setProductSearchQuery] = useState<string>('');
  const [isProductSearchOpen, setIsProductSearchOpen] = useState(false);
  const productSearchContainerRef = useRef<HTMLDivElement>(null);
  const [isCompanySearchOpen, setIsCompanySearchOpen] = useState(false);
  const companySearchContainerRef = useRef<HTMLDivElement>(null);
  const [isBuyerSearchOpen, setIsBuyerSearchOpen] = useState(false);
  const buyerSearchContainerRef = useRef<HTMLDivElement>(null);
  const [isLocationSearchOpen, setIsLocationSearchOpen] = useState(false);
  const locationSearchContainerRef = useRef<HTMLDivElement>(null);
  const [localClientCompanies, setLocalClientCompanies] = useState<ClientCompany[]>(() => getClientCompanies());
  
  // Estado para Modal de Importação Universal (MEL-10) e Perfis de Margem (MEL-07)
  const [isUniversalImportOpen, setIsUniversalImportOpen] = useState(false);
  const [isBatchPriceScanOpen, setIsBatchPriceScanOpen] = useState(false);
  const [selectedPricingProfile, setSelectedPricingProfile] = useState<string>('corporativo_padrao');
  const [isSupplierMatrixOpen, setIsSupplierMatrixOpen] = useState(false);
  const [itemForSupplierScan, setItemForSupplierScan] = useState<{ index: number; item: QuoteItem } | null>(null);
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [whatsAppInitialMode, setWhatsAppInitialMode] = useState<'items_only' | 'full' | 'followup' | 'distributor_quote'>('items_only');
  const [isDiscountModalOpen, setIsDiscountModalOpen] = useState(false);
  const [copiedItemRowId, setCopiedItemRowId] = useState<string | null>(null);

  // Armazena o último estilo de caixa aplicado por item para permitir ciclo contínuo sem perder a regra do 1º clique minúsculo
  const lastCycleStyleRef = useRef<Record<string, WordCaseStyle>>({});

  // Busca último preço praticado para o cliente selecionado
  const findLastClientPrice = useMemo(() => {
    return (item: QuoteItem) => {
      if (!currentQuote.clientCompany || !propsQuotes || propsQuotes.length === 0) return null;
      const cleanCompany = currentQuote.clientCompany.trim().toLowerCase();
      if (!cleanCompany || cleanCompany.length < 2) return null;

      const itemNameClean = (item.name || '').trim().toLowerCase();
      const itemPnClean = (item.partNumber || '').trim().toLowerCase();

      // Propostas passadas da mesma empresa, excluindo a proposta atual (ordenadas da mais recente para a mais antiga)
      const matchingQuotes = propsQuotes
        .filter(q => q.id !== currentQuote.id && (q.clientCompany || '').trim().toLowerCase() === cleanCompany)
        .sort((a, b) => parseQuoteTimestamp(b) - parseQuoteTimestamp(a));

      for (const q of matchingQuotes) {
        const match = (q.items || []).find(it => {
          if (item.productId && it.productId && it.productId === item.productId) return true;
          if (itemPnClean && it.partNumber && it.partNumber.trim().toLowerCase() === itemPnClean) return true;
          if (itemNameClean && it.name && it.name.trim().toLowerCase() === itemNameClean) return true;
          return false;
        });

        if (match && Number(match.unitPrice) > 0) {
          const qTimestamp = parseQuoteTimestamp(q);
          const diffMs = Date.now() - qTimestamp;
          const rawDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
          const daysAgo = !isNaN(rawDays) && isFinite(rawDays) ? Math.max(0, rawDays) : 0;
          return {
            lastUnitPrice: Number(match.unitPrice),
            daysAgo,
            quoteCode: q.code || 'COTAÇÃO'
          };
        }
      }
      return null;
    };
  }, [currentQuote.clientCompany, currentQuote.id, propsQuotes]);

  // Aplicação linear de desconto geral na proposta
  const handleApplyGlobalDiscount = (discountFactor: number) => {
    setCurrentQuote(prev => {
      const updatedItems = (prev.items || []).map(item => {
        const currentUnitP = item.unitPrice || 0;
        const newUnitP = Math.round(currentUnitP * discountFactor * 100) / 100;
        const newMarkup = calculateMarkupFromUnitPrice(
          newUnitP,
          item.costPrice,
          item.shippingCost ?? globalShipping,
          item.taxPercent ?? globalTax
        );
        return {
          ...item,
          unitPrice: newUnitP,
          markupPercent: newMarkup,
          totalPrice: newUnitP * (item.quantity || 1)
        };
      });

      const newTotals = recalculateQuoteTotals(
        updatedItems,
        {
          globalMarkup: prev.globalMarkupPercent ?? globalMarkup,
          globalTax: prev.globalTaxPercent ?? globalTax,
          globalShipping: prev.globalShipping ?? globalShipping
        }
      );

      return {
        ...prev,
        ...newTotals,
        items: updatedItems
      };
    });
  };

  const handleApplyItemSupplierPrice = (index: number, newCost: number, supplier?: string, sourceUrl?: string) => {
    handleItemChange(index, 'costPrice', newCost);
    if (supplier) handleItemChange(index, 'supplier', supplier);
    if (sourceUrl) handleItemChange(index, 'sourceUrl', sourceUrl);
  };

  // Contador de itens pendentes de custo para badge visual
  const itemsWithoutCostCount = useMemo(() => {
    return (currentQuote.items || []).filter(it => !it.costPrice || it.costPrice === 0).length;
  }, [currentQuote.items]);

  // Auto-cura e recuperação imediata caso a proposta tenha valores financeiros mas itens vazios
  useEffect(() => {
    let isMounted = true;
    const hasFinancials = Number(currentQuote.totalCost || 0) > 0 || Number(currentQuote.totalAmount || 0) > 0;
    const isEmptyItems = !currentQuote.items || currentQuote.items.length === 0;

    if (isEmptyItems && hasFinancials) {
      healAndRecoverQuote(currentQuote, propsQuotes).then(res => {
        if (isMounted && res.healed && res.quote.items.length > 0) {
          setCurrentQuote(res.quote);
        }
      }).catch(err => {
        console.warn('Erro ao auto-curar itens no QuoteBuilder:', err);
      });
    }

    return () => { isMounted = false; };
  }, [currentQuote.id, currentQuote.code]);

  // Estado da regra de exceção no prazo de entrega (ex: Exceto para os itens 1 e 2 em até 25 dias úteis)
  const [showDeliveryException, setShowDeliveryException] = useState(() => {
    const details = extractDeliveryExceptionDetails(currentQuote.deliveryDays);
    return details.hasException;
  });
  const [exceptionItemNumbers, setExceptionItemNumbers] = useState<number[]>(() => {
    const details = extractDeliveryExceptionDetails(currentQuote.deliveryDays);
    return details.itemNumbers;
  });
  const [exceptionDays, setExceptionDays] = useState<number>(() => {
    const details = extractDeliveryExceptionDetails(currentQuote.deliveryDays);
    return details.days;
  });
  const [customDeliveryDaysInput, setCustomDeliveryDaysInput] = useState<string>('');

  // Estado da janela de verificação geral antes de salvar no catálogo
  const [isCatalogModalOpen, setIsCatalogModalOpen] = useState(false);
  const [catalogReviewProduct, setCatalogReviewProduct] = useState<Partial<Product> | null>(null);
  const [catalogReviewCostInput, setCatalogReviewCostInput] = useState<string>('');
  const [catalogReviewShippingInput, setCatalogReviewShippingInput] = useState<string>('');
  const [targetQuoteItemId, setTargetQuoteItemId] = useState<string | null>(null);

  // Seleção múltipla de itens para Ações em Lote e campo de Margem/Lucro % em Lote
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [batchMarkupInput, setBatchMarkupInput] = useState<string>('');

  // Novos Módulos Comerciais: Preço Alvo, Kits e Auditor de Proposta
  const [isTargetPriceModalOpen, setIsTargetPriceModalOpen] = useState(false);
  const [isKitsModalOpen, setIsKitsModalOpen] = useState(false);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  const [auditProceedCallback, setAuditProceedCallback] = useState<(() => void) | null>(null);

  // Novos Recursos Estratégicos: Fechamento WhatsApp Cliente, Simulador Anti-Prejuízo e Importador de Listas
  const [isClientWhatsAppModalOpen, setIsClientWhatsAppModalOpen] = useState(false);
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(false);
  const [isBatchImportModalOpen, setIsBatchImportModalOpen] = useState(false);

  // Modais de Aprovação e Perda (Fidelidade 100% com o Histórico)
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);
  const [isLossModalOpen, setIsLossModalOpen] = useState(false);
  const [selectedLossReason, setSelectedLossReason] = useState<string>('Preço / Concorrente mais barato');
  const [customLossReason, setCustomLossReason] = useState<string>('');

  const handleConfirmApprovalFromBuilder = (approvedQuote: Quote) => {
    setCurrentQuote(approvedQuote);
    saveCurrentDraftQuote(approvedQuote);

    if (approvedQuote.items && approvedQuote.items.length > 0) {
      if (approvedQuote.code) saveQuoteItemsBackup(approvedQuote.code, approvedQuote.items);
      if (approvedQuote.id) saveQuoteItemsBackup(approvedQuote.id, approvedQuote.items);
    }

    if (onSave) {
      onSave(approvedQuote);
    } else if (onUpdateStatus) {
      onUpdateStatus('approved');
    }
    setIsApprovalModalOpen(false);
  };

  const handleConfirmLossFromBuilder = () => {
    const finalReason = selectedLossReason === 'Outro motivo' 
      ? (customLossReason.trim() || 'Outro motivo')
      : selectedLossReason;

    const updated: Quote = {
      ...currentQuote,
      status: 'lost',
      lossReason: finalReason,
      updatedAt: new Date().toISOString()
    };

    setCurrentQuote(updated);
    saveCurrentDraftQuote(updated);

    if (onSave) {
      onSave(updated);
    } else if (onUpdateStatus) {
      onUpdateStatus('lost');
    }
    setIsLossModalOpen(false);
    setCustomLossReason('');
  };


  // Painel sanfona retrátil de Condições Gerais de Fornecimento
  const [isCommercialConditionsOpen, setIsCommercialConditionsOpen] = useState<boolean>(true);
  const [isOpeningTextOpen, setIsOpeningTextOpen] = useState<boolean>(false);

  // Estado do zoom da foto em tela cheia (lightbox)
  const [zoomedImage, setZoomedImage] = useState<{ url: string; title: string; itemNumber?: number } | null>(null);

  // Menu de Formatação de Texto estilo Word (Maiúsculas, Minúsculas, 1ª da frase, 1ª de Cada Palavra)
  const [isQuoteCaseMenuOpen, setIsQuoteCaseMenuOpen] = useState(false);
  const [activeQuoteCaseStyle, setActiveQuoteCaseStyle] = useState<WordCaseStyle>('sentence');
  const quoteCaseMenuRef = useRef<HTMLDivElement>(null);

  // Menu de Mais Ações no celular (Salvar Excel, Novo Orçamento, etc)
  const [isMobileMoreActionsOpen, setIsMobileMoreActionsOpen] = useState(false);
  const mobileMoreActionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (mobileMoreActionsRef.current && !mobileMoreActionsRef.current.contains(e.target as Node)) {
        setIsMobileMoreActionsOpen(false);
      }
    };
    if (isMobileMoreActionsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMobileMoreActionsOpen]);

  // Menu dropdown de Mudar Caso dentro do modal Editar (Catálogo)
  const [isCatalogCaseMenuOpen, setIsCatalogCaseMenuOpen] = useState(false);
  const catalogCaseMenuRef = useRef<HTMLDivElement>(null);
  // Intervalos de palavras selecionadas com Ctrl (estilo Word) no modal Editar
  const [catalogSelectedRanges, setCatalogSelectedRanges] = useState<Array<{ start: number; end: number }>>([]);
  const catalogBackdropRef = useRef<HTMLDivElement>(null);

  // Referência para upload de arquivo e item ativo para imagem
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeImageUploadIndexRef = useRef<number | null>(null);
  const catalogFileInputRef = useRef<HTMLInputElement>(null);
  const catalogProductNameInputRef = useRef<HTMLInputElement>(null);
  const itemNameTextareaRefs = useRef<{ [key: string]: HTMLTextAreaElement | null }>({});

  // Unidades e Categorias cadastradas com auto-aprendizado dinâmico
  const [registeredUnits, setRegisteredUnits] = useState<string[]>(() => getRegisteredUnits());
  const [registeredCategories, setRegisteredCategories] = useState<string[]>(() => getRegisteredCategories());

  // Autocomplete dinâmico nos campos de descrição dos itens com busca na base de produtos
  const [activeItemAutocompleteId, setActiveItemAutocompleteId] = useState<string | null>(null);

  useEffect(() => {
    const handleClickOutsideAutocomplete = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.sq-item-autocomplete-container')) {
        setActiveItemAutocompleteId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutsideAutocomplete);
    return () => document.removeEventListener('mousedown', handleClickOutsideAutocomplete);
  }, []);

  useEffect(() => {
    const handleMetadataChange = () => {
      setRegisteredUnits(getRegisteredUnits());
      setRegisteredCategories(getRegisteredCategories());
    };
    window.addEventListener('infodesk_metadata_changed', handleMetadataChange);
    return () => window.removeEventListener('infodesk_metadata_changed', handleMetadataChange);
  }, []);

  const availableUnits = React.useMemo(() => {
    return [...registeredUnits].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }, [registeredUnits]);

  // Dropdown e Seletor de Unidades na tabela de itens
  const [activeUnitDropdownIdx, setActiveUnitDropdownIdx] = useState<number | null>(null);
  const [unitSearchText, setUnitSearchText] = useState<string>('');

  useEffect(() => {
    const handleClickOutsideUnit = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.sq-unit-dropdown-container')) {
        setActiveUnitDropdownIdx(null);
        setUnitSearchText('');
      }
    };
    document.addEventListener('mousedown', handleClickOutsideUnit);
    return () => document.removeEventListener('mousedown', handleClickOutsideUnit);
  }, []);

  const filteredUnits = React.useMemo(() => {
    const term = normalizeSearchText(unitSearchText);
    if (!term) return availableUnits;
    return availableUnits.filter(u => normalizeSearchText(u).includes(term));
  }, [availableUnits, unitSearchText]);

  const canAddNewUnit = Boolean(
    unitSearchText.trim() &&
    !availableUnits.some(u => normalizeSearchText(u) === normalizeSearchText(unitSearchText))
  );

  const availableCategories = React.useMemo(() => {
    return [...registeredCategories].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }, [registeredCategories]);

  const clientCompanies = propsClientCompanies || localClientCompanies;

  const handleUpdateCompanies = (updated: ClientCompany[]) => {
    if (propsOnSaveCompanies) {
      propsOnSaveCompanies(updated);
    } else {
      saveClientCompanies(updated);
      setLocalClientCompanies(updated);
    }
  };

  // Refs para acompanhar alterações em settings e sincronizar com a cotação ativa
  const prevSettingsMarkupRef = useRef<number | undefined>(settings.defaultMarkupPercent);
  const prevSettingsTaxRef = useRef<number | undefined>(settings.defaultTaxPercent);
  const prevSettingsShippingRef = useRef<number | undefined>(settings.defaultShippingCost);

  React.useEffect(() => {
    // Se o usuário alterou alíquota, margem ou frete nas Configurações da Empresa, atualiza imediatamente a cotação
    const markupChanged = settings.defaultMarkupPercent !== undefined && settings.defaultMarkupPercent !== prevSettingsMarkupRef.current;
    const taxChanged = settings.defaultTaxPercent !== undefined && settings.defaultTaxPercent !== prevSettingsTaxRef.current;
    const shippingChanged = settings.defaultShippingCost !== undefined && settings.defaultShippingCost !== prevSettingsShippingRef.current;

    if (markupChanged || taxChanged || shippingChanged) {
      if (markupChanged) prevSettingsMarkupRef.current = settings.defaultMarkupPercent;
      if (taxChanged) prevSettingsTaxRef.current = settings.defaultTaxPercent;
      if (shippingChanged) prevSettingsShippingRef.current = settings.defaultShippingCost;

      const newMarkup = settings.defaultMarkupPercent ?? globalMarkup;
      const newTax = settings.defaultTaxPercent ?? globalTax;
      const newShipping = settings.defaultShippingCost ?? globalShipping;

      if (markupChanged) setGlobalMarkup(newMarkup);
      if (taxChanged) setGlobalTax(newTax);
      if (shippingChanged) setGlobalShipping(newShipping);

      setCurrentQuote(prev => {
        const updatedItems = prev.items.map(it => {
          const sCost = shippingChanged ? newShipping : (it.shippingCost ?? (prev.globalShipping ?? newShipping));
          const tRate = taxChanged ? newTax : (it.taxPercent ?? (prev.globalTaxPercent ?? newTax));
          const mPercent = markupChanged ? newMarkup : (it.markupPercent ?? (prev.globalMarkupPercent ?? newMarkup));
          const uPrice = calculateItemUnitPrice(it.costPrice, sCost, mPercent, tRate);
          return {
            ...it,
            shippingCost: sCost,
            taxPercent: tRate,
            markupPercent: mPercent,
            unitPrice: uPrice,
            totalPrice: Number((uPrice * it.quantity).toFixed(2))
          };
        });
        const totals = recalculateQuote(updatedItems);
        return {
          ...prev,
          globalMarkupPercent: markupChanged ? newMarkup : prev.globalMarkupPercent,
          globalTaxPercent: taxChanged ? newTax : prev.globalTaxPercent,
          globalShipping: shippingChanged ? newShipping : prev.globalShipping,
          items: updatedItems,
          ...totals
        };
      });
    } else {
      if (currentQuote.globalMarkupPercent !== undefined && currentQuote.globalMarkupPercent > 0) {
        setGlobalMarkup(currentQuote.globalMarkupPercent);
      } else if (settings.defaultMarkupPercent !== undefined) {
        setGlobalMarkup(settings.defaultMarkupPercent);
      }

      if (currentQuote.globalTaxPercent !== undefined) {
        setGlobalTax(currentQuote.globalTaxPercent);
      } else if (settings.defaultTaxPercent !== undefined) {
        setGlobalTax(settings.defaultTaxPercent);
      }

      if (currentQuote.globalShipping !== undefined) {
        setGlobalShipping(currentQuote.globalShipping);
      } else if (settings.defaultShippingCost !== undefined) {
        setGlobalShipping(settings.defaultShippingCost);
      }
    }

    // Se a cotação não tiver cidade definida, assume a cidade da sede configurada na empresa
    if (!currentQuote.city && settings.cityState) {
      const defaultCity = settings.cityState.split('-')[0].trim() || 'Brasília';
      setCurrentQuote(prev => ({ ...prev, city: defaultCity }));
    }

    // Sincroniza estado de exceção caso venha salvo da cotação
    const excDetails = extractDeliveryExceptionDetails(currentQuote.deliveryDays);
    if (excDetails.hasException) {
      setExceptionItemNumbers(excDetails.itemNumbers);
      setExceptionDays(excDetails.days);
      setShowDeliveryException(true);
    }
  }, [currentQuote.id, currentQuote.deliveryDays, currentQuote.globalMarkupPercent, settings.defaultMarkupPercent, settings.defaultTaxPercent, settings.defaultShippingCost, settings.cityState]);

  // Sincronização e auto-correção: garante que totalPrice e markupPercent de cada item correspondam exatamente à matemática real
  // Executa apenas quando campos numéricos/financeiros mudam, NUNCA durante digitação de texto
  const itemsFinancialKey = useMemo(() => {
    return (currentQuote.items || [])
      .map(it => `${it.id}:${it.costPrice}:${it.unitPrice}:${it.quantity}:${it.totalPrice}:${it.markupPercent}:${it.taxPercent}:${it.shippingCost}`)
      .join('|');
  }, [currentQuote.items]);

  React.useEffect(() => {
    if (!currentQuote.items || currentQuote.items.length === 0) return;
    const hasMismatch = currentQuote.items.some(it => {
      const expectedTotal = Number(((it.unitPrice || 0) * (it.quantity || 1)).toFixed(2));
      const totalMismatch = it.totalPrice === undefined || Math.abs(it.totalPrice - expectedTotal) > 0.01;

      // Se tiver custo e preço unitário, verifica se a margem gravada está desatualizada
      if (it.costPrice > 0 && it.unitPrice > 0) {
        const sCost = it.shippingCost ?? currentQuote.globalShipping ?? globalShipping;
        const tRate = it.taxPercent ?? currentQuote.globalTaxPercent ?? globalTax;
        const trueMarkup = calculateMarkupFromUnitPrice(it.unitPrice, it.costPrice, sCost, tRate);
        const marginMismatch = it.markupPercent === undefined || Math.abs(it.markupPercent - trueMarkup) > 0.1;
        if (marginMismatch) return true;
      }
      return totalMismatch;
    });

    if (hasMismatch) {
      setCurrentQuote(prev => {
        const fixedItems = (prev.items || []).map(it => {
          const expectedTotal = Number(((it.unitPrice || 0) * (it.quantity || 1)).toFixed(2));
          let markup = it.markupPercent;
          if (it.costPrice > 0 && it.unitPrice > 0) {
            const sCost = it.shippingCost ?? prev.globalShipping ?? globalShipping;
            const tRate = it.taxPercent ?? prev.globalTaxPercent ?? globalTax;
            markup = calculateMarkupFromUnitPrice(it.unitPrice, it.costPrice, sCost, tRate);
          }
          return {
            ...it,
            markupPercent: markup !== undefined ? markup : globalMarkup,
            totalPrice: expectedTotal
          };
        });
        const totals = recalculateQuote(fixedItems);
        return {
          ...prev,
          items: fixedItems,
          ...totals
        };
      });
    }
  }, [itemsFinancialKey, globalShipping, globalTax, globalMarkup]);

  // Fechar dropdowns de busca ao clicar fora
  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (companySearchContainerRef.current && !companySearchContainerRef.current.contains(e.target as Node)) {
        setIsCompanySearchOpen(false);
      }
      if (buyerSearchContainerRef.current && !buyerSearchContainerRef.current.contains(e.target as Node)) {
        setIsBuyerSearchOpen(false);
      }
      if (locationSearchContainerRef.current && !locationSearchContainerRef.current.contains(e.target as Node)) {
        setIsLocationSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Auto-ajuste dinâmico da altura das caixas de texto de descrição
  const adjustItemTextareaHeight = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(32, el.scrollHeight)}px`;
  }, []);

  // Ajusta altura das caixas de texto apenas quando a estrutura de itens muda (adicionado, removido ou troca de proposta)
  const itemIdsKey = useMemo(() => (currentQuote.items || []).map(i => i.id).join(','), [currentQuote.items]);
  React.useEffect(() => {
    currentQuote.items.forEach(item => {
      const el = itemNameTextareaRefs.current[item.id];
      if (el) {
        adjustItemTextareaHeight(el);
      }
    });
  }, [itemIdsKey, adjustItemTextareaHeight]);

  // Garante que a validade da cotação sempre inclua o complemento oficial "ou enquanto durar o estoque."
  React.useEffect(() => {
    if (currentQuote.validityDays && !/enquanto\s+durar\s+o\s+estoque/i.test(currentQuote.validityDays)) {
      setCurrentQuote(prev => ({
        ...prev,
        validityDays: formatProposalValidityText(prev.validityDays)
      }));
    }
  }, [currentQuote.id]);

  // Estado para edição fluida dos campos numéricos com formatação pt-BR
  const [editingInputs, setEditingInputs] = useState<Record<string, string>>({});

  const persistClientDetails = () => {
    if (currentQuote.clientCompany && currentQuote.contactPerson) {
      const updated = registerOrUpdateClient(
        currentQuote.clientCompany,
        currentQuote.contactPerson,
        currentQuote.clientEmail,
        currentQuote.clientPhone,
        currentQuote.deliveryLocation,
        currentQuote.paymentTerms,
        currentQuote.deliveryDays,
        currentQuote.warrantyTerms
      );
      handleUpdateCompanies(updated);
    }
  };

  // Modal dedicado e interativo para ajuste de margem global
  const [isMarkupModalOpen, setIsMarkupModalOpen] = useState(false);
  const [modalMarkupInput, setModalMarkupInput] = useState('');

  // Modal dedicado e interativo para ajuste de impostos global
  const [isTaxModalOpen, setIsTaxModalOpen] = useState(false);
  const [modalTaxInput, setModalTaxInput] = useState('');


  // Estado da validação pré-envio / checklist antifalhas
  const [validationModal, setValidationModal] = useState<{
    isOpen: boolean;
    issues: { type: 'error' | 'warning'; message: string; actionText?: string }[];
    onConfirmAction: () => void;
  }>({
    isOpen: false,
    issues: [],
    onConfirmAction: () => {}
  });

  // Modal de Busca e Escolha de Foto Comercial na Web
  const [webImagePickerItem, setWebImagePickerItem] = useState<{
    type: 'quote_item' | 'catalog_review';
    itemId?: string;
    itemIndex?: number;
    productName: string;
    currentImageUrl?: string;
  } | null>(null);

  const handlePhotoSelectedForQuote = (selectedUrl: string) => {
    if (!webImagePickerItem) return;

    if (webImagePickerItem.type === 'quote_item') {
      const targetId = webImagePickerItem.itemId;
      const targetIdx = webImagePickerItem.itemIndex;

      setCurrentQuote(prev => {
        const updatedItems = prev.items.map((item, idx) => {
          if ((targetId && item.id === targetId) || (!targetId && idx === targetIdx)) {
            if (selectedUrl && selectedUrl.trim()) {
              saveProductImageToCache(
                { name: item.name, partNumber: item.partNumber },
                selectedUrl.trim(),
                false
              );
            }
            return {
              ...item,
              imageUrl: selectedUrl,
              showImage: !!selectedUrl
            };
          }
          return item;
        });

        return {
          ...prev,
          items: updatedItems,
          updatedAt: new Date().toISOString()
        };
      });
    } else if (webImagePickerItem.type === 'catalog_review') {
      setCatalogReviewProduct(prev => prev ? { ...prev, imageUrl: selectedUrl } : null);
    }
    setWebImagePickerItem(null);
  };

  const runPreFlightCheck = (): { type: 'error' | 'warning'; message: string }[] => {
    const issues: { type: 'error' | 'warning'; message: string }[] = [];

    if (!currentQuote.clientCompany?.trim()) {
      issues.push({ type: 'error', message: 'O nome da empresa cliente não foi preenchido.' });
    }
    if (!currentQuote.contactPerson?.trim()) {
      issues.push({ type: 'warning', message: 'O nome do comprador (A/C) está em branco.' });
    }
    if (!currentQuote.clientEmail?.trim()) {
      issues.push({ type: 'warning', message: 'O e-mail de contato do cliente está vazio.' });
    }
    if (!currentQuote.items || currentQuote.items.length === 0) {
      issues.push({ type: 'error', message: 'A proposta não possui nenhum produto cadastrado.' });
    } else {
      currentQuote.items.forEach((it, idx) => {
        const itemLabel = `Item ${it.itemNumber || idx + 1}`;
        if (!it.name || !it.name.trim()) {
          issues.push({ type: 'error', message: `${itemLabel}: descrição do produto está vazia.` });
        }
        if (it.unitPrice < 0) {
          issues.push({ type: 'error', message: `${itemLabel}: valor unitário não pode ser negativo.` });
        }
        // Permite envio com preço zerado (R$ 0,00) a pedido do Lucas para indicar produto indisponível/sem cotação
        if (it.unitPrice > 0 && it.costPrice <= 0) {
          issues.push({ type: 'warning', message: `${itemLabel}: preço de custo está zerado (R$ 0,00).` });
        }
        if (it.quantity <= 0) {
          issues.push({ type: 'error', message: `${itemLabel}: quantidade é menor ou igual a zero.` });
        }
      });
    }

    if (currentQuote.totalAmount > 0 && currentQuote.averageMargin < 10 && currentQuote.items.length > 0) {
      issues.push({ type: 'warning', message: `Margem de lucro média está muito baixa (${currentQuote.averageMargin.toFixed(1)}%). Recomenda-se conferir os custos.` });
    }

    if (!currentQuote.validityDays?.trim()) {
      issues.push({ type: 'warning', message: 'Prazo de validade da proposta não definido.' });
    }
    if (!currentQuote.deliveryDays?.trim()) {
      issues.push({ type: 'warning', message: 'Prazo de entrega da proposta não definido.' });
    }

    return issues;
  };

  const persistAndProceed = async (action: (customQuote?: Quote) => void, requiresValidation: boolean = false) => {
    persistClientDetails();

    let quoteToProceed = currentQuote;
    if (!quoteToProceed.clientLogoUrl && quoteToProceed.clientCompany) {
      const reg = matchedCompany || findMatchingClientCompany(quoteToProceed.clientCompany);
      if (reg) {
        const cands = resolveCompanyCandidates(reg);
        const resolvedLogo = reg.logoUrl || (cands && cands.length > 0 ? cands[0] : undefined);
        if (resolvedLogo) {
          quoteToProceed = { ...quoteToProceed, clientLogoUrl: resolvedLogo };
          setCurrentQuote(prev => ({ ...prev, clientLogoUrl: resolvedLogo }));
        }
      } else {
        const cands = resolveCompanyCandidates({ name: quoteToProceed.clientCompany });
        if (cands && cands.length > 0) {
          quoteToProceed = { ...quoteToProceed, clientLogoUrl: cands[0] };
          setCurrentQuote(prev => ({ ...prev, clientLogoUrl: cands[0] }));
        }
      }
    }

    // APRENDIZADO CONTÍNUO (Diretriz do Lucas): Memoriza os fornecedores de todos os itens da cotação
    if (quoteToProceed.items && quoteToProceed.items.length > 0) {
      learnSuppliersFromProducts(quoteToProceed.items);
    }
    if (requiresValidation) {
      const issues = runPreFlightCheck();
      if (issues.length > 0) {
        setValidationModal({
          isOpen: true,
          issues,
          onConfirmAction: () => persistAndProceed(action, false)
        });
        return;
      }
    }

    action(quoteToProceed);
  };

  const cleanCompName = (currentQuote.clientCompany || '').replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
  const matchedCompany = useMemo(() => {
    if (!cleanCompName) return undefined;
    return clientCompanies.find(c => {
      const rawC = (c.name || '').toLowerCase().trim();
      const cleanC = rawC.replace(/^(ao|à|a|para)\s+/i, '').trim();
      return (
        cleanC === cleanCompName ||
        cleanC.includes(cleanCompName) ||
        cleanCompName.includes(cleanC) ||
        rawC === cleanCompName
      );
    });
  }, [clientCompanies, cleanCompName]);

  const effectiveClientLogo = useMemo(() => {
    if (matchedCompany?.logoUrl && matchedCompany.logoUrl.trim()) {
      return matchedCompany.logoUrl.trim();
    }
    if (currentQuote.clientLogoUrl) return currentQuote.clientLogoUrl;
    if (matchedCompany) {
      const cands = resolveCompanyCandidates(matchedCompany);
      return cands && cands.length > 0 ? cands[0] : null;
    }
    if (currentQuote.clientCompany) {
      const cands = resolveCompanyCandidates({ name: currentQuote.clientCompany });
      return cands && cands.length > 0 ? cands[0] : null;
    }
    return null;
  }, [currentQuote.clientLogoUrl, currentQuote.clientCompany, matchedCompany]);


  const cleanContactName = (currentQuote.contactPerson || '')
    .replace(/^a\/c\s*:?\s*/i, '')
    .replace(/\s*\(a\/c\)$/i, '')
    .replace(/^(sr\.|sra\.|srta\.|dr\.|dra\.)\s+/i, '')
    .trim();

  const isBuyerLinkedToCompany = Boolean(
    matchedCompany &&
    cleanContactName &&
    matchedCompany.contacts.some(ct =>
      ct.name.toLowerCase().includes(cleanContactName.toLowerCase()) ||
      cleanContactName.toLowerCase().includes(ct.name.toLowerCase())
    )
  );

  const [linkNotification, setLinkNotification] = useState<string | null>(null);

  const handleLinkBuyerToCompany = () => {
    if (!currentQuote.clientCompany.trim() || !currentQuote.contactPerson.trim()) return;
    const updated = registerOrUpdateClient(
      currentQuote.clientCompany,
      currentQuote.contactPerson,
      currentQuote.clientEmail,
      currentQuote.clientPhone,
      currentQuote.deliveryLocation,
      currentQuote.paymentTerms,
      currentQuote.deliveryDays,
      currentQuote.warrantyTerms
    );
    handleUpdateCompanies(updated);
    setLinkNotification(`Comprador "${cleanContactName}" vinculado à "${matchedCompany?.name || currentQuote.clientCompany}" com sucesso!`);
    setTimeout(() => setLinkNotification(null), 4000);
  };

  // Lista unificada e deduplicada de todas as localidades de entrega cadastradas
  const allRegisteredLocations = useMemo(() => {
    const locMap = new Map<string, string>();

    // 1. Padrões de Brasília / DF
    ['Brasília', 'Brasília - DF'].forEach(l => locMap.set(l.toLowerCase(), l));

    // 2. Destinos da empresa selecionada
    if (matchedCompany?.locations) {
      matchedCompany.locations.forEach(loc => {
        const trimmed = (loc || '').trim();
        if (trimmed && !trimmed.startsWith('website:') && !trimmed.startsWith('logo:')) {
          locMap.set(trimmed.toLowerCase(), trimmed);
        }
      });
    }
    if (matchedCompany?.defaultDeliveryLocation) {
      const def = matchedCompany.defaultDeliveryLocation.trim();
      if (def) locMap.set(def.toLowerCase(), def);
    }

    // 3. Destinos de todas as outras empresas cadastradas no sistema
    clientCompanies.forEach(comp => {
      if (Array.isArray(comp.locations)) {
        comp.locations.forEach(loc => {
          const trimmed = (loc || '').trim();
          if (trimmed && !trimmed.startsWith('website:') && !trimmed.startsWith('logo:')) {
            locMap.set(trimmed.toLowerCase(), trimmed);
          }
        });
      }
      if (comp.defaultDeliveryLocation) {
        const def = comp.defaultDeliveryLocation.trim();
        if (def) locMap.set(def.toLowerCase(), def);
      }
    });

    return Array.from(locMap.values()).sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }, [matchedCompany, clientCompanies]);

  const handleSelectLocation = (loc: string) => {
    const clean = loc.trim();
    if (!clean) return;
    const isBsb = isBrasiliaDelivery(clean);
    const key = normalizeLocationKey(clean);
    const cityKey = extractCityBaseKey(clean);
    const companyCep = matchedCompany?.locationCeps?.[key] || (cityKey ? matchedCompany?.locationCeps?.[cityKey] : undefined);

    setCurrentQuote(prev => ({
      ...prev,
      deliveryLocation: clean,
      deliveryCep: companyCep ? formatCep(companyCep) : undefined,
      shippingTerms: `Frete incluso p/ ${clean}.`,
      showShippingInProposal: isBsb ? false : true
    }));
    setIsLocationSearchOpen(false);

    // Se temos uma empresa vinculada e essa localidade ainda não constava, vincula e persiste
    if (matchedCompany) {
      const currentLocs = Array.isArray(matchedCompany.locations) ? [...matchedCompany.locations] : [];
      if (!currentLocs.some(l => l.trim().toLowerCase() === clean.toLowerCase())) {
        currentLocs.push(clean);
        const updated = clientCompanies.map(c =>
          c.id === matchedCompany.id ? { ...c, locations: currentLocs } : c
        );
        handleUpdateCompanies(updated);
      }
    }
  };

  const handleRegisterAndSelectLocation = (newLoc: string) => {
    const clean = newLoc.trim();
    if (!clean) return;

    handleSelectLocation(clean);

    // Se não há matchedCompany mas há clientCompany digitado, registra formalmente
    if (!matchedCompany && currentQuote.clientCompany?.trim()) {
      const updated = registerOrUpdateClient(
        currentQuote.clientCompany,
        currentQuote.contactPerson,
        currentQuote.clientEmail,
        currentQuote.clientPhone,
        clean,
        currentQuote.paymentTerms,
        currentQuote.deliveryDays,
        currentQuote.warrantyTerms
      );
      handleUpdateCompanies(updated);
    }

    setLinkNotification(`Localidade "${clean}" cadastrada e salva com sucesso!`);
    setTimeout(() => setLinkNotification(null), 3500);
  };

  // HUD Operacional: Gestão de CEP da localidade para cálculo de frete (uso interno exclusivo)
  const [isEditingLocationCep, setIsEditingLocationCep] = useState(false);
  const [locationCepInput, setLocationCepInput] = useState('');
  const [isCepCopied, setIsCepCopied] = useState(false);
  const [isSearchingViaCep, setIsSearchingViaCep] = useState(false);

  const resolvedLocationCep = useMemo(() => {
    return resolveLocationCep(currentQuote.deliveryLocation, matchedCompany, currentQuote.deliveryCep);
  }, [currentQuote.deliveryLocation, matchedCompany, currentQuote.deliveryCep]);

  const handleCopyCep = (cepText: string) => {
    if (!cepText) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(cepText).catch(() => {});
    }
    setIsCepCopied(true);
    setTimeout(() => setIsCepCopied(false), 2000);
  };

  const handleSaveLocationCep = (loc: string, cepValue: string) => {
    const formatted = formatCep(cepValue);
    if (!formatted || formatted.replace(/\D/g, '').length < 8) {
      alert('Por favor, informe um CEP válido com 8 dígitos.');
      return;
    }
    const cleanLoc = (loc || currentQuote.deliveryLocation || matchedCompany?.defaultDeliveryLocation || 'Brasília').trim();
    const key = normalizeLocationKey(cleanLoc);
    const cityKey = extractCityBaseKey(cleanLoc);

    // 1. Salva na cotação ativa
    setCurrentQuote(prev => ({
      ...prev,
      deliveryLocation: prev.deliveryLocation || cleanLoc,
      deliveryCep: formatted
    }));

    // 2. Se há empresa vinculada, salva nos metadados exclusivos da empresa
    if (matchedCompany) {
      const updatedCeps = { ...(matchedCompany.locationCeps || {}) };
      updatedCeps[key] = formatted;
      if (cityKey && cityKey !== key) {
        updatedCeps[cityKey] = formatted;
      }

      const existingLocs = Array.isArray(matchedCompany.locations) ? matchedCompany.locations : [];
      const updatedLocs = existingLocs.some(l => normalizeLocationKey(l) === key)
        ? existingLocs
        : [...existingLocs, cleanLoc];

      const updatedCompanies = clientCompanies.map(c =>
        c.id === matchedCompany.id ? { ...c, locations: updatedLocs, locationCeps: updatedCeps } : c
      );
      handleUpdateCompanies(updatedCompanies);
      setLinkNotification(`CEP ${formatted} salvo para ${matchedCompany.name} (${cleanLoc})!`);
    } else if (currentQuote.clientCompany?.trim()) {
      const updated = registerOrUpdateClient(
        currentQuote.clientCompany,
        currentQuote.contactPerson,
        currentQuote.clientEmail,
        currentQuote.clientPhone,
        cleanLoc,
        currentQuote.paymentTerms,
        currentQuote.deliveryDays,
        currentQuote.warrantyTerms
      );
      const companyObj = updated.find(c => {
        const cClean = (c.name || '').replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
        const targetClean = (currentQuote.clientCompany || '').replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
        return cClean === targetClean || cClean.includes(targetClean) || targetClean.includes(cClean);
      });
      if (companyObj) {
        companyObj.locationCeps = { ...(companyObj.locationCeps || {}), [key]: formatted };
        if (cityKey && cityKey !== key) {
          companyObj.locationCeps[cityKey] = formatted;
        }
      }
      handleUpdateCompanies(updated);
      setLinkNotification(`CEP ${formatted} salvo para ${currentQuote.clientCompany} (${cleanLoc})!`);
    } else {
      setLinkNotification(`CEP ${formatted} salvo para esta proposta!`);
    }

    setIsEditingLocationCep(false);
    setLocationCepInput('');
    setTimeout(() => setLinkNotification(null), 3500);
  };

  const handleSearchViaCep = async (cityName: string) => {
    if (!cityName) return;
    setIsSearchingViaCep(true);
    try {
      const found = await fetchCepFromViaCep(cityName);
      if (found) {
        setLocationCepInput(found);
      } else {
        alert(`Não encontramos um CEP automático para "${cityName}". Você pode digitar o CEP manualmente.`);
      }
    } finally {
      setIsSearchingViaCep(false);
    }
  };

  // Helpers de formatação brasileira com separador de milhar (.) e 2 casas decimais (,): ex: 1.100,00
  const formatCurrencyPtBr = (value: number | undefined | null): string => {
    if (value === undefined || value === null || isNaN(value)) return '0,00';
    return Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const formatPercentPtBr = (value: number | undefined | null): string => {
    if (value === undefined || value === null || isNaN(value)) return '0,00';
    return Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const parsePtBrNumber = (str: string): number => {
    if (!str) return 0;
    const raw = str.toString().trim().replace(/R\$\s?/gi, '');
    let sanitized = raw;
    if (raw.includes(',')) {
      sanitized = raw.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) {
      sanitized = raw.replace(/\./g, '');
    }
    const parsed = parseFloat(sanitized);
    return isNaN(parsed) ? 0 : parsed;
  };

  // Helper to calculate unit price based on cost, shipping, markup and tax
  const calculateItemUnitPrice = (
    cost: number,
    shipping: number = globalShipping,
    markup: number = globalMarkup,
    tax: number = globalTax
  ): number => {
    return calculateCommercialUnitPrice(cost, shipping, markup, tax);
  };

  const recalculateQuote = (items: QuoteItem[]) => {
    return recalculateQuoteTotals(items, {
      globalShipping,
      globalMarkup,
      globalTax
    });
  };

  const handleApplyGlobalMarkup = (markup: number) => {
    setGlobalMarkup(markup);
    const updatedItems = currentQuote.items.map(item => {
      const tax = item.taxPercent ?? globalTax;
      const shipping = item.shippingCost ?? globalShipping;
      const unitPrice = calculateItemUnitPrice(item.costPrice, shipping, markup, tax);
      const totalPrice = Number((unitPrice * item.quantity).toFixed(2));
      return {
        ...item,
        markupPercent: markup,
        unitPrice,
        totalPrice
      };
    });

    const totals = recalculateQuote(updatedItems);
    setCurrentQuote(prev => ({
      ...prev,
      globalMarkupPercent: markup,
      items: updatedItems,
      ...totals
    }));

    if (onUpdateSettings) {
      onUpdateSettings({ ...settings, defaultMarkupPercent: markup });
    }
  };

  const handleApplyTargetMarkup = (markupPercent: number) => {
    handleApplyGlobalMarkup(markupPercent);
    setLinkNotification(`Preço Alvo aplicado com sucesso! Markup ajustado para ${markupPercent}%.`);
    setTimeout(() => setLinkNotification(null), 4000);
  };

  const handleInsertKitItems = (kitItems: QuoteItem[]) => {
    if (!kitItems || kitItems.length === 0) return;
    const currentCount = currentQuote.items.length;
    const newItems: QuoteItem[] = kitItems.map((it, idx) => {
      const shipping = it.shippingCost ?? globalShipping;
      const tax = it.taxPercent ?? globalTax;
      const markup = it.markupPercent ?? globalMarkup;
      const unitPrice = calculateItemUnitPrice(it.costPrice || 0, shipping, markup, tax);
      const totalPrice = Number((unitPrice * (it.quantity || 1)).toFixed(2));
      return {
        ...it,
        id: `item-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
        itemNumber: currentCount + idx + 1,
        shippingCost: shipping,
        taxPercent: tax,
        markupPercent: markup,
        unitPrice,
        totalPrice
      };
    });
    const updated = [...currentQuote.items, ...newItems];
    const totals = recalculateQuote(updated);
    setCurrentQuote(prev => ({
      ...prev,
      items: updated,
      ...totals
    }));
    setLinkNotification(`Kit inserido com sucesso! ${newItems.length} produto(s) adicionado(s) à proposta.`);
    setTimeout(() => setLinkNotification(null), 4000);
  };

  const handleToggleOptionalItem = (itemId: string) => {
    const updated = currentQuote.items.map(it => {
      if (it.id === itemId) {
        return { ...it, isOptional: !it.isOptional };
      }
      return it;
    });
    const totals = recalculateQuote(updated);
    setCurrentQuote(prev => ({
      ...prev,
      items: updated,
      ...totals
    }));
  };

  const handleAuditBeforeProceed = (action: () => void) => {
    const issues = auditQuote(currentQuote);
    const criticals = issues.filter(i => i.type === 'critical');
    if (criticals.length > 0) {
      setAuditProceedCallback(() => action);
      setIsAuditModalOpen(true);
    } else {
      action();
    }
  };

  const handleApplyGlobalTax = (tax: number) => {
    setGlobalTax(tax);
    const updatedItems = currentQuote.items.map(item => {
      const markup = item.markupPercent ?? globalMarkup;
      const shipping = item.shippingCost ?? globalShipping;
      const unitPrice = calculateItemUnitPrice(item.costPrice, shipping, markup, tax);
      const totalPrice = Number((unitPrice * item.quantity).toFixed(2));
      return {
        ...item,
        taxPercent: tax,
        unitPrice,
        totalPrice
      };
    });

    const totals = recalculateQuote(updatedItems);
    setCurrentQuote(prev => ({
      ...prev,
      globalTaxPercent: tax,
      items: updatedItems,
      ...totals
    }));

    if (onUpdateSettings) {
      onUpdateSettings({ ...settings, defaultTaxPercent: tax });
    }
  };

  const handleApplyGlobalShipping = (shipping: number) => {
    setGlobalShipping(shipping);
    const updatedItems = currentQuote.items.map(item => {
      const markup = item.markupPercent ?? globalMarkup;
      const tax = item.taxPercent ?? globalTax;
      const unitPrice = calculateItemUnitPrice(item.costPrice, shipping, markup, tax);
      const totalPrice = Number((unitPrice * item.quantity).toFixed(2));
      return {
        ...item,
        shippingCost: shipping,
        unitPrice,
        totalPrice
      };
    });

    const totals = recalculateQuote(updatedItems);
    setCurrentQuote(prev => ({
      ...prev,
      globalShipping: shipping,
      items: updatedItems,
      ...totals
    }));

    if (onUpdateSettings) {
      onUpdateSettings({ ...settings, defaultShippingCost: shipping });
    }
  };

  // Propagação Imediata de Imagem (Diretriz do Lucas):
  // Quando uma foto é colada ou anexada ao item, ela é promovida imediatamente para
  // o Catálogo Geral de Produtos (estado local + Supabase) para nunca sumir no futuro!
  const syncPastedImageToCatalogProduct = (item: QuoteItem, imageUrl: string) => {
    if (!item || !imageUrl || !imageUrl.trim()) return;
    const cleanImg = imageUrl.trim();

    saveProductImageToCache(
      { name: item.name, partNumber: item.partNumber, sku: item.productId || item.sku },
      cleanImg,
      false
    );

    if (onSaveToCatalog && (item.name || item.partNumber)) {
      const cleanPn = (item.partNumber || '').trim().toLowerCase();
      const cleanName = (item.name || '').trim().toLowerCase();
      const normItemName = normalizeSearchText(item.name || '');

      const existingProd = products.find(p => {
        if (item.productId && p.id === item.productId) return true;
        const pPn = (p.partNumber || '').trim().toLowerCase();
        const pSku = (p.sku || '').trim().toLowerCase();
        if (cleanPn && cleanPn.length >= 3 && pPn && pPn === cleanPn) return true;
        if (cleanPn && cleanPn.length >= 3 && pSku && pSku === cleanPn) return true;
        if (cleanName && p.name && p.name.trim().toLowerCase() === cleanName) return true;
        const normPName = normalizeSearchText(p.name || '');
        if (normItemName && normItemName.length >= 3 && normPName === normItemName) return true;
        if (normItemName.length >= 6 && normPName.length >= 6 && (normItemName.includes(normPName) || normPName.includes(normItemName))) return true;
        return false;
      });

      if (existingProd) {
        saveProductImageToCache(
          { name: existingProd.name, partNumber: existingProd.partNumber, sku: existingProd.sku },
          cleanImg,
          false
        );
        onSaveToCatalog({
          ...existingProd,
          imageUrl: cleanImg,
          lastUpdated: new Date().toISOString()
        });
      } else if (item.name && item.name.trim()) {
        onSaveToCatalog({
          id: item.productId || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sku: item.partNumber || item.productId || `SKU-${Date.now().toString().slice(-6)}`,
          name: item.name.trim(),
          description: item.description || '',
          partNumber: item.partNumber || '',
          ncm: item.ncm || '',
          category: 'Informática, Hardware & Periféricos',
          costPrice: item.costPrice || 0,
          unit: item.unit || 'Un.',
          supplier: item.supplier || '',
          stock: 0,
          imageUrl: cleanImg,
          sourceUrl: item.sourceUrl || '',
          lastUpdated: new Date().toISOString()
        });
      }
    }
  };

  const handleItemUpdate = (index: number, updates: Partial<QuoteItem>) => {
    setCurrentQuote(prev => {
      const updatedItems = [...prev.items];
      if (!updatedItems[index]) return prev;
      const item = { ...updatedItems[index], ...updates };

      const isFinancialChange =
        'costPrice' in updates ||
        'markupPercent' in updates ||
        'shippingCost' in updates ||
        'taxPercent' in updates ||
        'unitPrice' in updates ||
        'quantity' in updates ||
        'isOptional' in updates;

      if ('costPrice' in updates || 'markupPercent' in updates || 'shippingCost' in updates || 'taxPercent' in updates) {
        const cost = item.costPrice;
        let markup = item.markupPercent ?? globalMarkup;

        // Regra do Lucas: se o Custo mudou e a Margem NÃO foi editada explicitamente nesta ação,
        // recalcula automaticamente a margem % pela Tabela de Faixas de Lucro (Tiered Markup).
        // Exemplo: de R$ 22 (35%) para R$ 54 -> ajusta automaticamente para 30%!
        if ('costPrice' in updates && !('markupPercent' in updates)) {
          if (cost > 0) {
            markup = getScannerTieredMarkup(cost);
            item.markupPercent = markup;
          }
        }

        const shipping = item.shippingCost ?? globalShipping;
        const tax = item.taxPercent ?? globalTax;

        item.unitPrice = calculateItemUnitPrice(cost, shipping, markup, tax);
        item.totalPrice = Number((item.unitPrice * item.quantity).toFixed(2));
      } else if ('unitPrice' in updates) {
        const uPrice = Number(updates.unitPrice);
        item.unitPrice = uPrice;
        item.totalPrice = Number((uPrice * item.quantity).toFixed(2));
        const shipping = item.shippingCost ?? globalShipping;
        const tax = item.taxPercent ?? globalTax;
        item.markupPercent = calculateMarkupFromUnitPrice(uPrice, item.costPrice, shipping, tax);
      } else if ('quantity' in updates) {
        const qty = Number(updates.quantity) || 1;
        item.quantity = qty;
        item.totalPrice = Number((item.unitPrice * qty).toFixed(2));
      }

      if ('sourceUrl' in updates && updates.sourceUrl) {
        const detectedStore = extractStoreNameFromUrl(updates.sourceUrl);
        if (detectedStore) {
          item.supplier = sanitizeSupplierName(detectedStore);
        }
      }

      // Salva imagem no cache e sincroniza imediatamente com o Catálogo Geral
      if ('imageUrl' in updates && item.imageUrl && item.imageUrl.trim()) {
        syncPastedImageToCatalogProduct(item, item.imageUrl.trim());
      }

      updatedItems[index] = item;

      if (isFinancialChange) {
        const totals = recalculateQuote(updatedItems);
        return {
          ...prev,
          items: updatedItems,
          ...totals,
          updatedAt: new Date().toISOString()
        };
      }

      return {
        ...prev,
        items: updatedItems,
        updatedAt: new Date().toISOString()
      };
    });
  };

  const handleItemChange = (index: number, field: keyof QuoteItem, value: any) => {
    handleItemUpdate(index, { [field]: value });
  };

  // Preenchimento automático de produto do catálogo ao selecionar na busca preditiva da descrição
  const handleApplyProductToRow = (targetIdx: number, p: Product) => {
    const updatedItems = [...currentQuote.items];
    const currentItem = updatedItems[targetIdx];
    if (!currentItem) return;

    const newCost = Number(p.costPrice) || 0;
    const newShipping = currentItem.shippingCost ?? globalShipping ?? 0;
    const newMarkup = newCost > 0 ? getScannerTieredMarkup(newCost) : (currentItem.markupPercent ?? globalMarkup ?? 0);
    const newTax = currentItem.taxPercent ?? globalTax ?? 0;
    const newUnitPrice = calculateItemUnitPrice(newCost, newShipping, newMarkup, newTax);

    updatedItems[targetIdx] = {
      ...currentItem,
      productId: p.id,
      name: p.name,
      description: p.description || currentItem.description || buildCompleteProductDescription(p) || '',
      imageUrl: p.imageUrl || currentItem.imageUrl || '',
      showImage: Boolean(p.imageUrl || currentItem.imageUrl),
      partNumber: p.partNumber || currentItem.partNumber || '',
      ncm: p.ncm || currentItem.ncm || '',
      category: p.category || currentItem.category || '',
      unit: p.unit || currentItem.unit || 'Un.',
      costPrice: newCost,
      dollarPrice: p.dollarPrice ?? currentItem.dollarPrice,
      dollarSurchargePercent: p.dollarSurchargePercent ?? currentItem.dollarSurchargePercent,
      markupPercent: newMarkup,
      supplier: sanitizeSupplierName(p.supplier || currentItem.supplier),
      sourceUrl: p.sourceUrl || currentItem.sourceUrl || '',
      unitPrice: newUnitPrice,
      totalPrice: Number((newUnitPrice * (currentItem.quantity || 1)).toFixed(2))
    };

    const totals = recalculateQuote(updatedItems);
    setCurrentQuote(prev => ({
      ...prev,
      items: updatedItems,
      ...totals
    }));

    setActiveItemAutocompleteId(null);
    setSavedCatalogIds(prev => ({ ...prev, [currentItem.id]: true }));

    setTimeout(() => {
      const el = itemNameTextareaRefs.current[currentItem.id];
      if (el) adjustItemTextareaHeight(el);
    }, 50);
  };

  const handleAddItem = () => {
    const unitPrice = calculateItemUnitPrice(0, globalShipping, globalMarkup, globalTax);
    const newItem: QuoteItem = {
      id: `item-${Date.now()}`,
      itemNumber: currentQuote.items.length + 1,
      name: '',
      description: '',
      quantity: 1,
      unit: 'Un.',
      costPrice: 0,
      shippingCost: globalShipping,
      taxPercent: globalTax,
      markupPercent: globalMarkup,
      unitPrice,
      totalPrice: unitPrice,
      showImage: false
    };

    const updatedItems = [...currentQuote.items, newItem];
    const totals = recalculateQuote(updatedItems);

    setCurrentQuote(prev => ({
      ...prev,
      items: updatedItems,
      ...totals
    }));
  };

  // Upload e Colar Imagem para Itens da Cotação
  const handleTriggerUploadImage = (index: number) => {
    activeImageUploadIndexRef.current = index;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const targetIdx = activeImageUploadIndexRef.current;
    if (targetIdx === null || targetIdx === undefined) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const rawUrl = event.target?.result as string;
      if (rawUrl) {
        const compressed = await compressImageDataUrl(rawUrl);
        handleItemUpdate(targetIdx, { imageUrl: compressed, showImage: true });
        const currentItem = currentQuote.items[targetIdx];
        if (currentItem) {
          syncPastedImageToCatalogProduct(currentItem, compressed);
        }
      }
    };
    reader.readAsDataURL(file);
  };

  // Helper universal para extrair imagem de ClipboardEvent ou navigator.clipboard
  const extractImageFromClipboard = async (clipboardData: DataTransfer | null): Promise<string | null> => {
    // 1. Tenta extrair direto do DataTransfer síncrono (event.clipboardData)
    if (clipboardData) {
      // 1.1 Items (blobs / arquivos em memória gerados por print screen ou copiar imagem)
      const items = clipboardData.items;
      if (items && items.length > 0) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.startsWith('image/')) {
            const blob = item.getAsFile();
            if (blob) {
              const res = await new Promise<string | null>((resolve) => {
                const reader = new FileReader();
                reader.onload = (event) => resolve(event.target?.result as string || null);
                reader.onerror = () => resolve(null);
                reader.readAsDataURL(blob);
              });
              if (res) return await compressImageDataUrl(res);
            }
          }
        }
      }

      // 1.2 Files diretos
      const files = clipboardData.files;
      if (files && files.length > 0) {
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (file.type.startsWith('image/')) {
            const res = await new Promise<string | null>((resolve) => {
              const reader = new FileReader();
              reader.onload = (event) => resolve(event.target?.result as string || null);
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(file);
            });
            if (res) return await compressImageDataUrl(res);
          }
        }
      }
    }

    // 2. Fallback via navigator.clipboard.read (acesso direto à área de transferência do sistema operacional)
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.read) {
      try {
        const clipboardItems = await navigator.clipboard.read();
        for (const item of clipboardItems) {
          const imageType = item.types.find(t => t.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            const res = await new Promise<string | null>((resolve) => {
              const reader = new FileReader();
              reader.onload = (event) => resolve(event.target?.result as string || null);
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(blob);
            });
            if (res) return await compressImageDataUrl(res);
          }
        }
      } catch (err) {
        // Permissão de clipboard pode exigir clique direto do usuário
      }
    }

    return null;
  };

  // Leitura direta com acionamento por clique (garante permissão do navegador para ler o print)
  const readImageFromSystemClipboard = async (): Promise<string | null> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.read) {
        const clipboardItems = await navigator.clipboard.read();
        for (const item of clipboardItems) {
          const imageType = item.types.find(t => t.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            const rawUrl = await new Promise<string | null>((resolve) => {
              const reader = new FileReader();
              reader.onload = (event) => resolve(event.target?.result as string || null);
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(blob);
            });
            if (rawUrl) return await compressImageDataUrl(rawUrl);
          }
        }
      }
    } catch (err) {
      console.warn('Erro ao ler imagem da área de transferência:', err);
    }
    return null;
  };

  const handlePasteImageToItem = async (e: React.ClipboardEvent, index: number) => {
    const dataUrl = await extractImageFromClipboard(e.clipboardData);
    if (dataUrl) {
      e.preventDefault();
      e.stopPropagation();
      handleItemUpdate(index, { imageUrl: dataUrl, showImage: true });
      const currentItem = currentQuote.items[index];
      if (currentItem) {
        syncPastedImageToCatalogProduct(currentItem, dataUrl);
      }
    }
  };

  const handleDirectPasteToItem = async (e: React.MouseEvent, index: number) => {
    e.preventDefault();
    e.stopPropagation();
    const dataUrl = await readImageFromSystemClipboard();
    if (dataUrl) {
      handleItemUpdate(index, { imageUrl: dataUrl, showImage: true });
      const currentItem = currentQuote.items[index];
      if (currentItem) {
        syncPastedImageToCatalogProduct(currentItem, dataUrl);
      }
    } else {
      alert('Nenhuma imagem encontrada na área de transferência. Tire um print (PrintScreen ou Win+Shift+S) ou copie uma imagem antes de colar.');
    }
  };

  // Upload e Colar Imagem para o Modal de Catálogo
  const handleTriggerCatalogImageUpload = () => {
    if (catalogFileInputRef.current) {
      catalogFileInputRef.current.value = '';
      catalogFileInputRef.current.click();
    }
  };

  const handleCatalogImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const rawUrl = event.target?.result as string;
      if (rawUrl && catalogReviewProduct) {
        const compressed = await compressImageDataUrl(rawUrl);
        setCatalogReviewProduct(prev => prev ? { ...prev, imageUrl: compressed } : null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePasteImageToCatalog = async (e: React.ClipboardEvent) => {
    const dataUrl = await extractImageFromClipboard(e.clipboardData);
    if (dataUrl) {
      e.preventDefault();
      e.stopPropagation();
      setCatalogReviewProduct(prev => prev ? { ...prev, imageUrl: dataUrl } : null);
    }
  };

  const handleDirectPasteToCatalog = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const dataUrl = await readImageFromSystemClipboard();
    if (dataUrl) {
      setCatalogReviewProduct(prev => prev ? { ...prev, imageUrl: dataUrl } : null);
    } else {
      alert('Nenhuma imagem encontrada na área de transferência. Tire um print (PrintScreen ou Win+Shift+S) ou copie uma imagem antes de colar.');
    }
  };

  // Listener global de teclado (Ctrl+V) em qualquer lugar da tela (fase de captura)
  React.useEffect(() => {
    const handleGlobalPaste = async (e: ClipboardEvent) => {
      // Se o modal da Ficha do Produto (ProductEditModal) estiver aberto, deixa o próprio modal processar o Ctrl+V
      if (isCatalogModalOpen) return;

      const dataUrl = await extractImageFromClipboard(e.clipboardData);
      if (!dataUrl) return;

      // Se há imagem no print screen copiado:
      e.preventDefault();
      e.stopPropagation();

      // 2. Se houver item ativo clicado recentemente
      if (activeImageUploadIndexRef.current !== null && activeImageUploadIndexRef.current !== undefined) {
        const targetIdx = activeImageUploadIndexRef.current;
        handleItemUpdate(targetIdx, { imageUrl: dataUrl, showImage: true });
        return;
      }

      // 3. Procura o primeiro item sem foto na cotação, ou o item que está com foco
      const activeEl = document.activeElement;
      let targetItemIdx = -1;

      if (activeEl) {
        const tr = activeEl.closest('tr[data-item-index]');
        if (tr) {
          const idxAttr = tr.getAttribute('data-item-index');
          if (idxAttr !== null) targetItemIdx = parseInt(idxAttr, 10);
        }
      }

      if (targetItemIdx === -1) {
        // Encontra o primeiro item sem foto
        targetItemIdx = currentQuote.items.findIndex(it => !it.imageUrl);
      }

      if (targetItemIdx === -1 && currentQuote.items.length > 0) {
        // Se todos já tiverem foto, coloca no primeiro
        targetItemIdx = 0;
      }

      if (targetItemIdx >= 0 && targetItemIdx < currentQuote.items.length) {
        handleItemUpdate(targetItemIdx, { imageUrl: dataUrl, showImage: true });
        activeImageUploadIndexRef.current = targetItemIdx;
      }
    };

    // Usar true para fase de captura, interceptando o paste antes de qualquer outro handler
    window.addEventListener('paste', handleGlobalPaste, true);
    return () => {
      window.removeEventListener('paste', handleGlobalPaste, true);
    };
  }, [isCatalogModalOpen, currentQuote.items]);

  // Fechar menus de capitalização (da tabela e do modal de edição) ao clicar fora
  React.useEffect(() => {
    const handleClickOutsideCaseMenus = (e: MouseEvent) => {
      if (quoteCaseMenuRef.current && !quoteCaseMenuRef.current.contains(e.target as Node)) {
        setIsQuoteCaseMenuOpen(false);
      }
      if (catalogCaseMenuRef.current && !catalogCaseMenuRef.current.contains(e.target as Node)) {
        setIsCatalogCaseMenuOpen(false);
      }
    };
    if (isQuoteCaseMenuOpen || isCatalogCaseMenuOpen) {
      document.addEventListener('mousedown', handleClickOutsideCaseMenus);
    }
    return () => document.removeEventListener('mousedown', handleClickOutsideCaseMenus);
  }, [isQuoteCaseMenuOpen, isCatalogCaseMenuOpen]);

  // Fecha os dropdowns de busca dinâmica ao clicar fora
  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        productSearchContainerRef.current &&
        !productSearchContainerRef.current.contains(e.target as Node)
      ) {
        setIsProductSearchOpen(false);
      }
      if (
        companySearchContainerRef.current &&
        !companySearchContainerRef.current.contains(e.target as Node)
      ) {
        setIsCompanySearchOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCatalogModalOpen) {
          setIsCatalogModalOpen(false);
        } else if (validationModal.isOpen) {
          setValidationModal(prev => ({ ...prev, isOpen: false }));
        }
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCatalogModalOpen, validationModal.isOpen]);

  // Listener dedicado com prioridade máxima (capture: true) para fechar o Zoom no ESC sem fechar o modal/tela de baixo
  useEffect(() => {
    if (!zoomedImage) return;

    const handleZoomKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.stopImmediatePropagation();
        e.preventDefault();
        setZoomedImage(null);
      }
    };

    window.addEventListener('keydown', handleZoomKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleZoomKeyDown, true);
    };
  }, [zoomedImage]);

  const handleExportExcel = async () => {
    try {
      const { exportCostSheetToExcel } = await import('../utils/excelExport');
      await exportCostSheetToExcel(currentQuote);
    } catch (err) {
      reportError('Falha ao Exportar Planilha Excel', err, 'QuoteBuilder - Exportação de Planilha de Custos');
    }
  };

  const handleDistributorWhatsAppQuote = () => {
    if (!currentQuote.items || currentQuote.items.length === 0) {
      alert('Adicione ao menos um produto na cotação para solicitar cotação ao distribuidor.');
      return;
    }

    // Se houver itens marcados com checkbox, usa os marcados; senão, usa todos os itens
    const targetItemIds = selectedItemIds.length > 0 ? selectedItemIds : undefined;
    const message = buildWhatsAppDistributorQuoteMessage(currentQuote, targetItemIds);

    // Copia o texto instantaneamente para a área de transferência para agilidade máxima (Ctrl+V pronto)
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(message).catch(() => {});
    }

    setWhatsAppInitialMode('distributor_quote');
    setIsWhatsAppModalOpen(true);
  };

  const handleImportUniversalItems = (importedItems: Partial<QuoteItem>[]) => {
    const currentCount = currentQuote.items?.length || 0;
    const newItems: QuoteItem[] = importedItems.map((item, idx) => {
      const cost = item.costPrice || 0;
      const markup = item.markupPercent || globalMarkup || 25;
      const unitPrice = calculateItemUnitPrice(cost, globalShipping, markup, globalTax);
      const qty = item.quantity || 1;
      const totalPrice = Number((unitPrice * qty).toFixed(2));

      // Salvar no cache se tiver Part Number e custo informado
      if (item.partNumber && cost > 0) {
        savePriceToCache({
          partNumber: item.partNumber,
          name: item.name || '',
          supplier: sanitizeSupplierName(item.supplier),
          costPrice: cost
        });
      }

      return {
        id: `item-${Date.now()}-${idx}`,
        itemNumber: currentCount + idx + 1,
        name: item.name || `Item ${currentCount + idx + 1}`,
        description: item.description || item.name || '',
        partNumber: item.partNumber || '',
        ncm: formatNcm(item.ncm) || '',
        quantity: qty,
        unit: item.unit || 'Un.',
        costPrice: cost,
        shippingCost: globalShipping,
        taxPercent: globalTax,
        markupPercent: markup,
        unitPrice,
        totalPrice,
        imageUrl: item.imageUrl || '',
        showImage: Boolean(item.imageUrl),
        supplier: sanitizeSupplierName(item.supplier),
        sourceUrl: item.sourceUrl || ''
      };
    });

    const updatedItems = [...(currentQuote.items || []), ...newItems];
    const totals = recalculateQuote(updatedItems);
    setCurrentQuote(prev => ({
      ...prev,
      items: updatedItems,
      ...totals
    }));
  };

  const handleApplyPricingProfile = (profileId: string) => {
    setSelectedPricingProfile(profileId);
    if (!currentQuote.items || currentQuote.items.length === 0) return;

    const updatedItems = currentQuote.items.map(item => {
      const suggested = suggestMarkupForItem(profileId, item.costPrice || 0, item.name, item.description);
      const unitPrice = calculateItemUnitPrice(item.costPrice, item.shippingCost ?? globalShipping, suggested, item.taxPercent ?? globalTax);
      const totalPrice = Number((unitPrice * item.quantity).toFixed(2));
      return {
        ...item,
        markupPercent: suggested,
        unitPrice,
        totalPrice
      };
    });

    const totals = recalculateQuote(updatedItems);
    setCurrentQuote(prev => ({
      ...prev,
      items: updatedItems,
      ...totals
    }));
  };

  const handleApplyOptimizedBasket = (updatedItems: QuoteItem[]) => {
    const recalculated = updatedItems.map(item => {
      const uPrice = calculateItemUnitPrice(
        item.costPrice,
        item.shippingCost ?? globalShipping,
        item.markupPercent || globalMarkup,
        item.taxPercent ?? globalTax
      );
      return {
        ...item,
        unitPrice: uPrice,
        totalPrice: Number((uPrice * item.quantity).toFixed(2))
      };
    });
    const totals = recalculateQuote(recalculated);
    setCurrentQuote(prev => ({
      ...prev,
      items: recalculated,
      ...totals
    }));
    setIsSupplierMatrixOpen(false);
  };

  const handleApplyBatchScanResults = (updates: Map<string, Partial<QuoteItem>>) => {
    setCurrentQuote(prev => {
      const nextItems = prev.items.map(item => {
        const up = updates.get(item.id);
        if (!up) return item;

        const cost = up.costPrice !== undefined ? up.costPrice : item.costPrice;
        const tieredMarkup = getScannerTieredMarkup(cost);
        const markup = (up.markupPercent !== undefined && up.markupPercent > 0)
          ? up.markupPercent
          : (cost > 0 ? tieredMarkup : (item.markupPercent ?? globalMarkup));
        const shipping = item.shippingCost ?? globalShipping;
        const tax = item.taxPercent ?? globalTax;

        const unitPrice = calculateItemUnitPrice(cost, shipping, markup, tax);
        const totalPrice = Number((unitPrice * item.quantity).toFixed(2));

        const preservedImg = (item.imageUrl && item.imageUrl.trim())
          ? item.imageUrl
          : (up.imageUrl || '');

        return {
          ...item,
          ...up,
          imageUrl: preservedImg,
          showImage: Boolean(preservedImg),
          costPrice: cost,
          markupPercent: markup,
          unitPrice,
          totalPrice
        };
      });

      const totals = recalculateQuote(nextItems);
      return {
        ...prev,
        items: nextItems,
        ...totals,
        updatedAt: new Date().toISOString()
      };
    });
  };

  const handleAddFromCatalog = (productIdToAdd?: string) => {
    const pId = productIdToAdd || selectedProductId;
    if (!pId) return;

    if (pId === '__NEW_CUSTOM_ITEM__') {
      handleAddItem();
      setSelectedProductId('');
      return;
    }

    const prod = products.find(p => p.id === pId);
    if (!prod) return;

    // Se o produto já estiver na cotação (mesmo ID, mesmo Part Number ou mesmo Nome), incrementa a quantidade
    const normProdName = normalizeSearchText(prod.name);
    const normProdPn = (prod.partNumber || '').trim().toLowerCase();

    const existingIdx = (currentQuote.items || []).findIndex(it => {
      if (prod.id && it.productId === prod.id) return true;
      if (normProdPn && normProdPn.length >= 3 && (it.partNumber || '').trim().toLowerCase() === normProdPn) return true;
      if (normProdName && normProdName.length >= 3 && normalizeSearchText(it.name) === normProdName) return true;
      return false;
    });

    let updatedItems: QuoteItem[];
    if (existingIdx >= 0) {
      updatedItems = (currentQuote.items || []).map((it, idx) => {
        if (idx !== existingIdx) return it;
        const newQty = (it.quantity || 1) + 1;
        const newTotal = Number((it.unitPrice * newQty).toFixed(2));
        return { ...it, quantity: newQty, totalPrice: newTotal };
      });
    } else {
      const unitPrice = calculateItemUnitPrice(prod.costPrice, globalShipping, globalMarkup, globalTax);
      const newItem: QuoteItem = {
        id: `item-${Date.now()}`,
        productId: prod.id,
        itemNumber: (currentQuote.items || []).length + 1,
        name: prod.name,
        description: prod.description || buildCompleteProductDescription(prod) || '',
        imageUrl: prod.imageUrl || '',
        showImage: Boolean(prod.imageUrl),
        partNumber: prod.partNumber || '',
        ncm: prod.ncm || '',
        quantity: 1,
        unit: prod.unit || 'Un.',
        costPrice: prod.costPrice,
        dollarPrice: prod.dollarPrice,
        dollarSurchargePercent: prod.dollarSurchargePercent,
        shippingCost: globalShipping,
        taxPercent: globalTax,
        markupPercent: globalMarkup,
        unitPrice,
        totalPrice: unitPrice,
        supplier: sanitizeSupplierName(prod.supplier),
        sourceUrl: prod.sourceUrl
      };
      updatedItems = [...(currentQuote.items || []), newItem];
    }

    const totals = recalculateQuote(updatedItems);
    setCurrentQuote(prev => ({
      ...prev,
      items: updatedItems,
      ...totals
    }));
    setSelectedProductId('');
  };

  // Abre a janela do produto para verificação geral antes de salvar no catálogo
  const handleOpenCatalogReviewModal = (item: QuoteItem) => {
    // Buscar o item mais atualizado da cotação corrente para garantir que todas as edições feitas na tela sejam carregadas
    const freshItem = currentQuote.items.find(it => it.id === item.id) || item;

    // Se a descrição ou dados estiverem no catálogo, buscar produto correspondente
    const matchedCatalogProd = products.find(p => 
      (freshItem.productId && p.id === freshItem.productId) || 
      (freshItem.partNumber && p.partNumber && p.partNumber.trim().toLowerCase() === freshItem.partNumber.trim().toLowerCase()) || 
      (p.name && freshItem.name && p.name.trim().toLowerCase() === freshItem.name.trim().toLowerCase())
    );

    const generatedSku = (freshItem.partNumber || matchedCatalogProd?.sku || '').trim();
    const initialCategory = freshItem.category
      ? normalizeToOfficialCategory(freshItem.category)
      : matchedCatalogProd?.category 
      ? normalizeToOfficialCategory(matchedCatalogProd.category)
      : getCategoryFromNcm(freshItem.ncm, 'Diversos & Sazonais');

    const freshUrl = (freshItem.sourceUrl || '').trim();
    const catalogUrl = (matchedCatalogProd?.sourceUrl || '').trim();
    const isFreshGenericSearch = freshUrl.includes('google.com/search');
    // Fornecedor e Link Direto de Compra ou Referência permanecem em branco se vierem do scanner ou não existirem
    const resolvedSourceUrl = (freshUrl && !isFreshGenericSearch) ? freshUrl : (catalogUrl && !catalogUrl.includes('google.com/search') ? catalogUrl : '');
    const resolvedSupplier = (freshItem.supplier && freshItem.supplier.trim())
      ? sanitizeSupplierName(freshItem.supplier)
      : (matchedCatalogProd?.supplier ? sanitizeSupplierName(matchedCatalogProd.supplier) : '');

    const fallbackSpecs = buildCompleteProductDescription({
      description: (freshItem.description && freshItem.description.trim()) || (matchedCatalogProd?.description && matchedCatalogProd.description.trim()) || '',
      partNumber: freshItem.partNumber || matchedCatalogProd?.partNumber,
      ncm: freshItem.ncm || matchedCatalogProd?.ncm,
      supplier: resolvedSupplier,
      category: initialCategory
    });

    const finalDescription = (freshItem.description && freshItem.description.trim()) || 
      (matchedCatalogProd?.description && matchedCatalogProd.description.trim()) || 
      fallbackSpecs;

    const resolvedImageUrl = (freshItem.imageUrl && freshItem.imageUrl.trim()) || 
      (matchedCatalogProd?.imageUrl && matchedCatalogProd.imageUrl.trim()) || 
      findProductImageInCache(freshItem.name, freshItem.partNumber) || 
      '';

    setTargetQuoteItemId(freshItem.id);
    setCatalogReviewProduct({
      id: freshItem.productId || matchedCatalogProd?.id || `prod-${Date.now()}`,
      sku: generatedSku,
      partNumber: freshItem.partNumber || matchedCatalogProd?.partNumber || '',
      ncm: freshItem.ncm || matchedCatalogProd?.ncm || '',
      name: freshItem.name,
      description: finalDescription,
      category: initialCategory,
      costPrice: freshItem.costPrice || 0,
      dollarPrice: freshItem.dollarPrice || matchedCatalogProd?.dollarPrice,
      dollarSurchargePercent: freshItem.dollarSurchargePercent || matchedCatalogProd?.dollarSurchargePercent,
      unit: freshItem.unit || 'Un.',
      supplier: resolvedSupplier,
      stock: matchedCatalogProd?.stock ?? 10,
      lastUpdated: new Date().toISOString(),
      sourceUrl: resolvedSourceUrl,
      imageUrl: resolvedImageUrl
    });
    setCatalogReviewCostInput(formatCurrencyPtBr(freshItem.costPrice || 0));
    setCatalogReviewShippingInput(freshItem.shippingCost !== undefined && freshItem.shippingCost > 0 ? formatCurrencyPtBr(freshItem.shippingCost) : '0,00');
    setCatalogSelectedRanges([]);
    setIsCatalogModalOpen(true);
  };

  // Efetiva o salvamento unificado: salva no catálogo de produtos E na proposta corrente
  const handleSaveProductFromReviewModal = (finalProd: Product, shippingCost?: number) => {
    if (!finalProd || !finalProd.name) return;

    let cleanSourceUrl = (finalProd.sourceUrl || '').trim();
    if (
      cleanSourceUrl &&
      !cleanSourceUrl.startsWith('http://') &&
      !cleanSourceUrl.startsWith('https://') &&
      /^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(cleanSourceUrl)
    ) {
      cleanSourceUrl = `https://${cleanSourceUrl}`;
    }

    const resolvedSupplier =
      sanitizeSupplierName(finalProd.supplier) ||
      (cleanSourceUrl ? extractStoreNameFromUrl(cleanSourceUrl) : '') ||
      '';

    const enrichedProd: Product = {
      ...finalProd,
      supplier: resolvedSupplier || finalProd.supplier || 'Fornecedor Web / Mercado',
      sourceUrl: cleanSourceUrl
    };

    // Registra unidade e categoria para ficarem permanentemente disponíveis
    if (enrichedProd.unit) {
      saveRegisteredUnit(enrichedProd.unit);
      setRegisteredUnits(getRegisteredUnits());
    }
    if (enrichedProd.category) {
      saveRegisteredCategory(enrichedProd.category);
      setRegisteredCategories(getRegisteredCategories());
    }

    // APRENDIZADO CONTÍNUO (Diretriz do Lucas): Aprende o fornecedor vinculado à URL da loja
    if (enrichedProd.sourceUrl && resolvedSupplier) {
      learnSupplier(enrichedProd.sourceUrl, resolvedSupplier);
    }

    // Memoriza a imagem permanentemente no cache de fotos de produtos
    if (enrichedProd.imageUrl && enrichedProd.imageUrl.trim()) {
      saveProductImageToCache(
        { name: enrichedProd.name, partNumber: enrichedProd.partNumber, sku: enrichedProd.sku },
        enrichedProd.imageUrl.trim(),
        false
      );
    }

    // 1. Salvar ou atualizar na base de produtos (catálogo geral e Supabase)
    if (onSaveToCatalog) {
      onSaveToCatalog(enrichedProd);
    }

    // 2. Salvar na proposta corrente (atualiza item com foto, valores, frete, descrição, link, fornecedor, etc.)
    if (targetQuoteItemId) {
      const itemIdx = currentQuote.items.findIndex(it => it.id === targetQuoteItemId);
      if (itemIdx >= 0) {
        const updatedItems = [...currentQuote.items];
        const currentItem = updatedItems[itemIdx];
        const newCost = Number(enrichedProd.costPrice) || currentItem.costPrice;
        const newShipping = shippingCost !== undefined && !isNaN(shippingCost) ? shippingCost : (currentItem.shippingCost ?? globalShipping);
        const newMarkup = currentItem.markupPercent ?? globalMarkup;
        const newTax = currentItem.taxPercent ?? globalTax;
        const newUnitPrice = calculateItemUnitPrice(newCost, newShipping, newMarkup, newTax);

        updatedItems[itemIdx] = {
          ...currentItem,
          productId: enrichedProd.id,
          category: enrichedProd.category,
          name: enrichedProd.name,
          description: enrichedProd.description,
          imageUrl: enrichedProd.imageUrl,
          showImage: Boolean(enrichedProd.imageUrl),
          partNumber: enrichedProd.partNumber,
          ncm: enrichedProd.ncm,
          costPrice: newCost,
          dollarPrice: enrichedProd.dollarPrice,
          dollarSurchargePercent: enrichedProd.dollarSurchargePercent,
          shippingCost: newShipping,
          unit: enrichedProd.unit,
          supplier: resolvedSupplier,
          sourceUrl: cleanSourceUrl,
          unitPrice: newUnitPrice,
          totalPrice: Number((newUnitPrice * currentItem.quantity).toFixed(2))
        };

        const totals = recalculateQuote(updatedItems);
        setCurrentQuote(prev => ({
          ...prev,
          items: updatedItems,
          ...totals,
          updatedAt: new Date().toISOString()
        }));
      }

      setSavedCatalogIds(prev => ({ ...prev, [targetQuoteItemId]: true }));
      setTimeout(() => {
        setSavedCatalogIds(prev => ({ ...prev, [targetQuoteItemId]: false }));
      }, 3000);
    }

    setIsCatalogModalOpen(false);
    setCatalogReviewProduct(null);
    setTargetQuoteItemId(null);
  };

  const handleConfirmSaveCatalog = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (catalogReviewProduct) {
      handleSaveProductFromReviewModal(catalogReviewProduct as Product);
    }
  };

  // Mantido por compatibilidade: executa o mesmo salvamento unificado
  const handleSaveToCurrentQuote = (e?: React.FormEvent) => {
    handleConfirmSaveCatalog(e);
  };

  const handleRemoveItem = (index: number) => {
    const removedItem = currentQuote.items[index];
    if (removedItem) {
      setSelectedItemIds(prev => prev.filter(id => id !== removedItem.id));
    }
    const updatedItems = currentQuote.items.filter((_, i) => i !== index).map((item, idx) => ({
      ...item,
      itemNumber: idx + 1
    }));
    const totals = recalculateQuote(updatedItems);

    setCurrentQuote(prev => ({
      ...prev,
      items: updatedItems,
      ...totals
    }));
  };

  // Duplicação instantânea de item
  const handleDuplicateItem = (index: number) => {
    const original = currentQuote.items[index];
    if (!original) return;
    const duplicated: QuoteItem = {
      ...sanitizeQuoteItemForDuplication(original, currentQuote.items.length),
      id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name: `${original.name}`,
    };
    const updatedItems = [...currentQuote.items];
    updatedItems.splice(index + 1, 0, duplicated);
    const renumbered = updatedItems.map((item, idx) => ({
      ...item,
      itemNumber: idx + 1
    }));
    const totals = recalculateQuote(renumbered);
    setCurrentQuote(prev => ({
      ...prev,
      items: renumbered,
      ...totals
    }));
  };

  // Reordenação de item para cima
  const handleMoveItemUp = (index: number) => {
    if (index <= 0) return;
    const itemsCopy = [...currentQuote.items];
    const temp = itemsCopy[index - 1];
    itemsCopy[index - 1] = itemsCopy[index];
    itemsCopy[index] = temp;
    const renumbered = itemsCopy.map((item, idx) => ({
      ...item,
      itemNumber: idx + 1
    }));
    const totals = recalculateQuote(renumbered);
    setCurrentQuote(prev => ({
      ...prev,
      items: renumbered,
      ...totals
    }));
  };

  // Reordenação de item para baixo
  const handleMoveItemDown = (index: number) => {
    if (index >= currentQuote.items.length - 1) return;
    const itemsCopy = [...currentQuote.items];
    const temp = itemsCopy[index + 1];
    itemsCopy[index + 1] = itemsCopy[index];
    itemsCopy[index] = temp;
    const renumbered = itemsCopy.map((item, idx) => ({
      ...item,
      itemNumber: idx + 1
    }));
    const totals = recalculateQuote(renumbered);
    setCurrentQuote(prev => ({
      ...prev,
      items: renumbered,
      ...totals
    }));
  };

  // Alterna seleção individual de item
  const handleToggleSelectItem = (id: string) => {
    setSelectedItemIds(prev =>
      prev.includes(id) ? prev.filter(itemKey => itemKey !== id) : [...prev, id]
    );
  };

  // Alterna selecionar todos os itens ou limpar seleção
  const handleToggleSelectAll = () => {
    if (selectedItemIds.length === currentQuote.items.length) {
      setSelectedItemIds([]);
    } else {
      setSelectedItemIds(currentQuote.items.map(it => it.id));
    }
  };

  // Aplica a porcentagem de lucro/margem digitada exclusivamente aos itens selecionados
  const handleApplyMarkupToSelectedItems = (val: string) => {
    const parsed = parsePtBrNumber(val);
    if (isNaN(parsed) || parsed < 0) return;

    // Se nenhum item foi explicitamente marcado com checkbox, avisa o usuário ou não altera
    if (selectedItemIds.length === 0) {
      alert('Selecione ao menos um item da proposta marcando a caixinha ao lado do item para alterar a margem em lote.');
      return;
    }

    const updatedItems = currentQuote.items.map(item => {
      if (selectedItemIds.includes(item.id)) {
        const shipping = item.shippingCost ?? globalShipping;
        const tax = item.taxPercent ?? globalTax;
        const unitPrice = calculateItemUnitPrice(item.costPrice, shipping, parsed, tax);
        const totalPrice = Number((unitPrice * item.quantity).toFixed(2));
        return {
          ...item,
          markupPercent: parsed,
          unitPrice,
          totalPrice
        };
      }
      return item;
    });

    const totals = recalculateQuote(updatedItems);
    setCurrentQuote(prev => ({
      ...prev,
      items: updatedItems,
      ...totals
    }));
  };

  // Preenchimento em lote: adicionar marca ou prefixo nos itens selecionados/todos
  const handleApplyPrefixOrBrandToAll = (brand: string) => {
    if (!brand.trim()) return;
    const cleanBrand = brand.trim();
    const updated = currentQuote.items.map(it => {
      const alreadyHasBrand = it.name.toLowerCase().includes(cleanBrand.toLowerCase());
      return {
        ...it,
        name: alreadyHasBrand ? it.name : `${cleanBrand} ${it.name}`.trim(),
        supplier: sanitizeSupplierName(it.supplier)
      };
    });
    setCurrentQuote(prev => ({
      ...prev,
      items: updated
    }));
  };

  // Preenchimento em lote: aplicar formatação de texto estilo Word nos itens selecionados (ou todos se nenhum selecionado)
  const handleApplyCaseToQuoteItems = (style: WordCaseStyle) => {
    setActiveQuoteCaseStyle(style);
    setIsQuoteCaseMenuOpen(false);
    setActiveItemAutocompleteId(null);
    const hasSelection = selectedItemIds.length > 0;
    setCurrentQuote(prev => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: prev.items.map(it => {
        // Se há seleção, aplica só nos selecionados; caso contrário, aplica em todos
        if (hasSelection && !selectedItemIds.includes(it.id)) return it;
        const newName = applyTextCase(it.name, style);
        if (it.imageUrl && it.imageUrl.trim()) {
          saveProductImageToCache({ name: newName, partNumber: it.partNumber }, it.imageUrl.trim(), false);
        }
        return { 
          ...it, 
          name: newName,
          description: it.description ? applyTextCase(it.description, style) : it.description
        };
      })
    }));
  };

  // Alterna Maiúsculas/Minúsculas no item da tabela de cotação:
  // - Se o usuário selecionou 1 ou mais palavras no textarea, aplica APENAS na seleção!
  // - Se o cursor estiver posicionado em uma palavra, aplica nessa 1 palavra!
  // - Se não houver seleção nem palavra sob o cursor, aplica no nome completo do item.
  const handleCycleItemTextCase = (idx: number, itemId: string) => {
    const item = currentQuote.items[idx];
    if (!item) return;

    setActiveItemAutocompleteId(null);
    const textarea = itemNameTextareaRefs.current[itemId];
    const fullText = item.name || '';

    const { start, end } = getWordOrSelectionRange(
      fullText,
      textarea?.selectionStart ?? null,
      textarea?.selectionEnd ?? null
    );

    const targetPart = fullText.substring(start, end);
    if (!targetPart.trim()) return;

    // REGRA DO LUCAS: O 1º clique deixa sempre minúsculo. Cliques contínuos avançam o ciclo.
    const prevCycleStyle = lastCycleStyleRef.current[itemId];
    const nextStyle = getNextTextCase(targetPart, prevCycleStyle);
    lastCycleStyleRef.current[itemId] = nextStyle;

    const transformedPart = applyTextCase(targetPart, nextStyle);
    const newFullText = fullText.substring(0, start) + transformedPart + fullText.substring(end);

    handleItemChange(idx, 'name', newFullText);

    // Restaura a seleção do trecho e devolve o foco no textarea sem abrir o autocomplete
    setTimeout(() => {
      setActiveItemAutocompleteId(null);
      if (textarea) {
        textarea.focus();
        textarea.setSelectionRange(start, start + transformedPart.length);
      }
    }, 0);
  };

  // Alterna ou aplica Maiúsculas/Minúsculas no produto do modal Editar (Catálogo / Revisão):
  // - Suporta multi-seleção com Ctrl (estilo Word)
  // - Permite mudar de 1 palavra (sob cursor ou selecionada)
  // - Permite mudar várias palavras juntas (selecionadas ao mesmo tempo)
  // - Permite mudar o texto completo se nada estiver selecionado
  const handleApplyCatalogNameCase = (targetStyle?: WordCaseStyle) => {
    if (!catalogReviewProduct?.name) return;
    const input = catalogProductNameInputRef.current;
    const fullText = catalogReviewProduct.name;

    // 1. Se existem palavras selecionadas com Ctrl (estilo Word)
    if (catalogSelectedRanges.length > 0) {
      const firstRange = catalogSelectedRanges[0];
      const firstPart = fullText.substring(firstRange.start, firstRange.end);
      const styleToApply = targetStyle || getNextTextCase(firstPart);

      const { newText, newRanges } = applyCaseToRanges(fullText, catalogSelectedRanges, styleToApply);

      setCatalogReviewProduct(prev => prev ? {
        ...prev,
        name: newText
      } : null);

      setCatalogSelectedRanges(newRanges);
      setIsCatalogCaseMenuOpen(false);

      setTimeout(() => {
        if (input) {
          input.focus();
        }
      }, 0);
      return;
    }

    // 2. Se não há multi-seleção de Ctrl, segue a seleção única nativa ou palavra sob o cursor
    const { start, end } = getWordOrSelectionRange(
      fullText,
      input?.selectionStart ?? null,
      input?.selectionEnd ?? null
    );

    const targetPart = fullText.substring(start, end);
    if (!targetPart.trim()) return;

    const styleToApply = targetStyle || getNextTextCase(targetPart);
    const transformedPart = applyTextCase(targetPart, styleToApply);
    const newFullText = fullText.substring(0, start) + transformedPart + fullText.substring(end);

    setCatalogReviewProduct(prev => prev ? {
      ...prev,
      name: newFullText
    } : null);

    setIsCatalogCaseMenuOpen(false);

    // Mantém a seleção e o foco no trecho modificado para permitir cliques sucessivos
    setTimeout(() => {
      if (input) {
        input.focus();
        input.setSelectionRange(start, start + transformedPart.length);
      }
    }, 0);
  };

  // Gerenciador de cliques com Ctrl no input para selecionar múltiplas palavras separadas (estilo Word)
  const handleCatalogInputMouseUp = (e: React.MouseEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;
    const fullText = input.value;

    if (e.ctrlKey) {
      if (end > start) {
        const newRange = { start, end };
        setCatalogSelectedRanges(prev => {
          const isExact = prev.some(r => r.start === start && r.end === end);
          if (isExact) {
            return prev.filter(r => !(r.start === start && r.end === end));
          }
          return mergeSelectedRanges([...prev, newRange]);
        });
      } else {
        const { start: wordStart, end: wordEnd } = getWordOrSelectionRange(fullText, start, end);
        if (wordEnd > wordStart) {
          setCatalogSelectedRanges(prev => {
            const exists = prev.some(r => Math.max(r.start, wordStart) < Math.min(r.end, wordEnd));
            if (exists) {
              return prev.filter(r => !(Math.max(r.start, wordStart) < Math.min(r.end, wordEnd)));
            }
            return mergeSelectedRanges([...prev, { start: wordStart, end: wordEnd }]);
          });
        }
      }
    } else {
      if (end > start) {
        if (catalogSelectedRanges.length > 0) {
          setCatalogSelectedRanges([]);
        }
      } else {
        if (catalogSelectedRanges.length > 0) {
          setCatalogSelectedRanges([]);
        }
      }
    }
  };

  const handleCatalogInputDoubleClick = (e: React.MouseEvent<HTMLInputElement>) => {
    if (e.ctrlKey) {
      e.preventDefault();
      const input = e.currentTarget;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      const fullText = input.value;
      const { start: wordStart, end: wordEnd } = getWordOrSelectionRange(fullText, start, end);
      if (wordEnd > wordStart) {
        setCatalogSelectedRanges(prev => {
          const exists = prev.some(r => Math.max(r.start, wordStart) < Math.min(r.end, wordEnd));
          if (exists) {
            return prev.filter(r => !(Math.max(r.start, wordStart) < Math.min(r.end, wordEnd)));
          }
          return mergeSelectedRanges([...prev, { start: wordStart, end: wordEnd }]);
        });
      }
    }
  };

  const renderBackdropHighlights = (text: string, ranges: Array<{ start: number; end: number }>) => {
    if (!ranges || ranges.length === 0) return null;

    const sorted = [...ranges].sort((a, b) => a.start - b.start);
    const elements: React.ReactNode[] = [];
    let lastIndex = 0;

    sorted.forEach((r, idx) => {
      if (r.start > lastIndex) {
        elements.push(
          <span key={`unsel-${idx}`} className="text-transparent">
            {text.substring(lastIndex, r.start)}
          </span>
        );
      }
      elements.push(
        <span
          key={`sel-${idx}`}
          className="bg-sky-200/90 text-transparent rounded-xs shadow-2xs border-b-2 border-sky-500 font-semibold"
        >
          {text.substring(r.start, r.end)}
        </span>
      );
      lastIndex = r.end;
    });

    if (lastIndex < text.length) {
      elements.push(
        <span key="unsel-last" className="text-transparent">
          {text.substring(lastIndex)}
        </span>
      );
    }

    return elements;
  };

  const quoteTaxes = currentQuote.totalTaxes ??
    currentQuote.items
      .filter(item => !item.isOptional)
      .reduce((acc, item) => {
        const taxRate = (item.taxPercent ?? globalTax ?? 0) / 100;
        return acc + (item.totalPrice * taxRate);
      }, 0);

  const quoteShipping = currentQuote.totalShipping ??
    currentQuote.items
      .filter(item => !item.isOptional)
      .reduce((acc, item) => acc + ((item.shippingCost ?? globalShipping ?? 0) * item.quantity), 0);

  return (
    <div className="space-y-6 pb-24">

      {/* Header Bar with Action Buttons */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="p-3 bg-gradient-to-br from-amber-500 to-amber-700 text-white rounded-2xl shadow-sm shrink-0">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                {isEditingHistoricalQuote ? 'Editando Proposta Comercial' : 'Nova Proposta Comercial'}
              </h1>
            <span className={`px-2.5 py-0.5 border text-xs font-bold rounded-lg font-mono ${
              isEditingHistoricalQuote 
                ? 'bg-amber-100 text-amber-900 border-amber-400' 
                : 'bg-amber-50 text-amber-900 border-amber-300'
            }`}>
              {currentQuote.code}
            </span>
            {currentQuote.clientOrderNumber && (
              <span className="px-2.5 py-0.5 bg-amber-50 text-amber-900 border border-amber-300 text-xs font-bold rounded-lg font-mono flex items-center gap-1 shadow-2xs">
                <Tag className="w-3 h-3 text-amber-600" />
                <span>OC: {currentQuote.clientOrderNumber}</span>
              </span>
            )}
            {isEditingHistoricalQuote && (
              <span className="px-2 py-0.5 bg-amber-100 text-amber-900 text-[10px] font-bold uppercase rounded-md">
                Salva no Histórico
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isEditingHistoricalQuote 
              ? 'Edição ativa da proposta comercial.'
              : 'Elaboração e precificação de proposta comercial.'}
          </p>

          {/* Pipeline de Estágios Direto no QuoteBuilder */}
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 bg-slate-100/90 p-1.5 rounded-xl border border-slate-200/80 overflow-x-auto max-w-full">
              {[
                { id: 'draft', label: 'Rascunho', shortLabel: 'Rascunho', icon: Clock, activeBg: 'bg-amber-500', activeText: 'text-white' },
                { id: 'sent', label: 'Enviada', shortLabel: 'Enviada', icon: Send, activeBg: 'bg-sky-600', activeText: 'text-white' },
                { id: 'negotiating', label: 'Em Negociação', shortLabel: 'Negociação', icon: MessageSquare, activeBg: 'bg-purple-600', activeText: 'text-white' },
                { id: 'approved', label: 'Aprovada / Ganha', shortLabel: 'Aprovada', icon: CheckCircle2, activeBg: 'bg-emerald-600', activeText: 'text-white' },
                { id: 'lost', label: 'Perdida', shortLabel: 'Perdida', icon: X, activeBg: 'bg-rose-600', activeText: 'text-white' }
              ].map((st, sIdx, sArr) => {
                const currentStatus = currentQuote.status || 'draft';
                const isCurrent = currentStatus === st.id;
                const Icon = st.icon;
                return (
                  <React.Fragment key={st.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (st.id === 'approved') {
                          if (!currentQuote.items || currentQuote.items.length === 0) {
                            alert('Adicione ao menos um produto na proposta antes de marcar como Aprovada.');
                            return;
                          }
                          setIsApprovalModalOpen(true);
                        } else if (st.id === 'lost') {
                          setIsLossModalOpen(true);
                        } else if (onUpdateStatus) {
                          onUpdateStatus(st.id as Quote['status']);
                        } else {
                          setCurrentQuote(prev => ({ ...prev, status: st.id as Quote['status'], updatedAt: new Date().toISOString() }));
                        }
                      }}
                      className={`py-1 px-2.5 sm:px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        isCurrent
                          ? `${st.activeBg} ${st.activeText} shadow-xs`
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                      }`}
                      title={`Mover proposta para: ${st.label}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{st.shortLabel}</span>
                    </button>
                    {sIdx < sArr.length - 1 && (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0 mx-0.5" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Botão de Gestão de Itens Aprovados quando a proposta está Ganha */}
            {(currentQuote.status === 'approved' || Boolean(currentQuote.approvedAt)) && (
              <button
                type="button"
                onClick={() => setIsApprovalModalOpen(true)}
                className="text-xs text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 font-bold px-2.5 py-1.5 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-2xs whitespace-nowrap"
                title="Ver e ajustar itens aprovados desta proposta comercial"
              >
                <PackageCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Itens Aprovados</span>
              </button>
            )}
          </div>
        </div>
      </div>

        {isEditingHistoricalQuote && onNewQuote && (
          <button
            type="button"
            onClick={onNewQuote}
            className="self-start xl:self-auto h-9 px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95"
            title="Sair desta edição e abrir um orçamento em branco"
          >
            <PlusCircle className="w-3.5 h-3.5 text-sky-600" />
            <span>Sair e Iniciar Nova Cotação</span>
          </button>
        )}
      </div>

      {/* Financial Summary Dashboard (5 Cards) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">

        <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] tracking-wider">Custo Produtos</span>
            <DollarSign className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-base font-bold text-slate-900 font-mono">
            R$ {currentQuote.totalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className="text-[10px] text-slate-400">Preço de compra fornecedor</span>
        </div>

        <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] tracking-wider">Frete Total</span>
            <Truck className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-base font-bold text-slate-900 font-mono">
            R$ {quoteShipping.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className="text-[10px] text-amber-600 font-medium">Logística e entrega</span>
        </div>

        <div 
          onClick={() => {
            setModalTaxInput(globalTax.toString().replace('.', ','));
            setIsTaxModalOpen(true);
          }}
          className="bg-white hover:bg-indigo-50/40 border border-slate-200 hover:border-indigo-300 p-4 rounded-2xl shadow-xs cursor-pointer transition group select-none active:scale-[0.99]"
          title="Clique para editar a alíquota de impostos desta proposta"
        >
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] tracking-wider group-hover:text-indigo-700 transition">Impostos ({globalTax}%)</span>
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-indigo-500 opacity-0 group-hover:opacity-100 transition font-bold">Editar ✎</span>
              <Receipt className="w-4 h-4 text-indigo-500" />
            </div>
          </div>
          <p className="text-base font-bold text-slate-900 font-mono">
            R$ {quoteTaxes.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-[10px] text-indigo-600 font-medium pt-0.5">
            Simples / ICMS embutido
          </p>
        </div>

        <div 
          onClick={() => {
            setModalMarkupInput(globalMarkup.toString().replace('.', ','));
            setIsMarkupModalOpen(true);
          }}
          className={`border p-4 rounded-2xl shadow-xs transition cursor-pointer group select-none active:scale-[0.99] ${
            currentQuote.averageMargin < 12 && currentQuote.items.length > 0
              ? 'bg-amber-50/60 hover:bg-amber-50 border-amber-300 ring-1 ring-amber-300/50'
              : 'bg-gradient-to-br from-white via-sky-50/25 to-sky-100/40 border-sky-200/90 hover:border-sky-300'
          }`}
          title="Clique para editar a Margem / Markup (%) de todos os itens"
        >
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] tracking-wider group-hover:text-sky-700 transition">Lucro Real ({globalMarkup}%)</span>
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-sky-600 opacity-0 group-hover:opacity-100 transition font-bold">Editar ✎</span>
              {currentQuote.averageMargin >= 22 && currentQuote.items.length > 0 ? (
                <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-md">
                  <Sparkles className="w-3 h-3 text-emerald-600" />
                  Margem Alta
                </span>
              ) : currentQuote.averageMargin >= 14 && currentQuote.items.length > 0 ? (
                <span className="flex items-center gap-1 text-[10px] font-bold text-sky-700 bg-sky-100 px-1.5 py-0.5 rounded-md">
                  <Check className="w-3 h-3 text-sky-600" />
                  Margem Saudável
                </span>
              ) : currentQuote.averageMargin < 14 && currentQuote.items.length > 0 ? (
                <span className="flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded-md">
                  <AlertTriangle className="w-3 h-3 text-amber-600" />
                  Margem Baixa
                </span>
              ) : (
                <Sparkles className="w-4 h-4 text-sky-600" />
              )}
            </div>
          </div>
          <p className={`text-base font-bold font-mono ${
            currentQuote.averageMargin < 14 && currentQuote.items.length > 0 ? 'text-amber-800' : 'text-sky-900'
          }`}>
            R$ {currentQuote.totalProfit.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-[10px] text-slate-600 font-semibold pt-0.5" title={`% Margem Líquida (sobre venda): ${currentQuote.averageMargin.toFixed(1)}% | % Markup (sobre custo): ${globalMarkup}%`}>
            % Margem Líq: <strong className={currentQuote.averageMargin < 14 && currentQuote.items.length > 0 ? 'text-amber-700 font-bold' : 'text-sky-700 font-bold'}>{currentQuote.averageMargin.toFixed(1)}% (venda)</strong>
          </p>
        </div>

        <div className="bg-gradient-to-br from-emerald-50/90 via-teal-50/40 to-white border-2 border-emerald-300 p-3.5 rounded-2xl shadow-sm col-span-2 sm:col-span-1 relative group hover:border-emerald-400 transition flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-emerald-800 mb-1">
              <span className="text-[10px] tracking-wider">Total Proposta</span>
              <DollarSign className="w-4 h-4 text-emerald-600/70 shrink-0" />
            </div>
            <p className="text-xl font-black text-emerald-950 font-mono tracking-tight">
              R$ {currentQuote.totalAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <div className="flex items-center justify-between text-[10px] text-emerald-700 font-medium pt-0.5">
              <span>Valor final enviado</span>
              {currentQuote.optionalTotalAmount && currentQuote.optionalTotalAmount > 0 ? (
                <span className="font-bold text-purple-700 bg-purple-100/80 px-1.5 py-0.2 rounded border border-purple-200" title="Itens adicionais opcionais/upgrades">
                  +{formatBRL(currentQuote.optionalTotalAmount)} opc.
                </span>
              ) : null}
            </div>
          </div>

          {/* Botões de Ação Rápida Comercial: Simulador & Preço Alvo */}
          <div className="mt-2.5 pt-2 border-t border-emerald-200/70 flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsSimulatorOpen(prev => !prev);
              }}
              className={`flex-1 h-7 px-1.5 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 whitespace-nowrap shadow-xs cursor-pointer active:scale-95 ${
                isSimulatorOpen
                  ? 'bg-amber-600 text-white shadow-sm ring-1 ring-amber-500'
                  : 'bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 hover:border-amber-400'
              }`}
              title="Abrir Simulador de Cenários e Margem Blindada Anti-Prejuízo"
            >
              <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${isSimulatorOpen ? 'text-white' : 'text-amber-600'}`} />
              <span>Simulador</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsTargetPriceModalOpen(true);
              }}
              className="flex-1 h-7 px-1.5 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 whitespace-nowrap bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 hover:border-emerald-400 shadow-xs cursor-pointer active:scale-95"
              title="Ajustar proposta para um Preço Alvo redondo (Reverse Markup)"
            >
              <Target className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Preço Alvo</span>
            </button>
          </div>
        </div>

      </div>

      {/* 🛡️ Simulador de Cenários e Margem Mínima Blindada */}
      {isSimulatorOpen && (
        <ProfitShieldSimulator
          totalCost={currentQuote.totalCost || 0}
          currentTotalAmount={currentQuote.totalAmount}
          currentProfit={currentQuote.totalProfit}
          currentMarginPercent={currentQuote.averageMargin}
          globalTaxPercent={globalTax}
          globalShippingCost={globalShipping}
          onApplyDiscount={(discount) => {
            const discountFactor = (100 - discount) / 100;
            const updatedItems = currentQuote.items.map(it => {
              const newUnitPrice = Number((it.unitPrice * discountFactor).toFixed(2));
              const newTotal = Number((newUnitPrice * it.quantity).toFixed(2));
              const newMarkup = it.costPrice > 0 
                ? calculateMarkupFromUnitPrice(newUnitPrice, it.costPrice, it.shippingCost ?? globalShipping, it.taxPercent ?? globalTax) 
                : it.markupPercent;
              return {
                ...it,
                unitPrice: newUnitPrice,
                totalPrice: newTotal,
                markupPercent: Math.max(0, Number(newMarkup.toFixed(1)))
              };
            });
            const totals = recalculateQuote(updatedItems);
            setCurrentQuote(prev => ({ ...prev, ...totals, items: updatedItems }));
            saveCurrentDraftQuote({ ...currentQuote, ...totals, items: updatedItems });
            if (currentQuote.code) saveQuoteItemsBackup(currentQuote.code, updatedItems);
          }}
          onClose={() => setIsSimulatorOpen(false)}
        />
      )}



      {/* Client Destination Info */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Building className="w-4 h-4 text-sky-600" />
            <span>Dados do Solicitante & Identificação</span>
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          <div className="md:col-span-4">
            <div className="h-6 flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Building className="w-3.5 h-3.5 text-sky-600" />
                <span>Empresa / Órgão</span>
              </label>
              {matchedCompany && (
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                  ✓ Cadastrada
                </span>
              )}
            </div>
            <div ref={companySearchContainerRef} className="relative">
              <div className="relative">
                <input
                  type="text"
                  value={currentQuote.clientCompany}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newCode = generateQuoteCode(val, new Date(), propsQuotes);
                    const matchedC = clientCompanies.find(c => {
                      const cClean = c.name.toLowerCase().trim();
                      const vClean = val.replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
                      return cClean === vClean || cClean.includes(vClean) || vClean.includes(cClean);
                    });
                    const cands = matchedC ? resolveCompanyCandidates(matchedC) : (val.trim().length >= 3 ? resolveCompanyCandidates({ name: val }) : []);
                    const bestLogo = matchedC?.logoUrl || (cands && cands.length > 0 ? cands[0] : undefined);

                    setCurrentQuote(prev => {
                      const isSavedForAnother = !isEditingHistoricalQuote && (propsQuotes || []).some(q => 
                        q.id === prev.id && 
                        q.clientCompany && 
                        q.clientCompany.trim().toLowerCase() !== val.trim().toLowerCase()
                      );
                      return { 
                        ...prev, 
                        id: isSavedForAnother ? `quote-${Date.now()}-${Math.random().toString(36).substring(2, 7)}` : prev.id,
                        clientCompany: val,
                        clientLogoUrl: bestLogo || prev.clientLogoUrl,
                        code: val.trim().length >= 2 ? newCode : prev.code
                      };
                    });
                    setIsCompanySearchOpen(true);

                  }}
                  onClick={() => setIsCompanySearchOpen(true)}
                  onFocus={() => setIsCompanySearchOpen(true)}
                  className="w-full h-10 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 hover:border-sky-400 focus:border-sky-500 rounded-xl pl-9 pr-14 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 font-medium transition"
                />
                <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none w-5 h-5 flex items-center justify-center">
                  {effectiveClientLogo ? (
                    <img 
                      src={effectiveClientLogo} 
                      alt="" 
                      className="w-4 h-4 object-contain" 
                      onError={(e) => {
                        const img = e.currentTarget as HTMLImageElement;
                        if (!img.dataset.fallback && effectiveClientLogo.includes('t0.gstatic.com')) {
                          img.dataset.fallback = '1';
                          const match = effectiveClientLogo.match(/url=https?:\/\/([^&]+)/);
                          if (match && match[1]) {
                            img.src = `https://www.google.com/s2/favicons?domain=${match[1]}&sz=128`;
                            return;
                          }
                        }
                        img.style.display = 'none';
                      }} 
                    />
                  ) : (
                    <Building className="w-4 h-4 text-slate-400" />
                  )}
                </div>

                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {currentQuote.clientCompany && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCurrentQuote(prev => ({ ...prev, clientCompany: '' }));
                        setIsCompanySearchOpen(true);
                      }}
                      className="p-1 hover:bg-slate-200/70 rounded-md text-slate-400 hover:text-slate-600 transition cursor-pointer"
                      title="Limpar nome da empresa"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsCompanySearchOpen(prev => !prev);
                    }}
                    className="p-1 hover:bg-slate-200/70 rounded-md text-slate-400 hover:text-slate-600 transition cursor-pointer"
                    title="Mostrar lista de empresas cadastradas"
                  >
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isCompanySearchOpen ? 'rotate-180 text-sky-600' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Dropdown de resultados filtrados em tempo real ao digitar a empresa */}
              {isCompanySearchOpen && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden max-h-72 flex flex-col animate-scaleIn">
                  <div className="p-2 overflow-y-auto divide-y divide-slate-100">
                    {(() => {
                      const query = (currentQuote.clientCompany || '')
                        .replace(/^(ao|à|a|para)\s+/i, '')
                        .trim()
                        .toLowerCase();

                      const filtered = (clientCompanies || [])
                        .filter(c => {
                          if (!query) return true;
                          const nameMatch = (c.name || '').toLowerCase().includes(query);
                          const locMatch = (c.locations || []).some(l => l.toLowerCase().includes(query));
                          const contactMatch = (c.contacts || []).some(ct => ct.name.toLowerCase().includes(query) || (ct.email || '').toLowerCase().includes(query));
                          return nameMatch || locMatch || contactMatch;
                        })
                        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));

                      if ((clientCompanies || []).length === 0) {
                        return (
                          <div className="p-3.5 text-center text-xs text-slate-500">
                            <p className="font-semibold text-slate-700">Nenhuma empresa cadastrada</p>
                            <p className="text-[10px] text-slate-400 mt-1">
                              Cadastre clientes na aba "Clientes" para selecioná-los rapidamente aqui ou continue digitando o nome.
                            </p>
                          </div>
                        );
                      }

                      if (filtered.length === 0) {
                        return (
                          <div className="p-3.5 text-center text-xs text-slate-500">
                            <p className="font-semibold text-slate-700">Nenhuma empresa salva como "{currentQuote.clientCompany}"</p>
                            <p className="text-[10px] text-slate-400 mt-1">
                              Você pode continuar digitando normalmente para usar essa empresa nesta proposta.
                            </p>
                          </div>
                        );
                      }

                      return (
                        <div className="pt-0.5 space-y-1">
                          <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                            <span>{query ? `Empresas Encontradas (${filtered.length})` : `Empresas Cadastradas (${filtered.length})`}</span>
                            {query && (
                              <button
                                type="button"
                                onClick={() => setCurrentQuote(prev => ({ ...prev, clientCompany: '' }))}
                                className="text-[10px] text-sky-600 hover:text-sky-800 font-semibold cursor-pointer underline"
                              >
                                Ver todas ({clientCompanies.length})
                              </button>
                            )}
                          </div>
                          {filtered.map(c => {
                            const cands = resolveCompanyCandidates(c);
                            const bestLogo = c.logoUrl || (cands && cands.length > 0 ? cands[0] : undefined);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  const formatted = formatCompanyPrefix(c.name, c.prefix);
                                  const newCode = generateQuoteCode(c.name, new Date(), propsQuotes);
                                  setCurrentQuote(prev => {
                                    const isSavedForAnother = !isEditingHistoricalQuote && (propsQuotes || []).some(q => 
                                      q.id === prev.id && 
                                      q.clientCompany && 
                                      q.clientCompany.trim().toLowerCase() !== formatted.trim().toLowerCase()
                                    );
                                    const defLoc = c.defaultDeliveryLocation || prev.deliveryLocation;
                                    const isBsb = isBrasiliaDelivery(defLoc);
                                    const locKey = normalizeLocationKey(defLoc);
                                    const cityKey = extractCityBaseKey(defLoc);
                                    const compCep = c.locationCeps?.[locKey] || (cityKey ? c.locationCeps?.[cityKey] : undefined);

                                    return {
                                      ...prev,
                                      id: isSavedForAnother ? `quote-${Date.now()}-${Math.random().toString(36).substring(2, 7)}` : prev.id,
                                      clientCompany: formatted,
                                      clientLogoUrl: bestLogo,
                                      contactPerson: '',
                                      clientEmail: '',
                                      clientPhone: '',
                                      deliveryLocation: defLoc,
                                      deliveryCep: compCep ? formatCep(compCep) : undefined,
                                      paymentTerms: c.defaultPaymentTerms || prev.paymentTerms,
                                      deliveryDays: c.defaultDeliveryDays || prev.deliveryDays,
                                      warrantyTerms: c.defaultWarrantyTerms || prev.warrantyTerms,
                                      shippingTerms: defLoc ? `Frete incluso p/ ${defLoc}.` : prev.shippingTerms,
                                      showShippingInProposal: isBsb ? false : true,
                                      code: newCode
                                    };
                                  });
                                  setIsCompanySearchOpen(false);
                                }}
                                className="w-full text-left p-2.5 hover:bg-sky-50/80 rounded-xl transition flex items-center justify-between gap-3 border border-transparent hover:border-sky-200 cursor-pointer group"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-7 h-7 rounded-lg bg-sky-100 group-hover:bg-sky-200 text-sky-700 flex items-center justify-center shrink-0 overflow-hidden">
                                    {bestLogo ? (
                                      <img 
                                        src={bestLogo} 
                                        alt="" 
                                        className="w-full h-full object-contain p-0.5" 
                                        onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }} 
                                      />
                                    ) : (
                                      <Building className="w-3.5 h-3.5" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-slate-900 group-hover:text-sky-900 truncate">
                                      {c.name}
                                    </div>
                                    <div className="text-[10px] text-slate-500 flex items-center gap-2 truncate">
                                      {c.defaultDeliveryLocation && <span>📍  {c.defaultDeliveryLocation}</span>}
                                      {c.contacts?.length > 0 && (
                                        <span>👥  {c.contacts.length} comprador(es)</span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <span className="text-[10px] font-bold text-sky-600 bg-white border border-sky-200 group-hover:bg-sky-600 group-hover:text-white px-2 py-0.5 rounded-md shrink-0 transition">
                                  Selecionar
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="md:col-span-4">
            <div className="h-6 flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-sky-600" />
                <span>Nome do Comprador (A/C)</span>
              </label>
              {matchedCompany && matchedCompany.contacts.length > 0 && (
                <span className="text-[10px] text-sky-700 bg-sky-50 px-2 py-0.5 rounded font-semibold border border-sky-200">
                  {matchedCompany.contacts.length} comprador(es) disponível(is)
                </span>
              )}
            </div>

            <div ref={buyerSearchContainerRef} className="relative">
              <div className="relative">
                <input
                  type="text"
                  value={currentQuote.contactPerson}
                  onChange={(e) => {
                    setCurrentQuote(prev => ({ ...prev, contactPerson: e.target.value }));
                    setIsBuyerSearchOpen(true);
                  }}
                  onFocus={() => {
                    if (matchedCompany && matchedCompany.contacts.length > 0) {
                      setIsBuyerSearchOpen(true);
                    }
                  }}
                  className="w-full h-10 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 hover:border-sky-400 focus:border-sky-500 rounded-xl pl-9 pr-8 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 font-medium transition"
                />
                <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                  <UserCheck className="w-4 h-4 text-slate-400" />
                </div>

                {currentQuote.contactPerson && (
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentQuote(prev => ({ ...prev, contactPerson: '' }));
                      setIsBuyerSearchOpen(false);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 hover:bg-slate-200/70 rounded-md text-slate-400 hover:text-slate-600 transition"
                    title="Limpar comprador"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Dropdown de compradores vinculados exclusivamente à empresa escolhida */}
              {isBuyerSearchOpen && matchedCompany && matchedCompany.contacts.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden max-h-60 flex flex-col animate-scaleIn">
                  <div className="p-2 overflow-y-auto divide-y divide-slate-100">
                    {(() => {
                      const query = (currentQuote.contactPerson || '')
                        .replace(/^a\/c\s*:?\s*/i, '')
                        .replace(/\s*\(a\/c\)$/i, '')
                        .replace(/^(sr\.|sra\.|srta\.|dr\.|dra\.)\s+/i, '')
                        .trim()
                        .toLowerCase();

                      const filteredContacts = matchedCompany.contacts
                        .filter(contact => {
                          if (!query) return true;
                          const nameMatch = contact.name.toLowerCase().includes(query);
                          const emailMatch = (contact.email || '').toLowerCase().includes(query);
                          const phoneMatch = (contact.phone || '').toLowerCase().includes(query);
                          return nameMatch || emailMatch || phoneMatch;
                        })
                        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));

                      if (filteredContacts.length === 0) {
                        return (
                          <div className="p-3 text-center text-xs text-slate-500">
                            <p className="font-semibold text-slate-700">Nenhum comprador cadastrado com "{currentQuote.contactPerson}"</p>
                            <p className="text-[10px] text-slate-400 mt-1">
                              Você pode continuar digitando normalmente para usar este novo comprador.
                            </p>
                          </div>
                        );
                      }

                      return (
                        <div className="pt-0.5 space-y-1">
                          <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                            <span>Compradores da {matchedCompany.name.split('—')[0].split('-')[0].trim()} ({filteredContacts.length})</span>
                            <span className="text-[10px] font-normal text-slate-400">Clique para selecionar</span>
                          </div>
                          {filteredContacts.map(contact => {
                            const isSelected = currentQuote.contactPerson.toLowerCase().includes(contact.name.toLowerCase());
                            return (
                              <button
                                key={contact.id}
                                type="button"
                                onClick={() => {
                                  const formattedContact = formatContactPerson(contact.name);
                                  setCurrentQuote(prev => ({
                                    ...prev,
                                    contactPerson: formattedContact,
                                    clientEmail: (contact.email || prev.clientEmail || '').toLowerCase().trim(),
                                    clientPhone: contact.phone || prev.clientPhone
                                  }));
                                  setIsBuyerSearchOpen(false);
                                }}
                                className={`w-full text-left p-2.5 rounded-xl transition flex items-center justify-between gap-3 border cursor-pointer ${
                                  isSelected
                                    ? 'bg-sky-50 border-sky-300'
                                    : 'hover:bg-sky-50/80 border-transparent hover:border-sky-200'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                    isSelected ? 'bg-sky-600 text-white' : 'bg-sky-100 text-sky-700'
                                  }`}>
                                    <UserCheck className="w-3.5 h-3.5" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-slate-900 truncate">
                                      {contact.title || 'Sr(a).'} {contact.name}
                                    </div>
                                    <div className="text-[10px] text-slate-500 flex items-center gap-2 truncate">
                                      {contact.email && <span>✉️ {contact.email}</span>}
                                      {contact.phone && <span>📍  {contact.phone}</span>}
                                    </div>
                                  </div>
                                </div>

                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 transition ${
                                  isSelected
                                    ? 'bg-sky-600 text-white'
                                    : 'text-sky-600 bg-white border border-sky-200'
                                }`}>
                                  {isSelected ? 'Selecionado' : 'Preencher'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* E-mail (ao lado do Nome do Comprador) */}
          <div className="md:col-span-4">
            <div className="h-6 flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-sky-600" />
                <span>E-mail</span>
              </label>
            </div>
            <input
              type="email"
              value={currentQuote.clientEmail}
              onChange={(e) => setCurrentQuote(prev => ({ ...prev, clientEmail: e.target.value.toLowerCase() }))}
              className="w-full h-10 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 hover:border-sky-400 focus:border-sky-500 rounded-xl px-3.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 font-medium lowercase transition"
            />
          </div>
        </div>

        {/* Linha 2: 5 campos alinhados no Desktop - Telefone, Data, Localidade, CEP Frete (ao lado da cidade), Código */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[0.85fr_0.95fr_1.3fr_1.1fr_0.85fr] gap-3.5 pt-1">
          <div className="sm:col-span-1">
            <div className="h-6 flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 truncate" title="Telefone do Contato (Opcional)">
                <Phone className="w-3.5 h-3.5 text-sky-600" />
                <span>Telefone (Opcional)</span>
              </label>
            </div>
            <input
              type="text"
              value={maskPhone(currentQuote.clientPhone || '')}
              onChange={(e) => {
                const masked = maskPhone(e.target.value);
                setCurrentQuote(prev => ({ ...prev, clientPhone: masked }));
              }}
              maxLength={15}
              className="w-full h-10 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 hover:border-sky-400 focus:border-sky-500 rounded-xl px-3.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 font-medium transition"
            />
          </div>

          <div className="sm:col-span-1">
            <div className="h-6 flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-sky-600" />
                <span>Data de Emissão</span>
              </label>
            </div>
            <input
              type="text"
              value={currentQuote.date}
              onChange={(e) => setCurrentQuote(prev => ({ ...prev, date: e.target.value }))}
              className="w-full h-10 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 hover:border-sky-400 focus:border-sky-500 rounded-xl px-3.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 font-medium transition"
            />
          </div>

          <div ref={locationSearchContainerRef} className="relative sm:col-span-1">
            <div className="h-6 flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span className="truncate" title="Localidade do Frete / Destino da Entrega">Localidade do Frete</span>
              </label>
              {allRegisteredLocations.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsLocationSearchOpen(prev => !prev)}
                  className="text-[10px] text-sky-600 hover:text-sky-700 font-semibold cursor-pointer"
                  title="Ver todas as localidades cadastradas"
                >
                  Ver lista ({allRegisteredLocations.length})
                </button>
              )}
            </div>

            <div className="relative">
              <input
                type="text"
                value={currentQuote.deliveryLocation || ''}
                onChange={(e) => {
                  const loc = e.target.value;
                  const isBsb = isBrasiliaDelivery(loc);
                  setCurrentQuote(prev => ({
                    ...prev,
                    deliveryLocation: loc,
                    shippingTerms: `Frete incluso p/ ${loc || 'sua localidade'}.`,
                    showShippingInProposal: isBsb ? false : true
                  }));
                  setIsLocationSearchOpen(true);
                }}
                onFocus={() => {
                  setIsLocationSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const typed = (currentQuote.deliveryLocation || '').trim();
                    if (typed) {
                      const typedLower = typed.toLowerCase();
                      const matched = allRegisteredLocations.find(l => l.trim().toLowerCase() === typedLower) ||
                        allRegisteredLocations.find(l => l.trim().toLowerCase().startsWith(typedLower)) ||
                        allRegisteredLocations.find(l => l.trim().toLowerCase().includes(typedLower));
                      if (matched) {
                        handleSelectLocation(matched);
                      } else {
                        handleRegisterAndSelectLocation(typed);
                      }
                    }
                  } else if (e.key === 'Escape') {
                    setIsLocationSearchOpen(false);
                  }
                }}
                onBlur={() => {
                  // Previne cadastro acidental de termos parciais ou incompletos digitados na busca
                }}
                className="w-full h-10 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 hover:border-sky-400 rounded-xl pl-9 pr-14 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 font-medium transition"
              />
              <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                <MapPin className="w-4 h-4 text-slate-400" />
              </div>

              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                {currentQuote.deliveryLocation && (
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentQuote(prev => ({
                        ...prev,
                        deliveryLocation: '',
                        shippingTerms: 'Frete incluso p/ sua localidade.',
                        showShippingInProposal: false
                      }));
                      setIsLocationSearchOpen(false);
                    }}
                    className="p-1 hover:bg-slate-200/70 rounded-md text-slate-400 hover:text-slate-600 transition cursor-pointer"
                    title="Limpar localidade"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsLocationSearchOpen(prev => !prev)}
                  className="p-1 hover:bg-slate-200/70 rounded-md text-slate-400 hover:text-slate-600 transition cursor-pointer"
                  title="Abrir lista de localidades cadastradas"
                >
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isLocationSearchOpen ? 'rotate-180 text-sky-600' : ''}`} />
                </button>
              </div>
            </div>

            {/* Dropdown inteligente: Escolher da lista ou Cadastrar Nova Localidade */}
            {isLocationSearchOpen && (
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden max-h-72 flex flex-col animate-scaleIn">
                <div className="p-2 overflow-y-auto divide-y divide-slate-100">
                  {(() => {
                    const query = (currentQuote.deliveryLocation || '').trim();
                    const queryLower = query.toLowerCase();

                    // 1. Destinos da empresa selecionada (prioritários) - em ordem alfabética A-Z
                    const companyLocs = (matchedCompany?.locations || [])
                      .filter(l => {
                        const clean = (l || '').trim();
                        if (!clean || clean.startsWith('website:') || clean.startsWith('logo:')) return false;
                        return !queryLower || clean.toLowerCase().includes(queryLower);
                      })
                      .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));

                    // 2. Outras localidades cadastradas no sistema - em ordem alfabética A-Z
                    const otherLocs = allRegisteredLocations
                      .filter(loc => {
                        if (companyLocs.some(cl => cl.toLowerCase() === loc.toLowerCase())) return false;
                        return !queryLower || loc.toLowerCase().includes(queryLower);
                      })
                      .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));

                    // Verifica se o termo digitado já existe exatamente cadastrado
                    const isExactRegistered = allRegisteredLocations.some(l => l.trim().toLowerCase() === queryLower);
                    const canRegisterNew = query.length > 0 && !isExactRegistered;

                    return (
                      <div className="space-y-1.5">
                        {/* Opção Rápida de Cadastrar Nova Localidade */}
                        {canRegisterNew && (
                          <div className="pb-1.5 border-b border-slate-100">
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                handleRegisterAndSelectLocation(query);
                              }}
                              className="w-full text-left p-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 transition flex items-center justify-between gap-2.5 cursor-pointer shadow-2xs group"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-7 h-7 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                                  <Plus className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold truncate">
                                    Cadastrar "{query}"
                                  </div>
                                  <p className="text-[10px] text-sky-700 truncate font-normal">
                                    {matchedCompany 
                                      ? `Salvar novo destino de ${matchedCompany.name.split('—')[0].split('-')[0].trim()}`
                                      : 'Salvar nas localidades cadastradas do sistema'}
                                  </p>
                                </div>
                              </div>
                              <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-sky-600 text-white shrink-0 group-hover:bg-sky-700 shadow-2xs transition">
                                + Cadastrar
                              </span>
                            </button>
                          </div>
                        )}

                        {/* Grupo 1: Destinos da empresa selecionada */}
                        {companyLocs.length > 0 && (
                          <div className="space-y-1">
                            <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                              <span>Destinos de {matchedCompany?.name.split('—')[0].split('-')[0].trim()} ({companyLocs.length})</span>
                              <span className="text-[10px] font-normal text-slate-400">Clique para selecionar</span>
                            </div>
                            {companyLocs.map(loc => {
                              const isSelected = queryLower === loc.toLowerCase().trim();
                              const locKey = normalizeLocationKey(loc);
                              const cityKey = extractCityBaseKey(loc);
                              const locCep = matchedCompany?.locationCeps?.[locKey] || (cityKey ? matchedCompany?.locationCeps?.[cityKey] : undefined);

                              return (
                                <button
                                  key={`comp-${loc}`}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    handleSelectLocation(loc);
                                  }}
                                  className={`w-full text-left p-2 rounded-xl transition flex items-center justify-between gap-3 border cursor-pointer ${
                                    isSelected
                                      ? 'bg-sky-50 border-sky-300'
                                      : 'hover:bg-sky-50/80 border-transparent hover:border-sky-200'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                                      isSelected ? 'bg-sky-600 text-white' : 'bg-sky-100 text-sky-700'
                                    }`}>
                                      <MapPin className="w-3.5 h-3.5" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                                        <span>{loc}</span>
                                        {locCep && (
                                          <span className="text-[10px] font-mono font-bold text-sky-800 bg-sky-100 px-1.5 py-0.2 rounded border border-sky-200/80">
                                            {formatCep(locCep)}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] text-slate-500 truncate">
                                        Frete incluso p/ {loc}
                                      </div>
                                    </div>
                                  </div>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 transition ${
                                    isSelected ? 'bg-sky-600 text-white' : 'text-sky-600 bg-white border border-sky-200'
                                  }`}>
                                    {isSelected ? 'Selecionado' : 'Selecionar'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* Grupo 2: Outras localidades cadastradas */}
                        {otherLocs.length > 0 && (
                          <div className="space-y-1 pt-1">
                            <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                              <span>{matchedCompany ? 'Outras Localidades Cadastradas' : 'Localidades Cadastradas'} ({otherLocs.length})</span>
                              {!matchedCompany && <span className="text-[10px] font-normal text-slate-400">Clique para selecionar</span>}
                            </div>
                            {otherLocs.map(loc => {
                              const isSelected = queryLower === loc.toLowerCase().trim();
                              return (
                                <button
                                  key={`other-${loc}`}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    handleSelectLocation(loc);
                                  }}
                                  className={`w-full text-left p-2 rounded-xl transition flex items-center justify-between gap-3 border cursor-pointer ${
                                    isSelected
                                      ? 'bg-sky-50 border-sky-300'
                                      : 'hover:bg-sky-50/80 border-transparent hover:border-sky-200'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                                      isSelected ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600'
                                    }`}>
                                      <MapPin className="w-3.5 h-3.5" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-xs font-semibold text-slate-800 truncate">
                                        {loc}
                                      </div>
                                      <div className="text-[10px] text-slate-400 truncate">
                                        Frete incluso p/ {loc}
                                      </div>
                                    </div>
                                  </div>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 transition ${
                                    isSelected ? 'bg-sky-600 text-white' : 'text-slate-600 bg-white border border-slate-200'
                                  }`}>
                                    {isSelected ? 'Selecionado' : 'Selecionar'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* Estado Vazio (sem nenhuma localidade e sem texto para cadastrar) */}
                        {companyLocs.length === 0 && otherLocs.length === 0 && !canRegisterNew && (
                          <div className="p-4 text-center text-xs text-slate-500">
                            <MapPin className="w-5 h-5 text-slate-400 mx-auto mb-1" />
                            <p className="font-semibold text-slate-700">Nenhuma localidade encontrada</p>
                            <p className="text-[10px] text-slate-400 mt-0.5">Digite o nome da cidade ou região para cadastrar</p>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>

          {/* 4. CEP de Destino para Frete (Ao lado da localidade - Uso interno exclusivo do Lucas) */}
          <div className="sm:col-span-1">
            <div className="h-6 flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 truncate" title="CEP de Destino para Cálculo de Frete (Uso operacional interno)">
                <Truck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span>CEP Frete</span>
              </label>
            </div>

            {isEditingLocationCep ? (
              <div className="relative h-10 flex items-center gap-1">
                <input
                  type="text"
                  value={locationCepInput}
                  onChange={(e) => setLocationCepInput(formatCep(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveLocationCep(currentQuote.deliveryLocation || '', locationCepInput);
                    } else if (e.key === 'Escape') {
                      setIsEditingLocationCep(false);
                    }
                  }}
                  maxLength={9}
                  className="w-full h-10 bg-white border border-sky-400 focus:border-sky-500 rounded-xl px-3 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  autoFocus
                />
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSaveLocationCep(currentQuote.deliveryLocation || '', locationCepInput)}
                    className="h-10 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center shadow-2xs transition cursor-pointer"
                    title="Salvar CEP"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingLocationCep(false);
                      setLocationCepInput('');
                    }}
                    className="h-10 px-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 transition cursor-pointer"
                    title="Cancelar"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSearchViaCep(currentQuote.deliveryLocation || '')}
                    disabled={isSearchingViaCep}
                    className="h-10 px-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 transition cursor-pointer disabled:opacity-50"
                    title="Buscar CEP automaticamente no ViaCEP"
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className={`w-full h-10 bg-slate-50 hover:bg-white border rounded-xl px-3 flex items-center justify-between text-xs transition ${
                currentQuote.deliveryLocation && !isBrasiliaDelivery(currentQuote.deliveryLocation)
                  ? 'border-sky-300 bg-sky-50/60'
                  : 'border-slate-300'
              }`}>
                <div className="flex items-center gap-1.5 min-w-0">
                  {resolvedLocationCep.cep ? (
                    <span 
                      className="font-mono font-bold text-sky-950 text-xs tracking-wider truncate cursor-pointer hover:text-sky-700"
                      onClick={() => handleCopyCep(resolvedLocationCep.formatted)}
                      title={`Clique para copiar o CEP: ${resolvedLocationCep.formatted} (${resolvedLocationCep.source === 'company' ? 'Cadastrado no cliente' : resolvedLocationCep.source === 'dictionary' ? 'Padrão da cidade' : 'Histórico'})`}
                    >
                      {resolvedLocationCep.formatted}
                    </span>
                  ) : currentQuote.deliveryLocation ? (
                    <span className="text-xs text-amber-700 font-medium italic truncate">
                      Sem CEP
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400 truncate">
                      —
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {resolvedLocationCep.cep ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleCopyCep(resolvedLocationCep.formatted)}
                        className={`h-7 flex items-center gap-1 px-2 text-[10px] font-bold rounded-lg border transition shadow-2xs cursor-pointer ${
                          isCepCopied
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white hover:bg-sky-600 text-sky-700 hover:text-white border-sky-300'
                        }`}
                        title="Copiar CEP para calcular frete nos fornecedores"
                      >
                        {isCepCopied ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>Copiado!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLocationCepInput(resolvedLocationCep.formatted);
                          setIsEditingLocationCep(true);
                        }}
                        className="p-1 rounded-md text-slate-400 hover:text-sky-600 hover:bg-slate-100 transition cursor-pointer"
                        title="Editar CEP desta localidade"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : currentQuote.deliveryLocation ? (
                    <button
                      type="button"
                      onClick={() => {
                        setLocationCepInput('');
                        setIsEditingLocationCep(true);
                      }}
                      className="h-7 flex items-center gap-1 px-2 text-[10px] font-bold rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 transition shadow-2xs cursor-pointer"
                      title="Cadastrar CEP para esta localidade"
                    >
                      <Plus className="w-3 h-3" />
                      <span>+ CEP</span>
                    </button>
                  ) : null}
                </div>
              </div>
            )}
          </div>

          <div className="sm:col-span-1">
            <div className="h-6 flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 truncate">
                <Tag className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span>Código / Referência</span>
              </label>
            </div>
            <DebouncedTextInput
              value={currentQuote.code}
              onCommit={(val) => setCurrentQuote(prev => ({ ...prev, code: val }))}
              className="w-full h-10 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 hover:border-sky-400 focus:border-sky-500 rounded-xl px-3.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 font-mono font-medium transition"
            />
          </div>
        </div>

        {/* Linha 3: Assunto Personalizado da Proposta / E-mail */}
        <div className="pt-3 border-t border-slate-100">
          <label className="block text-xs font-medium text-slate-600 mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-bold text-slate-700">
              <Mail className="w-3.5 h-3.5 text-sky-600" />
              Assunto do E-mail
            </span>
          </label>
          <DebouncedTextInput
            value={currentQuote.subject || ''}
            onCommit={(val) => setCurrentQuote(prev => ({ ...prev, subject: val }))}
            className="w-full h-10 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 hover:border-sky-400 focus:border-sky-500 rounded-xl px-3.5 text-xs text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-sky-500/20 transition"
          />
        </div>
      </div>

      {/* Items & Prices Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        {/* Barra superior estilo ERP / Sistema Comercial: Selecione ou crie um novo item */}
        <div className="p-3 sm:p-4 bg-slate-50/70 border-b border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-2">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer">
              <span>Produtos/Serviços</span>
              <span className="text-red-500 font-bold">*</span>
              <span className="text-slate-400 font-normal hidden sm:inline">|</span>
              <span className="text-slate-600 font-semibold hidden sm:flex items-center gap-1">
                Selecione ou crie um novo item
                <span title="Selecione um produto da sua base de Produtos Infodesk para inserir com foto e custos já preenchidos, ou crie uma nova linha em branco para preenchimento manual.">
                  <HelpCircle className="w-3.5 h-3.5 text-slate-400 hover:text-sky-600 cursor-help transition" />
                </span>
              </span>
            </label>
            <div className="flex items-center gap-1.5 sm:gap-2.5 overflow-x-auto no-scrollbar pb-1 sm:pb-0">


              {/* [A] Alerta Visual de Custos Antigos / Expirados (> 5 dias) */}
              {(() => {
                const quoteMs = parseQuoteTimestamp(currentQuote);
                const ageInDays = Math.floor((Date.now() - quoteMs) / (1000 * 60 * 60 * 24));
                if (ageInDays >= 5 && currentQuote.items && currentQuote.items.length > 0) {
                  return (
                    <button
                      type="button"
                      onClick={() => setIsBatchPriceScanOpen(true)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 border shadow-2xs cursor-pointer active:scale-95 shrink-0 whitespace-nowrap animate-pulse ${
                        ageInDays >= 10
                          ? 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                          : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                      }`}
                      title={`Custos cotados há ${ageInDays} dias. Clique para revalidar nos links salvos e na web agora!`}
                    >
                      <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${ageInDays >= 10 ? 'text-rose-600' : 'text-amber-600'}`} />
                      <span>Custos de {ageInDays}d atrás</span>
                      <span className="bg-white/80 px-1 py-0.2 rounded text-[10px] font-mono border border-amber-300/60">Revalidar</span>
                    </button>
                  );
                }
                return null;
              })()}

              {/* Botão de Simulador de Desconto Geral */}
              {currentQuote.items && currentQuote.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsDiscountModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-300/80 shadow-2xs cursor-pointer active:scale-95 shrink-0 whitespace-nowrap"
                  title="Simular e aplicar desconto linear ou valor fechado na proposta com proteção de margem"
                >
                  <Tag className="w-3.5 h-3.5 text-sky-600" />
                  <span className="hidden sm:inline">Desconto Geral</span>
                  <span className="sm:hidden">Desconto</span>
                </button>
              )}

              {currentQuote.items && currentQuote.items.length > 0 && (
                <span className="text-xs text-slate-500 font-medium hidden md:inline shrink-0 whitespace-nowrap">
                  {currentQuote.items.length} {currentQuote.items.length === 1 ? 'item' : 'itens'}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div ref={productSearchContainerRef} className="relative flex-1">
              <div className="relative">
                <input
                  type="text"
                  value={productSearchQuery}
                  onChange={(e) => {
                    setProductSearchQuery(e.target.value);
                    setIsProductSearchOpen(true);
                  }}
                  onFocus={() => {
                    setIsProductSearchOpen(true);
                  }}
                  className="w-full bg-white border border-slate-300 hover:border-sky-400 rounded-xl pl-9 pr-9 py-2.5 text-xs text-slate-900 font-medium placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 shadow-2xs transition"
                />
                <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                  <Search className="w-4 h-4 text-slate-400" />
                </div>

                {productSearchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setProductSearchQuery('');
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 hover:bg-slate-100 rounded-md text-slate-400 hover:text-slate-600 transition"
                    title="Limpar busca"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Dropdown de resultados filtrados em tempo real ao digitar */}
              {isProductSearchOpen && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden max-h-80 flex flex-col animate-scaleIn">
                  <div className="p-2 overflow-y-auto divide-y divide-slate-100">
                    {/* Opção Rápida de Criar Novo */}
                    <button
                      type="button"
                      onClick={() => {
                        handleAddFromCatalog('__NEW_CUSTOM_ITEM__');
                        setProductSearchQuery('');
                        setIsProductSearchOpen(false);
                      }}
                      className="w-full text-left px-3 py-2.5 hover:bg-sky-50 rounded-xl transition flex items-center gap-2.5 text-xs text-sky-700 font-bold group mb-1 border border-transparent hover:border-sky-200"
                    >
                      <div className="w-7 h-7 rounded-lg bg-sky-100 group-hover:bg-sky-200 text-sky-700 flex items-center justify-center shrink-0">
                        <Plus className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <span>+ Criar novo item em branco na cotação</span>
                        <p className="text-[10px] font-normal text-slate-500">
                          {productSearchQuery ? `Ou use "${productSearchQuery}" como descrição inicial` : 'Preenchimento manual de código, custo e fotos'}
                        </p>
                      </div>
                    </button>

                    {/* Resultados da busca incremental no catálogo */}
                    {(() => {
                      const query = productSearchQuery.trim().toLowerCase();
                      const filtered = products
                        .filter(p => {
                          if (!query) return false; // Não abre todos os itens se não digitou nada!
                          const nameMatch = (p.name || '').toLowerCase().includes(query);
                          const skuMatch = (p.sku || '').toLowerCase().includes(query);
                          const partMatch = (p.partNumber || '').toLowerCase().includes(query);
                          const catMatch = (p.category || '').toLowerCase().includes(query);
                          return nameMatch || skuMatch || partMatch || catMatch;
                        })
                        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));

                      if (!query) {
                        return (
                          <div className="p-4 text-center text-xs text-slate-400">
                            <p className="font-semibold text-slate-600">Digite para buscar nos produtos...</p>
                            <p className="text-xs text-slate-400 mt-0.5">Ex: "Café", "Cabo", "Intelbras", "0901" ou código do produto.</p>
                          </div>
                        );
                      }

                      if (filtered.length === 0) {
                        return (
                          <div className="p-4 text-center text-xs text-slate-500">
                            <p className="font-semibold text-slate-700">Nenhum item encontrado para "{productSearchQuery}"</p>
                            <p className="text-xs text-slate-400 mt-1">
                              Clique no botão <strong className="text-sky-600">+ Criar novo item</strong> acima para adicionar manualmente.
                            </p>
                          </div>
                        );
                      }

                      return (
                        <div className="pt-1 space-y-1">
                          <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                            Produtos Encontrados ({filtered.length})
                          </div>
                          {filtered.map(p => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                handleAddFromCatalog(p.id);
                                setProductSearchQuery('');
                                setIsProductSearchOpen(false);
                              }}
                              className="w-full text-left p-2.5 hover:bg-slate-50 rounded-xl transition flex items-center gap-3 border border-transparent hover:border-slate-200 cursor-pointer group"
                            >
                              {p.imageUrl ? (
                                <img
                                  src={p.imageUrl}
                                  alt={p.name}
                                  className="w-9 h-9 object-contain bg-white border border-slate-200 rounded-lg p-0.5 shrink-0"
                                  onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-400">
                                  <Package className="w-4 h-4" />
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-slate-900 truncate group-hover:text-sky-700">
                                  {p.name}
                                </p>
                                <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-500 font-mono">
                                  {p.partNumber && <span>Part: {p.partNumber}</span>}
                                  {p.sku && <span>SKU: {p.sku}</span>}
                                  <span className="text-slate-400 font-sans">• {p.unit || 'Un.'}</span>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="text-xs font-bold text-emerald-700 font-mono block">
                                  {formatBRL(p.costPrice)}
                                </span>
                                <span className="text-[10px] text-slate-400">Custo Ref.</span>
                              </div>
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsBatchImportModalOpen(true)}
              className="h-10 px-3.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm shrink-0 cursor-pointer active:scale-95 whitespace-nowrap"
              title="Importar lista ou edital colando texto para cruzamento automático com o catálogo"
            >
              <PackagePlus className="w-4 h-4" />
              <span>Importar Lista</span>
            </button>

            <button
              type="button"
              onClick={() => {
                handleAddFromCatalog('__NEW_CUSTOM_ITEM__');
                setProductSearchQuery('');
                setIsProductSearchOpen(false);
              }}
              className="h-10 px-3.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs shrink-0 cursor-pointer active:scale-95 whitespace-nowrap"
              title="Adicionar uma nova linha de produto em branco para preenchimento manual"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Item</span>
            </button>
          </div>

          {/* Barra de Operações Rápidas em Lote (Bulk Actions) */}
          {currentQuote.items && currentQuote.items.length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 flex-wrap max-w-full py-0.5 relative z-20">
                <span className="text-xs font-bold text-slate-500 flex items-center gap-1 shrink-0">
                  <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                  <span>Ações em Lote:</span>
                </span>

                {/* Botão de Formatação Word (Maiúsculas/Minúsculas) em Lote */}
                <div className="relative shrink-0 z-30" ref={quoteCaseMenuRef}>
                  <button
                    type="button"
                    onClick={() => setIsQuoteCaseMenuOpen(prev => !prev)}
                    className={`px-2 py-1 rounded-lg text-xs font-semibold transition shadow-2xs cursor-pointer flex items-center gap-1 border shrink-0 ${
                      isQuoteCaseMenuOpen
                        ? 'bg-sky-50 text-sky-700 border-sky-300 ring-1 ring-sky-200'
                        : 'bg-white hover:bg-sky-50 text-slate-700 hover:text-sky-700 border-slate-200'
                    }`}
                    title={selectedItemIds.length > 0 ? `Altera maiúsculas/minúsculas dos ${selectedItemIds.length} item(s) selecionado(s)` : 'Altera maiúsculas/minúsculas de todos os itens da cotação (estilo Microsoft Word)'}
                  >
                    <span className="font-serif font-bold text-xs tracking-tight text-sky-700 bg-sky-100 px-1 py-0.2 rounded">
                      Aa
                    </span>
                    <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-200 ${isQuoteCaseMenuOpen ? 'rotate-180 text-sky-600' : ''}`} />
                  </button>

                  {isQuoteCaseMenuOpen && (
                    <div className="absolute left-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl py-1.5 z-50 animate-in fade-in slide-in-from-top-1">
                      <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        {selectedItemIds.length > 0 ? `Formatar ${selectedItemIds.length} Item(s) Selecionado(s)` : 'Formatar Todos os Itens (Word)'}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleApplyCaseToQuoteItems('sentence')}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-sky-50 transition ${
                          activeQuoteCaseStyle === 'sentence' ? 'font-bold text-sky-700 bg-sky-50/60' : 'text-slate-700'
                        }`}
                      >
                        <div className="flex flex-col">
                          <span className="font-semibold">Primeira da frase maiúscula</span>
                          <span className="text-[10px] text-slate-400">Ex: Teclado sem fio logitech k380</span>
                        </div>
                        {activeQuoteCaseStyle === 'sentence' && <Check className="w-4 h-4 text-sky-600 shrink-0" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyCaseToQuoteItems('lowercase')}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-sky-50 transition ${
                          activeQuoteCaseStyle === 'lowercase' ? 'font-bold text-sky-700 bg-sky-50/60' : 'text-slate-700'
                        }`}
                      >
                        <div className="flex flex-col">
                          <span className="font-semibold">minúsculas</span>
                          <span className="text-[10px] text-slate-400">Ex: teclado sem fio logitech k380</span>
                        </div>
                        {activeQuoteCaseStyle === 'lowercase' && <Check className="w-4 h-4 text-sky-600 shrink-0" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyCaseToQuoteItems('uppercase')}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-sky-50 transition ${
                          activeQuoteCaseStyle === 'uppercase' ? 'font-bold text-sky-700 bg-sky-50/60' : 'text-slate-700'
                        }`}
                      >
                        <div className="flex flex-col">
                          <span className="font-semibold">MAIÚSCULAS</span>
                          <span className="text-[10px] text-slate-400">Ex: TECLADO SEM FIO LOGITECH K380</span>
                        </div>
                        {activeQuoteCaseStyle === 'uppercase' && <Check className="w-4 h-4 text-sky-600 shrink-0" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyCaseToQuoteItems('title')}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-sky-50 transition ${
                          activeQuoteCaseStyle === 'title' ? 'font-bold text-sky-700 bg-sky-50/60' : 'text-slate-700'
                        }`}
                      >
                        <div className="flex flex-col">
                          <span className="font-semibold">Primeira de Cada Palavra Maiúscula</span>
                          <span className="text-[10px] text-slate-400">Ex: Teclado Sem Fio Logitech K380</span>
                        </div>
                        {activeQuoteCaseStyle === 'title' && <Check className="w-4 h-4 text-sky-600 shrink-0" />}
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const allHaveImage = currentQuote.items.every(i => i.showImage);
                    const updated = currentQuote.items.map(i => ({ ...i, showImage: !allHaveImage }));
                    setCurrentQuote(prev => ({ ...prev, items: updated }));
                  }}
                  className="px-2.5 py-1 bg-white hover:bg-sky-50 text-slate-700 hover:text-sky-700 border border-slate-200 rounded-lg text-xs font-semibold transition shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
                  title="Ativa ou desativa a exibição das fotos na proposta para todos os itens simultaneamente"
                >
                  {currentQuote.items.every(i => i.showImage) ? 'Ocultar Fotos' : 'Exibir Fotos (Todos)'}
                </button>

                {/* Divisor vertical */}
                <div className="h-4 w-px bg-slate-200 hidden sm:block shrink-0"></div>

                {/* Campo Editável de Porcentagem de Lucro para Itens Selecionados */}
                <div className="flex items-center gap-1.5 bg-sky-50/80 border border-sky-200/80 px-2.5 py-1 rounded-xl shadow-2xs shrink-0">
                  <span className="text-xs font-bold text-sky-900 flex items-center gap-1">
                    <Percent className="w-3.5 h-3.5 text-sky-600" />
                    <span>Lucro:</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={batchMarkupInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBatchMarkupInput(val);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyMarkupToSelectedItems(batchMarkupInput);
                        }
                      }}
                      className="w-16 h-7 bg-white border border-sky-300 rounded-lg px-2 text-xs font-mono font-bold text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 shadow-2xs"
                      title="Digite a porcentagem de lucro e clique em 'Aplicar nos Selecionados' ou pressione Enter"
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyMarkupToSelectedItems(batchMarkupInput)}
                      className="px-2 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold shadow-2xs transition active:scale-95 cursor-pointer whitespace-nowrap"
                      title={selectedItemIds.length > 0 ? `Aplicar ${batchMarkupInput || formatPercentPtBr(globalMarkup)}% nos ${selectedItemIds.length} item(ns) selecionado(s)` : 'Selecione os itens pelas caixinhas ao lado do número para aplicar'}
                    >
                      Aplicar nos Selecionados {selectedItemIds.length > 0 && `(${selectedItemIds.length})`}
                    </button>
                  </div>
                  {selectedItemIds.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setWhatsAppInitialMode('items_only');
                          setIsWhatsAppModalOpen(true);
                        }}
                        className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-bold shadow-2xs transition active:scale-95 cursor-pointer flex items-center gap-1 whitespace-nowrap"
                        title="Copiar texto de itens e quantidades dos selecionados para o WhatsApp"
                      >
                        <MessageSquare className="w-3 h-3 text-emerald-600" />
                        <span>Copiar p/ WhatsApp ({selectedItemIds.length})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedItemIds([])}
                        className="text-[10px] text-slate-500 hover:text-rose-600 underline font-semibold transition ml-1"
                        title="Desmarcar todos os itens"
                      >
                        Limpar seleção
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="text-xs text-slate-500 font-medium">
                Dica: Você pode <strong>duplicar</strong> itens e <strong>reordenar</strong> nas setinhas da tabela.
              </div>
            </div>
          )}
        </div>

        <div className="overflow-x-auto min-h-[320px]">
          <table className="w-full text-left text-xs text-slate-800">
            <thead className="bg-slate-100 text-slate-600 font-bold uppercase tracking-wider text-[10px] border-b border-slate-200 whitespace-nowrap">
              <tr>
                <th className="py-2.5 px-1.5 w-12 min-w-[44px] text-center whitespace-nowrap">
                  <div className="flex items-center justify-center gap-1">
                    <input
                      type="checkbox"
                      checked={currentQuote.items.length > 0 && selectedItemIds.length === currentQuote.items.length}
                      onChange={handleToggleSelectAll}
                      className="w-3.5 h-3.5 rounded text-sky-600 border-slate-300 focus:ring-sky-500 cursor-pointer"
                      title={selectedItemIds.length === currentQuote.items.length ? "Desmarcar todos" : "Selecionar todos os itens"}
                    />
                    <span>Item</span>
                  </div>
                </th>
                <th className="py-2.5 px-2 min-w-[180px] whitespace-nowrap">Descrição Detalhada do Produto</th>
                <th className="py-2.5 px-1 w-14 min-w-[56px] text-center whitespace-nowrap">Qtd.</th>
                <th className="py-2.5 px-1 w-16 min-w-[62px] text-center whitespace-nowrap">Un.</th>
                <th className="py-2.5 px-1 w-20 min-w-[80px] text-center whitespace-nowrap">Custo (R$)</th>
                <th className="py-2.5 px-1 w-20 min-w-[80px] text-center whitespace-nowrap">Frete (R$)</th>
                <th className="py-2.5 px-1 w-24 min-w-[88px] text-center whitespace-nowrap">
                  <span title="Margem de Lucro (%) e Lucro Líquido individual deste item em R$" className="whitespace-nowrap">
                    Margem / Lucro
                  </span>
                </th>
                <th className="py-2.5 px-1 w-28 min-w-[96px] text-center whitespace-nowrap">Preço Un. (R$)</th>
                <th className="py-2.5 px-1 w-26 min-w-[90px] text-center whitespace-nowrap">Total (R$)</th>
                <th className="py-2.5 px-1 w-14 min-w-[56px] text-center whitespace-nowrap">Ações</th>
              </tr>
            </thead>
            <tbody>
              {currentQuote.items.length === 0 ? (
                <tr>
                  <td colSpan={10} className="text-center py-10 px-4">
                    {(Number(currentQuote.totalCost || 0) > 0 || Number(currentQuote.totalAmount || 0) > 0) ? (
                      <div className="max-w-md mx-auto bg-amber-50 border border-amber-200 rounded-2xl p-5 text-center shadow-xs">
                        <div className="w-9 h-9 mx-auto mb-2 bg-amber-100 text-amber-700 rounded-xl flex items-center justify-center font-bold text-sm">
                          ⚡
                        </div>
                        <p className="text-xs font-bold text-amber-900 mb-1">
                          Proposta com valores cadastrados (R$ {currentQuote.totalAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                        </p>
                        <p className="text-xs text-amber-700 mb-3 leading-relaxed">
                          Os produtos estão sendo restaurados automaticamente do histórico comercial.
                        </p>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await healAndRecoverQuote(currentQuote, propsQuotes);
                            if (res.healed && res.quote.items.length > 0) {
                              setCurrentQuote(res.quote);
                            }
                          }}
                          className="px-4 py-2 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer active:scale-95"
                        >
                          Restaurar Produtos Desta Cotação Agora
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-400">
                        Nenhum produto adicionado. Use o botão acima ou selecione um e-mail no Inbox para carregar itens com IA.
                      </span>
                    )}
                  </td>
                </tr>
              ) : (
                currentQuote.items.map((item, idx) => (
                  <React.Fragment key={item.id}>
                    <tr 
                      data-item-index={idx}
                      onClick={() => { activeImageUploadIndexRef.current = idx; }}
                      className={`transition align-top ${idx > 0 ? 'border-t border-slate-200/80' : ''} ${
                        item.isOptional
                          ? 'bg-purple-50/40 hover:bg-purple-50/70 border-l-4 border-l-purple-500'
                          : selectedItemIds.includes(item.id)
                          ? 'bg-sky-50/50 hover:bg-sky-50/80'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >

                      <td className="py-2 px-1 w-12 min-w-[44px] text-center font-bold text-slate-500 pt-3.5">
                        <div className="flex flex-col items-center justify-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={selectedItemIds.includes(item.id)}
                            onChange={() => handleToggleSelectItem(item.id)}
                            className="w-4 h-4 rounded text-sky-600 border-slate-300 focus:ring-sky-500 cursor-pointer"
                            title={`Selecionar item ${item.itemNumber || idx + 1} para ações em lote`}
                          />
                          <span className="text-[10px] font-mono text-slate-600">{item.itemNumber}</span>
                        </div>
                      </td>

                      <td className="py-2 px-2 min-w-[180px]">
                        {/* Linha principal: Foto + Descrição */}
                        <div className="flex items-start gap-2">
                          {/* Caixa de Foto / Upload / Zoom */}
                          <div
                            tabIndex={0}
                            onClick={(e) => {
                              if (item.imageUrl) {
                                e.stopPropagation();
                                setZoomedImage({
                                  url: item.imageUrl,
                                  title: item.name || `Item ${item.itemNumber || idx + 1}`,
                                  itemNumber: item.itemNumber || idx + 1
                                });
                              } else {
                                setWebImagePickerItem({
                                  type: 'quote_item',
                                  itemId: item.id,
                                  itemIndex: idx,
                                  productName: item.name || `Item ${item.itemNumber || idx + 1}`,
                                  currentImageUrl: item.imageUrl
                                });
                              }
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              setWebImagePickerItem({
                                type: 'quote_item',
                                itemId: item.id,
                                itemIndex: idx,
                                productName: item.name || `Item ${item.itemNumber || idx + 1}`,
                                currentImageUrl: item.imageUrl
                              });
                            }}
                            onFocus={() => { activeImageUploadIndexRef.current = idx; }}
                            onPaste={(e) => handlePasteImageToItem(e, idx)}
                            title={item.imageUrl ? "Clique para ZOOM / Duplo clique para buscar foto na web (ou Ctrl+V)" : "Clique para pesquisar foto na web ou aperte Ctrl+V para colar"}
                            className={`w-10 h-10 min-w-[40px] max-w-[40px] min-h-[40px] max-h-[40px] rounded-lg border flex items-center justify-center shrink-0 overflow-hidden cursor-pointer transition relative group/img select-none focus:outline-none focus:ring-2 focus:ring-sky-400 ${
                              item.imageUrl 
                                ? 'border-slate-200 bg-white p-0.5 shadow-2xs hover:border-sky-500 hover:shadow-md' 
                                : 'border-dashed border-sky-300 bg-sky-50/60 hover:bg-sky-100/80 hover:border-sky-500 text-sky-600'
                            }`}
                          >
                            {item.imageUrl ? (
                              <>
                                <img
                                  key={item.imageUrl}
                                  src={item.imageUrl}
                                  alt={item.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full max-w-full max-h-full object-contain group-hover/img:scale-105 transition duration-200"
                                  onError={(e) => {
                                    (e.target as HTMLImageElement).style.display = 'none';
                                  }}
                                />
                                <div className="absolute inset-0 bg-sky-950/50 opacity-0 group-hover/img:opacity-100 transition flex flex-col items-center justify-center text-white">
                                  <ZoomIn className="w-3.5 h-3.5 text-white drop-shadow-sm" />
                                </div>
                              </>
                            ) : (
                              <div className="flex flex-col items-center justify-center text-center p-0.5">
                                <ImagePlus className="w-3.5 h-3.5 text-sky-500 group-hover/img:scale-110 transition" />
                              </div>
                            )}
                          </div>

                          {/* Campo de Descrição com Buffer Local de Digitação Instantânea e Busca Preditiva Desacoplada */}
                          <ItemNameTextarea
                            itemId={item.id}
                            itemIndex={idx}
                            initialValue={item.name}
                            onCommit={(val) => handleItemChange(idx, 'name', val)}
                            onFocus={() => { activeImageUploadIndexRef.current = idx; }}
                            onPasteImage={(e) => handlePasteImageToItem(e, idx)}
                            products={products}
                            onApplyProduct={handleApplyProductToRow}
                            setTextareaRef={(el) => { itemNameTextareaRefs.current[item.id] = el; }}
                            adjustHeight={adjustItemTextareaHeight}
                          />
                        </div>
                      </td>

                    {/* Qtd */}
                    <td className="py-2 px-1 w-14 min-w-[56px] text-center">
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                        className="w-full h-8 min-w-[48px] bg-slate-50 border border-slate-300 rounded-lg px-1 text-xs text-center font-bold text-slate-900 focus:outline-none focus:border-sky-500 font-mono leading-none"
                      />
                    </td>

                    {/* Unidade */}
                    <td className="py-2 px-1 w-16 min-w-[62px] text-center relative sq-unit-dropdown-container">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (activeUnitDropdownIdx === idx) {
                            setActiveUnitDropdownIdx(null);
                            setUnitSearchText('');
                          } else {
                            setActiveUnitDropdownIdx(idx);
                            setUnitSearchText('');
                          }
                        }}
                        className={`w-full h-8 min-w-[56px] px-1.5 rounded-lg text-xs font-semibold flex items-center justify-between gap-1 transition select-none cursor-pointer border ${
                          activeUnitDropdownIdx === idx
                            ? 'bg-sky-50 border-sky-500 text-sky-800 ring-2 ring-sky-100'
                            : 'bg-slate-50 hover:bg-white border-slate-300 hover:border-sky-400 text-slate-800'
                        }`}
                        title="Clique para escolher entre todas as unidades cadastradas"
                      >
                        <span className="truncate flex-1 text-center font-mono font-bold text-xs">
                          {item.unit || 'Un.'}
                        </span>
                        <ChevronDown className={`w-3 h-3 text-slate-400 shrink-0 transition-transform duration-150 ${activeUnitDropdownIdx === idx ? 'rotate-180 text-sky-600' : ''}`} />
                      </button>

                      {/* Dropdown com TODAS as unidades cadastradas */}
                      {activeUnitDropdownIdx === idx && (
                        <div
                          className="absolute z-50 left-1/2 -translate-x-1/2 top-full mt-1 w-48 bg-white border border-slate-200 rounded-xl shadow-2xl p-1.5 text-left animate-in fade-in zoom-in-95 duration-100"
                        >
                          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 mb-1.5 flex items-center justify-between">
                            <span>Unidades</span>
                            <span className="text-[10px] font-normal text-slate-400">{availableUnits.length} cadastradas</span>
                          </div>

                          {/* Campo de busca ou digitação de nova unidade (sem placeholder) */}
                          <div className="px-1 mb-1.5">
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Buscar ou Cadastrar
                            </label>
                            <div className="relative flex items-center">
                              <input
                                type="text"
                                autoFocus
                                value={unitSearchText}
                                onChange={(e) => setUnitSearchText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const val = unitSearchText.trim();
                                    if (val) {
                                      handleItemChange(idx, 'unit', val);
                                      saveRegisteredUnit(val);
                                      setRegisteredUnits(getRegisteredUnits());
                                      setActiveUnitDropdownIdx(null);
                                      setUnitSearchText('');
                                    }
                                  } else if (e.key === 'Escape') {
                                    setActiveUnitDropdownIdx(null);
                                    setUnitSearchText('');
                                  }
                                }}
                                className="w-full h-7 px-2 pr-6 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white font-medium"
                              />
                              {unitSearchText && (
                                <button
                                  type="button"
                                  onClick={() => setUnitSearchText('')}
                                  className="absolute right-1.5 p-0.5 text-slate-400 hover:text-slate-600"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Botão de cadastrar nova unidade se digitou algo inédito */}
                          {canAddNewUnit && (
                            <button
                              type="button"
                              onClick={() => {
                                const val = unitSearchText.trim();
                                if (val) {
                                  handleItemChange(idx, 'unit', val);
                                  saveRegisteredUnit(val);
                                  setRegisteredUnits(getRegisteredUnits());
                                  setActiveUnitDropdownIdx(null);
                                  setUnitSearchText('');
                                }
                              }}
                              className="w-full text-left px-2 py-1.5 mb-1 bg-sky-50 hover:bg-sky-100 text-sky-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border border-sky-200"
                            >
                              <Plus className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                              <span className="truncate">Cadastrar: "<strong>{unitSearchText.trim()}</strong>"</span>
                            </button>
                          )}

                          {/* Lista com TODAS as unidades cadastradas */}
                          <div className="max-h-52 overflow-y-auto space-y-0.5 pr-0.5">
                            {filteredUnits.length > 0 ? (
                              filteredUnits.map((u) => {
                                const isSelected = (item.unit || 'Un.').toLowerCase() === u.toLowerCase();
                                return (
                                  <button
                                    key={u}
                                    type="button"
                                    onClick={() => {
                                      handleItemChange(idx, 'unit', u);
                                      setActiveUnitDropdownIdx(null);
                                      setUnitSearchText('');
                                    }}
                                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition cursor-pointer ${
                                      isSelected
                                        ? 'bg-sky-50 text-sky-700 font-bold'
                                        : 'hover:bg-slate-100 text-slate-700 font-medium'
                                    }`}
                                  >
                                    <span className="truncate font-mono">{u}</span>
                                    {isSelected && <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />}
                                  </button>
                                );
                              })
                            ) : (
                              <div className="px-2 py-2 text-center text-xs text-slate-400">
                                Nenhuma unidade encontrada
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </td>

                    {/* Custo Unitário */}
                    <td className="py-2 px-1 w-20 min-w-[80px] text-center">
                      <input
                        type="text"
                        value={
                          editingInputs[`${idx}-costPrice`] !== undefined
                            ? editingInputs[`${idx}-costPrice`]
                            : formatCurrencyPtBr(item.costPrice)
                        }
                        onFocus={() => {
                          setEditingInputs(prev => ({
                            ...prev,
                            [`${idx}-costPrice`]: item.costPrice > 0 ? formatCurrencyPtBr(item.costPrice) : ''
                          }));
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingInputs(prev => ({ ...prev, [`${idx}-costPrice`]: val }));
                        }}
                        onBlur={() => {
                          const rawVal = editingInputs[`${idx}-costPrice`];
                          if (rawVal !== undefined) {
                            const parsed = parsePtBrNumber(rawVal);
                            handleItemChange(idx, 'costPrice', parsed);
                            setEditingInputs(prev => {
                              const copy = { ...prev };
                              delete copy[`${idx}-costPrice`];
                              delete copy[`${idx}-unitPrice`];
                              delete copy[`${idx}-markupPercent`];
                              return copy;
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        className="w-full h-8 min-w-[68px] bg-slate-50 border border-slate-300 rounded-lg px-1 text-xs text-center font-mono text-slate-700 focus:outline-none focus:border-sky-500 focus:bg-white leading-none"
                      />
                      {item.dollarPrice !== undefined && item.dollarPrice > 0 && (
                        <div
                          className="text-[10px] text-emerald-700 font-mono font-bold leading-tight mt-0.5 truncate cursor-help"
                          title={`Origem em Dólar: US$ ${item.dollarPrice.toFixed(2)}${item.dollarSurchargePercent ? ` (+${item.dollarSurchargePercent}%)` : ''}`}
                        >
                          US$ {item.dollarPrice.toFixed(2)}{item.dollarSurchargePercent ? ` (+${item.dollarSurchargePercent}%)` : ''}
                        </div>
                      )}
                    </td>

                    {/* Frete Unitário por Item */}
                    <td className="py-2 px-1 w-20 min-w-[80px] text-center">
                      <input
                        type="text"
                        value={
                          editingInputs[`${idx}-shippingCost`] !== undefined
                            ? editingInputs[`${idx}-shippingCost`]
                            : (item.shippingCost !== undefined && item.shippingCost > 0 ? formatCurrencyPtBr(item.shippingCost) : '0,00')
                        }
                        onFocus={() => {
                          const qty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
                          const currentTotalFreight = (item.shippingCost ?? 0) * qty;
                          setEditingInputs(prev => ({
                            ...prev,
                            [`${idx}-shippingCost`]: currentTotalFreight > 0 ? formatCurrencyPtBr(currentTotalFreight) : ''
                          }));
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingInputs(prev => ({ ...prev, [`${idx}-shippingCost`]: val }));
                        }}
                        onBlur={() => {
                          const rawVal = editingInputs[`${idx}-shippingCost`];
                          if (rawVal !== undefined) {
                            const parsed = parsePtBrNumber(rawVal);
                            const qty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
                            const unitShipping = parsed > 0 ? Number((parsed / qty).toFixed(2)) : 0;
                            handleItemChange(idx, 'shippingCost', unitShipping);
                            setEditingInputs(prev => {
                              const copy = { ...prev };
                              delete copy[`${idx}-shippingCost`];
                              delete copy[`${idx}-unitPrice`];
                              return copy;
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        title="Frete deste item (R$) - ao inserir o frete total, o sistema rateia automaticamente pela quantidade"
                        className="w-full h-8 min-w-[72px] bg-slate-50 border border-slate-300 rounded-lg px-1 text-xs text-center font-mono text-amber-700 font-semibold focus:outline-none focus:border-amber-500 focus:bg-white leading-none"
                      />
                      {item.quantity > 1 && item.shippingCost !== undefined && item.shippingCost > 0 && (
                        <div className="text-[10px] text-amber-600 font-semibold font-mono tracking-tight mt-0.5">
                          total R$ {formatCurrencyPtBr(item.shippingCost * item.quantity)}
                        </div>
                      )}
                    </td>

                    {/* Margem Lucro */}
                    <td className="py-2 px-1 w-24 min-w-[88px] text-center">
                      <input
                        type="text"
                        value={
                          editingInputs[`${idx}-markupPercent`] !== undefined
                            ? editingInputs[`${idx}-markupPercent`]
                            : formatPercentPtBr(
                                item.markupPercent !== undefined
                                  ? item.markupPercent
                                  : (item.unitPrice && item.costPrice
                                      ? calculateMarkupFromUnitPrice(item.unitPrice, item.costPrice, item.shippingCost ?? globalShipping, item.taxPercent ?? globalTax)
                                      : globalMarkup)
                              )
                        }
                        onFocus={() => {
                          const markVal = item.markupPercent ?? globalMarkup ?? 0;
                          setEditingInputs(prev => ({
                            ...prev,
                            [`${idx}-markupPercent`]: markVal > 0 ? formatPercentPtBr(markVal) : ''
                          }));
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingInputs(prev => ({ ...prev, [`${idx}-markupPercent`]: val }));
                        }}
                        onBlur={() => {
                          const rawVal = editingInputs[`${idx}-markupPercent`];
                          if (rawVal !== undefined) {
                            const parsed = parsePtBrNumber(rawVal);
                            handleItemChange(idx, 'markupPercent', parsed);
                            setEditingInputs(prev => {
                              const copy = { ...prev };
                              delete copy[`${idx}-markupPercent`];
                              delete copy[`${idx}-unitPrice`];
                              return copy;
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        title="Margem de lucro % sobre o custo"
                        className="w-full h-8 min-w-[68px] bg-slate-50 border border-slate-300 rounded-lg px-1 text-xs text-center font-bold text-sky-700 focus:outline-none focus:border-sky-500 focus:bg-white leading-none"
                      />
                      {(() => {
                        const itemTax = item.taxPercent ?? globalTax ?? 0;
                        const itemBaseCost = (Number(item.costPrice || 0) + Number(item.shippingCost ?? globalShipping ?? 0));
                        const itemNetRevenue = (item.unitPrice || 0) * (1 - (itemTax / 100));
                        const itemUnitProfit = itemNetRevenue - itemBaseCost;
                        const itemTotalProfit = itemUnitProfit * (item.quantity || 1);
                        const isNegative = itemUnitProfit < 0;
                        const effectiveMargin = itemNetRevenue > 0 ? (itemUnitProfit / itemNetRevenue) * 100 : 0;
                        const isPrejuizo = isNegative;
                        const isMargemBaixa = !isNegative && effectiveMargin < 15 && Number(item.unitPrice || 0) > 0;
                        const isMargemExcelente = !isNegative && effectiveMargin >= 25 && Number(item.unitPrice || 0) > 0;

                        if (isPrejuizo) {
                          return (
                            <div
                              className="text-[10px] font-mono font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded px-1.5 py-0.5 mt-1 whitespace-nowrap inline-flex items-center gap-1 shadow-2xs"
                              title={`Atenção: Prejuízo neste item de ${formatBRL(Math.abs(itemTotalProfit))}`}
                            >
                              <span>🚨</span>
                              <span>Prejuízo {formatBRL(itemTotalProfit)}</span>
                            </div>
                          );
                        }

                        if (isMargemBaixa) {
                          return (
                            <div
                              className="text-[10px] font-mono font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 mt-1 whitespace-nowrap inline-flex items-center gap-1 shadow-2xs"
                              title={`Margem líquida apertada: ${effectiveMargin.toFixed(1)}% | Lucro: ${formatBRL(itemTotalProfit)}`}
                            >
                              <span>⚠️</span>
                              <span>{effectiveMargin.toFixed(0)}% (+{formatBRL(itemTotalProfit)})</span>
                            </div>
                          );
                        }

                        return (
                          <div
                            className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded mt-1 whitespace-nowrap inline-flex items-center gap-1 border shadow-2xs ${
                              isMargemExcelente 
                                ? 'text-emerald-800 bg-emerald-50 border-emerald-200' 
                                : 'text-teal-800 bg-teal-50/70 border-teal-200'
                            }`}
                            title={`Margem Líquida Saudável: ${effectiveMargin.toFixed(1)}% | Lucro Total: ${formatBRL(itemTotalProfit)}`}
                          >
                            <span>{isMargemExcelente ? '✨' : '✓'}</span>
                            <span>+{formatBRL(itemTotalProfit)} ({effectiveMargin.toFixed(0)}%)</span>
                          </div>
                        );
                      })()}
                    </td>

                    {/* Preço Unitário */}
                    <td className="py-2 px-1 w-28 min-w-[96px] text-center">
                      <input
                        type="text"
                        value={
                          editingInputs[`${idx}-unitPrice`] !== undefined
                            ? editingInputs[`${idx}-unitPrice`]
                            : formatCurrencyPtBr(item.unitPrice)
                        }
                        onFocus={() => {
                          setEditingInputs(prev => ({
                            ...prev,
                            [`${idx}-unitPrice`]: item.unitPrice > 0 ? formatCurrencyPtBr(item.unitPrice) : ''
                          }));
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingInputs(prev => ({ ...prev, [`${idx}-unitPrice`]: val }));
                        }}
                        onBlur={() => {
                          const rawVal = editingInputs[`${idx}-unitPrice`];
                          if (rawVal !== undefined) {
                            const parsed = parsePtBrNumber(rawVal);
                            handleItemChange(idx, 'unitPrice', parsed);
                            setEditingInputs(prev => {
                              const copy = { ...prev };
                              delete copy[`${idx}-unitPrice`];
                              delete copy[`${idx}-markupPercent`];
                              return copy;
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            if (idx === currentQuote.items.length - 1) {
                              e.preventDefault();
                              handleAddItem();
                            } else {
                              (e.target as HTMLInputElement).blur();
                            }
                          }
                        }}
                        className="w-full h-8 min-w-[80px] bg-slate-50 border border-slate-300 rounded-lg px-1 text-xs text-center font-bold text-slate-900 font-mono focus:outline-none focus:border-sky-500 focus:bg-white leading-none"
                      />
                    </td>

                    {/* Preço Total do Item */}
                    <td className="py-2 px-1 w-26 min-w-[90px] text-center font-bold text-emerald-700 font-mono text-xs whitespace-nowrap pt-4">
                      R$ {formatCurrencyPtBr(Number(((item.unitPrice || 0) * (item.quantity || 1)).toFixed(2)))}
                    </td>

                    <td className="py-2 px-1 w-14 min-w-[56px] text-center pt-3">
                      <div className="flex items-center justify-center gap-0.5">
                        <div className="flex flex-col gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleMoveItemUp(idx)}
                            disabled={idx === 0}
                            className="text-slate-400 hover:text-sky-600 disabled:opacity-20 p-0.5 rounded hover:bg-sky-50 transition"
                            title="Mover para cima"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveItemDown(idx)}
                            disabled={idx === currentQuote.items.length - 1}
                            className="text-slate-400 hover:text-sky-600 disabled:opacity-20 p-0.5 rounded hover:bg-sky-50 transition"
                            title="Mover para baixo"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDuplicateItem(idx)}
                          className="text-slate-400 hover:text-sky-600 p-1 rounded-md hover:bg-sky-50 transition inline-flex items-center justify-center"
                          title="Duplicar este item (clone)"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          className="text-slate-400 hover:text-red-500 p-1 rounded-md hover:bg-red-50 transition inline-flex items-center justify-center"
                          title="Remover Item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>

                  </tr>

                  {/* Barra de utilidades: estende-se abaixo da descrição, Qtd e Unidade em linha única sem esticar a tabela */}
                  <tr
                      className={`transition ${
                        selectedItemIds.includes(item.id)
                          ? 'bg-sky-50/50 hover:bg-sky-50/80'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-0 px-1"></td>
                      <td colSpan={9} className="pt-0 pb-2.5 px-2">
                        <div className="flex items-center flex-nowrap gap-2 pl-0.5 text-[10px] whitespace-nowrap overflow-x-auto no-scrollbar py-0.5">
                          {/* 1. Foto na proposta & Trocar Foto */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            <label className="inline-flex items-center gap-1.5 text-slate-700 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-lg cursor-pointer select-none transition">
                              <input
                                type="checkbox"
                                checked={!!item.showImage}
                                onChange={(e) => handleItemChange(idx, 'showImage', e.target.checked)}
                                className="rounded text-sky-600 focus:ring-sky-500 w-3.5 h-3.5"
                              />
                              <span className="font-semibold text-[10px]">Foto na proposta</span>
                            </label>

                            <button
                              type="button"
                              onClick={() => setWebImagePickerItem({
                                type: 'quote_item',
                                itemId: item.id,
                                itemIndex: idx,
                                productName: item.name || `Item ${item.itemNumber || idx + 1}`,
                                currentImageUrl: item.imageUrl
                              })}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2 py-0.5 rounded-lg transition cursor-pointer whitespace-nowrap shrink-0 shadow-2xs"
                              title="Pesquisar e escolher foto comercial deste produto na web"
                            >
                              <Camera className="w-3 h-3 text-sky-600" />
                              <span>{item.imageUrl ? 'Trocar Foto' : 'Pesquisar Foto'}</span>
                            </button>
                          </div>

                          {/* Divisor vertical suave */}
                          <div className="h-4 w-px bg-slate-200 shrink-0 hidden sm:block" />

                          {/* 2. Alternador Aa (Maiúscula / Minúscula) */}
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleCycleItemTextCase(idx, item.id)}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-700 bg-slate-50 hover:bg-sky-50 border border-slate-200 hover:border-sky-200 px-2 py-0.5 rounded-lg transition cursor-pointer shrink-0"
                            title="Alternar maiúsculas/minúsculas da palavra sob o cursor, da seleção ou do nome completo"
                          >
                            <span className="font-serif font-bold text-xs tracking-tight text-sky-700">Aa</span>
                          </button>

                          {/* 3. Salvar/Revisar no Catálogo (Ficha) */}
                          {onSaveToCatalog && (
                            <button
                              type="button"
                              onClick={() => handleOpenCatalogReviewModal(item)}
                              title="Cadastrar ou revisar foto, NCM, SKU e ficha técnica no Catálogo Geral"
                              className={`text-[10px] font-semibold inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border transition cursor-pointer whitespace-nowrap shrink-0 ${savedCatalogIds[item.id]
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-50 hover:bg-sky-50 hover:text-sky-700 hover:border-sky-200 text-slate-600 border-slate-200'
                              }`}
                            >
                              {savedCatalogIds[item.id] ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600" />
                                  <span>Salvo</span>
                                </>
                              ) : (
                                <>
                                  <Package className="w-3 h-3 text-slate-500" />
                                  <span>Ficha</span>
                                </>
                              )}
                            </button>
                          )}

                          {/* 4. Pílula Única Integrada de Fornecedor & Link de Compra */}
                          {(() => {
                            const rawItemUrl = (item.sourceUrl || '').trim();
                            const catalogMatchForLink = !rawItemUrl ? products.find(p =>
                              (item.productId && p.id === item.productId) ||
                              (item.partNumber && p.partNumber && item.partNumber.trim().length >= 3 && p.partNumber.trim().toLowerCase() === item.partNumber.trim().toLowerCase()) ||
                              (item.name && p.name && normalizeSearchText(p.name) === normalizeSearchText(item.name))
                            ) : undefined;
                            const candidateUrl = rawItemUrl || (catalogMatchForLink?.sourceUrl || '').trim();
                            const candidateSupplier = item.supplier || catalogMatchForLink?.supplier || '';

                            const reconciled = reconcileSupplierAndProductUrl(
                              item.name,
                              candidateSupplier,
                              candidateUrl
                            );
                            const isSavedNonSearchUrl = Boolean(
                              candidateUrl &&
                              !candidateUrl.toLowerCase().includes('google.com/search') &&
                              !candidateUrl.toLowerCase().includes('google.com.br/search')
                            );
                            const resolvedSavedUrl = isSavedNonSearchUrl
                              ? (candidateUrl.startsWith('http://') || candidateUrl.startsWith('https://') ? candidateUrl : `https://${candidateUrl}`)
                              : '';

                            const effectiveUrl = (reconciled.sourceUrl && !reconciled.isSearchFallback)
                              ? reconciled.sourceUrl
                              : (resolvedSavedUrl || reconciled.sourceUrl || (
                                  candidateSupplier && candidateSupplier.trim() !== ''
                                    ? buildStoreSearchUrl(candidateSupplier, item.rawSearchQuery || item.name)
                                    : `https://www.google.com/search?q=${encodeURIComponent(item.rawSearchQuery || item.name)}&tbm=shop`
                                ));
                            const hasExactLink = Boolean(
                              (reconciled.sourceUrl && !reconciled.isSearchFallback) ||
                              isSavedNonSearchUrl
                            );
                            const targetStore = candidateSupplier || reconciled.supplier || (resolvedSavedUrl ? extractStoreNameFromUrl(resolvedSavedUrl) : '') || (hasExactLink ? 'Link Salvo' : '');

                            if (targetStore && hasExactLink) {
                              return (
                                <a
                                  href={sanitizeExternalUrl(effectiveUrl)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => openInNewWindow(effectiveUrl, e)}
                                  className="inline-flex items-center gap-1 text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-lg font-bold transition text-[10px] whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
                                  title={`Abrir link direto do produto em ${targetStore} em nova janela`}
                                >
                                  <Building className="w-3 h-3 text-emerald-600" />
                                  <span>{targetStore}</span>
                                  <ExternalLink className="w-2.5 h-2.5 text-emerald-600" />
                                </a>
                              );
                            }

                            if (targetStore) {
                              return (
                                <a
                                  href={sanitizeExternalUrl(effectiveUrl)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => openInNewWindow(effectiveUrl, e)}
                                  className="inline-flex items-center gap-1 text-sky-800 hover:text-sky-950 bg-sky-50 hover:bg-sky-100 border border-sky-300 px-2 py-0.5 rounded-lg font-bold transition text-[10px] whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
                                  title={`Buscar produto no site oficial de ${targetStore} em nova janela (sem risco de 404)`}
                                >
                                  <Building className="w-3 h-3 text-sky-600" />
                                  <span>{targetStore}</span>
                                  <ExternalLink className="w-2.5 h-2.5 text-sky-600" />
                                </a>
                              );
                            }

                            return (
                              <a
                                href={sanitizeExternalUrl(effectiveUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => openInNewWindow(effectiveUrl, e)}
                                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-300 px-2 py-0.5 rounded-lg font-medium transition text-[10px] whitespace-nowrap shrink-0 cursor-pointer"
                                title="Produto sem link direto! Clique para buscar no Google Shopping em nova janela"
                              >
                                <Search className="w-3 h-3 text-slate-500" />
                                <span>Buscar na Web</span>
                              </a>
                            );
                          })()}

                          {/* Divisor vertical suave */}
                          <div className="h-4 w-px bg-slate-200 shrink-0 hidden sm:block" />

                          {/* 5. Toggle Opcional / Upgrade */}
                          <button
                            type="button"
                            onClick={() => handleToggleOptionalItem(item.id)}
                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg border transition cursor-pointer whitespace-nowrap shrink-0 ${
                              item.isOptional
                                ? 'bg-purple-100 text-purple-800 border-purple-300 shadow-2xs'
                                : 'bg-slate-50 hover:bg-purple-50 text-slate-600 hover:text-purple-700 border-slate-200 hover:border-purple-200'
                            }`}
                            title={item.isOptional ? 'Item marcado como Opcional / Upgrade. Não soma no total principal da proposta.' : 'Marcar item como Opcional / Upgrade (destacado e separado sem inflar o total)'}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${item.isOptional ? 'bg-purple-600' : 'bg-slate-400'}`}></span>
                            <span>{item.isOptional ? '✓ Opcional' : '+ Opcional'}</span>
                          </button>

                          {/* 6. WhatsApp */}
                          <button
                            type="button"
                            onClick={() => {
                              const text = buildSingleItemWhatsAppText(item, idx);
                              navigator.clipboard?.writeText(text);
                              setCopiedItemRowId(item.id);
                              setTimeout(() => setCopiedItemRowId(null), 2000);
                            }}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-0.5 rounded-lg transition cursor-pointer whitespace-nowrap shrink-0"
                            title="Copiar texto formatado deste item para WhatsApp"
                          >
                            <Share2 className="w-2.5 h-2.5 text-emerald-600" />
                            <span>{copiedItemRowId === item.id ? '✓ Copiado!' : 'WhatsApp'}</span>
                          </button>

                          {/* Memória de Último Preço do Cliente */}
                          {(() => {
                            const lastPrice = findLastClientPrice(item);
                            if (!lastPrice) return null;
                            const daysText = (!lastPrice.daysAgo || lastPrice.daysAgo <= 0 || isNaN(lastPrice.daysAgo))
                              ? 'hoje'
                              : `há ${lastPrice.daysAgo}d`;
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  handleItemChange(idx, 'unitPrice', lastPrice.lastUnitPrice);
                                  setEditingInputs(prev => {
                                    const copy = { ...prev };
                                    delete copy[`${idx}-unitPrice`];
                                    delete copy[`${idx}-markupPercent`];
                                    return copy;
                                  });
                                }}
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded-md transition cursor-pointer whitespace-nowrap shrink-0"
                                title={`Última venda/cotação para ${currentQuote.clientCompany} (${lastPrice.quoteCode}). Clique para aplicar ${formatBRL(lastPrice.lastUnitPrice)}.`}
                              >
                                <History className="w-2.5 h-2.5 text-amber-600" />
                                <span>Último p/ cliente: {formatBRL(lastPrice.lastUnitPrice)} ({daysText})</span>
                              </button>
                            );
                          })()}
                        </div>
                      </td>
                    </tr>
                </React.Fragment>
              ))
              )}
            </tbody>
            {currentQuote.items.length > 0 && (
              <tfoot className="bg-slate-50 font-bold border-t border-slate-200 text-xs">
                <tr>
                  <td colSpan={7} className="p-3 text-right text-slate-600 -[10px]">
                    Total Geral da Proposta:
                  </td>
                  <td colSpan={2} className="p-3 text-right text-emerald-700 text-sm font-mono font-extrabold">
                    R$ {currentQuote.totalAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Commercial Terms & Conditions (Sanfona Retrátil com Resumo) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
        <div 
          onClick={() => setIsCommercialConditionsOpen(prev => !prev)}
          className="flex items-center justify-between cursor-pointer select-none group"
        >
          <div className="flex items-center gap-2.5 flex-wrap">
            <Calendar className="w-4 h-4 text-sky-600" />
            <h3 className="text-sm font-bold text-slate-900 group-hover:text-sky-700 transition">
              Condições Gerais de Fornecimento
            </h3>
            {/* Chips de Resumo Visual quando recolhido */}
            <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
              <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-semibold">
                ⏳ {extractValidityDaysNumber(currentQuote.validityDays)} dias validade
              </span>
              <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-semibold">
                💳 {currentQuote.paymentTerms?.split('.')[0] || 'Faturado'}
              </span>
              <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-semibold">
                🚚 {extractDeliveryDaysNumber(currentQuote.deliveryDays)} dias entrega
              </span>
              <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-semibold">
                🛡️ {extractWarrantyMonthsNumber(currentQuote.warrantyTerms)}m ({extractWarrantyType(currentQuote.warrantyTerms) === 'autorizada' ? 'Autorizada' : 'Balcão'})
              </span>
              {!shouldDisplayShippingInProposal(currentQuote) ? (
                <span className="bg-amber-50 text-amber-700 border border-amber-200/80 px-2 py-0.5 rounded-md font-semibold">
                  📦 Frete oculto
                </span>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 group-hover:text-sky-600 transition"
            title={isCommercialConditionsOpen ? "Recolher condições gerais" : "Expandir condições gerais"}
          >
            {isCommercialConditionsOpen ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>

        {isCommercialConditionsOpen && (
          <div className="space-y-4 pt-1 animate-in fade-in duration-150">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              {/* Validade da Proposta */}
          <div className="space-y-1.5">
            <div className="h-7 flex items-center justify-between">
              <label className="block text-slate-600 font-medium">Validade da Proposta</label>
              <span className="text-xs font-bold text-sky-700 font-mono">
                {extractValidityDaysNumber(currentQuote.validityDays)} dias
              </span>
            </div>
            <div className="h-7 flex items-center gap-1.5 flex-wrap">
              {[2, 3, 5, 7, 10, 15, 30].map(days => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setCurrentQuote(prev => ({
                    ...prev,
                    validityDays: formatValidityDaysText(days)
                  }))}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${extractValidityDaysNumber(currentQuote.validityDays) === days
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                >
                  {days}d
                </button>
              ))}
            </div>
            <DebouncedTextInput
              value={currentQuote.validityDays}
              onCommit={(val) => setCurrentQuote(prev => ({ ...prev, validityDays: val }))}
              className="w-full h-9 bg-slate-50 border border-slate-300 rounded-xl px-3 text-slate-800 focus:outline-none focus:border-sky-500 text-xs font-medium"
            />
          </div>

          {/* Condições de Pagamento */}
          <div className="space-y-1.5">
            <div className="h-7 flex items-center justify-between">
              <label className="block text-slate-600 font-medium">Condições de Pagamento</label>
              <span className="text-xs font-bold text-sky-700 font-mono">
                {currentQuote.paymentTerms?.toLowerCase().includes('faturado')
                  ? 'Faturado'
                  : currentQuote.paymentTerms?.toLowerCase().includes('vista')
                    ? 'À vista'
                    : `${extractPaymentDaysNumber(currentQuote.paymentTerms)} dias`}
              </span>
            </div>
            <div className="h-7 flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setCurrentQuote(prev => ({
                  ...prev,
                  paymentTerms: 'Faturado.'
                }))}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${currentQuote.paymentTerms?.toLowerCase().includes('faturado')
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                  }`}
              >
                Faturado
              </button>
              <button
                type="button"
                onClick={() => setCurrentQuote(prev => ({
                  ...prev,
                  paymentTerms: 'À vista.'
                }))}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${currentQuote.paymentTerms?.toLowerCase().includes('vista')
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                  }`}
              >
                À vista
              </button>
              {[15, 21, 28, 30, 45, 60].map(days => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setCurrentQuote(prev => ({
                    ...prev,
                    paymentTerms: formatPaymentTermsDays(days)
                  }))}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${!currentQuote.paymentTerms?.toLowerCase().includes('vista') && !currentQuote.paymentTerms?.toLowerCase().includes('faturado') && extractPaymentDaysNumber(currentQuote.paymentTerms) === days
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                >
                  {days}d
                </button>
              ))}
            </div>
            <DebouncedTextInput
              value={currentQuote.paymentTerms}
              onCommit={(val) => setCurrentQuote(prev => ({ ...prev, paymentTerms: val }))}
              className="w-full h-9 bg-slate-50 border border-slate-300 rounded-xl px-3 text-slate-800 focus:outline-none focus:border-sky-500 text-xs font-medium"
            />
          </div>

          {/* Prazo de Entrega */}
          <div className="space-y-1.5">
            <div className="h-7 flex items-center justify-between">
              <label className="block text-slate-600 font-medium">Prazo de Entrega (Dias Úteis)</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDeliveryException(prev => !prev)}
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md border transition flex items-center gap-1 cursor-pointer ${
                    showDeliveryException
                      ? 'bg-amber-600 text-white border-amber-700 shadow-2xs'
                      : exceptionItemNumbers.length > 0
                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                  }`}
                  title="Configurar prazo diferente para itens específicos"
                >
                  <span>⚡ {showDeliveryException ? 'Ocultar Exceção' : (exceptionItemNumbers.length > 0 ? `Exceção ativa (${exceptionItemNumbers.length})` : '+ Regra de Exceção')}</span>
                </button>
                <span className="text-xs font-bold text-sky-700 font-mono">
                  {extractDeliveryDaysNumber(currentQuote.deliveryDays)} dias
                </span>
              </div>
            </div>

            {/* Dias gerais da proposta */}
            <div className="min-h-7 flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] text-slate-400 font-medium mr-0.5">Padrão:</span>
              {[3, 5, 7, 10, 15, 20, 30].map(days => (
                <button
                  key={days}
                  type="button"
                  onClick={() => {
                    setCustomDeliveryDaysInput('');
                    const phrase = exceptionItemNumbers.length > 0
                      ? formatDeliveryDaysWithException(days, exceptionItemNumbers, exceptionDays)
                      : formatDeliveryDaysText(days);
                    setCurrentQuote(prev => ({
                      ...prev,
                      deliveryDays: phrase
                    }));
                  }}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                    extractDeliveryDaysNumber(currentQuote.deliveryDays) === days && !customDeliveryDaysInput
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                  }`}
                >
                  {days}d
                </button>
              ))}

              {/* Separador e Campo Editável para prazo personalizado */}
              <span className="w-px h-3.5 bg-slate-200 mx-0.5" />
              <div className="inline-flex items-center gap-1">
                <span className="text-[10px] text-slate-400 font-medium">Outro:</span>
                {(() => {
                  const currentExtracted = extractDeliveryDaysNumber(currentQuote.deliveryDays);
                  const isStandard = [3, 5, 7, 10, 15, 20, 30].includes(currentExtracted);
                  const displayVal = customDeliveryDaysInput !== ''
                    ? customDeliveryDaysInput
                    : (!isStandard && currentExtracted > 0 ? String(currentExtracted) : '');
                  const isCustomActive = Boolean(customDeliveryDaysInput || (!isStandard && currentExtracted > 0));

                  return (
                    <div className="relative inline-flex items-center">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={displayVal}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '');
                          setCustomDeliveryDaysInput(raw);
                          const num = parseInt(raw, 10);
                          if (num && num > 0) {
                            const phrase = exceptionItemNumbers.length > 0
                              ? formatDeliveryDaysWithException(num, exceptionItemNumbers, exceptionDays)
                              : formatDeliveryDaysText(num);
                            setCurrentQuote(prev => ({
                              ...prev,
                              deliveryDays: phrase
                            }));
                          }
                        }}
                        className={`w-14 h-6 px-1.5 text-center text-[10px] font-bold font-mono rounded-lg border transition ${
                          isCustomActive
                            ? 'bg-sky-50 border-sky-500 text-sky-800 shadow-2xs ring-1 ring-sky-200'
                            : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700 focus:border-sky-500 focus:ring-1 focus:ring-sky-200'
                        }`}
                        title="Digite qualquer prazo em dias úteis caso o frete/fornecedor varie"
                      />
                      <span className="text-[10px] text-slate-500 font-bold ml-1">dias</span>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Painel de Regra de Exceção por Itens */}
            {showDeliveryException && (
              <div className="p-3 bg-amber-50/80 border border-amber-200/90 rounded-xl space-y-2 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                    <span>⚠️ Regra de Exceção:</span>
                    <span className="font-normal text-amber-800">Escolha quais itens terão prazo diferente</span>
                  </span>
                  {exceptionItemNumbers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setExceptionItemNumbers([]);
                        const stdDays = extractDeliveryDaysNumber(currentQuote.deliveryDays);
                        setCurrentQuote(prev => ({
                          ...prev,
                          deliveryDays: formatDeliveryDaysText(stdDays)
                        }));
                      }}
                      className="text-[10px] text-amber-800 hover:underline font-semibold"
                    >
                      Limpar exceção
                    </button>
                  )}
                </div>

                {/* Seleção dos itens */}
                {currentQuote.items && currentQuote.items.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {currentQuote.items.map((it, idx) => {
                      const itemNum = it.itemNumber || idx + 1;
                      const isSelected = exceptionItemNumbers.includes(itemNum);
                      const shortName = it.name ? (it.name.length > 25 ? `${it.name.slice(0, 25)}...` : it.name) : `Item ${itemNum}`;

                      return (
                        <button
                          key={it.id || idx}
                          type="button"
                          onClick={() => {
                            const newSelection = isSelected
                              ? exceptionItemNumbers.filter(n => n !== itemNum)
                              : [...exceptionItemNumbers, itemNum];
                            setExceptionItemNumbers(newSelection);

                            const stdDays = extractDeliveryDaysNumber(currentQuote.deliveryDays);
                            const phrase = newSelection.length > 0
                              ? formatDeliveryDaysWithException(stdDays, newSelection, exceptionDays)
                              : formatDeliveryDaysText(stdDays);

                            setCurrentQuote(prev => ({
                              ...prev,
                              deliveryDays: phrase
                            }));
                          }}
                          className={`text-[10px] px-2.5 py-1 rounded-lg border font-medium transition flex items-center gap-1.5 cursor-pointer ${
                            isSelected
                              ? 'bg-amber-600 text-white border-amber-700 font-bold shadow-2xs'
                              : 'bg-white hover:bg-amber-100/70 text-slate-700 border-amber-200'
                          }`}
                        >
                          <span className="w-4 h-4 rounded-full bg-white/20 flex items-center justify-center text-[10px]">
                            {itemNum}
                          </span>
                          <span>{shortName}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[10px] text-amber-700 italic">Adicione produtos na cotação para selecionar os itens da exceção.</p>
                )}

                {/* Prazo para os itens selecionados */}
                <div className="flex items-center gap-2 pt-1 border-t border-amber-200/60 flex-wrap">
                  <span className="text-[10px] font-bold text-amber-900">Prazo dos itens selecionados:</span>
                  {[5, 10, 15, 20, 25, 30, 45].map(d => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setExceptionDays(d);
                        const stdDays = extractDeliveryDaysNumber(currentQuote.deliveryDays);
                        if (exceptionItemNumbers.length > 0) {
                          setCurrentQuote(prev => ({
                            ...prev,
                            deliveryDays: formatDeliveryDaysWithException(stdDays, exceptionItemNumbers, d)
                          }));
                        }
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                        exceptionDays === d
                          ? 'bg-amber-700 text-white shadow-2xs'
                          : 'bg-white text-amber-900 border border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                  <div className="relative inline-block w-16">
                    <input
                      type="number"
                      min="1"
                      max="90"
                      value={exceptionDays}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10) || 1;
                        setExceptionDays(val);
                        const stdDays = extractDeliveryDaysNumber(currentQuote.deliveryDays);
                        if (exceptionItemNumbers.length > 0) {
                          setCurrentQuote(prev => ({
                            ...prev,
                            deliveryDays: formatDeliveryDaysWithException(stdDays, exceptionItemNumbers, val)
                          }));
                        }
                      }}
                      className="w-full bg-white border border-amber-300 rounded px-2 py-0.5 text-center text-xs font-bold text-amber-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>
            )}

            <input
              type="text"
              value={currentQuote.deliveryDays}
              onChange={(e) => setCurrentQuote(prev => ({ ...prev, deliveryDays: e.target.value }))}
              className="w-full h-9 bg-slate-50 border border-slate-300 rounded-xl px-3 text-slate-800 focus:outline-none focus:border-sky-500 text-xs font-medium"
            />
          </div>

          {/* Termos de Garantia */}
          <div className="space-y-1.5">
            <div className="h-7 flex items-center justify-between">
              <label className="block text-slate-600 font-medium">Termos de Garantia</label>
              <span className="text-xs font-bold text-sky-700 font-mono">
                {extractWarrantyMonthsNumber(currentQuote.warrantyTerms)} meses • {extractWarrantyType(currentQuote.warrantyTerms) === 'autorizada' ? 'Rede Autorizada' : 'Balcão'}
              </span>
            </div>

            {/* Modalidade e Meses na mesma linha para alinhamento perfeito */}
            <div className="h-7 flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  const months = extractWarrantyMonthsNumber(currentQuote.warrantyTerms);
                  setCurrentQuote(prev => ({
                    ...prev,
                    warrantyTerms: formatWarrantyMonthsText(months, 'balcao')
                  }));
                }}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                  extractWarrantyType(currentQuote.warrantyTerms) === 'balcao'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                }`}
              >
                Balcão
              </button>
              <button
                type="button"
                onClick={() => {
                  const months = extractWarrantyMonthsNumber(currentQuote.warrantyTerms);
                  setCurrentQuote(prev => ({
                    ...prev,
                    warrantyTerms: formatWarrantyMonthsText(months, 'autorizada')
                  }));
                }}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                  extractWarrantyType(currentQuote.warrantyTerms) === 'autorizada'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                }`}
              >
                Autorizada
              </button>
              <div className="h-3.5 w-px bg-slate-200 mx-0.5"></div>
              {[1, 3, 6, 12, 24, 36].map(months => {
                const isSelected = extractWarrantyMonthsNumber(currentQuote.warrantyTerms) === months;
                return (
                  <button
                    key={months}
                    type="button"
                    onClick={() => {
                      const type = extractWarrantyType(currentQuote.warrantyTerms);
                      setCurrentQuote(prev => ({
                        ...prev,
                        warrantyTerms: formatWarrantyMonthsText(months, type)
                      }));
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                      isSelected
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    {months}m
                  </button>
                );
              })}
            </div>
            <DebouncedTextInput
              value={currentQuote.warrantyTerms}
              onCommit={(val) => setCurrentQuote(prev => ({ ...prev, warrantyTerms: val }))}
              className="w-full h-9 bg-slate-50 border border-slate-300 rounded-xl px-3 text-slate-800 focus:outline-none focus:border-sky-500 text-xs font-medium"
            />
          </div>

          {/* Cláusula de Frete */}
          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-600 font-medium flex items-center gap-1 text-xs">
                <Truck className="w-3.5 h-3.5 text-sky-600" />
                <span>Cláusula de Frete</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer select-none text-xs font-semibold text-slate-600 hover:text-slate-900">
                <input
                  type="checkbox"
                  checked={shouldDisplayShippingInProposal(currentQuote)}
                  onChange={(e) => setCurrentQuote(prev => ({
                    ...prev,
                    showShippingInProposal: e.target.checked
                  }))}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500 h-3.5 w-3.5 cursor-pointer"
                />
                <span>Exibir na proposta</span>
              </label>
            </div>
            <DebouncedTextInput
              disabled={!shouldDisplayShippingInProposal(currentQuote)}
              value={currentQuote.shippingTerms || `Frete incluso p/ ${currentQuote.deliveryLocation || 'Brasília'}.`}
              onCommit={(val) => setCurrentQuote(prev => ({ ...prev, shippingTerms: val }))}
              className={`w-full border rounded-xl px-3 py-2 font-medium text-xs transition ${
                !shouldDisplayShippingInProposal(currentQuote)
                  ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                  : 'bg-slate-50 border border-slate-300 text-slate-800 focus:outline-none focus:border-sky-500'
              }`}
            />
          </div>

          {/* Observações da Proposta (Amplo e Multilinha) */}
          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-slate-700 font-bold flex items-center gap-1.5 text-xs">
                <FileText className="w-4 h-4 text-sky-600" />
                <span>Observações na Proposta</span>
              </label>
              {(currentQuote.observations || currentQuote.notes) && (
                <button
                  type="button"
                  onClick={() => setCurrentQuote(prev => ({ ...prev, observations: '', notes: '' }))}
                  className="text-[10px] text-slate-400 hover:text-rose-600 font-medium transition cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>
            <DebouncedTextarea
              rows={3}
              value={currentQuote.observations || currentQuote.notes || ''}
              onCommit={(val) => {
                setCurrentQuote(prev => ({
                  ...prev,
                  observations: val,
                  notes: val
                }));
              }}
              className="w-full min-h-[85px] bg-slate-50 border border-slate-300 hover:border-slate-400 focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-100 rounded-xl px-3.5 py-2.5 text-slate-900 font-bold text-xs leading-relaxed transition resize-y"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100">
          {!isOpeningTextOpen ? (
            <button
              type="button"
              onClick={() => setIsOpeningTextOpen(true)}
              className="text-xs font-semibold text-slate-500 hover:text-sky-600 flex items-center gap-1.5 transition cursor-pointer"
            >
              <span>✎ Personalizar texto de abertura da proposta</span>
              <span className="text-[10px] text-slate-400 font-normal truncate max-w-md hidden sm:inline">
                ({currentQuote.openingText ? `${currentQuote.openingText.slice(0, 55)}...` : 'Padrão formal ativo'})
              </span>
            </button>
          ) : (
            <div className="space-y-1.5 animate-in fade-in duration-150">
              <div className="flex items-center justify-between">
                <label className="block text-slate-600 font-medium text-xs">Parágrafo de Abertura da Proposta</label>
                <button
                  type="button"
                  onClick={() => setIsOpeningTextOpen(false)}
                  className="text-xs text-slate-400 hover:text-slate-600 font-medium cursor-pointer"
                >
                  Recolher ▲
                </button>
              </div>
              <textarea
                rows={2}
                value={
                  (!currentQuote.openingText || currentQuote.openingText.trim() === 'Em atenção...' || currentQuote.openingText.trim() === 'Em atenção' || currentQuote.openingText.trim().startsWith('Em atenção ao que foi solicitado'))
                    ? ((settings.defaultOpeningText && settings.defaultOpeningText.trim() !== 'Em atenção...' && settings.defaultOpeningText.trim() !== 'Em atenção' && !settings.defaultOpeningText.trim().startsWith('Em atenção ao que foi solicitado'))
                        ? settings.defaultOpeningText
                        : 'Em atenção à solicitação de Vossa Senhoria, temos a grata satisfação de submeter à apreciação a nossa proposta de preços para fornecimento dos produtos relacionados a seguir:')
                    : currentQuote.openingText
                }
                onChange={(e) => setCurrentQuote(prev => ({ ...prev, openingText: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-sky-500 font-medium"
              />
            </div>
          )}
        </div>
      </div>
    )}
  </div>

      {/* Modal Unificado de Verificação Geral e Edição do Produto (Catálogo / NCM) */}
      {isCatalogModalOpen && catalogReviewProduct && (
        <ProductEditModal
          isOpen={isCatalogModalOpen}
          onClose={() => {
            setIsCatalogModalOpen(false);
            setCatalogReviewProduct(null);
            setTargetQuoteItemId(null);
          }}
          product={catalogReviewProduct}
          initialShippingCost={
            targetQuoteItemId
              ? (currentQuote.items.find(it => it.id === targetQuoteItemId)?.shippingCost ?? globalShipping)
              : 0
          }
          showShippingFields={true}
          products={products}
          availableUnits={availableUnits}
          onAddUnit={(newUnit) => {
            saveRegisteredUnit(newUnit);
            setRegisteredUnits(getRegisteredUnits());
          }}
          availableCategories={availableCategories}
          onAddCategory={(newCat) => {
            saveRegisteredCategory(newCat);
            setRegisteredCategories(getRegisteredCategories());
          }}
          title="Dados do Produto"
          subtitle="Revise os dados comerciais, foto e descrição. Depois de salvar o produto já entrará na base de dados."
          saveButtonText="Salvar"
          saveButtonTitle="Salvar"
          onSave={(finalProd, shippingCost) => {
            handleSaveProductFromReviewModal(finalProd, shippingCost);
          }}
        />
      )}

      {/* Modal de Zoom da Foto no Meio da Tela (Fiel à Referência Visual) */}
      {zoomedImage && (
        <div 
          className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setZoomedImage(null)}
        >
          <div 
            className="relative bg-white rounded-3xl pt-6 pb-7 px-6 sm:px-8 shadow-2xl max-w-md sm:max-w-lg w-full flex flex-col items-center animate-scaleIn border border-slate-100/80"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Botão X discreto no canto superior direito exatamente como na foto */}
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="absolute top-4 right-4 text-stone-500 hover:text-stone-800 transition p-1 cursor-pointer"
              title="Fechar (Esc)"
            >
              <X className="w-5 h-5 stroke-[2.2]" />
            </button>

            {/* Cabeçalho de Texto Fiel: Nome em negrito pesado escuro e subtítulo estilizado */}
            <div className="text-center px-4 pt-1 pb-5 w-full">
              <h2 className="text-base sm:text-lg font-black text-[#261f18] uppercase tracking-wide leading-tight font-sans">
                {zoomedImage.title}
              </h2>
              <p className="text-xs sm:text-xs font-bold text-[#5c3e1e] uppercase tracking-widest mt-1.5 font-sans">
                {zoomedImage.itemNumber ? `ITEM ${zoomedImage.itemNumber} • ESPECIFICAÇÃO TÉCNICA` : 'ESPECIFICAÇÃO TÉCNICA'}
              </p>
            </div>

            {/* Moldura Quadrada com Bordas Arredondadas e Borda Dourada Elegante */}
            <div className="relative w-72 h-72 sm:w-84 sm:h-84 md:w-96 md:h-96 rounded-2xl overflow-hidden border-[3px] border-[#e59b12] shadow-md bg-white flex items-center justify-center p-3 my-2">
              <img
                src={zoomedImage.url}
                alt={zoomedImage.title}
                className="max-w-full max-h-full object-contain rounded-xl select-none"
              />
            </div>

            {/* Botão Fechar Retangular Clássico com borda fina e cantos levemente arredondados */}
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setZoomedImage(null)}
                className="px-8 py-2 bg-white hover:bg-stone-50 text-[#3d2b1f] border border-[#cfc8be] rounded-md text-xs sm:text-xs font-semibold transition cursor-pointer active:scale-95 shadow-2xs"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Validação Pré-Envio / Checklist Antifalhas */}
      {validationModal.isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            className="bg-white border border-slate-200 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-scaleIn"
          >
            <div className="p-5 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                  validationModal.issues.some(i => i.type === 'error')
                    ? 'bg-rose-100 text-rose-600'
                    : 'bg-amber-100 text-amber-700'
                }`}>
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Checklist Antifalhas da Proposta</h3>
                  <p className="text-xs text-slate-500">
                    {validationModal.issues.some(i => i.type === 'error')
                      ? 'Corrija os pontos críticos abaixo antes de prosseguir'
                      : 'Revise os alertas recomendados antes de enviar ao cliente'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setValidationModal(prev => ({ ...prev, isOpen: false }))}
                className="p-1 hover:bg-slate-200 rounded-lg text-slate-400 hover:text-slate-600 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-2.5">
              {validationModal.issues.map((issue, i) => (
                <div
                  key={i}
                  className={`p-3 rounded-xl border flex items-start gap-3 text-xs leading-relaxed ${
                    issue.type === 'error'
                      ? 'bg-rose-50/80 border-rose-200 text-rose-900'
                      : 'bg-amber-50/80 border-amber-200 text-amber-900'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                    issue.type === 'error' ? 'bg-rose-500' : 'bg-amber-500'
                  }`} />
                  <span className="font-medium flex-1">{issue.message}</span>
                </div>
              ))}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setValidationModal(prev => ({ ...prev, isOpen: false }))}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold transition"
              >
                Voltar e Ajustar
              </button>

              {/* Se tiver erro crítico impeditivo, bloqueia; se for só aviso, permite prosseguir */}
              {!validationModal.issues.some(i => i.type === 'error') ? (
                <button
                  type="button"
                  onClick={() => {
                    const act = validationModal.onConfirmAction;
                    setValidationModal(prev => ({ ...prev, isOpen: false }));
                    act();
                  }}
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Prosseguir Assim Mesmo</span>
                </button>
              ) : (
                <span className="text-xs font-bold text-rose-600">
                  Ajuste os erros críticos acima para liberar o envio
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Interativo de Ajuste e Salvamento da Margem de Lucro (%) */}
      {isMarkupModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl animate-scaleIn">
            <div className="p-5 border-b border-slate-100 bg-gradient-to-r from-sky-50 to-indigo-50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-sky-600 text-white flex items-center justify-center shadow-xs">
                  <Percent className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Margem de Lucro (%)</h3>
                  <p className="text-xs text-slate-500">Markup aplicado sobre os custos dos produtos</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMarkupModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/80 hover:bg-white text-slate-400 hover:text-slate-700 flex items-center justify-center transition"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parsePtBrNumber(modalMarkupInput);
                if (!isNaN(parsed) && parsed >= 0) {
                  handleApplyGlobalMarkup(parsed);
                  setIsMarkupModalOpen(false);
                }
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Porcentagem de Markup desejada para esta proposta:
                </label>
                <div className="relative">
                  <input
                    type="text"
                    autoFocus
                    value={modalMarkupInput}
                    onChange={(e) => setModalMarkupInput(e.target.value)}
                    className="w-full bg-slate-50 focus:bg-white border-2 border-sky-300 focus:border-sky-500 rounded-2xl px-4 py-3 text-lg font-bold text-slate-900 focus:outline-none focus:ring-4 focus:ring-sky-500/10 transition pr-10 font-mono"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm pointer-events-none">
                    %
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                  💡 Recalcula os preços unitários e o lucro líquido da proposta.
                </p>
              </div>

              {/* Botões de atalho rápido */}
              <div className="flex items-center gap-2 pt-1">
                <span className="text-xs font-bold text-slate-400">Atalhos:</span>
                {[20, 23.5, 25, 30, 35].map(val => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setModalMarkupInput(val.toString().replace('.', ','))}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-sky-50 hover:text-sky-700 border border-slate-200 hover:border-sky-300 rounded-lg text-xs font-bold text-slate-600 transition"
                  >
                    {val}%
                  </button>
                ))}
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsMarkupModalOpen(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold shadow-md hover:shadow-lg transition flex items-center gap-2 active:scale-95"
                >
                  <Check className="w-4 h-4" />
                  <span>Salvar e Aplicar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Interativo de Ajuste e Salvamento da Alíquota de Impostos (% Tax) */}
      {isTaxModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl animate-scaleIn">
            <div className="p-5 border-b border-slate-100 bg-gradient-to-r from-indigo-50 to-purple-50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Alíquota de Impostos (%)</h3>
                  <p className="text-xs text-slate-500">Cálculo de tributos sobre o faturamento</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTaxModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/80 hover:bg-white text-slate-400 hover:text-slate-700 flex items-center justify-center transition"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parsePtBrNumber(modalTaxInput);
                if (!isNaN(parsed) && parsed >= 0) {
                  handleApplyGlobalTax(parsed);
                  setIsTaxModalOpen(false);
                }
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Porcentagem de imposto para esta proposta:
                </label>
                <div className="relative">
                  <input
                    type="text"
                    autoFocus
                    value={modalTaxInput}
                    onChange={(e) => setModalTaxInput(e.target.value)}
                    className="w-full bg-slate-50 focus:bg-white border-2 border-indigo-300 focus:border-indigo-500 rounded-2xl px-4 py-3 text-lg font-bold text-slate-900 focus:outline-none focus:ring-4 focus:ring-indigo-500/10 transition pr-10 font-mono"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm pointer-events-none">
                    %
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                  💡 Atualiza a alíquota em todos os produtos da cotação, recalcula os preços comerciais e o total de impostos.
                </p>
              </div>

              {/* Botões de atalho rápido */}
              <div className="flex items-center gap-2 pt-1">
                <span className="text-xs font-bold text-slate-400">Atalhos:</span>
                {[4, 6, 8.5, 9.1, 12].map(val => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setModalTaxInput(val.toString().replace('.', ','))}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 hover:border-indigo-300 rounded-lg text-xs font-bold text-slate-600 transition"
                  >
                    {val}%
                  </button>
                ))}
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsTaxModalOpen(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-xl text-xs font-bold shadow-md hover:shadow-lg transition flex items-center gap-2 active:scale-95"
                >
                  <Check className="w-4 h-4" />
                  <span>Salvar e Aplicar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hidden File Inputs for Image Uploading */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImageFileChange}
        accept="image/*"
        className="hidden"
      />
      <input
        type="file"
        ref={catalogFileInputRef}
        onChange={handleCatalogImageFileChange}
        accept="image/*"
        className="hidden"
      />
      {/* Modal de Importação Universal (MEL-10) */}
      <UniversalListImportModal
        isOpen={isUniversalImportOpen}
        onClose={() => setIsUniversalImportOpen(false)}
        onImportItems={handleImportUniversalItems}
        onSendToScanner={(itemsText, photos, items) => {
          handleImportUniversalItems(items);
          setIsUniversalImportOpen(false);
          if (onSendToScanner) {
            onSendToScanner(itemsText, photos);
          }
        }}
        defaultMarkupPercent={globalMarkup}
      />

      {/* Modal de Matriz Multi-Fornecedor & Split (MEL-06) */}
      <MultiSupplierMatrixModal
        isOpen={isSupplierMatrixOpen}
        onClose={() => setIsSupplierMatrixOpen(false)}
        items={currentQuote.items || []}
        onApplyOptimizedBasket={handleApplyOptimizedBasket}
      />

      {/* Modal de Varredura Concorrente de Preços em Lote (MEL-03) */}
      <BatchPriceScanModal
        isOpen={isBatchPriceScanOpen}
        onClose={() => setIsBatchPriceScanOpen(false)}
        items={currentQuote.items || []}
        onApplyResults={handleApplyBatchScanResults}
      />

      {/* Modal de Scanner de Fornecedores por Item (MEL-08 / Item 1.C) */}
      {itemForSupplierScan && (
        <ItemSupplierScanModal
          isOpen={Boolean(itemForSupplierScan)}
          onClose={() => setItemForSupplierScan(null)}
          item={itemForSupplierScan.item}
          itemIndex={itemForSupplierScan.index}
          onApplyPrice={handleApplyItemSupplierPrice}
          onNavigateToWebSearch={(query) => {
            if (onOpenWebSearch && itemForSupplierScan) {
              onOpenWebSearch(query, itemForSupplierScan.index, itemForSupplierScan.item);
            }
          }}
        />
      )}

      {/* Barra Flutuante de Resumo Financeiro & Ações Finais (Design Slim Oficial) */}
      {currentQuote.items && currentQuote.items.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] h-16 flex items-center px-4 sm:px-6 transition-all duration-200">
          <div className="max-w-7xl mx-auto w-full flex items-center justify-between gap-4">
            {/* Lado Esquerdo: Total da Cotação, Lucro e Margem (Alinhamento Horizontal Limpo) */}
            <div className="flex items-center gap-3 sm:gap-5 shrink-0 select-text">
              <div className="flex flex-col justify-center">
                <div className="flex items-baseline gap-1.5 sm:gap-2 whitespace-nowrap leading-none">
                  <span className="text-xs text-slate-500 font-semibold tracking-tight">Total da Cotação:</span>
                  <span className="text-base sm:text-lg font-bold text-slate-900 font-mono tracking-tight">
                    R$ {currentQuote.totalAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="text-xs text-slate-400 font-medium flex items-center gap-1.5 whitespace-nowrap leading-none mt-1">
                  <span>{currentQuote.items.length} {currentQuote.items.length === 1 ? 'item cotado' : 'itens cotados'}</span>
                  <span>•</span>
                  <span>Margem média de {currentQuote.averageMargin.toFixed(1)}%</span>
                  {/* Inline no mobile */}
                  <span className="inline sm:hidden font-bold text-emerald-600 font-mono">
                    • Lucro: R$ {currentQuote.totalProfit.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Bloco Dedicado de Lucro Líquido (Desktop / Telas > 640px) */}
              <div className="hidden sm:flex flex-col justify-center pl-3 sm:pl-4 border-l border-slate-200">
                <div className="flex items-baseline gap-1.5 whitespace-nowrap leading-none">
                  <span className="text-xs text-emerald-700 font-bold tracking-tight">Lucro:</span>
                  <span className="text-base sm:text-lg font-bold text-emerald-600 font-mono tracking-tight">
                    R$ {currentQuote.totalProfit.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="text-[10px] text-emerald-700/80 font-medium leading-none mt-1">
                  Retorno líquido estimado
                </div>
              </div>
            </div>

            {/* Lado Direito: Todos os Botões (Desktop / Telas Médias e Grandes) */}
            <div className="hidden sm:flex items-center gap-2 shrink-0">
              {onNewQuote && (
                <button
                  type="button"
                  onClick={() => {
                    if (currentQuote.items.length > 0) {
                      if (window.confirm('Deseja iniciar um Novo Orçamento? As alterações não salvas da proposta atual serão substituídas.')) {
                        onNewQuote();
                      }
                    } else {
                      onNewQuote();
                    }
                  }}
                  className="h-9 px-3.5 bg-white hover:bg-sky-50 text-sky-700 border border-sky-300 hover:border-sky-400 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-2xs whitespace-nowrap cursor-pointer active:scale-95"
                  title="Iniciar um novo orçamento em branco"
                >
                  <PlusCircle className="w-3.5 h-3.5 text-sky-600" />
                  <span>Novo</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => persistAndProceed(onSave)}
                className="h-9 px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-2xs whitespace-nowrap cursor-pointer active:scale-95"
                title="Salva alterações na proposta atual (rascunho)"
              >
                <Save className="w-3.5 h-3.5 text-slate-600" />
                <span>Salvar</span>
              </button>

              {onSaveAsNewQuote && (
                <button
                  type="button"
                  onClick={() => persistAndProceed(onSaveAsNewQuote)}
                  className="h-9 px-3.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-2xs whitespace-nowrap cursor-pointer active:scale-95"
                  title="Cria uma nova cotação independente com código exclusivo sem sobrescrever a original"
                >
                  <Copy className="w-3.5 h-3.5 text-sky-600" />
                  <span>Salvar como</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (!currentQuote.items || currentQuote.items.length === 0) {
                    alert('Adicione ao menos um produto na cotação para exportar a planilha Excel.');
                    return;
                  }
                  handleExportExcel();
                }}
                className="h-9 px-3.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300/80 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-2xs whitespace-nowrap cursor-pointer active:scale-95"
                title="Baixar planilha de custos e precificação detalhada no Excel (.xlsx)"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Salvar Excel</span>
              </button>

              <button
                type="button"
                onClick={() => setIsClientWhatsAppModalOpen(true)}
                className="h-9 px-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm whitespace-nowrap cursor-pointer active:scale-95"
                title="Abrir mensagem executiva da proposta comercial formatada para envio direto no WhatsApp do comprador"
              >
                <MessageSquare className="w-3.5 h-3.5 text-white" />
                <span>WhatsApp Cliente</span>
              </button>

              <button
                type="button"
                onClick={handleDistributorWhatsAppQuote}
                className="h-9 px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs whitespace-nowrap cursor-pointer active:scale-95"
                title="Pedir cotação dos itens marcados com as quantidades para o distribuidor via WhatsApp"
              >
                <MessageSquare className="w-3.5 h-3.5 text-slate-600" />
                <span>Cotar Fornecedor{selectedItemIds.length > 0 ? ` (${selectedItemIds.length})` : ''}</span>
              </button>

              <button
                type="button"
                onClick={() => handleAuditBeforeProceed(() => persistAndProceed(onPreview, true))}
                className="h-9 px-4 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-xs whitespace-nowrap cursor-pointer active:scale-95"
                title="Visualizar documento comercial oficial para conferência, impressão em PDF ou disparo por e-mail"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar</span>
              </button>
            </div>

            {/* Layout Mobile (< 640px) */}
            <div className="flex sm:hidden items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => persistAndProceed(onSave)}
                className="h-8 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer active:scale-95"
                title="Salvar rascunho"
              >
                <Save className="w-3 h-3 text-slate-600" />
                <span>Salvar</span>
              </button>

              <button
                type="button"
                onClick={() => handleAuditBeforeProceed(() => persistAndProceed(onPreview, true))}
                className="h-8 px-3 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
                title="Enviar proposta"
              >
                <Send className="w-3 h-3" />
                <span>Enviar</span>
              </button>

              {/* Menu 'Mais' no Mobile */}
              <div className="relative" ref={mobileMoreActionsRef}>
                <button
                  type="button"
                  onClick={() => setIsMobileMoreActionsOpen(prev => !prev)}
                  className={`h-8 w-8 rounded-lg text-xs font-bold transition border cursor-pointer active:scale-95 flex items-center justify-center ${
                    isMobileMoreActionsOpen 
                      ? 'bg-sky-50 text-sky-700 border-sky-300' 
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                  title="Mais ações"
                >
                  <MoreVertical className="w-4 h-4 text-slate-600" />
                </button>

                {isMobileMoreActionsOpen && (
                  <div className="absolute right-0 bottom-full mb-2 w-56 bg-white border border-slate-200 rounded-2xl shadow-xl py-1.5 z-50 animate-scaleIn">
                    <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Mais Ações da Proposta
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMoreActionsOpen(false);
                        setIsClientWhatsAppModalOpen(true);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-semibold text-emerald-800 hover:bg-emerald-50 flex items-center gap-2 transition"
                    >
                      <MessageSquare className="w-4 h-4 text-emerald-600" />
                      <span>WhatsApp Cliente</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMoreActionsOpen(false);
                        if (!currentQuote.items || currentQuote.items.length === 0) {
                          alert('Adicione ao menos um produto na cotação para exportar a planilha Excel.');
                          return;
                        }
                        handleExportExcel();
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-semibold text-emerald-800 hover:bg-emerald-50 flex items-center gap-2 transition"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      <span>Salvar Excel (.xlsx)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMoreActionsOpen(false);
                        handleDistributorWhatsAppQuote();
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-semibold text-emerald-800 hover:bg-emerald-50 flex items-center gap-2 transition"
                    >
                      <MessageSquare className="w-4 h-4 text-emerald-600" />
                      <span>Cotar no WhatsApp {selectedItemIds.length > 0 ? `(${selectedItemIds.length})` : ''}</span>
                    </button>

                    {onSaveAsNewQuote && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMoreActionsOpen(false);
                          persistAndProceed(onSaveAsNewQuote);
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-semibold text-sky-800 hover:bg-sky-50 flex items-center gap-2 transition"
                      >
                        <Copy className="w-4 h-4 text-sky-600" />
                        <span>Salvar como Nova Cotação</span>
                      </button>
                    )}

                    {onNewQuote && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMoreActionsOpen(false);
                          if (currentQuote.items.length > 0) {
                            if (window.confirm('Deseja iniciar um Novo Orçamento? As alterações não salvas da proposta atual serão substituídas.')) {
                              onNewQuote();
                            }
                          } else {
                            onNewQuote();
                          }
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-semibold text-sky-700 hover:bg-sky-50 flex items-center gap-2 transition border-t border-slate-100"
                      >
                        <PlusCircle className="w-4 h-4 text-sky-600" />
                        <span>Novo</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Envio e Copia para WhatsApp */}
      {isWhatsAppModalOpen && (
        <WhatsAppQuoteModal
          isOpen={isWhatsAppModalOpen}
          onClose={() => setIsWhatsAppModalOpen(false)}
          quote={currentQuote}
          settings={settings}
          selectedItemIds={selectedItemIds}
          initialMode={whatsAppInitialMode}
        />
      )}

      {/* Modal de Simulação de Desconto Geral */}
      {isDiscountModalOpen && (
        <DiscountSimulatorModal
          isOpen={isDiscountModalOpen}
          onClose={() => setIsDiscountModalOpen(false)}
          items={currentQuote.items || []}
          globalTax={currentQuote.globalTaxPercent ?? globalTax}
          globalShipping={currentQuote.globalShipping ?? globalShipping}
          onApplyDiscount={handleApplyGlobalDiscount}
        />
      )}

      {/* Modal de Preço Alvo (Reverse Markup) */}
      {isTargetPriceModalOpen && (
        <TargetPriceModal
          isOpen={isTargetPriceModalOpen}
          onClose={() => setIsTargetPriceModalOpen(false)}
          items={currentQuote.items || []}
          globalShippingCost={currentQuote.globalShipping ?? globalShipping}
          globalTaxPercent={currentQuote.globalTaxPercent ?? globalTax}
          onApplyTargetMarkup={handleApplyTargetMarkup}
        />
      )}

      {/* Modal de Kits Comerciais */}
      {isKitsModalOpen && (
        <KitsModal
          isOpen={isKitsModalOpen}
          onClose={() => setIsKitsModalOpen(false)}
          currentQuoteItems={currentQuote.items || []}
          onInsertKitItems={handleInsertKitItems}
        />
      )}

      {/* Modal de Auditor de Proposta Comercial */}
      {isAuditModalOpen && (
        <QuoteAuditModal
          isOpen={isAuditModalOpen}
          onClose={() => {
            setIsAuditModalOpen(false);
            setAuditProceedCallback(null);
          }}
          quote={currentQuote}
          onProceed={auditProceedCallback ? () => {
            const cb = auditProceedCallback;
            setAuditProceedCallback(null);
            setIsAuditModalOpen(false);
            cb();
          } : undefined}
        />
      )}

      {/* Modal de Aprovação Seletiva de Itens da Proposta (Idêntico ao Histórico) */}
      {isApprovalModalOpen && (
        <QuoteApprovalModal
          quote={currentQuote}
          isOpen={isApprovalModalOpen}
          onClose={() => setIsApprovalModalOpen(false)}
          onConfirmApproval={handleConfirmApprovalFromBuilder}
        />
      )}

      {/* Modal de Registro de Motivo de Perda (Idêntico ao Histórico) */}
      {isLossModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-scaleIn">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-rose-50 text-rose-600 rounded-xl border border-rose-100">
                  <X className="w-4 h-4 text-rose-600" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Registrar Motivo de Perda
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">
                    Proposta {currentQuote.code || currentQuote.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsLossModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Selecione o motivo pelo qual a proposta não foi fechada:
              </label>

              <div className="space-y-1.5">
                {BUILDER_LOSS_REASONS.map(reason => (
                  <label
                    key={reason}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition text-xs font-medium ${
                      selectedLossReason === reason
                        ? 'bg-rose-50/70 border-rose-300 text-rose-950 font-bold'
                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="builderLossReason"
                      value={reason}
                      checked={selectedLossReason === reason}
                      onChange={() => setSelectedLossReason(reason)}
                      className="text-rose-600 focus:ring-rose-500 cursor-pointer"
                    />
                    <span>{reason}</span>
                  </label>
                ))}
              </div>

              {selectedLossReason === 'Outro motivo' && (
                <div className="pt-1">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Descreva o motivo:
                  </label>
                  <input
                    type="text"
                    value={customLossReason}
                    onChange={(e) => setCustomLossReason(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-rose-500"
                  />
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsLossModalOpen(false)}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmLossFromBuilder}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer"
              >
                Confirmar Perda
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notificação Flutuante de Vínculo e Cadastro de Destinos/Compradores */}
      {linkNotification && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900/95 text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2.5 text-xs font-semibold backdrop-blur-md border border-slate-700 animate-in fade-in slide-in-from-bottom-2">
          <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5" />
          </div>
          <span>{linkNotification}</span>
        </div>
      )}

      {/* Modal de Busca e Escolha de Foto Comercial na Web */}
      {webImagePickerItem && (
        <WebImagePickerModal
          isOpen={true}
          onClose={() => setWebImagePickerItem(null)}
          productName={webImagePickerItem.productName}
          currentImageUrl={webImagePickerItem.currentImageUrl}
          onSelectImage={handlePhotoSelectedForQuote}
        />
      )}

      {/* Modal de Fechamento Executivo via WhatsApp para o Comprador */}
      {isClientWhatsAppModalOpen && (
        <WhatsAppProposalModal
          isOpen={isClientWhatsAppModalOpen}
          onClose={() => setIsClientWhatsAppModalOpen(false)}
          quote={currentQuote}
          clientCompanyName={currentQuote.clientCompany}
          clientContactName={currentQuote.contactPerson}
          clientContactPhone={currentQuote.clientPhone}
          deliveryTime={currentQuote.deliveryDays}
          paymentTerms={currentQuote.paymentTerms}
        />
      )}

      {/* Modal de Importação em Lote com Auto-Match de Catálogo */}
      {isBatchImportModalOpen && (
        <SmartBatchImportModal
          isOpen={isBatchImportModalOpen}
          onClose={() => setIsBatchImportModalOpen(false)}
          catalogProducts={products || []}
          defaultMarkup={globalMarkup}
          defaultTax={globalTax}
          onImportItems={(newItems) => {
            const combined = [...(currentQuote.items || []), ...newItems].map((it, idx) => ({
              ...it,
              itemNumber: idx + 1
            }));
            const totals = recalculateQuote(combined);
            setCurrentQuote(prev => ({ ...prev, ...totals, items: combined }));
            saveCurrentDraftQuote({ ...currentQuote, ...totals, items: combined });
            if (currentQuote.code) saveQuoteItemsBackup(currentQuote.code, combined);
          }}
        />
      )}

    </div>
  );
};

export const QuoteBuilder = React.memo(QuoteBuilderComponent);

