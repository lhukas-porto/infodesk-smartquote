import { reportError } from '../services/errorReporter';
import React, { useState, useEffect } from 'react';
import { 
  Settings, 
  Building, 
  Check, 
  Mail, 
  Save,
  Calculator,
  Sparkles,
  Layers,
  Tag,
  Box,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  X,
  Search,
  FileText,
  CreditCard,
  Truck,
  Store
} from 'lucide-react';
import { CompanySettings, Product } from '../types';
import { 
  saveSettings, 
  getRegisteredUnits, 
  getRegisteredCategories,
  getRegisteredPaymentMethods,
  saveRegisteredUnit,
  updateRegisteredUnit,
  deleteRegisteredUnit,
  resetRegisteredUnits,
  saveRegisteredCategory,
  updateRegisteredCategory,
  deleteRegisteredCategory,
  resetRegisteredCategories,
  saveRegisteredCategoriesList,
  saveRegisteredUnitsList,
  saveRegisteredPaymentMethodsList,
  saveRegisteredPaymentMethod,
  updateRegisteredPaymentMethod,
  deleteRegisteredPaymentMethod
} from '../utils/storage';
import { getStoredGeminiKey, saveStoredGeminiKey, getStoredSerpApiKey, saveStoredSerpApiKey } from '../services/priceScannerService';
import { 
  getRegisteredSuppliersDetailed, 
  saveRegisteredSupplier, 
  updateRegisteredSupplier, 
  deleteRegisteredSupplier, 
  resetRegisteredSuppliers,
  SupplierDetail 
} from '../services/supplierLearningService';
import { maskPhone } from '../utils/aiEmailParser';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: CompanySettings;
  onSaveSettings: (newSettings: CompanySettings) => void;
  products?: Product[];
  onProductsUpdated?: (products: Product[]) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
  products = [],
  onProductsUpdated
}) => {
  const [activeTab, setActiveTab] = useState<'general' | 'catalog' | 'payments' | 'suppliers'>('general');
  const [form, setForm] = useState<CompanySettings>(() => {
    const s = { ...settings };
    if (s.email && s.email.includes('infodesk.com.br')) s.email = s.email.replace('@infodesk.com.br', '@infodesk.net.br');
    if (s.googleAccountEmail && s.googleAccountEmail.includes('infodesk.com.br')) s.googleAccountEmail = s.googleAccountEmail.replace('@infodesk.com.br', '@infodesk.net.br');
    if (!s.googleAccountEmail) s.googleAccountEmail = 'lucas@infodesk.net.br';
    if (!s.email) s.email = 'lucas@infodesk.net.br';
    return s;
  });
  const [markupInput, setMarkupInput] = useState<string>('');
  const [taxInput, setTaxInput] = useState<string>('');
  const [dollarRateInput, setDollarRateInput] = useState<string>(() => {
    const rate = settings.dailyDollarRate !== undefined && settings.dailyDollarRate > 0 ? settings.dailyDollarRate : 5.60;
    return Number(rate).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  });
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [geminiKey, setGeminiKey] = useState(getStoredGeminiKey());
  const [serpApiKey, setSerpApiKey] = useState(getStoredSerpApiKey());
  const [isSaving, setIsSaving] = useState(false);
  const prevIsOpenRef = React.useRef(false);

  // Estados de Categorias e Unidades
  const [categories, setCategories] = useState<string[]>(() => getRegisteredCategories());
  const [units, setUnits] = useState<string[]>(() => getRegisteredUnits());
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [newUnitInput, setNewUnitInput] = useState('');
  const [searchCategory, setSearchCategory] = useState('');
  const [searchUnit, setSearchUnit] = useState('');
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editCategoryVal, setEditCategoryVal] = useState('');
  const [editingUnit, setEditingUnit] = useState<string | null>(null);
  const [editUnitVal, setEditUnitVal] = useState('');

  // Estados de Formas de Pagamento
  const [paymentMethods, setPaymentMethods] = useState<string[]>(() => getRegisteredPaymentMethods());
  const [newPaymentMethodInput, setNewPaymentMethodInput] = useState('');
  const [searchPaymentMethod, setSearchPaymentMethod] = useState('');
  const [editingPaymentMethod, setEditingPaymentMethod] = useState<string | null>(null);
  const [editPaymentMethodVal, setEditPaymentMethodVal] = useState('');

  // Estados de Fornecedores
  const [suppliers, setSuppliers] = useState<SupplierDetail[]>(() => getRegisteredSuppliersDetailed(products));
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newSupplierDomain, setNewSupplierDomain] = useState('');
  const [searchSupplier, setSearchSupplier] = useState('');
  const [editingSupplier, setEditingSupplier] = useState<string | null>(null);
  const [editSupplierName, setEditSupplierName] = useState('');
  const [editSupplierDomain, setEditSupplierDomain] = useState('');
  const [editPropagateProducts, setEditPropagateProducts] = useState(true);

  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const showFeedback = (msg: string) => {
    setFeedbackMessage(msg);
    setTimeout(() => {
      setFeedbackMessage(null);
    }, 2800);
  };

  const sortedCategories = React.useMemo(() => {
    return [...categories].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }, [categories]);

  const sortedUnits = React.useMemo(() => {
    return [...units].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }, [units]);

  const sortedPaymentMethods = React.useMemo(() => {
    return [...paymentMethods].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }, [paymentMethods]);

  const filteredCategories = sortedCategories.filter(c => 
    c.toLowerCase().includes(searchCategory.toLowerCase())
  );

  const filteredUnits = sortedUnits.filter(u => 
    u.toLowerCase().includes(searchUnit.toLowerCase())
  );

  const filteredPaymentMethods = sortedPaymentMethods.filter(m =>
    m.toLowerCase().includes(searchPaymentMethod.toLowerCase())
  );

  const filteredSuppliers = React.useMemo(() => {
    return suppliers.filter(s => {
      if (!searchSupplier.trim()) return true;
      const q = searchSupplier.toLowerCase();
      return s.name.toLowerCase().includes(q) || s.domains.some(d => d.toLowerCase().includes(q));
    });
  }, [suppliers, searchSupplier]);

  useEffect(() => {
    if (isOpen && !prevIsOpenRef.current) {
      const s = { ...settings };
      if (s.email && s.email.includes('infodesk.com.br')) s.email = s.email.replace('@infodesk.com.br', '@infodesk.net.br');
      if (s.googleAccountEmail && s.googleAccountEmail.includes('infodesk.com.br')) s.googleAccountEmail = s.googleAccountEmail.replace('@infodesk.com.br', '@infodesk.net.br');
      if (!s.googleAccountEmail) s.googleAccountEmail = 'lucas@infodesk.net.br';
      if (!s.email) s.email = 'lucas@infodesk.net.br';
      setForm(s);
      setMarkupInput(settings.defaultMarkupPercent !== undefined ? String(settings.defaultMarkupPercent).replace('.', ',') : '23,5');
      setTaxInput(settings.defaultTaxPercent !== undefined ? String(settings.defaultTaxPercent).replace('.', ',') : '9,1');
      const rate = settings.dailyDollarRate !== undefined && settings.dailyDollarRate > 0 ? settings.dailyDollarRate : 5.60;
      setDollarRateInput(Number(rate).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
      setGeminiKey(getStoredGeminiKey());
      setSerpApiKey(getStoredSerpApiKey());
      setCategories(getRegisteredCategories());
      setUnits(getRegisteredUnits());
      setPaymentMethods(getRegisteredPaymentMethods());
      setSuppliers(getRegisteredSuppliersDetailed(products));
      setEditingCategory(null);
      setEditingUnit(null);
      setEditingPaymentMethod(null);
      setEditingSupplier(null);
      setNewCategoryInput('');
      setNewUnitInput('');
      setNewPaymentMethodInput('');
      setNewSupplierName('');
      setNewSupplierDomain('');
    }
    prevIsOpenRef.current = isOpen;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    const handleMetaChanged = () => {
      setCategories(getRegisteredCategories());
      setUnits(getRegisteredUnits());
      setPaymentMethods(getRegisteredPaymentMethods());
      
      let currentProductsList = products;
      try {
        const raw = localStorage.getItem('infodesk_products');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) currentProductsList = parsed;
        }
      } catch { /* noop */ }
      setSuppliers(getRegisteredSuppliersDetailed(currentProductsList));
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('infodesk_metadata_changed', handleMetaChanged);
    window.addEventListener('infodesk:suppliers-updated', handleMetaChanged);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('infodesk_metadata_changed', handleMetaChanged);
      window.removeEventListener('infodesk:suppliers-updated', handleMetaChanged);
    };
  }, [isOpen, settings, products, onClose]);

  // Handlers de Categorias
  const handleAddCategory = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = newCategoryInput.trim();
    if (!clean) return;
    if (categories.some(c => c.toLowerCase() === clean.toLowerCase())) {
      showFeedback('Esta categoria já está cadastrada.');
      return;
    }
    const updated = saveRegisteredCategory(clean);
    setCategories(updated);
    setNewCategoryInput('');
    showFeedback(`Categoria "${clean}" adicionada com sucesso!`);
  };

  const handleStartEditCategory = (cat: string) => {
    setEditingCategory(cat);
    setEditCategoryVal(cat);
  };

  const handleSaveEditCategory = (oldCat: string) => {
    const cleanNew = editCategoryVal.trim();
    if (!cleanNew || cleanNew.toLowerCase() === oldCat.toLowerCase()) {
      setEditingCategory(null);
      return;
    }
    const updated = updateRegisteredCategory(oldCat, cleanNew);
    setCategories(updated);
    setEditingCategory(null);
    showFeedback(`Categoria renomeada para "${cleanNew}".`);
  };

  const handleDeleteCategory = (cat: string) => {
    const updated = deleteRegisteredCategory(cat);
    setCategories(updated);
    if (editingCategory === cat) setEditingCategory(null);
    showFeedback(`Categoria "${cat}" removida.`);
  };

  const handleResetCategories = () => {
    if (window.confirm('Tem certeza que deseja restaurar as categorias padrão do sistema? Suas categorias personalizadas serão redefinidas.')) {
      const updated = resetRegisteredCategories();
      setCategories(updated);
      showFeedback('Categorias padrão restauradas com sucesso!');
    }
  };

  // Handlers de Unidades
  const handleAddUnit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = newUnitInput.trim();
    if (!clean) return;
    if (units.some(u => u.toLowerCase() === clean.toLowerCase())) {
      showFeedback('Esta unidade de medida já está cadastrada.');
      return;
    }
    const updated = saveRegisteredUnit(clean);
    setUnits(updated);
    setNewUnitInput('');
    showFeedback(`Unidade "${clean}" adicionada com sucesso!`);
  };

  const handleStartEditUnit = (unit: string) => {
    setEditingUnit(unit);
    setEditUnitVal(unit);
  };

  const handleSaveEditUnit = (oldUnit: string) => {
    const cleanNew = editUnitVal.trim();
    if (!cleanNew || cleanNew.toLowerCase() === oldUnit.toLowerCase()) {
      setEditingUnit(null);
      return;
    }
    const updated = updateRegisteredUnit(oldUnit, cleanNew);
    setUnits(updated);
    setEditingUnit(null);
    showFeedback(`Unidade renomeada para "${cleanNew}".`);
  };

  const handleDeleteUnit = (unit: string) => {
    const updated = deleteRegisteredUnit(unit);
    setUnits(updated);
    if (editingUnit === unit) setEditingUnit(null);
    showFeedback(`Unidade "${unit}" removida.`);
  };

  const handleResetUnits = () => {
    if (window.confirm('Tem certeza que deseja restaurar as unidades de medida padrão? Suas unidades personalizadas serão redefinidas.')) {
      const updated = resetRegisteredUnits();
      setUnits(updated);
      showFeedback('Unidades de medida padrão restauradas com sucesso!');
    }
  };

  // Handlers de Formas de Pagamento
  const handleAddPaymentMethod = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = newPaymentMethodInput.trim();
    if (!clean) return;
    if (paymentMethods.some(m => m.toLowerCase() === clean.toLowerCase())) {
      showFeedback('Esta forma de pagamento já está cadastrada.');
      return;
    }
    const updated = saveRegisteredPaymentMethod(clean);
    setPaymentMethods(updated);
    setNewPaymentMethodInput('');
    showFeedback(`Forma de pagamento "${clean}" adicionada com sucesso!`);
  };

  const handleStartEditPaymentMethod = (method: string) => {
    setEditingPaymentMethod(method);
    setEditPaymentMethodVal(method);
  };

  const handleSaveEditPaymentMethod = (oldMethod: string) => {
    const cleanNew = editPaymentMethodVal.trim();
    if (!cleanNew || cleanNew.toLowerCase() === oldMethod.toLowerCase()) {
      setEditingPaymentMethod(null);
      return;
    }
    const updated = updateRegisteredPaymentMethod(oldMethod, cleanNew);
    setPaymentMethods(updated);
    setEditingPaymentMethod(null);
    showFeedback(`Forma de pagamento renomeada para "${cleanNew}".`);
  };

  const handleDeletePaymentMethod = (method: string) => {
    const updated = deleteRegisteredPaymentMethod(method);
    setPaymentMethods(updated);
    if (editingPaymentMethod === method) setEditingPaymentMethod(null);
    showFeedback(`Forma de pagamento "${method}" removida.`);
  };

  // Handlers da Aba Oficial de Fornecedores
  const handleAddSupplier = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanName = newSupplierName.trim();
    if (!cleanName) return;

    if (suppliers.some(s => s.name.toLowerCase() === cleanName.toLowerCase())) {
      showFeedback(`O fornecedor "${cleanName}" já está cadastrado.`);
      return;
    }

    saveRegisteredSupplier(cleanName, newSupplierDomain.trim());
    setSuppliers(getRegisteredSuppliersDetailed(products));
    setNewSupplierName('');
    setNewSupplierDomain('');
    showFeedback(`Fornecedor "${cleanName}" adicionado com sucesso!`);
  };

  const handleStartEditSupplier = (s: SupplierDetail) => {
    setEditingSupplier(s.name);
    setEditSupplierName(s.name);
    setEditSupplierDomain(s.domains[0] || '');
    setEditPropagateProducts(true);
  };

  const handleSaveEditSupplier = (oldName: string) => {
    const cleanNewName = editSupplierName.trim();
    if (!cleanNewName) return;

    const res = updateRegisteredSupplier(
      oldName,
      cleanNewName,
      editSupplierDomain.trim(),
      editPropagateProducts
    );

    // Se produtos foram modificados, atualiza catálogo no estado da aplicação
    let updatedProductsList = products;
    if (res.updatedProducts > 0) {
      try {
        const raw = localStorage.getItem('infodesk_products');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            updatedProductsList = parsed;
            if (onProductsUpdated) {
              onProductsUpdated(parsed);
            }
          }
        }
      } catch { /* noop */ }
    } else if (oldName.toLowerCase() !== cleanNewName.toLowerCase()) {
      // Se não atualizou no localStorage ou não tinha produtos, substitui localmente para consistência imediata
      updatedProductsList = (products || []).map(p => 
        p?.supplier?.trim().toLowerCase() === oldName.trim().toLowerCase()
          ? { ...p, supplier: cleanNewName }
          : p
      );
    }

    setSuppliers(getRegisteredSuppliersDetailed(updatedProductsList));
    setEditingSupplier(null);

    const msg = res.updatedProducts > 0 
      ? `Fornecedor renomeado para "${cleanNewName}" e atualizado em ${res.updatedProducts} produto(s)!`
      : `Fornecedor renomeado para "${cleanNewName}".`;
    showFeedback(msg);
  };

  const handleDeleteSupplier = (name: string) => {
    if (window.confirm(`Deseja realmente remover o fornecedor "${name}" das sugestões automáticas do sistema?`)) {
      deleteRegisteredSupplier(name);
      
      let curProds = products;
      try {
        const raw = localStorage.getItem('infodesk_products');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) curProds = parsed;
        }
      } catch { /* noop */ }

      setSuppliers(getRegisteredSuppliersDetailed(curProds));
      if (editingSupplier === name) setEditingSupplier(null);
      showFeedback(`Fornecedor "${name}" removido.`);
    }
  };

  const handleResetSuppliers = () => {
    if (window.confirm('Deseja restaurar a lista padrão oficial de fornecedores e distribuidores?')) {
      resetRegisteredSuppliers();
      setSuppliers(getRegisteredSuppliersDetailed(products));
      showFeedback('Lista padrão de fornecedores restaurada com sucesso!');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    const parsePtBrNumber = (raw: string): number => {
      const cleaned = raw.replace('R$', '').replace('%', '').trim();
      if (!cleaned) return NaN;
      const normalized = cleaned.includes(',')
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned;
      return parseFloat(normalized);
    };

    const parsedMarkup = parsePtBrNumber(markupInput);
    const parsedTax = parsePtBrNumber(taxInput);
    const parsedDollar = parsePtBrNumber(dollarRateInput);

    const cleanEmail = (form.email || form.googleAccountEmail || 'lucas@infodesk.net.br').trim().toLowerCase().replace('@infodesk.com.br', '@infodesk.net.br');
    const cleanGoogleEmail = (form.googleAccountEmail || cleanEmail || 'lucas@infodesk.net.br').trim().toLowerCase().replace('@infodesk.com.br', '@infodesk.net.br');

    const updatedForm: CompanySettings = {
      ...form,
      id: settings.id || form.id,
      email: cleanEmail,
      googleAccountEmail: cleanGoogleEmail,
      defaultMarkupPercent: !isNaN(parsedMarkup) && parsedMarkup >= 0 ? parsedMarkup : (form.defaultMarkupPercent ?? 23.5),
      defaultTaxPercent: !isNaN(parsedTax) && parsedTax >= 0 ? parsedTax : (form.defaultTaxPercent ?? 9.1),
      dailyDollarRate: !isNaN(parsedDollar) && parsedDollar > 0 ? parsedDollar : (form.dailyDollarRate ?? 5.60),
      defaultShippingCost: form.defaultShippingCost ?? settings.defaultShippingCost ?? 0
    };

    saveSettings(updatedForm);
    saveStoredGeminiKey(geminiKey);
    saveStoredSerpApiKey(serpApiKey);
    saveRegisteredCategoriesList(categories);
    saveRegisteredUnitsList(units);
    saveRegisteredPaymentMethodsList(paymentMethods);
    try {
      if (onSaveSettings) {
        await onSaveSettings(updatedForm);
      }
      setSavedSuccess(true);
      setTimeout(() => {
        setSavedSuccess(false);
        onClose();
      }, 800);
    } catch (err) {
      console.error('Erro ao salvar configurações:', err);
      reportError('Falha ao salvar configurações', err, 'SettingsModal - handleSubmit');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-4xl h-[680px] max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-scaleIn">
        
        {/* Cabeçalho do Modal */}
        <div className="p-5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-br from-amber-500 to-amber-700 text-white rounded-xl shadow-xs shrink-0 flex items-center justify-center">
              <Settings className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Configurações da Infodesk</h2>
              <p className="text-xs text-slate-500">Personalize dados cadastrais, impostos, conexões, fornecedores, categorias e unidades</p>
            </div>
          </div>

          <button 
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center text-xs font-bold transition cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Abas de Navegação */}
        <div className="flex border-b border-slate-200 bg-white px-6 pt-2 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            className={`flex items-center gap-2 py-3 px-4 border-b-2 font-bold text-xs transition cursor-pointer ${
              activeTab === 'general'
                ? 'border-sky-600 text-sky-700 bg-sky-50/60 rounded-t-xl'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50 rounded-t-xl'
            }`}
          >
            <Building className="w-4 h-4 text-sky-600" />
            <span>Empresa, Impostos & Conexões</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className={`flex items-center gap-2 py-3 px-4 border-b-2 font-bold text-xs transition cursor-pointer ${
              activeTab === 'catalog'
                ? 'border-sky-600 text-sky-700 bg-sky-50/60 rounded-t-xl'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50 rounded-t-xl'
            }`}
          >
            <Layers className="w-4 h-4 text-sky-600" />
            <span>Categorias & Unidades</span>
            <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
              {categories.length + units.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className={`flex items-center gap-2 py-3 px-4 border-b-2 font-bold text-xs transition cursor-pointer whitespace-nowrap ${
              activeTab === 'payments'
                ? 'border-sky-600 text-sky-700 bg-sky-50/60 rounded-t-xl'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50 rounded-t-xl'
            }`}
          >
            <CreditCard className="w-4 h-4 text-sky-600" />
            <span>Formas de Pagamento</span>
            <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
              {paymentMethods.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('suppliers')}
            className={`flex items-center gap-2 py-3 px-4 border-b-2 font-bold text-xs transition cursor-pointer whitespace-nowrap ${
              activeTab === 'suppliers'
                ? 'border-sky-600 text-sky-700 bg-sky-50/60 rounded-t-xl'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50 rounded-t-xl'
            }`}
          >
            <Truck className="w-4 h-4 text-sky-600" />
            <span>Fornecedores</span>
            <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
              {suppliers.length}
            </span>
          </button>
        </div>

        {/* Toast de Feedback */}
        {feedbackMessage && (
          <div className="mx-6 mt-3 px-3.5 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-center justify-between shadow-xs animate-fadeIn">
            <span className="flex items-center gap-1.5">
              <Check className="w-4 h-4 text-emerald-600" />
              {feedbackMessage}
            </span>
            <button 
              onClick={() => setFeedbackMessage(null)}
              className="text-emerald-600 hover:text-emerald-900 text-xs font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* Conteúdo da Aba Geral */}
        {activeTab === 'general' && (
          <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 text-xs flex-1">
            
            <h3 className="font-bold text-sky-700 uppercase tracking-wider text-xs flex items-center gap-1.5 border-b border-slate-200 pb-1">
              <Building className="w-3.5 h-3.5" /> Dados Cadastrais da Empresa
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Razão Social</label>
                <input
                  type="text"
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Nome Fantasia</label>
                <input
                  type="text"
                  value={form.tradeName}
                  onChange={(e) => setForm({ ...form, tradeName: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 font-medium mb-1">CNPJ</label>
                <input
                  type="text"
                  value={form.cnpj}
                  onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Inscrição Estadual (I.E.)</label>
                <input
                  type="text"
                  value={form.stateRegistration}
                  onChange={(e) => setForm({ ...form, stateRegistration: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-slate-600 font-medium mb-1">Endereço Comercial</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Cidade – UF</label>
                <input
                  type="text"
                  value={form.cityState}
                  onChange={(e) => setForm({ ...form, cityState: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Responsável</label>
                <input
                  type="text"
                  value={form.representativeName}
                  onChange={(e) => setForm({ ...form, representativeName: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Telefone Fixo</label>
                <input
                  type="text"
                  maxLength={15}
                  value={maskPhone(form.phone)}
                  onChange={(e) => setForm({ ...form, phone: maskPhone(e.target.value) })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">WhatsApp</label>
                <input
                  type="text"
                  maxLength={15}
                  value={maskPhone(form.whatsapp)}
                  onChange={(e) => setForm({ ...form, whatsapp: maskPhone(e.target.value) })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <h3 className="font-bold text-sky-700 uppercase tracking-wider text-xs flex items-center gap-1.5 border-b border-slate-200 pb-1 pt-3">
              <Calculator className="w-3.5 h-3.5" /> Parâmetros de Composição de Preço
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Margem de Lucro Padrão (%)</label>
                <div className="relative">
                  <input
                    type="text"
                    value={markupInput}
                    onChange={(e) => {
                      setMarkupInput(e.target.value);
                      const clean = e.target.value.replace('%', '').trim().replace(',', '.');
                      const parsed = parseFloat(clean);
                      if (!isNaN(parsed) && parsed >= 0) {
                        setForm(prev => ({ ...prev, defaultMarkupPercent: parsed }));
                      }
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-3 pr-7 py-2 text-slate-900 focus:outline-none focus:border-sky-500 font-semibold"
                  />
                  <span className="absolute right-2.5 top-2 text-xs text-slate-400">%</span>
                </div>
                <span className="text-[10px] text-slate-400">Margem líquida desejada</span>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Alíquota de Imposto Padrão (%)</label>
                <div className="relative">
                  <input
                    type="text"
                    value={taxInput}
                    onChange={(e) => {
                      setTaxInput(e.target.value);
                      const clean = e.target.value.replace('%', '').trim().replace(',', '.');
                      const parsed = parseFloat(clean);
                      if (!isNaN(parsed) && parsed >= 0) {
                        setForm(prev => ({ ...prev, defaultTaxPercent: parsed }));
                      }
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-3 pr-7 py-2 text-slate-900 focus:outline-none focus:border-sky-500 font-semibold"
                  />
                  <span className="absolute right-2.5 top-2 text-xs text-slate-400">%</span>
                </div>
                <span className="text-[10px] text-slate-400">Ex: Simples Nacional 9,1%</span>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1 flex items-center justify-between">
                  <span>Dólar do Dia (R$)</span>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">US$ 1,00</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">R$</span>
                  <input
                    type="text"
                    value={dollarRateInput}
                    onChange={(e) => {
                      setDollarRateInput(e.target.value);
                      const val = e.target.value.replace('R$', '').trim();
                      const clean = val.includes(',') ? val.replace(/\./g, '').replace(',', '.') : val;
                      const parsed = parseFloat(clean);
                      if (!isNaN(parsed) && parsed > 0) {
                        setForm(prev => ({ ...prev, dailyDollarRate: parsed }));
                      }
                    }}
                    onBlur={() => {
                      const val = dollarRateInput.replace('R$', '').trim();
                      const clean = val.includes(',') ? val.replace(/\./g, '').replace(',', '.') : val;
                      const parsed = parseFloat(clean);
                      if (!isNaN(parsed) && parsed > 0) {
                        setDollarRateInput(parsed.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
                        setForm(prev => ({ ...prev, dailyDollarRate: parsed }));
                      }
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-8 pr-3 py-2 text-slate-900 focus:outline-none focus:border-emerald-500 font-semibold font-mono"
                  />
                </div>
                <span className="text-[10px] text-slate-400">Cotação p/ cálculo de itens em US$</span>
              </div>
            </div>

            <h3 className="font-bold text-sky-700 uppercase tracking-wider text-xs flex items-center gap-1.5 border-b border-slate-200 pb-1 pt-3">
              <FileText className="w-3.5 h-3.5" /> Condições Comerciais Padrão das Propostas
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-600 font-medium mb-1 flex items-center justify-between">
                  <span>Condições de Pagamento Padrão</span>
                  <span className="text-[10px] text-sky-700 font-bold font-mono">Padrão: Faturado</span>
                </label>
                <div className="flex gap-1.5 mb-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, defaultPaymentTerms: 'Faturado.' }))}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                      form.defaultPaymentTerms?.toLowerCase().includes('faturado')
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    Faturado
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, defaultPaymentTerms: 'À vista.' }))}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                      form.defaultPaymentTerms?.toLowerCase().includes('vista')
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    À vista
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, defaultPaymentTerms: '30 (trinta) dias.' }))}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                      !form.defaultPaymentTerms?.toLowerCase().includes('faturado') && !form.defaultPaymentTerms?.toLowerCase().includes('vista')
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    30 dias
                  </button>
                </div>
                <input
                  type="text"
                  value={form.defaultPaymentTerms || 'Faturado.'}
                  onChange={(e) => setForm({ ...form, defaultPaymentTerms: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-sky-500 text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1 flex items-center justify-between">
                  <span>Termos de Garantia Padrão</span>
                  <span className="text-[10px] text-sky-700 font-bold font-mono">Padrão: 6m Balcão</span>
                </label>
                <div className="flex gap-1.5 mb-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, defaultWarrantyTerms: '06 (seis) meses balcão para defeitos de fabricação.' }))}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                      form.defaultWarrantyTerms?.includes('06') || form.defaultWarrantyTerms?.includes('6')
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    6m Balcão
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, defaultWarrantyTerms: '12 (doze) meses balcão para defeitos de fabricação.' }))}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                      form.defaultWarrantyTerms?.includes('12') && !form.defaultWarrantyTerms?.toLowerCase().includes('autorizada')
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    12m Balcão
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, defaultWarrantyTerms: '12 (doze) meses na rede autorizada para defeitos de fabricação.' }))}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                      form.defaultWarrantyTerms?.toLowerCase().includes('autorizada')
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    12m Autorizada
                  </button>
                </div>
                <input
                  type="text"
                  value={form.defaultWarrantyTerms || '06 (seis) meses balcão para defeitos de fabricação.'}
                  onChange={(e) => setForm({ ...form, defaultWarrantyTerms: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-sky-500 text-xs font-semibold"
                />
              </div>
            </div>

            <h3 className="font-bold text-sky-700 uppercase tracking-wider text-xs flex items-center gap-1.5 border-b border-slate-200 pb-1 pt-3">
              <Mail className="w-3.5 h-3.5" /> Integração Google Workspace
            </h3>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1">
                <label className="block text-slate-900 font-bold text-xs mb-1">Conta Conectada ao Gmail / Google Workspace</label>
                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    value={form.googleAccountEmail || 'lucas@infodesk.net.br'}
                    onChange={(e) => {
                      const val = e.target.value.trim().toLowerCase();
                      setForm(prev => ({
                        ...prev,
                        googleAccountEmail: val,
                        email: val
                      }));
                    }}
                    className="w-full max-w-sm bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-slate-900 font-mono text-xs focus:outline-none focus:border-sky-500 shadow-2xs"
                  />
                </div>
                <p className="text-[10px] text-slate-500 mt-1">E-mail corporativo utilizado para emissão e envio oficial via Google Workspace.</p>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full font-bold text-[10px] flex items-center gap-1">
                  <Check className="w-3 h-3" /> Sincronizado
                </span>
              </div>
            </div>

            <h3 className="font-bold text-sky-700 uppercase tracking-wider text-xs flex items-center gap-1.5 border-b border-slate-200 pb-1 pt-3">
              <Sparkles className="w-3.5 h-3.5" /> Scanner de Preços Web (Google Gemini)
            </h3>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
              <div>
                <label className="block text-slate-700 font-semibold mb-1 flex items-center justify-between">
                  <span>Chave de API Gemini (Opcional - Grátis)</span>
                  <a 
                    href="https://aistudio.google.com/app/apikey" 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="text-sky-600 hover:text-sky-700 underline text-[10px] font-normal"
                  >
                    Criar chave grátis no Google AI Studio ↗
                  </a>
                </label>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono text-xs focus:outline-none focus:border-sky-500"
                />
              </div>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                💡 <strong>Pesquisas Ilimitadas:</strong> Permite ao Scanner de Preços pesquisar a web ao vivo com Google Search Grounding em tempo real. Se deixar em branco, o scanner utilizará a base inteligente e agregadores locais.
              </p>

              {/* Chave Google Shopping / SerpApi / ValueSerp */}
              <div className="pt-2 border-t border-slate-100">
                <label className="block text-slate-700 font-semibold mb-1 flex items-center justify-between">
                  <span>Chave Google Shopping API (SerpApi / ValueSerp)</span>
                  <div className="flex items-center gap-2">
                    <a 
                      href="https://serpapi.com/" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-sky-600 hover:text-sky-700 underline text-[10px] font-normal"
                    >
                      SerpApi (100 grátis) ↗
                    </a>
                    <span className="text-slate-300">|</span>
                    <a 
                      href="https://www.valueserp.com/" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-sky-600 hover:text-sky-700 underline text-[10px] font-normal"
                    >
                      ValueSerp (1.000 grátis) ↗
                    </a>
                  </div>
                </label>
                <input
                  type="password"
                  value={serpApiKey}
                  onChange={(e) => setSerpApiKey(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono text-xs focus:outline-none focus:border-sky-500"
                />
                <p className="text-[10px] text-slate-500 leading-relaxed mt-1">
                  🛍️ <strong>Preços Reais & Patrocinados do Google Shopping:</strong> Extrai automaticamente o menor preço de custo real do carrossel do Google Shopping Brasil, vinculando a loja e o link direto do produto para comprar.
                </p>
              </div>
            </div>

            <div className="pt-4 flex justify-end gap-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 text-slate-600 hover:text-slate-900 rounded-xl font-semibold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white rounded-xl font-bold shadow-sm transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {savedSuccess ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-300" />
                    <span>Salvo com Sucesso!</span>
                  </>
                ) : isSaving ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Salvando no Banco...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Salvar Alterações</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* Conteúdo da Aba Categorias & Unidades */}
        {activeTab === 'catalog' && (
          <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
            
            <div className="bg-sky-50/70 border border-sky-200/80 rounded-2xl p-4 flex items-start gap-3">
              <div className="p-2 bg-sky-100 text-sky-700 rounded-xl">
                <Layers className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Gerenciador de Categorias & Unidades de Medida</h3>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  As opções cadastradas abaixo ficam disponíveis instantaneamente em todos os formulários do <strong>Gerador de Propostas</strong> e da <strong>Base de Produtos</strong>. Edições e exclusões são salvas em tempo real.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              
              {/* Painel: CATEGORIAS */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col h-[500px]">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-sky-50 text-sky-700 rounded-lg border border-sky-200">
                      <Tag className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900 text-xs">Categorias de Produtos</h4>
                      <p className="text-[10px] text-slate-400">{categories.length} cadastradas</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetCategories}
                    title="Restaurar lista padrão original da Infodesk"
                    className="text-[10px] font-semibold text-slate-500 hover:text-sky-700 flex items-center gap-1 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restaurar Padrão
                  </button>
                </div>

                {/* Form Adicionar Nova Categoria */}
                <form onSubmit={handleAddCategory} className="flex gap-2 mb-3">
                  <input
                    type="text"
                    value={newCategoryInput}
                    onChange={(e) => setNewCategoryInput(e.target.value)}
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    disabled={!newCategoryInput.trim()}
                    className="px-3 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white rounded-xl font-bold text-xs flex items-center gap-1 transition shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar
                  </button>
                </form>

                {/* Busca Rápida */}
                {categories.length > 5 && (
                  <div className="relative mb-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={searchCategory}
                      onChange={(e) => setSearchCategory(e.target.value)}
                      className="w-full bg-slate-50/70 border border-slate-200 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                )}

                {/* Lista de Categorias com Rolagem */}
                <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                  {filteredCategories.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-center p-4 text-slate-400 text-xs">
                      Nenhuma categoria encontrada.
                    </div>
                  ) : (
                    filteredCategories.map((cat) => {
                      const isEditing = editingCategory === cat;

                      return (
                        <div 
                          key={cat}
                          className={`flex items-center justify-between p-2 rounded-xl border transition ${
                            isEditing 
                              ? 'bg-sky-50 border-sky-300 ring-1 ring-sky-300' 
                              : 'bg-slate-50/70 hover:bg-slate-100/80 border-slate-200/80'
                          }`}
                        >
                          {isEditing ? (
                            <div className="flex items-center gap-1.5 flex-1 min-w-0 mr-2">
                              <input
                                type="text"
                                autoFocus
                                value={editCategoryVal}
                                onChange={(e) => setEditCategoryVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveEditCategory(cat);
                                  if (e.key === 'Escape') setEditingCategory(null);
                                }}
                                className="w-full bg-white border border-sky-400 rounded-lg px-2.5 py-1 text-xs text-slate-900 font-semibold focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveEditCategory(cat)}
                                title="Salvar alteração"
                                className="p-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCategory(null)}
                                title="Cancelar"
                                className="p-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg transition cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <span className="font-semibold text-slate-800 text-xs truncate max-w-[210px]">
                                {cat}
                              </span>
                              <div className="flex items-center gap-1 opacity-80 hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditCategory(cat)}
                                  title={`Editar nome da categoria "${cat}"`}
                                  className="p-1 hover:bg-white text-slate-500 hover:text-sky-600 rounded-lg transition border border-transparent hover:border-slate-200 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCategory(cat)}
                                  title={`Excluir categoria "${cat}"`}
                                  className="p-1 hover:bg-white text-slate-400 hover:text-rose-600 rounded-lg transition border border-transparent hover:border-slate-200 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Painel: UNIDADES DE MEDIDA */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col h-[500px]">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-sky-50 text-sky-700 rounded-lg border border-sky-200">
                      <Box className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900 text-xs">Unidades de Medida</h4>
                      <p className="text-[10px] text-slate-400">{units.length} cadastradas</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetUnits}
                    title="Restaurar lista de unidades padrão original da Infodesk"
                    className="text-[10px] font-semibold text-slate-500 hover:text-sky-700 flex items-center gap-1 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restaurar Padrão
                  </button>
                </div>

                {/* Form Adicionar Nova Unidade */}
                <form onSubmit={handleAddUnit} className="flex gap-2 mb-3">
                  <input
                    type="text"
                    value={newUnitInput}
                    onChange={(e) => setNewUnitInput(e.target.value)}
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-sky-500 font-mono"
                  />
                  <button
                    type="submit"
                    disabled={!newUnitInput.trim()}
                    className="px-3 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white rounded-xl font-bold text-xs flex items-center gap-1 transition shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar
                  </button>
                </form>

                {/* Busca Rápida */}
                {units.length > 5 && (
                  <div className="relative mb-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={searchUnit}
                      onChange={(e) => setSearchUnit(e.target.value)}
                      className="w-full bg-slate-50/70 border border-slate-200 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-sky-500 font-mono"
                    />
                  </div>
                )}

                {/* Lista de Unidades com Rolagem */}
                <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                  {filteredUnits.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-center p-4 text-slate-400 text-xs">
                      Nenhuma unidade encontrada.
                    </div>
                  ) : (
                    filteredUnits.map((u) => {
                      const isEditing = editingUnit === u;

                      return (
                        <div 
                          key={u}
                          className={`flex items-center justify-between p-2 rounded-xl border transition ${
                            isEditing 
                              ? 'bg-sky-50 border-sky-300 ring-1 ring-sky-300' 
                              : 'bg-slate-50/70 hover:bg-slate-100/80 border-slate-200/80'
                          }`}
                        >
                          {isEditing ? (
                            <div className="flex items-center gap-1.5 flex-1 min-w-0 mr-2">
                              <input
                                type="text"
                                autoFocus
                                value={editUnitVal}
                                onChange={(e) => setEditUnitVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveEditUnit(u);
                                  if (e.key === 'Escape') setEditingUnit(null);
                                }}
                                className="w-full bg-white border border-sky-400 rounded-lg px-2.5 py-1 text-xs text-slate-900 font-mono font-bold focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveEditUnit(u)}
                                title="Salvar alteração"
                                className="p-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingUnit(null)}
                                title="Cancelar"
                                className="p-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg transition cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <span className="font-mono font-bold text-slate-900 text-xs bg-white px-2 py-0.5 rounded-md border border-slate-200 shadow-2xs">
                                {u}
                              </span>
                              <div className="flex items-center gap-1 opacity-80 hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditUnit(u)}
                                  title={`Editar unidade "${u}"`}
                                  className="p-1 hover:bg-white text-slate-500 hover:text-sky-600 rounded-lg transition border border-transparent hover:border-slate-200 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUnit(u)}
                                  title={`Excluir unidade "${u}"`}
                                  className="p-1 hover:bg-white text-slate-400 hover:text-rose-600 rounded-lg transition border border-transparent hover:border-slate-200 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

            </div>

            {/* Rodapé da Aba de Categorias/Unidades */}
            <div className="pt-3 flex justify-end border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition cursor-pointer"
              >
                Concluído
              </button>
            </div>

          </div>
        )}

        {/* Conteúdo da Aba Formas de Pagamento */}
        {activeTab === 'payments' && (
          <div className="p-6 overflow-y-auto space-y-4 flex-1">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col h-[500px]">
              <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-200">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">Cartões, Contas & Formas de Pagamento</h4>
                    <p className="text-xs text-slate-400">
                      {paymentMethods.length} formas cadastradas • Sem padrão forçado, apenas o que você adicionar ou remover
                    </p>
                  </div>
                </div>
              </div>

              {/* Form Adicionar Nova Forma de Pagamento */}
              <form onSubmit={handleAddPaymentMethod} className="flex gap-2 mb-3">
                <input
                  type="text"
                  value={newPaymentMethodInput}
                  onChange={(e) => setNewPaymentMethodInput(e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-sky-500 font-medium"
                />
                <button
                  type="submit"
                  disabled={!newPaymentMethodInput.trim()}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar Forma
                </button>
              </form>

              {/* Busca Rápida */}
              {paymentMethods.length > 5 && (
                <div className="relative mb-3">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={searchPaymentMethod}
                    onChange={(e) => setSearchPaymentMethod(e.target.value)}
                    className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-sky-500 font-medium"
                  />
                </div>
              )}

              {/* Lista com Rolagem */}
              <div className="flex-1 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {filteredPaymentMethods.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-center p-6 text-slate-400 text-xs">
                    Nenhuma forma de pagamento encontrada.
                  </div>
                ) : (
                  filteredPaymentMethods.map((pm) => {
                    const isEditing = editingPaymentMethod === pm;

                    return (
                      <div
                        key={pm}
                        className={`flex items-center justify-between p-2.5 rounded-xl border transition ${
                          isEditing
                            ? 'bg-sky-50 border-sky-300 ring-1 ring-sky-300'
                            : 'bg-slate-50/70 hover:bg-slate-100/80 border-slate-200/80'
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex items-center gap-2 flex-1 min-w-0 mr-2">
                            <input
                              type="text"
                              autoFocus
                              value={editPaymentMethodVal}
                              onChange={(e) => setEditPaymentMethodVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveEditPaymentMethod(pm);
                                if (e.key === 'Escape') setEditingPaymentMethod(null);
                              }}
                              className="w-full bg-white border border-sky-400 rounded-lg px-2.5 py-1 text-xs text-slate-900 font-semibold focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEditPaymentMethod(pm)}
                              title="Salvar alteração"
                              className="p-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPaymentMethod(null)}
                              title="Cancelar"
                              className="p-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg transition cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-2">
                              <span className="p-1 bg-white text-slate-500 rounded-md border border-slate-200 shadow-2xs">
                                <CreditCard className="w-3.5 h-3.5 text-slate-600" />
                              </span>
                              <span className="font-semibold text-slate-800 text-xs">
                                {pm}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 opacity-80 hover:opacity-100">
                              <button
                                type="button"
                                onClick={() => handleStartEditPaymentMethod(pm)}
                                title={`Editar "${pm}"`}
                                className="p-1.5 hover:bg-white text-slate-500 hover:text-sky-600 rounded-lg transition border border-transparent hover:border-slate-200 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePaymentMethod(pm)}
                                title={`Excluir "${pm}"`}
                                className="p-1.5 hover:bg-white text-slate-400 hover:text-rose-600 rounded-lg transition border border-transparent hover:border-slate-200 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Rodapé da Aba de Formas de Pagamento */}
            <div className="pt-3 flex justify-end border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition cursor-pointer"
              >
                Concluído
              </button>
            </div>
          </div>
        )}

        {/* Conteúdo da Aba Fornecedores */}
        {activeTab === 'suppliers' && (
          <div className="p-6 overflow-y-auto space-y-4 flex-1">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col h-[500px]">
              
              {/* Cabeçalho da Aba */}
              <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-sky-50 text-sky-700 rounded-xl border border-sky-200">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">Fornecedores, Distribuidores & Lojas</h4>
                    <p className="text-xs text-slate-400">
                      {suppliers.length} fornecedores catalogados • Renomeie para corrigir erros e propagar em todos os produtos
                    </p>
                  </div>
                </div>
              </div>

              {/* Formulário: Adicionar Fornecedor */}
              <form onSubmit={handleAddSupplier} className="bg-slate-50 border border-slate-200/80 p-3 rounded-2xl mb-3 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nome do Fornecedor / Loja
                    </label>
                    <input
                      type="text"
                      value={newSupplierName}
                      onChange={(e) => setNewSupplierName(e.target.value)}
                      className="w-full h-9 bg-white border border-slate-200 rounded-xl px-3 text-xs text-slate-900 font-semibold focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Domínio / Site (Opcional)
                    </label>
                    <input
                      type="text"
                      value={newSupplierDomain}
                      onChange={(e) => setNewSupplierDomain(e.target.value)}
                      className="w-full h-9 bg-white border border-slate-200 rounded-xl px-3 text-xs text-slate-900 font-mono text-xs focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={!newSupplierName.trim()}
                    className="px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar Fornecedor
                  </button>
                </div>
              </form>

              {/* Barra de Busca Rápida */}
              {suppliers.length > 5 && (
                <div className="relative mb-3">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={searchSupplier}
                    onChange={(e) => setSearchSupplier(e.target.value)}
                    className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-sky-500 font-medium"
                  />
                </div>
              )}

              {/* Lista de Fornecedores com Rolagem */}
              <div className="flex-1 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {filteredSuppliers.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-center p-6 text-slate-400 text-xs">
                    Nenhum fornecedor encontrado.
                  </div>
                ) : (
                  filteredSuppliers.map((s) => {
                    const isEditing = editingSupplier === s.name;

                    if (isEditing) {
                      return (
                        <div 
                          key={s.name}
                          className="bg-sky-50/80 border border-sky-300 rounded-2xl p-3 shadow-xs space-y-2.5 animate-fadeIn"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Nome Correto do Fornecedor
                              </label>
                              <input
                                type="text"
                                autoFocus
                                value={editSupplierName}
                                onChange={(e) => setEditSupplierName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveEditSupplier(s.name);
                                  if (e.key === 'Escape') setEditingSupplier(null);
                                }}
                                className="w-full h-8.5 bg-white border border-sky-400 rounded-xl px-2.5 text-xs text-slate-900 font-bold focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Domínio / Site Vinculado
                              </label>
                              <input
                                type="text"
                                value={editSupplierDomain}
                                onChange={(e) => setEditSupplierDomain(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveEditSupplier(s.name);
                                  if (e.key === 'Escape') setEditingSupplier(null);
                                }}
                                className="w-full h-8.5 bg-white border border-sky-400 rounded-xl px-2.5 text-xs font-mono text-slate-900 focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
                            <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-slate-700">
                              <input
                                type="checkbox"
                                checked={editPropagateProducts}
                                onChange={(e) => setEditPropagateProducts(e.target.checked)}
                                className="w-4 h-4 text-sky-600 rounded-md border-slate-300 focus:ring-sky-500"
                              />
                              <span>Atualizar automaticamente todos os produtos com o nome antigo</span>
                            </label>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSaveEditSupplier(s.name)}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center gap-1 transition shadow-xs cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Salvar
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSupplier(null)}
                                className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-bold text-xs flex items-center gap-1 transition cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                Cancelar
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={s.name}
                        className="flex items-center justify-between p-2.5 rounded-xl border bg-slate-50/70 hover:bg-slate-100/80 border-slate-200/80 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="p-1.5 bg-white text-slate-600 rounded-lg border border-slate-200 shadow-2xs shrink-0">
                            <Store className="w-4 h-4 text-sky-600" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-slate-900 text-xs">
                                {s.name}
                              </span>
                              {s.domains.length > 0 && (
                                <span className="font-mono text-[10px] text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.2 rounded-md">
                                  {s.domains[0]}
                                </span>
                              )}
                              {s.productCount > 0 ? (
                                <span className="text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.2 rounded-md">
                                  {s.productCount} {s.productCount === 1 ? 'produto' : 'produtos'}
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-400 font-medium">
                                  0 produtos
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 ml-2">
                          <button
                            type="button"
                            onClick={() => handleStartEditSupplier(s)}
                            title={`Editar "${s.name}"`}
                            className="p-1.5 hover:bg-white text-slate-500 hover:text-sky-600 rounded-lg transition border border-transparent hover:border-slate-200 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSupplier(s.name)}
                            title={`Excluir "${s.name}"`}
                            className="p-1.5 hover:bg-white text-slate-400 hover:text-rose-600 rounded-lg transition border border-transparent hover:border-slate-200 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Rodapé da Aba de Fornecedores */}
            <div className="pt-3 flex items-center justify-between border-t border-slate-200">
              <button
                type="button"
                onClick={handleResetSuppliers}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar Fornecedores Padrão
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition cursor-pointer"
              >
                Concluído
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

