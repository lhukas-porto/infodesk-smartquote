import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Package,
  X,
  ZoomIn,
  ImagePlus,
  Camera,
  Search,
  Truck,
  Calculator,
  ExternalLink,
  Save,
  Check
} from 'lucide-react';
import { Product } from '../types';
import {
  extractStoreNameFromUrl,
  getCategoryFromNcm,
  normalizeToOfficialCategory,
  inferOfficialCategoryFromProduct,
  OFFICIAL_CATEGORIES
} from '../utils/aiEmailParser';
import { CreatableCombobox } from './CreatableCombobox';
import { WebImagePickerModal } from './WebImagePickerModal';
import { validateNcm, formatNcm } from '../utils/ncmValidator';
import { compressImageDataUrl } from '../utils/imageCompressor';
import { getSettings, findProductImageInCache, saveProductImageToCache } from '../utils/storage';
import { openInNewWindow, sanitizeExternalUrl } from '../utils/windowUtils';
import { getAllRegisteredSuppliers, learnSupplier } from '../services/supplierLearningService';
import {
  learnDollarSurcharge,
  predictDollarSurcharge
} from '../services/dollarSurchargeLearningService';
import { formatBRL } from '../utils/currencyFormatter';

export interface ProductEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Partial<Product> | null;
  onSave: (product: Product, shippingCost: number) => void;
  availableUnits: string[];
  onAddUnit?: (newUnit: string) => void;
  availableCategories: string[];
  onAddCategory?: (newCategory: string) => void;
  products?: Product[];
  availableSuppliers?: string[];
  title?: string;
  subtitle?: string;
  badgeText?: string;
  initialShippingCost?: number;
  showShippingFields?: boolean;
  dailyDollarRate?: number;
  saveButtonText?: string;
  saveButtonTitle?: string;
}

const formatCurrencyPtBr = (value: number | undefined | null): string => {
  if (value === undefined || value === null || isNaN(value)) return '0,00';
  return Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const parsePtBrNumber = (str: string): number => {
  if (!str) return 0;
  const sanitized = str.toString().trim().replace(/\./g, '').replace(',', '.');
  const parsed = parseFloat(sanitized);
  return isNaN(parsed) ? 0 : parsed;
};

const extractImageFromClipboard = async (clipboardData: DataTransfer | null): Promise<string | null> => {
  if (clipboardData) {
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
    } catch {
      // ignore clipboard permission error
    }
  }
  return null;
};

export const ProductEditModal: React.FC<ProductEditModalProps> = ({
  isOpen,
  onClose,
  product,
  onSave,
  availableUnits,
  onAddUnit,
  availableCategories,
  onAddCategory,
  products,
  availableSuppliers,
  title = 'Dados do Produto',
  subtitle = 'Revise os dados comerciais e foto. Depois de salvar o produto já entrará na base de dados.',
  badgeText,
  initialShippingCost = 0,
  showShippingFields = true,
  dailyDollarRate,
  saveButtonText = 'Salvar',
  saveButtonTitle = 'Salva na base de Produtos'
}) => {
  const [draft, setDraft] = useState<Partial<Product>>(() => product || {});
  const [dollarInput, setDollarInput] = useState<string>('');
  const [dollarSurchargeInput, setDollarSurchargeInput] = useState<string>('');
  const [suggestedSurcharge, setSuggestedSurcharge] = useState<{
    percent: number;
    confidence: 'Inicial' | 'Frequente' | 'Consolidado';
    label: string;
    sampleCount: number;
  } | null>(null);
  const [costInput, setCostInput] = useState<string>('');
  const [shippingInput, setShippingInput] = useState<string>('');

  const [zoomedImage, setZoomedImage] = useState<{ url: string; title: string } | null>(null);
  const [isWebImagePickerOpen, setIsWebImagePickerOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const knownSuppliersList = useMemo(() => {
    return availableSuppliers && availableSuppliers.length > 0
      ? availableSuppliers
      : getAllRegisteredSuppliers(products);
  }, [availableSuppliers, products]);

  const effectiveDollarRate = Number(dailyDollarRate) > 0 ? Number(dailyDollarRate) : (getSettings().dailyDollarRate || 5.60);

  const [localCategories, setLocalCategories] = useState<string[]>([]);

  // Garante que todas as 15 categorias oficiais do Infodesk SmartQuote e categorias cadastradas estejam sempre disponíveis
  const allCategoryOptions = React.useMemo(() => {
    const list = Array.from(new Set([
      ...OFFICIAL_CATEGORIES,
      ...(availableCategories || []),
      ...localCategories
    ])).filter(Boolean);
    return list.sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }, [availableCategories, localCategories]);

  const wasOpenRef = useRef<boolean>(false);
  const lastOpenedProductIdRef = useRef<string | null>(null);

  // Sincroniza estado inicial APENAS quando o modal abre pela primeira vez ou quando o produto selecionado realmente mudar
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }

    const currentProdId = product?.id || product?.sku || product?.name || null;
    const isFirstOpen = !wasOpenRef.current;
    const isDifferentProduct = currentProdId !== lastOpenedProductIdRef.current;

    if (isFirstOpen || isDifferentProduct) {
      wasOpenRef.current = true;
      lastOpenedProductIdRef.current = currentProdId;

      const rawProductCategory = (product?.category || '').trim();
      const initialCat = rawProductCategory
        ? (allCategoryOptions.find(c => c.toLowerCase() === rawProductCategory.toLowerCase()) || normalizeToOfficialCategory(rawProductCategory))
        : 'Diversos & Sazonais';

      const resolvedImg = (product?.imageUrl && product.imageUrl.trim()) ||
        findProductImageInCache(product?.name, product?.partNumber, product?.sku) ||
        '';

      setDraft({
        ...(product || {}),
        category: initialCat,
        imageUrl: resolvedImg
      });
      const initialCost = product?.costPrice !== undefined ? product.costPrice : 0;
      setCostInput(initialCost > 0 ? formatCurrencyPtBr(initialCost) : '0,00');

      const initialDollar = (product as any)?.dollarPrice;
      setDollarInput(initialDollar && initialDollar > 0 ? formatCurrencyPtBr(initialDollar) : '');

      const initialSurcharge = (product as any)?.dollarSurchargePercent;
      if (initialSurcharge !== undefined && initialSurcharge > 0) {
        setDollarSurchargeInput(formatCurrencyPtBr(initialSurcharge));
      } else {
        setDollarSurchargeInput('');
      }

      const prediction = predictDollarSurcharge(product?.name, initialCat);
      setSuggestedSurcharge(prediction);

      const resolvedShipping = initialShippingCost !== undefined && initialShippingCost > 0
        ? initialShippingCost
        : (product?.shippingCost || 0);
      setShippingInput(resolvedShipping > 0 ? formatCurrencyPtBr(resolvedShipping) : '0,00');

      setZoomedImage(null);
    }
  }, [isOpen, product, initialShippingCost]);

  // Consulta predição de acréscimo de dólar quando o nome ou a categoria mudarem
  useEffect(() => {
    if (!draft.name && !draft.category) {
      setSuggestedSurcharge(null);
      return;
    }
    const prediction = predictDollarSurcharge(draft.name, draft.category);
    setSuggestedSurcharge(prediction);
  }, [draft.name, draft.category]);

  // Conversão Inteligente de Dólar + Acréscimo do Fornecedor para Real (Diretriz do Lucas)
  const recalculateCostFromDollar = (dollarVal: string, surchargeVal: string) => {
    const parsedDollar = parsePtBrNumber(dollarVal);
    const parsedSurcharge = parsePtBrNumber(surchargeVal);
    if (parsedDollar > 0) {
      const surchargeMultiplier = parsedSurcharge > 0 ? (1 + (parsedSurcharge / 100)) : 1;
      const calculatedCostBrl = Number((parsedDollar * surchargeMultiplier * effectiveDollarRate).toFixed(2));
      setCostInput(formatCurrencyPtBr(calculatedCostBrl));
      setDraft(prev => ({
        ...prev,
        dollarPrice: parsedDollar,
        dollarSurchargePercent: parsedSurcharge > 0 ? parsedSurcharge : undefined,
        costPrice: calculatedCostBrl
      }));
    } else {
      setDraft(prev => ({
        ...prev,
        dollarPrice: undefined,
        dollarSurchargePercent: parsedSurcharge > 0 ? parsedSurcharge : undefined
      }));
    }
  };

  const handleDollarChange = (val: string) => {
    setDollarInput(val);
    recalculateCostFromDollar(val, dollarSurchargeInput);
  };

  const handleDollarBlur = () => {
    const parsedDollar = parsePtBrNumber(dollarInput);
    if (parsedDollar > 0) {
      const formatted = formatCurrencyPtBr(parsedDollar);
      setDollarInput(formatted);
      recalculateCostFromDollar(formatted, dollarSurchargeInput);
    } else {
      setDollarInput('');
      setDraft(prev => ({
        ...prev,
        dollarPrice: undefined
      }));
    }
  };

  const handleSurchargeChange = (val: string) => {
    setDollarSurchargeInput(val);
    recalculateCostFromDollar(dollarInput, val);
  };

  const handleSurchargeBlur = () => {
    const parsedSurcharge = parsePtBrNumber(dollarSurchargeInput);
    if (parsedSurcharge > 0) {
      const formatted = formatCurrencyPtBr(parsedSurcharge);
      setDollarSurchargeInput(formatted);
      recalculateCostFromDollar(dollarInput, formatted);
    } else {
      setDollarSurchargeInput('');
      recalculateCostFromDollar(dollarInput, '');
    }
  };

  const applySuggestedSurcharge = (percent: number) => {
    const formatted = formatCurrencyPtBr(percent);
    setDollarSurchargeInput(formatted);
    recalculateCostFromDollar(dollarInput, formatted);
  };

  // Captura global de Ctrl+V quando o modal está aberto
  useEffect(() => {
    if (!isOpen) return;

    const handleGlobalPaste = async (e: ClipboardEvent) => {
      const dataUrl = await extractImageFromClipboard(e.clipboardData);
      if (dataUrl) {
        e.preventDefault();
        e.stopPropagation();
        setDraft(prev => ({ ...prev, imageUrl: dataUrl }));
      }
    };

    window.addEventListener('paste', handleGlobalPaste, true);
    return () => window.removeEventListener('paste', handleGlobalPaste, true);
  }, [isOpen]);

  // Upload local de imagem
  const handleTriggerImageUpload = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const rawUrl = event.target?.result as string;
      if (rawUrl) {
        const compressed = await compressImageDataUrl(rawUrl);
        setDraft(prev => ({ ...prev, imageUrl: compressed }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePasteImage = async (e: React.ClipboardEvent) => {
    const dataUrl = await extractImageFromClipboard(e.clipboardData);
    if (dataUrl) {
      e.preventDefault();
      e.stopPropagation();
      setDraft(prev => ({ ...prev, imageUrl: dataUrl }));
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!draft.name || !draft.name.trim()) {
      alert('Por favor, informe ao menos o Nome do Produto.');
      return;
    }

    const unifiedCode = (draft.sku || draft.partNumber || '').trim();
    const parsedCost = parsePtBrNumber(costInput);
    const parsedShipping = parsePtBrNumber(shippingInput);
    const parsedDollar = parsePtBrNumber(dollarInput);
    const parsedSurcharge = parsePtBrNumber(dollarSurchargeInput);

    let normalizedSourceUrl = (draft.sourceUrl || '').trim();
    if (
      normalizedSourceUrl &&
      !normalizedSourceUrl.startsWith('http://') &&
      !normalizedSourceUrl.startsWith('https://') &&
      /^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(normalizedSourceUrl)
    ) {
      normalizedSourceUrl = `https://${normalizedSourceUrl}`;
    }

    const detectedStoreFromUrl = normalizedSourceUrl ? extractStoreNameFromUrl(normalizedSourceUrl) : '';
    const rawDraftSupplier = (draft.supplier || '').trim();
    const isGenericSupplier =
      !rawDraftSupplier ||
      rawDraftSupplier.toLowerCase() === 'fornecedor web / mercado' ||
      rawDraftSupplier.toLowerCase() === 'fornecedor local';

    const resolvedSupplier =
      (!isGenericSupplier ? rawDraftSupplier : '') ||
      detectedStoreFromUrl ||
      '';

    const rawCategory = (draft.category || '').trim();
    const finalCategory = rawCategory
      ? normalizeToOfficialCategory(rawCategory)
      : 'Diversos & Sazonais';

    if (finalCategory && onAddCategory) {
      onAddCategory(finalCategory);
    }

    const finalProd: Product = {
      id: draft.id || `prod-${Date.now()}`,
      sku: unifiedCode || draft.sku || '',
      partNumber: unifiedCode || draft.partNumber || '',
      ncm: (draft.ncm || '').trim(),
      name: draft.name.trim(),
      description: draft.description || '',
      category: finalCategory,
      costPrice: parsedCost,
      dollarPrice: parsedDollar > 0 ? parsedDollar : undefined,
      dollarSurchargePercent: parsedSurcharge > 0 ? parsedSurcharge : undefined,
      unit: draft.unit || 'Un.',
      supplier: resolvedSupplier,
      stock: draft.stock !== undefined ? Number(draft.stock) : 10,
      createdAt: draft.createdAt || product?.createdAt || draft.lastUpdated || new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      sourceUrl: normalizedSourceUrl,
      imageUrl: draft.imageUrl || '',
      shippingCost: parsedShipping
    };

    // APRENDIZADO CONTÍNUO (Diretriz do Lucas): Aprende a porcentagem de acréscimo do fornecedor para o tipo de produto
    if (finalProd.name && parsedDollar > 0 && parsedSurcharge > 0) {
      learnDollarSurcharge(finalProd.name, parsedSurcharge, finalProd.category);
    }

    // APRENDIZADO CONTÍNUO (Diretriz do Lucas): Aprende e memoriza o nome do fornecedor para a URL/loja
    if (finalProd.sourceUrl && finalProd.supplier) {
      learnSupplier(finalProd.sourceUrl, finalProd.supplier);
    }

    // Salva a imagem no cache persistente para nunca se perder
    if (finalProd.imageUrl && finalProd.imageUrl.trim()) {
      saveProductImageToCache(
        { name: finalProd.name, partNumber: finalProd.partNumber, sku: finalProd.sku },
        finalProd.imageUrl.trim()
      );
    }

    onSave(finalProd, parsedShipping);
  };

  if (!isOpen) return null;

  const currentCostVal = parsePtBrNumber(costInput) || Number(draft.costPrice) || 0;
  const currentShippingVal = parsePtBrNumber(shippingInput) || 0;
  const currentTotalCostVal = currentCostVal + currentShippingVal;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
        <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-scaleIn">
          
          {/* Header */}
          <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-gradient-to-br from-amber-500 to-amber-700 text-white rounded-xl shadow-xs shrink-0 flex items-center justify-center">
                <Package className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span>{title}</span>
                  {badgeText && (
                    <span className="px-2 py-0.5 bg-sky-50 text-sky-700 border border-sky-200 text-[10px] rounded-full font-bold">
                      {badgeText}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500">
                  {subtitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center text-xs font-bold transition cursor-pointer"
              title="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form com Footer Fixo/Flutuante */}
          <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
            <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1 custom-scrollbar">
              
              {/* Foto Preview & Nome */}
              <div className="flex items-start gap-4 p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                <div className="flex flex-col items-center gap-1.5 shrink-0">
                  <div
                    tabIndex={0}
                    onClick={() => {
                      if (draft.imageUrl) {
                        setZoomedImage({
                          url: draft.imageUrl,
                          title: draft.name || 'Produto'
                        });
                      } else {
                        setIsWebImagePickerOpen(true);
                      }
                    }}
                    onDoubleClick={() => {
                      setIsWebImagePickerOpen(true);
                    }}
                    onPaste={handlePasteImage}
                    title={
                      draft.imageUrl
                        ? "Clique para ZOOM / Duplo clique para buscar foto na web (ou Ctrl+V)"
                        : "Clique para pesquisar foto na web ou aperte Ctrl+V para colar"
                    }
                    className={`w-16 h-16 rounded-xl overflow-hidden shrink-0 flex items-center justify-center p-1 cursor-pointer transition relative group/cimg select-none focus:outline-none focus:ring-2 focus:ring-sky-400 ${
                      draft.imageUrl
                        ? 'bg-white border border-slate-300 hover:border-sky-500 shadow-2xs'
                        : 'border-2 border-dashed border-sky-300 bg-sky-50 hover:bg-sky-100 hover:border-sky-500'
                    }`}
                  >
                    {draft.imageUrl ? (
                      <>
                        <img
                          src={draft.imageUrl}
                          alt={draft.name || 'Produto'}
                          className="w-full h-full object-contain group-hover/cimg:scale-105 transition duration-200"
                          onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                        />
                        <div className="absolute inset-0 bg-sky-950/50 opacity-0 group-hover/cimg:opacity-100 transition flex items-center justify-center text-white backdrop-blur-[0.5px]">
                          <ZoomIn className="w-5 h-5 text-white drop-shadow-sm" />
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col items-center justify-center text-center">
                        <ImagePlus className="w-5 h-5 text-sky-500 group-hover/cimg:scale-110 transition" />
                        <span className="text-[10px] font-bold text-sky-700 leading-tight mt-0.5">+ Foto</span>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsWebImagePickerOpen(true)}
                    className="mt-1.5 w-16 inline-flex items-center justify-center gap-1 text-[10px] font-bold text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-1 py-0.5 rounded-lg transition cursor-pointer text-center shadow-2xs"
                    title="Pesquisar foto deste produto na internet"
                  >
                    <Camera className="w-2.5 h-2.5 text-sky-600 shrink-0" />
                    <span>{draft.imageUrl ? 'Trocar' : 'Web'}</span>
                  </button>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Nome Padronizado *
                    </label>
                  </div>

                  <input
                    ref={nameInputRef}
                    type="text"
                    required
                    value={draft.name || ''}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setDraft(prev => {
                        const isNewOrGeneric = !product?.id && (!prev.category || prev.category === 'Diversos & Sazonais' || prev.category === 'Informática, Hardware & Periféricos');
                        const nextCat = isNewOrGeneric
                          ? inferOfficialCategoryFromProduct(nextName, prev.description, prev.ncm)
                          : prev.category;
                        return { ...prev, name: nextName, category: nextCat };
                      });
                    }}
                    onPaste={handlePasteImage}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-semibold focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 transition shadow-2xs text-xs sm:text-sm"
                  />
                </div>
              </div>



              {/* Código / SKU / Part Number e NCM */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Código / SKU / Part Number / Modelo
                  </label>
                  <input
                    type="text"
                    value={draft.sku || draft.partNumber || ''}
                    onChange={(e) => setDraft(prev => ({ ...prev, sku: e.target.value, partNumber: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700">
                      NCM Fiscal
                    </label>
                    {draft.ncm && (
                      <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                        validateNcm(draft.ncm).isKnown
                          ? 'bg-emerald-100 text-emerald-800'
                          : validateNcm(draft.ncm).isValid
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {validateNcm(draft.ncm).isKnown
                          ? 'Oficial TI'
                          : validateNcm(draft.ncm).isValid
                          ? '8 Dígitos'
                          : 'Incompleto'}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={draft.ncm || ''}
                    onChange={(e) => {
                      const formatted = formatNcm(e.target.value);
                      const autoCategory = getCategoryFromNcm(formatted);
                      setDraft(prev => ({
                        ...prev,
                        ncm: formatted,
                        // Só infere categoria automaticamente a partir do NCM se o usuário ainda não tiver escolhido uma categoria específica
                        category: (!prev.category || prev.category === 'Diversos & Sazonais' || prev.category === 'Geral') && autoCategory
                          ? normalizeToOfficialCategory(autoCategory)
                          : prev.category
                      }));
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono focus:outline-none focus:border-sky-500 text-xs"
                  />
                  {draft.ncm && validateNcm(draft.ncm).description && (
                    <p className="text-[10px] text-emerald-700 font-medium mt-1 truncate" title={validateNcm(draft.ncm).description}>
                      ✓ {validateNcm(draft.ncm).description}
                    </p>
                  )}
                </div>
              </div>

              {/* Preço em Dólar, Acréscimo Fornecedor %, Preço de Custo, Frete Unitário, Custo Total e Unidade */}
              <div className={`grid grid-cols-2 ${showShippingFields ? 'sm:grid-cols-6' : 'sm:grid-cols-4'} gap-3 items-start`}>
                <div className="flex flex-col">
                  <label className="h-8 flex items-end justify-center sm:justify-start text-xs font-bold text-slate-700 mb-1.5 leading-tight">
                    <span>Preço Dólar (US$)</span>
                  </label>
                  <input
                    type="text"
                    value={dollarInput}
                    onFocus={() => {
                      const parsed = parsePtBrNumber(dollarInput);
                      if (parsed <= 0) {
                        setDollarInput('');
                      }
                    }}
                    onChange={(e) => handleDollarChange(e.target.value)}
                    onBlur={handleDollarBlur}
                    title={`Preço em dólar americano (Cotação atual: ${formatBRL(effectiveDollarRate)})`}
                    className="w-full h-10 bg-slate-50 border border-slate-300 rounded-xl px-3 text-slate-900 font-mono font-bold focus:outline-none focus:border-sky-500 text-xs text-center"
                  />
                  {effectiveDollarRate > 0 && (
                    <p className="text-[10px] text-slate-400 text-center mt-1 font-medium truncate" title="Cotação do dia definida nas Configurações">
                      US$ 1 = {formatBRL(effectiveDollarRate)}
                    </p>
                  )}
                </div>

                <div className="flex flex-col">
                  <label className="h-8 flex items-end justify-center sm:justify-start text-xs font-bold text-slate-700 mb-1.5 leading-tight">
                    <span>Acréscimo (%)</span>
                  </label>
                  <input
                    type="text"
                    value={dollarSurchargeInput}
                    onFocus={() => {
                      const parsed = parsePtBrNumber(dollarSurchargeInput);
                      if (parsed <= 0) {
                        setDollarSurchargeInput('');
                      }
                    }}
                    onChange={(e) => handleSurchargeChange(e.target.value)}
                    onBlur={handleSurchargeBlur}
                    title="Porcentagem de acréscimo cobrada pelo fornecedor sobre o valor em dólar"
                    className="w-full h-10 bg-slate-50 border border-slate-300 rounded-xl px-3 text-slate-900 font-mono font-bold focus:outline-none focus:border-sky-500 text-xs text-center"
                  />
                  {suggestedSurcharge && (!dollarSurchargeInput || parsePtBrNumber(dollarSurchargeInput) <= 0) && (
                    <button
                      type="button"
                      onClick={() => applySuggestedSurcharge(suggestedSurcharge.percent)}
                      className="text-[10px] text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded px-1.5 py-0.5 mt-1 font-semibold text-center transition cursor-pointer truncate"
                      title={`Padrão aprendido para ${suggestedSurcharge.label}: ${suggestedSurcharge.percent}% (${suggestedSurcharge.confidence}). Clique para aplicar.`}
                    >
                      💡 Sugerido: {suggestedSurcharge.percent}%
                    </button>
                  )}
                </div>

                <div className="flex flex-col">
                  <label className="h-8 flex items-end justify-center sm:justify-start text-xs font-bold text-slate-700 mb-1.5 leading-tight">
                    <span>Preço de Custo (R$) *</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={costInput}
                    onFocus={() => {
                      if ((draft.costPrice || 0) <= 0) {
                        setCostInput('');
                      }
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCostInput(val);
                      const parsed = parsePtBrNumber(val);
                      setDraft(prev => ({ ...prev, costPrice: parsed }));
                    }}
                    onBlur={() => {
                      const parsed = parsePtBrNumber(costInput);
                      setDraft(prev => ({ ...prev, costPrice: parsed }));
                      setCostInput(formatCurrencyPtBr(parsed));
                    }}
                    className="w-full h-10 bg-slate-50 border border-slate-300 rounded-xl px-3 text-slate-900 font-mono font-bold focus:outline-none focus:border-sky-500 text-xs text-center"
                  />
                </div>

                {showShippingFields && (
                  <div className="flex flex-col">
                    <label className="h-8 flex items-end justify-center sm:justify-start gap-1 text-xs font-bold text-slate-700 mb-1.5 leading-tight">
                      <Truck className="w-3.5 h-3.5 text-amber-600 shrink-0 mb-0.5" />
                      <span>Frete Unitário (R$)</span>
                    </label>
                    <input
                      type="text"
                      value={shippingInput}
                      onFocus={() => {
                        const parsed = parsePtBrNumber(shippingInput);
                        if (parsed <= 0) {
                          setShippingInput('');
                        }
                      }}
                      onChange={(e) => {
                        setShippingInput(e.target.value);
                      }}
                      onBlur={() => {
                        const parsed = parsePtBrNumber(shippingInput);
                        setShippingInput(parsed > 0 ? formatCurrencyPtBr(parsed) : '0,00');
                        setDraft(prev => ({ ...prev, shippingCost: parsed }));
                      }}
                      title="Frete unitário a ser aplicado neste item no orçamento"
                      className="w-full h-10 bg-slate-50 border border-slate-300 rounded-xl px-3 text-slate-900 font-mono font-bold focus:outline-none focus:border-amber-500 focus:bg-white text-xs text-center"
                    />
                  </div>
                )}

                {showShippingFields && (
                  <div className="flex flex-col">
                    <label className="h-8 flex items-end justify-center sm:justify-start gap-1 text-xs font-bold text-slate-700 mb-1.5 leading-tight">
                      <Calculator className="w-3.5 h-3.5 text-sky-600 shrink-0 mb-0.5" />
                      <span>Custo Total (R$)</span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={formatCurrencyPtBr(currentTotalCostVal)}
                      title="Custo total unitário: Preço de Custo + Frete Unitário"
                      className="w-full h-10 bg-slate-100/90 border border-slate-300 rounded-xl px-3 text-slate-900 font-mono font-bold text-xs text-center cursor-default select-all focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex flex-col">
                  <label className="h-8 flex items-end justify-center sm:justify-start text-xs font-bold text-slate-700 mb-1.5 leading-tight">
                    <span>Unidade</span>
                  </label>
                  <CreatableCombobox
                    value={draft.unit || 'Un.'}
                    onChange={(val) => {
                      const finalVal = val.trim() || 'Un.';
                      setDraft(prev => ({ ...prev, unit: finalVal }));
                      // onAddUnit só é chamado pelo onAddOption (ao confirmar a nova entrada)
                    }}
                    options={availableUnits}
                    onAddOption={(newUnit) => {
                      if (onAddUnit) onAddUnit(newUnit);
                    }}
                    defaultValue="Un."
                    textAlign="center"
                    inputClassName="h-10 font-bold font-mono"
                  />
                </div>
              </div>

              {/* Categoria e Fornecedor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div className="flex flex-col">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Categoria
                  </label>
                  <CreatableCombobox
                    value={draft.category || 'Diversos & Sazonais'}
                    onChange={(val) => {
                      setDraft(prev => ({ ...prev, category: val }));
                    }}
                    options={allCategoryOptions}
                    onAddOption={(newCat) => {
                      const clean = newCat.trim();
                      if (!clean) return;
                      const official = normalizeToOfficialCategory(clean);
                      setDraft(prev => ({ ...prev, category: official }));
                      setLocalCategories(prev => prev.includes(official) ? prev : [...prev, official]);
                      if (onAddCategory) onAddCategory(official);
                    }}
                    defaultValue="Diversos & Sazonais"
                    textAlign="left"
                    inputClassName="h-10"
                  />
                </div>

                <div className="flex flex-col">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Fornecedor
                  </label>
                  <CreatableCombobox
                    value={draft.supplier || ''}
                    options={knownSuppliersList}
                    onChange={(val) => {
                      setDraft(prev => ({ ...prev, supplier: val }));
                      if (draft.sourceUrl && val) {
                        learnSupplier(draft.sourceUrl, val);
                      }
                    }}
                    textAlign="left"
                    inputClassName="h-10"
                  />
                </div>
              </div>

              {/* Link de Compra / Referência */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Link Direto de Compra ou Referência
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={draft.sourceUrl || ''}
                    onChange={(e) => {
                      const newUrl = e.target.value;
                      const detectedStore = extractStoreNameFromUrl(newUrl);
                      setDraft(prev => ({
                        ...prev,
                        sourceUrl: newUrl,
                        supplier: detectedStore || prev.supplier
                      }));
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono text-xs focus:outline-none focus:border-sky-500"
                  />
                  {draft.sourceUrl && (
                    <a
                      href={sanitizeExternalUrl(draft.sourceUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => openInNewWindow(draft.sourceUrl, e)}
                      className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition cursor-pointer"
                      title="Testar Link em nova janela"
                    >
                      <ExternalLink className="w-4 h-4 text-sky-600" />
                    </a>
                  )}
                </div>
              </div>

            </div>

            {/* Footer de Ações Flutuante / Fixo na base */}
            <div className="p-4 border-t border-slate-200 bg-white/95 backdrop-blur-md flex items-center justify-between gap-2 shrink-0 shadow-[0_-4px_12px_rgba(0,0,0,0.05)] z-10">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold transition text-xs cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="submit"
                onClick={(e) => {
                  e.preventDefault();
                  handleSubmit();
                }}
                className="px-5 py-2.5 bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-700 hover:to-indigo-700 text-white rounded-xl font-bold shadow-xs hover:shadow-md transition flex items-center gap-2 cursor-pointer text-xs sm:text-sm active:scale-[0.98]"
                title={saveButtonTitle}
              >
                <Save className="w-4 h-4 text-white" />
                <span>{saveButtonText}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Input de arquivo invisível para upload de foto local */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImageFileChange}
        accept="image/*"
        className="hidden"
      />

      {/* Modal de Zoom da Foto no Meio da Tela */}
      {zoomedImage && (
        <div 
          className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
        >
          <div 
            className="relative bg-white rounded-3xl pt-6 pb-7 px-6 sm:px-8 shadow-2xl max-w-md sm:max-w-lg w-full flex flex-col items-center animate-scaleIn border border-slate-100/80"
          >
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="absolute top-4 right-4 text-stone-500 hover:text-stone-800 transition p-1 cursor-pointer"
              title="Fechar (Esc)"
            >
              <X className="w-5 h-5 stroke-[2.2]" />
            </button>

            <div className="text-center px-4 pt-1 pb-5 w-full">
              <h2 className="text-base sm:text-lg font-black text-[#261f18] uppercase tracking-wide leading-tight font-sans">
                {zoomedImage.title}
              </h2>
              <p className="text-xs sm:text-xs font-bold text-[#5c3e1e] uppercase tracking-widest mt-1.5 font-sans">
                ESPECIFICAÇÃO TÉCNICA
              </p>
            </div>

            <div className="relative w-72 h-72 sm:w-84 sm:h-84 md:w-96 md:h-96 rounded-2xl overflow-hidden border-[3px] border-[#e59b12] shadow-md bg-white flex items-center justify-center p-3 my-2">
              <img
                src={zoomedImage.url}
                alt={zoomedImage.title}
                className="max-w-full max-h-full object-contain rounded-xl select-none"
              />
            </div>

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

      {/* Modal de Busca de Foto Web para o Catálogo */}
      {isWebImagePickerOpen && (
        <WebImagePickerModal
          isOpen={true}
          onClose={() => setIsWebImagePickerOpen(false)}
          productName={draft.name || draft.partNumber || ''}
          currentImageUrl={draft.imageUrl}
          onSelectImage={(url) => {
            setDraft(prev => ({ ...prev, imageUrl: url }));
            setIsWebImagePickerOpen(false);
          }}
        />
      )}
    </>
  );
};
