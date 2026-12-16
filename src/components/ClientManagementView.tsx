import React, { useState, useMemo } from 'react';
import { 
  Building, 
  Users, 
  User, 
  Mail, 
  Phone, 
  Plus, 
  Trash2, 
  Check, 
  X, 
  Search, 
  Edit3, 
  MapPin, 
  Briefcase, 
  ArrowRightLeft, 
  Sparkles,
  FileText,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ArrowRight,
  PlusCircle,
  Save,
  Globe,
  ExternalLink,
  Camera,
  RotateCcw
} from 'lucide-react';
import { ClientCompany, ClientContact, Quote } from '../types';
import { maskPhone } from '../utils/aiEmailParser';
import {
  extractCleanDomain,
  formatSafeWebsiteUrl,
  getCompanyInitials,
  getAvatarColor,
  KNOWN_COMPANY_DOMAINS,
  KNOWN_COMPANY_DIRECT_LOGOS,
  getCandidateLogosForDomain,
  resolveCompanyCandidates
} from '../utils/companyLogoResolver';
import { resolveLocationCep, formatCep, normalizeLocationKey, extractCityBaseKey } from '../utils/cepHelper';

interface ClientManagementViewProps {
  companies: ClientCompany[];
  quotes?: Quote[];
  onSaveCompanies: (companies: ClientCompany[]) => void;
  onDeleteCompany?: (companyId: string) => void;
  onDeleteContact?: (contactId: string, companyId: string) => void;
  onSelectBuyerForQuote?: (companyName: string, contact: ClientContact, location?: string) => void;
}

const CompanyLogoBadge: React.FC<{
  company: ClientCompany;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  onClick?: (e: React.MouseEvent) => void;
  title?: string;
}> = ({ company, size = 'sm', className = '', onClick, title }) => {
  const candidates = React.useMemo(() => resolveCompanyCandidates(company), [company.id, company.name, company.website, company.logoUrl, company.contacts]);
  const [candidateIndex, setCandidateIndex] = useState(0);

  React.useEffect(() => {
    setCandidateIndex(0);
  }, [company.id, company.name, company.website, company.logoUrl]);

  const initials = getCompanyInitials(company.name);
  const avatarColor = getAvatarColor(company.name);

  const sizeClasses = {
    xs: 'w-7 h-7 text-[10px]',
    sm: 'w-8 h-8 text-xs',
    md: 'w-11 h-11 text-sm',
    lg: 'w-14 h-14 text-base'
  }[size];

  const interactiveClasses = onClick
    ? 'cursor-pointer relative group/logo hover:ring-2 hover:ring-amber-400 hover:border-amber-400 transition'
    : '';

  const currentSrc = candidates[candidateIndex];

  if (currentSrc && candidateIndex < candidates.length) {
    return (
      <div
        onClick={onClick}
        title={title || (onClick ? 'Clique para alterar o ícone da empresa' : undefined)}
        className={`${sizeClasses} rounded-full border border-slate-200/90 bg-white p-1 flex items-center justify-center shrink-0 shadow-2xs overflow-hidden ${interactiveClasses} ${className}`}
      >
        <img
          key={currentSrc}
          src={currentSrc}
          alt={company.name}
          className="w-full h-full object-contain"
          onLoad={(e) => {
            const img = e.currentTarget;
            // Descarta imagens dummy 1x1 ou transparentes que retornam HTTP 200 falso
            if (img.naturalWidth <= 3 || img.naturalHeight <= 3) {
              setCandidateIndex(prev => prev + 1);
            }
          }}
          onError={() => setCandidateIndex(prev => prev + 1)}
          loading="lazy"
        />
        {onClick && (
          <div className="absolute inset-0 bg-slate-900/45 opacity-0 group-hover/logo:opacity-100 transition flex items-center justify-center">
            <Camera className={`${size === 'xs' ? 'w-3 h-3' : 'w-4 h-4'} text-white drop-shadow-sm`} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      onClick={onClick}
      title={title || (onClick ? 'Clique para adicionar o ícone da empresa' : undefined)}
      className={`${sizeClasses} rounded-full border border-slate-200/90 ${avatarColor} text-white font-bold flex items-center justify-center shrink-0 shadow-2xs overflow-hidden ${interactiveClasses} ${className}`}
    >
      <span>{initials}</span>
      {onClick && (
        <div className="absolute inset-0 bg-slate-900/45 opacity-0 group-hover/logo:opacity-100 transition flex items-center justify-center">
          <Camera className={`${size === 'xs' ? 'w-3 h-3' : 'w-4 h-4'} text-white drop-shadow-sm`} />
        </div>
      )}
    </div>
  );
};

const WebsiteFaviconPreview: React.FC<{
  website: string;
  className?: string;
}> = ({ website, className = 'w-5 h-5' }) => {
  const domain = extractCleanDomain(website);
  const candidates = React.useMemo(() => getCandidateLogosForDomain(domain), [domain]);
  const [candidateIndex, setCandidateIndex] = useState(0);

  React.useEffect(() => {
    setCandidateIndex(0);
  }, [domain]);

  const currentSrc = candidates[candidateIndex];

  if (!domain || !domain.includes('.') || !currentSrc || candidateIndex >= candidates.length) {
    return null;
  }

  return (
    <div className={`${className} rounded-full border border-slate-200 bg-white p-0.5 shadow-2xs overflow-hidden flex items-center justify-center`} title="Prévia da logo da aba">
      <img
        key={currentSrc}
        src={currentSrc}
        alt="Favicon"
        className="w-full h-full object-contain"
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth <= 3 || img.naturalHeight <= 3) {
            setCandidateIndex(prev => prev + 1);
          }
        }}
        onError={() => setCandidateIndex(prev => prev + 1)}
      />
    </div>
  );
};

export const ClientManagementView: React.FC<ClientManagementViewProps> = ({
  companies,
  quotes,
  onSaveCompanies,
  onDeleteCompany,
  onDeleteContact,
  onSelectBuyerForQuote
}) => {
  const [searchFilter, setSearchFilter] = useState('');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(() => companies[0]?.id || '');

  React.useEffect(() => {
    if ((!selectedCompanyId || !companies.some(c => c.id === selectedCompanyId)) && companies.length > 0) {
      setSelectedCompanyId(companies[0].id);
    }
  }, [companies, selectedCompanyId]);
  const [isEditingCompany, setIsEditingCompany] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Métrica CRM: Contagem de propostas comerciais emitidas por empresa
  const quotesCountByCompany = useMemo(() => {
    const map = new Map<string, number>();
    let list = quotes;
    if (!list || list.length === 0) {
      try {
        const raw = localStorage.getItem('infodesk_quotes');
        if (raw) list = JSON.parse(raw);
      } catch { /* noop */ }
    }
    if (Array.isArray(list)) {
      list.forEach((q: any) => {
        if (!q) return;
        if (q.clientCompanyId) {
          map.set(q.clientCompanyId, (map.get(q.clientCompanyId) || 0) + 1);
        } else if (q.clientCompany) {
          const norm = q.clientCompany.toLowerCase().trim().replace(/^(ao|à|a|para)\s+/i, '');
          map.set(norm, (map.get(norm) || 0) + 1);
        }
      });
    }
    return map;
  }, [quotes]);

  // Deletion confirmation
  const [companyIdToDelete, setCompanyIdToDelete] = useState<string | null>(null);
  const [contactIdToDelete, setContactIdToDelete] = useState<string | null>(null);

  // Edição do Ícone / Logo personalizada da Empresa
  const [iconEditCompany, setIconEditCompany] = useState<ClientCompany | null>(null);
  const [iconUrlInput, setIconUrlInput] = useState('');
  const [iconUrlError, setIconUrlError] = useState<string | null>(null);

  const handleOpenIconModal = (comp: ClientCompany, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedCompanyId(comp.id);
    setIconEditCompany(comp);
    setIconUrlInput(comp.logoUrl && comp.logoUrl.startsWith('http') ? comp.logoUrl : '');
    setIconUrlError(null);
  };

  const handleSaveCompanyIcon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!iconEditCompany) return;
    const trimmed = iconUrlInput.trim();
    if (trimmed && !/^https?:\/\/\S+/i.test(trimmed)) {
      setIconUrlError('Informe um endereço de imagem válido começando com http:// ou https://');
      return;
    }

    const updated = companies.map(c =>
      c.id === iconEditCompany.id
        ? { ...c, logoUrl: trimmed || undefined }
        : c
    );
    onSaveCompanies(updated);
    setIconEditCompany(null);
    setIconUrlInput('');
    setIconUrlError(null);
    showToast(trimmed ? 'Ícone da empresa atualizado e salvo!' : 'Ícone restaurado para o Favicon automático.');
  };

  const handleResetCompanyIconToFavicon = () => {
    if (!iconEditCompany) return;
    const updated = companies.map(c =>
      c.id === iconEditCompany.id
        ? { ...c, logoUrl: undefined }
        : c
    );
    onSaveCompanies(updated);
    setIconEditCompany(null);
    setIconUrlInput('');
    setIconUrlError(null);
    showToast('Ícone restaurado para o Favicon automático.');
  };

  // New Company form state
  const [isAddingCompany, setIsAddingCompany] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanyPrefix, setNewCompanyPrefix] = useState<'À' | 'Ao'>('À');
  const [newCompanyLocation, setNewCompanyLocation] = useState('Brasília - DF');
  const [newCompanyWebsite, setNewCompanyWebsite] = useState('');
  const [newCompanyCnpj, setNewCompanyCnpj] = useState('');
  const [isLookingUpCnpj, setIsLookingUpCnpj] = useState(false);

  // Edit Company state
  const [editCompanyName, setEditCompanyName] = useState('');
  const [editCompanyPrefix, setEditCompanyPrefix] = useState<'À' | 'Ao'>('À');
  const [editCompanyLocation, setEditCompanyLocation] = useState('');
  const [editCompanyWebsite, setEditCompanyWebsite] = useState('');
  const [editCompanyCnpj, setEditCompanyCnpj] = useState('');

  const handleLookupCnpj = async (rawCnpj: string, mode: 'new' | 'edit') => {
    const digits = rawCnpj.replace(/\D/g, '');
    if (digits.length !== 14) {
      showToast('Informe os 14 dígitos do CNPJ para consultar.');
      return;
    }
    setIsLookingUpCnpj(true);
    try {
      const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digits}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const nome = (data.nome_fantasia || data.razao_social || '').trim();
      const cidade = [data.municipio, data.uf].filter(Boolean).join(' - ');
      if (mode === 'new') {
        if (nome && !newCompanyName.trim()) setNewCompanyName(nome);
        if (cidade) setNewCompanyLocation(cidade);
      } else {
        if (nome && !editCompanyName.trim()) setEditCompanyName(nome);
        if (cidade) setEditCompanyLocation(cidade);
      }
      showToast(`Dados do CNPJ ${digits} carregados com sucesso!`);
    } catch {
      showToast('Não foi possível consultar este CNPJ na BrasilAPI.');
    } finally {
      setIsLookingUpCnpj(false);
    }
  };

  // New Contact form state
  const [isAddingContact, setIsAddingContact] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactTitle, setContactTitle] = useState<'Sr.' | 'Srta.' | 'Sra.' | 'Dr.' | 'Dra.'>('Sr.');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactCompanyId, setContactCompanyId] = useState<string>('');

  // Edit Contact state
  const [editingContact, setEditingContact] = useState<ClientContact | null>(null);
  const [editingContactCompanyId, setEditingContactCompanyId] = useState<string>('');
  const [editContactName, setEditContactName] = useState('');
  const [editContactTitle, setEditContactTitle] = useState<'Sr.' | 'Srta.' | 'Sra.' | 'Dr.' | 'Dra.'>('Sr.');
  const [editContactEmail, setEditContactEmail] = useState('');
  const [editContactPhone, setEditContactPhone] = useState('');
  const [editContactTargetCompanyId, setEditContactTargetCompanyId] = useState<string>('');

  // Location adding & CEP editing per location
  const [newLocationName, setNewLocationName] = useState('');
  const [newLocationCep, setNewLocationCep] = useState('');
  const [editingLocationCepKey, setEditingLocationCepKey] = useState<string | null>(null);
  const [editingLocationCepValue, setEditingLocationCepValue] = useState('');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Metrics
  const totalCompanies = companies.length;
  const totalContacts = useMemo(() => companies.reduce((acc, c) => acc + (c.contacts?.length || 0), 0), [companies]);
  const uniqueLocationsCount = useMemo(() => {
    const set = new Set<string>();
    companies.forEach(c => {
      if (c.defaultDeliveryLocation) set.add(c.defaultDeliveryLocation.trim().toLowerCase());
      if (Array.isArray(c.locations)) c.locations.forEach(l => set.add(l.trim().toLowerCase()));
    });
    return set.size;
  }, [companies]);

  // Filtered companies
  const filteredCompanies = useMemo(() => {
    const q = searchFilter.toLowerCase().trim();
    const base = !q ? companies : companies.filter(c =>
      c.name.toLowerCase().includes(q) ||
      (c.defaultDeliveryLocation && c.defaultDeliveryLocation.toLowerCase().includes(q)) ||
      (Array.isArray(c.locations) && c.locations.some(l => l.toLowerCase().includes(q))) ||
      c.contacts.some(ct =>
        ct.name.toLowerCase().includes(q) ||
        ct.email.toLowerCase().includes(q) ||
        (ct.phone && ct.phone.includes(q))
      )
    );
    return base.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));
  }, [companies, searchFilter]);

  // Paginação das Empresas (Opção 3: Master-Detail com Barra Lateral Paginada em 3 Colunas x 5 Linhas = 15 empresas)
  const [companyPage, setCompanyPage] = useState(1);
  const [companyPageSize, setCompanyPageSize] = useState(15);

  // Reseta para página 1 ao pesquisar ou alterar a quantidade por página
  React.useEffect(() => {
    setCompanyPage(1);
  }, [searchFilter, companyPageSize]);

  const totalCompanyPages = Math.max(1, Math.ceil(filteredCompanies.length / companyPageSize));
  const companyPageSafe = Math.min(Math.max(1, companyPage), totalCompanyPages);

  const paginatedCompanies = useMemo(() => {
    const start = (companyPageSafe - 1) * companyPageSize;
    return filteredCompanies.slice(start, start + companyPageSize);
  }, [filteredCompanies, companyPageSafe, companyPageSize]);

  const selectedCompanyPageIndex = useMemo(() => {
    if (!selectedCompanyId) return 1;
    const idx = filteredCompanies.findIndex(c => c.id === selectedCompanyId);
    if (idx === -1) return 1;
    return Math.floor(idx / companyPageSize) + 1;
  }, [filteredCompanies, selectedCompanyId, companyPageSize]);

  // All buyers
  const allBuyers = useMemo(() => {
    const list: Array<{ company: ClientCompany; contact: ClientContact }> = [];
    companies.forEach(comp => comp.contacts.forEach(contact => list.push({ company: comp, contact })));
    return list;
  }, [companies]);

  const selectedCompany = companies.find(c => c.id === selectedCompanyId) || filteredCompanies[0] || companies[0];

  // --- Handlers: Company ---
  const handleCreateCompany = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompanyName.trim()) return;
    const loc = newCompanyLocation.trim() || 'Brasília - DF';
    const newCompany: ClientCompany = {
      id: `comp-${Date.now()}`,
      name: newCompanyName.trim(),
      prefix: newCompanyPrefix,
      defaultDeliveryLocation: loc,
      locations: [loc],
      contacts: [],
      website: newCompanyWebsite.trim() ? extractCleanDomain(newCompanyWebsite) : undefined,
      cnpj: newCompanyCnpj.trim() || undefined,
      lastUsed: new Date().toISOString()
    };
    const updated = [newCompany, ...companies];
    onSaveCompanies(updated);
    setSelectedCompanyId(newCompany.id);
    setCompanyPage(1);
    setNewCompanyName('');
    setNewCompanyLocation('Brasília - DF');
    setNewCompanyWebsite('');
    setNewCompanyCnpj('');
    setNewCompanyPrefix('À');
    setIsAddingCompany(false);
    showToast(`Empresa "${newCompany.prefix} ${newCompany.name}" cadastrada!`);
  };

  const handleStartEditCompany = (comp: ClientCompany) => {
    setEditCompanyName(comp.name);
    setEditCompanyPrefix((comp.prefix as 'À' | 'Ao') || (comp.name.trim().toLowerCase().startsWith('ao ') ? 'Ao' : 'À'));
    setEditCompanyLocation(comp.defaultDeliveryLocation || 'Brasília - DF');
    setEditCompanyWebsite(comp.website || (comp.logoUrl && !comp.logoUrl.startsWith('http') ? comp.logoUrl : ''));
    setEditCompanyCnpj(comp.cnpj || '');
    setIsEditingCompany(true);
  };

  const handleSaveEditCompany = (companyId: string) => {
    if (!editCompanyName.trim()) return;
    const loc = editCompanyLocation.trim() || 'Brasília - DF';
    const updated = companies.map(c => {
      if (c.id === companyId) {
        const existingLocs = Array.isArray(c.locations) ? c.locations : [];
        const nextLocs = existingLocs.includes(loc) ? existingLocs : [loc, ...existingLocs];
        return { 
          ...c, 
          name: editCompanyName.trim(), 
          prefix: editCompanyPrefix, 
          defaultDeliveryLocation: loc, 
          locations: nextLocs,
          website: editCompanyWebsite.trim() ? extractCleanDomain(editCompanyWebsite) : undefined,
          cnpj: editCompanyCnpj.trim() || undefined
        };
      }
      return c;
    });
    onSaveCompanies(updated);
    setIsEditingCompany(false);
    showToast('Empresa atualizada!');
  };

  const handleDeleteCompanyAction = (companyId: string) => {
    if (onDeleteCompany) {
      onDeleteCompany(companyId);
    } else {
      onSaveCompanies(companies.filter(c => c.id !== companyId));
    }
    const remaining = companies.filter(c => c.id !== companyId);
    setSelectedCompanyId(remaining[0]?.id || '');
    setCompanyIdToDelete(null);
    showToast('Empresa excluída.');
  };

  // --- Handlers: Locations ---
  const handleAddLocationToCompany = (companyId: string) => {
    if (!newLocationName.trim()) return;
    const clean = newLocationName.trim();
    const formattedCep = newLocationCep.trim() ? formatCep(newLocationCep.trim()) : '';
    const key = normalizeLocationKey(clean);
    const cityKey = extractCityBaseKey(clean);

    const updated = companies.map(c => {
      if (c.id === companyId) {
        const existing = Array.isArray(c.locations) ? c.locations : (c.defaultDeliveryLocation ? [c.defaultDeliveryLocation] : []);
        const nextLocs = existing.includes(clean) ? existing : [...existing, clean];
        const nextCeps = { ...(c.locationCeps || {}) };
        if (formattedCep) {
          nextCeps[key] = formattedCep;
          if (cityKey && cityKey !== key) {
            nextCeps[cityKey] = formattedCep;
          }
        }
        return {
          ...c,
          locations: nextLocs,
          locationCeps: nextCeps,
          defaultDeliveryLocation: c.defaultDeliveryLocation || clean
        };
      }
      return c;
    });
    onSaveCompanies(updated);
    setNewLocationName('');
    setNewLocationCep('');
    showToast(`Localidade "${clean}" ${formattedCep ? `(CEP: ${formattedCep}) ` : ''}adicionada!`);
  };

  const handleSaveLocationCepInCompany = (companyId: string, locName: string, cepValue: string) => {
    const formatted = formatCep(cepValue);
    const key = normalizeLocationKey(locName);
    const cityKey = extractCityBaseKey(locName);
    const updated = companies.map(c => {
      if (c.id === companyId) {
        const nextCeps = { ...(c.locationCeps || {}) };
        if (formatted) {
          nextCeps[key] = formatted;
          if (cityKey && cityKey !== key) {
            nextCeps[cityKey] = formatted;
          }
        } else {
          delete nextCeps[key];
          if (cityKey) delete nextCeps[cityKey];
        }
        return { ...c, locationCeps: nextCeps };
      }
      return c;
    });
    onSaveCompanies(updated);
    setEditingLocationCepKey(null);
    setEditingLocationCepValue('');
    showToast(`CEP da localidade "${locName}" atualizado!`);
  };

  const handleRemoveLocation = (companyId: string, locToRemove: string) => {
    const key = normalizeLocationKey(locToRemove);
    const cityKey = extractCityBaseKey(locToRemove);
    const updated = companies.map(c => {
      if (c.id === companyId) {
        const existing = Array.isArray(c.locations) ? c.locations : [];
        const nextLocs = existing.filter(l => l !== locToRemove);
        const nextCeps = { ...(c.locationCeps || {}) };
        delete nextCeps[key];
        if (cityKey) delete nextCeps[cityKey];
        let nextDefault = c.defaultDeliveryLocation;
        if (c.defaultDeliveryLocation === locToRemove) nextDefault = nextLocs[0] || 'Brasília - DF';
        return {
          ...c,
          locations: nextLocs.length > 0 ? nextLocs : ['Brasília - DF'],
          locationCeps: nextCeps,
          defaultDeliveryLocation: nextDefault || 'Brasília - DF'
        };
      }
      return c;
    });
    onSaveCompanies(updated);
    showToast('Localidade removida.');
  };

  const handleSetDefaultLocation = (companyId: string, locToSet: string) => {
    onSaveCompanies(companies.map(c => c.id === companyId ? { ...c, defaultDeliveryLocation: locToSet } : c));
    showToast(`"${locToSet}" definida como padrão.`);
  };

  // --- Handlers: Contacts ---
  const handleOpenAddContact = (targetCompanyId?: string) => {
    setContactName('');
    setContactEmail('');
    setContactPhone('');
    setContactTitle('Sr.');
    setContactCompanyId(targetCompanyId || selectedCompany?.id || companies[0]?.id || '');
    setIsAddingContact(true);
  };

  const handleCreateContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactCompanyId) return;
    const newContact: ClientContact = {
      id: `cont-${Date.now()}`,
      name: contactName.trim(),
      title: contactTitle,
      email: contactEmail.toLowerCase().trim(),
      phone: maskPhone(contactPhone.trim()),
      lastUsed: new Date().toISOString()
    };
    onSaveCompanies(companies.map(c => c.id === contactCompanyId ? { ...c, contacts: [...c.contacts, newContact] } : c));
    setIsAddingContact(false);
    showToast(`Comprador "${newContact.name}" cadastrado!`);
  };

  const handleStartEditContact = (contact: ClientContact, compId: string) => {
    setEditingContact(contact);
    setEditingContactCompanyId(compId);
    setEditContactName(contact.name);
    setEditContactTitle((contact.title as any) || 'Sr.');
    setEditContactEmail(contact.email || '');
    setEditContactPhone(contact.phone || '');
    setEditContactTargetCompanyId(compId);
  };

  const handleSaveEditContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingContact || !editContactName.trim()) return;
    const isTransferring = editContactTargetCompanyId !== editingContactCompanyId;
    const updatedContact: ClientContact = {
      ...editingContact,
      name: editContactName.trim(),
      title: editContactTitle,
      email: editContactEmail.toLowerCase().trim(),
      phone: maskPhone(editContactPhone.trim())
    };
    let updated: ClientCompany[];
    if (isTransferring) {
      updated = companies.map(c => {
        if (c.id === editingContactCompanyId) return { ...c, contacts: c.contacts.filter(ct => ct.id !== editingContact.id) };
        if (c.id === editContactTargetCompanyId) return { ...c, contacts: [...c.contacts, updatedContact] };
        return c;
      });
      showToast('Comprador transferido!');
    } else {
      updated = companies.map(c => {
        if (c.id === editingContactCompanyId) return { ...c, contacts: c.contacts.map(ct => ct.id === editingContact.id ? updatedContact : ct) };
        return c;
      });
      showToast('Comprador atualizado!');
    }
    onSaveCompanies(updated);
    setEditingContact(null);
  };

  const handleDeleteContactAction = (contactId: string, companyId: string) => {
    if (onDeleteContact) {
      onDeleteContact(contactId, companyId);
    } else {
      onSaveCompanies(companies.map(c => c.id === companyId ? { ...c, contacts: c.contacts.filter(ct => ct.id !== contactId) } : c));
    }
    setContactIdToDelete(null);
    showToast('Comprador removido.');
  };

  const handleInitiateQuote = (companyName: string, contact: ClientContact, location?: string) => {
    if (onSelectBuyerForQuote) onSelectBuyerForQuote(companyName, contact, location);
  };

  return (
    <div className="space-y-3.5 animate-fadeIn pb-12">

      {/* Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2 animate-bounce">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header Unificado & Métricas Compactas em Linha */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-gradient-to-br from-amber-500 to-amber-700 text-white rounded-2xl shadow-sm shrink-0">
            <Building className="w-6 h-6" />
          </div>
          <div>
            <h1 className="sq-page-title">Empresas &amp; Compradores</h1>
            <p className="sq-page-subtitle">Cadastro de empresas, contatos e locais de entrega.</p>
          </div>
        </div>

        {/* Métricas Compactas em Linha */}
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap shrink-0">
          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 hover:bg-slate-100/70 border border-slate-200/90 rounded-xl transition">
            <span className="p-1 bg-white text-sky-600 rounded-lg border border-slate-200 shadow-2xs">
              <Building className="w-3.5 h-3.5" />
            </span>
            <div className="leading-tight">
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Empresas</span>
              <span className="text-xs sm:text-sm font-extrabold text-slate-900 font-mono">{totalCompanies}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 hover:bg-slate-100/70 border border-slate-200/90 rounded-xl transition">
            <span className="p-1 bg-white text-emerald-600 rounded-lg border border-slate-200 shadow-2xs">
              <Users className="w-3.5 h-3.5" />
            </span>
            <div className="leading-tight">
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Compradores</span>
              <span className="text-xs sm:text-sm font-extrabold text-slate-900 font-mono">{totalContacts}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 hover:bg-slate-100/70 border border-slate-200/90 rounded-xl transition">
            <span className="p-1 bg-white text-indigo-600 rounded-lg border border-slate-200 shadow-2xs">
              <MapPin className="w-3.5 h-3.5" />
            </span>
            <div className="leading-tight">
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Praças</span>
              <span className="text-xs sm:text-sm font-extrabold text-slate-900 font-mono">{uniqueLocationsCount}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Master-Detail Layout */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden flex flex-col lg:grid lg:grid-cols-12 min-h-0 lg:min-h-[640px]">

        {/* Left: Companies Grid List (3 Colunas x 5 Linhas = 15 empresas por visualização) */}
        <div className="lg:col-span-6 xl:col-span-6 border-r border-slate-200 flex flex-col justify-between bg-slate-50/50 p-4 space-y-3 min-h-[320px] lg:min-h-[680px] max-h-[88vh]">
          <div className="flex-1 flex flex-col min-h-0 space-y-3">
            <div className="flex items-center justify-between pt-0.5 shrink-0">
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Building className="w-3.5 h-3.5 text-sky-600" />
                <span>Empresas ({filteredCompanies.length})</span>
              </span>
              <button
                type="button"
                onClick={() => setIsAddingCompany(!isAddingCompany)}
                className="text-xs font-semibold text-sky-700 hover:text-sky-800 flex items-center gap-1 bg-sky-50 hover:bg-sky-100 px-2.5 py-1 rounded-lg border border-sky-200 transition cursor-pointer shadow-2xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova Empresa</span>
              </button>
            </div>

            {/* Campo de Busca Rápida Integrado na Coluna de Empresas */}
            <div className="relative shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="w-full h-8.5 bg-white border border-slate-200 rounded-xl pl-8.5 pr-7 text-xs text-slate-800 focus:outline-none focus:border-sky-500 font-medium shadow-2xs"
              />
              {searchFilter && (
                <button 
                  type="button"
                  onClick={() => setSearchFilter('')} 
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                  title="Limpar busca"
                >
                  ✕
                </button>
              )}
            </div>

            {isAddingCompany && (
              <form onSubmit={handleCreateCompany} className="bg-white p-3 rounded-xl border border-sky-300 shadow-sm space-y-2 animate-in fade-in shrink-0">
                <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                  <span className="text-xs font-bold text-slate-800">Cadastrar Empresa</span>
                  <button type="button" onClick={() => setIsAddingCompany(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                </div>
                <div className="flex gap-1.5">
                  <select
                    value={newCompanyPrefix}
                    onChange={(e) => setNewCompanyPrefix(e.target.value as 'À' | 'Ao')}
                    className="text-xs px-2 py-1.5 bg-sky-50 border border-sky-300 rounded-lg font-bold text-sky-900 focus:outline-none focus:border-sky-500 cursor-pointer shadow-2xs"
                    title="Escolha o prefixo de tratamento da empresa (À ou Ao)"
                  >
                    <option value="À">À</option>
                    <option value="Ao">Ao</option>
                  </select>
                  <input
                    type="text"
                    value={newCompanyName}
                    onChange={(e) => setNewCompanyName(e.target.value)}
                    className="flex-1 text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 font-medium"
                    autoFocus
                    required
                  />
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newCompanyCnpj}
                    onChange={(e) => setNewCompanyCnpj(e.target.value)}
                    aria-label="CNPJ da empresa"
                    className="flex-1 text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 font-mono"
                  />
                  <button
                    type="button"
                    disabled={isLookingUpCnpj}
                    onClick={() => handleLookupCnpj(newCompanyCnpj, 'new')}
                    className="text-xs px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg border border-slate-300 cursor-pointer disabled:opacity-50"
                  >
                    {isLookingUpCnpj ? 'Buscando...' : 'Buscar CNPJ'}
                  </button>
                </div>
                <input type="text" value={newCompanyLocation} onChange={(e) => setNewCompanyLocation(e.target.value)} className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500" />
                <div className="relative flex items-center">
                  <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input 
                    type="text" 
                    value={newCompanyWebsite} 
                    onChange={(e) => setNewCompanyWebsite(e.target.value)} 
                    className="w-full text-xs pl-8 pr-8 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 text-slate-900" 
                  />
                  {extractCleanDomain(newCompanyWebsite).includes('.') && (
                    <div className="absolute right-2 top-1/2 -translate-y-1/2">
                      <WebsiteFaviconPreview website={newCompanyWebsite} className="w-5 h-5" />
                    </div>
                  )}
                </div>
                <span className="text-[10px] text-slate-400 block -mt-1">
                  💡 Basta o site principal — o sistema captura o ícone oficial da aba do navegador.
                </span>
                <div className="flex justify-end gap-1.5 pt-1">
                  <button type="button" onClick={() => setIsAddingCompany(false)} className="text-xs px-2.5 py-1 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer">Cancelar</button>
                  <button type="submit" className="text-xs px-3 py-1 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-lg cursor-pointer">Salvar</button>
                </div>
              </form>
            )}

            {/* Grid de Empresas em 3 Colunas x 5 Linhas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 gap-2 flex-1 overflow-y-auto pr-0.5 custom-scrollbar content-start">
              {paginatedCompanies.map(comp => {
                const isSelected = selectedCompany?.id === comp.id;
                const cleanCompName = comp.name.toLowerCase().trim().replace(/^(ao|à|a|para)\s+/i, '');
                const proposalCount = (quotesCountByCompany.get(comp.id) || 0) + (quotesCountByCompany.get(cleanCompName) || 0);

                return (
                  <div
                    key={comp.id}
                    onClick={() => { setSelectedCompanyId(comp.id); setIsEditingCompany(false); setEditingContact(null); }}
                    className={`p-2 rounded-xl cursor-pointer border transition-all duration-150 flex flex-col justify-between gap-1.5 ${
                      isSelected
                        ? 'bg-sky-50/90 border-sky-400 shadow-xs ring-2 ring-sky-300/40'
                        : 'bg-white hover:bg-slate-50/90 border-slate-200/90 hover:border-slate-300 shadow-2xs'
                    }`}
                  >
                    {/* Card Top: Logo / Avatar + Name + Location */}
                    <div className="flex items-center gap-2 min-w-0">
                      <CompanyLogoBadge
                        company={comp}
                        size="xs"
                        onClick={(e) => handleOpenIconModal(comp, e)}
                        title="Clique para alterar o ícone desta empresa"
                      />
                      <div className="min-w-0 flex-1">
                        <h4 className={`text-xs font-bold leading-tight truncate ${isSelected ? 'text-sky-950' : 'text-slate-900'}`} title={comp.name}>
                          {comp.name}
                        </h4>
                        <p className="text-[10px] text-slate-400 truncate flex items-center gap-0.5 mt-0.5" title={comp.defaultDeliveryLocation || 'Brasília - DF'}>
                          <MapPin className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                          <span className="truncate">{comp.defaultDeliveryLocation || 'Brasília - DF'}</span>
                        </p>
                      </div>
                    </div>

                    {/* Card Footer: Buyers count + Proposals count + Delete */}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 gap-1 text-[10px]">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="text-slate-500 font-medium whitespace-nowrap">
                          {comp.contacts.length} {comp.contacts.length === 1 ? 'comprador' : 'compradores'}
                        </span>
                        {proposalCount > 0 && (
                          <span 
                            className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.2 rounded-md shadow-2xs whitespace-nowrap ${
                              proposalCount >= 3 
                                ? 'bg-amber-50 text-amber-900 border border-amber-200' 
                                : 'bg-sky-50 text-sky-700 border border-sky-200'
                            }`}
                            title={`${proposalCount} proposta(s) comercial(is) emitida(s) para esta empresa${proposalCount >= 3 ? ' · Cliente frequente' : ''}`}
                          >
                            {proposalCount >= 3 ? <span>⭐</span> : <FileText className="w-2.5 h-2.5" />}
                            <span>{proposalCount} {proposalCount === 1 ? 'prop.' : 'prop.'}</span>
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setSelectedCompanyId(comp.id); setCompanyIdToDelete(comp.id); }}
                        className="text-slate-300 hover:text-red-600 p-0.5 rounded hover:bg-red-50 transition cursor-pointer shrink-0"
                        title="Excluir empresa"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredCompanies.length === 0 && (
                <div className="col-span-full text-center py-12 text-slate-400 text-xs">Nenhuma empresa encontrada.</div>
              )}
            </div>
          </div>

          {/* Rodapé de Paginação Compacto e Moderno (Opção 3) */}
          {filteredCompanies.length > 0 && (
            <div className="pt-3 border-t border-slate-200 flex flex-col gap-2 shrink-0 bg-slate-50/70 rounded-b-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium px-1">
                <span>
                  {(companyPageSafe - 1) * companyPageSize + 1}–{Math.min(filteredCompanies.length, companyPageSafe * companyPageSize)} de {filteredCompanies.length} empresas
                </span>
                <select
                  value={companyPageSize}
                  onChange={(e) => setCompanyPageSize(Number(e.target.value))}
                  className="bg-white border border-slate-200 text-slate-700 rounded-lg px-2 py-0.5 text-xs font-semibold focus:outline-none focus:border-sky-500 cursor-pointer shadow-2xs"
                  title="Empresas por página"
                >
                  <option value={15}>15 por pág. (3x5)</option>
                  <option value={30}>30 por pág.</option>
                  <option value={45}>45 por pág.</option>
                  <option value={60}>60 por pág.</option>
                </select>
              </div>

              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setCompanyPage(prev => Math.max(1, prev - 1))}
                  disabled={companyPageSafe === 1}
                  className="p-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer shadow-2xs"
                  title="Página Anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <span className="text-xs font-bold text-slate-700 px-3 py-1 bg-white border border-slate-200 rounded-xl shadow-2xs font-mono">
                  Página <span className="text-sky-700 font-black">{companyPageSafe}</span> de {totalCompanyPages}
                </span>

                <button
                  type="button"
                  onClick={() => setCompanyPage(prev => Math.min(totalCompanyPages, prev + 1))}
                  disabled={companyPageSafe === totalCompanyPages}
                  className="p-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer shadow-2xs"
                  title="Próxima Página"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {selectedCompanyPageIndex !== companyPageSafe && selectedCompany && (
                <button
                  type="button"
                  onClick={() => setCompanyPage(selectedCompanyPageIndex)}
                  className="w-full text-[10px] text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg py-1 px-2 text-center transition font-semibold truncate cursor-pointer mt-0.5"
                  title={`Ir para a página onde está a empresa ${selectedCompany.name}`}
                >
                  📍 Ver na lista: {selectedCompany.name} (Pág. {selectedCompanyPageIndex})
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right: Company Detail + Buyers Hero Banner (Espaço Ampliado para Compradores) */}
        <div className="lg:col-span-6 xl:col-span-6 flex flex-col p-6 overflow-y-auto space-y-5 min-h-[640px] max-h-[88vh] bg-white">
          {selectedCompany ? (
            <>
              {/* Company Header Hero Banner Card */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
                {isEditingCompany ? (
                  <form onSubmit={(e) => { e.preventDefault(); handleSaveEditCompany(selectedCompany.id); }} className="bg-sky-50/70 border border-sky-300 rounded-xl p-4 shadow-sm space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-sky-900 flex items-center gap-1.5"><Edit3 className="w-3.5 h-3.5 text-sky-600" /> Editar Dados da Empresa</span>
                      <button type="button" onClick={() => setIsEditingCompany(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Nome da Empresa / Órgão</label>
                        <div className="flex gap-1.5">
                          <select
                            value={editCompanyPrefix}
                            onChange={(e) => setEditCompanyPrefix(e.target.value as 'À' | 'Ao')}
                            className="text-xs px-2 py-1.5 bg-sky-50 border border-sky-300 rounded-lg font-bold text-sky-900 focus:outline-none focus:border-sky-500 cursor-pointer shadow-2xs"
                            title="Escolha o prefixo de tratamento da empresa (À ou Ao)"
                          >
                            <option value="À">À</option>
                            <option value="Ao">Ao</option>
                          </select>
                          <input
                            type="text"
                            required
                            value={editCompanyName}
                            onChange={(e) => setEditCompanyName(e.target.value)}
                            className="flex-1 text-xs px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 font-bold text-slate-900"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Local de Entrega Padrão</label>
                        <input type="text" value={editCompanyLocation} onChange={(e) => setEditCompanyLocation(e.target.value)} className="w-full text-xs px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 text-slate-900" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                          <Globe className="w-3.5 h-3.5 text-sky-600" />
                          <span>Site da Empresa (captura a logo da aba automaticamente)</span>
                        </label>
                        <div className="relative flex items-center">
                          <input 
                            type="text" 
                            value={editCompanyWebsite} 
                            onChange={(e) => setEditCompanyWebsite(e.target.value)} 
                            className="w-full text-xs px-3 pr-9 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 text-slate-900 font-medium" 
                          />
                          {extractCleanDomain(editCompanyWebsite).includes('.') && (
                            <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                              <WebsiteFaviconPreview website={editCompanyWebsite} className="w-5 h-5" />
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 mt-1 block">
                          Basta colocar o endereço do site principal (ex: <code>sabin.com.br</code>) que o sistema puxa o ícone oficial da aba do navegador.
                        </span>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">CNPJ</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={editCompanyCnpj}
                            onChange={(e) => setEditCompanyCnpj(e.target.value)}
                            className="flex-1 text-xs px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 text-slate-900 font-mono"
                          />
                          <button
                            type="button"
                            disabled={isLookingUpCnpj}
                            onClick={() => handleLookupCnpj(editCompanyCnpj, 'edit')}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {isLookingUpCnpj ? 'Buscando...' : 'Buscar CNPJ'}
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button type="button" onClick={() => setIsEditingCompany(false)} className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200/60 rounded-lg font-medium cursor-pointer">Cancelar</button>
                      <button type="submit" className="px-4 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer">
                        <Save className="w-3.5 h-3.5" /><span>Salvar</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    {/* Left: Avatar / Logo + Title + Subtitle */}
                    <div className="flex items-center gap-3.5">
                      <CompanyLogoBadge
                        company={selectedCompany}
                        size="lg"
                        onClick={(e) => handleOpenIconModal(selectedCompany, e)}
                        title="Clique para alterar o ícone da empresa (URL da internet)"
                      />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-xl font-bold text-slate-900 tracking-tight">{selectedCompany.name}</h2>
                          {selectedCompany.defaultDeliveryLocation && (
                            <span className="text-xs text-slate-500 font-medium">
                              {selectedCompany.defaultDeliveryLocation}
                            </span>
                          )}
                          {selectedCompany.website && (
                            <a
                              href={formatSafeWebsiteUrl(selectedCompany.website)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-sky-600 hover:text-sky-800 hover:underline flex items-center gap-1 font-medium ml-1"
                              title="Abrir site oficial da empresa"
                            >
                              <Globe className="w-3 h-3" />
                              <span>{extractCleanDomain(selectedCompany.website)}</span>
                              <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                            </a>
                          )}
                          {selectedCompany.cnpj && (
                            <span className="text-[11px] font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                              CNPJ: {selectedCompany.cnpj}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => handleOpenAddContact(selectedCompany.id)}
                        className="h-10 px-4 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-xs shadow-xs flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap active:scale-95"
                      >
                        <Plus className="w-4 h-4 shrink-0" />
                        <span>Novo Comprador</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartEditCompany(selectedCompany)}
                        className="h-10 px-4 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-bold rounded-xl text-xs shadow-2xs flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap active:scale-95"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>Editar</span>
                      </button>
                      {companyIdToDelete === selectedCompany.id ? (
                        <div className="h-10 flex items-center gap-1.5 bg-red-50 border border-red-200 px-2.5 rounded-xl">
                          <span className="text-xs font-bold text-red-700">Excluir?</span>
                          <button type="button" onClick={() => handleDeleteCompanyAction(selectedCompany.id)} className="h-7 px-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold cursor-pointer transition">Sim</button>
                          <button type="button" onClick={() => setCompanyIdToDelete(null)} className="h-7 px-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs cursor-pointer transition">Não</button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCompanyIdToDelete(selectedCompany.id)}
                          className="h-10 w-10 flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition cursor-pointer border border-transparent hover:border-red-200"
                          title="Excluir Empresa"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Ficha 360° do Cliente */}
              {(() => {
                const targetClean = selectedCompany.name.replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
                const clientQuotes = (quotes || []).filter(q => {
                  const qClean = (q.clientCompany || '').replace(/^(ao|à|a|para)\s+/i, '').trim().toLowerCase();
                  return qClean && (qClean === targetClean || qClean.includes(targetClean) || targetClean.includes(qClean));
                });
                const totalQuotesCount = clientQuotes.length;
                const approvedQuotes = clientQuotes.filter(q => q.status === 'approved');
                const decidedCount = clientQuotes.filter(q => q.status !== 'draft').length;
                const convRate = decidedCount > 0 ? (approvedQuotes.length / decidedCount) * 100 : 0;
                const totalQuotedVal = clientQuotes.reduce((acc, q) => acc + Number(q.totalAmount || 0), 0);
                const totalApprovedVal = approvedQuotes.reduce((acc, q) => acc + Number(q.totalAmount || 0), 0);
                const catCounts = new Map<string, number>();
                clientQuotes.forEach(q => (q.items || []).forEach(it => {
                  if (it.category) catCounts.set(it.category, (catCounts.get(it.category) || 0) + (it.quantity || 1));
                }));
                const topCats = Array.from(catCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3);
                return (
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="sq-section-title">
                        <Briefcase className="w-4 h-4 text-amber-600" />
                        <span>Ficha 360° do Cliente</span>
                      </h4>
                      <span className="text-[11px] font-mono font-bold text-slate-500">
                        {totalQuotesCount} proposta(s) registrada(s)
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                        <span className="sq-metric-label block">Taxa de Conversão</span>
                        <span className="text-sm font-bold font-mono text-emerald-700">{convRate.toFixed(1)}%</span>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                        <span className="sq-metric-label block">Total Cotado</span>
                        <span className="text-sm font-bold font-mono text-slate-900">R$ {totalQuotedVal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                        <span className="sq-metric-label block">Faturamento Aprovado</span>
                        <span className="text-sm font-bold font-mono text-amber-700">R$ {totalApprovedVal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                        <span className="sq-metric-label block">Aprovações</span>
                        <span className="text-sm font-bold font-mono text-slate-900">{approvedQuotes.length} / {decidedCount}</span>
                      </div>
                    </div>
                    {topCats.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                        <span className="text-[11px] font-semibold text-slate-500">Principais categorias:</span>
                        {topCats.map(([cat, qty]) => (
                          <span key={cat} className="text-[11px] bg-amber-50 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-lg font-medium">
                            {cat} ({qty} un)
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Localidades de Entrega */}
              <div className="bg-slate-50/90 border border-slate-200/90 rounded-2xl p-4 shadow-sm space-y-3">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-sky-600" />
                  <h4 className="text-xs font-bold text-slate-800">Localidades de Entrega ({selectedCompany.locations?.length || 1})</h4>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(selectedCompany.locations && selectedCompany.locations.length > 0
                    ? [...selectedCompany.locations].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }))
                    : [selectedCompany.defaultDeliveryLocation || 'Brasília']
                  ).map(loc => {
                    const isDefault = selectedCompany.defaultDeliveryLocation === loc;
                    const resolvedCep = resolveLocationCep(loc, selectedCompany);
                    const isEditingThisCep = editingLocationCepKey === loc;

                    return (
                      <div key={loc} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border transition ${isDefault ? 'bg-sky-50 border-sky-300 text-sky-950 font-semibold shadow-sm ring-1 ring-sky-200' : 'bg-white border-slate-200 text-slate-700 hover:border-sky-300'}`}>
                        <button type="button" onClick={() => handleSetDefaultLocation(selectedCompany.id, loc)} className={`transition ${isDefault ? 'text-amber-500 font-bold' : 'text-slate-300 hover:text-amber-500'}`} title={isDefault ? 'Destino padrão' : 'Definir como padrão'}>★</button>
                        <span>{loc}</span>
                        {isEditingThisCep ? (
                          <div className="flex items-center gap-1 bg-white border border-sky-400 rounded-lg px-1.5 py-0.5">
                            <input
                              type="text"
                              value={editingLocationCepValue}
                              onChange={(e) => setEditingLocationCepValue(formatCep(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveLocationCepInCompany(selectedCompany.id, loc, editingLocationCepValue);
                                } else if (e.key === 'Escape') {
                                  setEditingLocationCepKey(null);
                                }
                              }}
                              maxLength={9}
                              className="w-20 text-[10px] font-mono font-bold text-slate-900 focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveLocationCepInCompany(selectedCompany.id, loc, editingLocationCepValue)}
                              className="text-emerald-700 hover:text-emerald-800 cursor-pointer"
                              title="Salvar CEP deste local"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingLocationCepKey(null)}
                              className="text-slate-400 hover:text-slate-600 cursor-pointer"
                              title="Cancelar"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLocationCepKey(loc);
                              setEditingLocationCepValue(resolvedCep.formatted || '');
                            }}
                            className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md border transition cursor-pointer ${
                              resolvedCep.cep
                                ? 'text-sky-800 bg-sky-100/80 border-sky-200/60 hover:bg-sky-200'
                                : 'text-slate-400 bg-slate-100 border-slate-200 hover:bg-slate-200 hover:text-slate-700'
                            }`}
                            title="Clique para cadastrar ou editar o CEP específico deste local"
                          >
                            {resolvedCep.cep ? resolvedCep.formatted : '+ CEP'}
                          </button>
                        )}
                        {isDefault && <span className="text-[10px] px-1.5 py-0.5 bg-sky-600 text-white rounded font-bold uppercase tracking-wider">Padrão</span>}
                        <button type="button" onClick={() => handleRemoveLocation(selectedCompany.id, loc)} className="text-slate-400 hover:text-red-500 ml-1 p-0.5 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                      </div>
                    );
                  })}
                </div>
                <form onSubmit={(e) => { e.preventDefault(); handleAddLocationToCompany(selectedCompany.id); }} className="pt-1">
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">Nova Unidade / Local de Entrega</label>
                      <input 
                        type="text" 
                        value={newLocationName} 
                        onChange={(e) => setNewLocationName(e.target.value)} 
                        className="w-full h-10 bg-white border border-slate-300 rounded-xl px-3.5 text-xs text-slate-900 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 transition" 
                      />
                    </div>
                    <div className="w-28 sm:w-36">
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">CEP (Opcional)</label>
                      <input 
                        type="text" 
                        value={newLocationCep} 
                        onChange={(e) => setNewLocationCep(formatCep(e.target.value))} 
                        maxLength={9}
                        className="w-full h-10 bg-white border border-slate-300 rounded-xl px-3 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 transition" 
                      />
                    </div>
                    <button 
                      type="submit" 
                      disabled={!newLocationName.trim()} 
                      className="h-10 px-4 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-sm flex items-center gap-1.5 shrink-0 transition cursor-pointer whitespace-nowrap active:scale-95"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Adicionar</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Form Editar Comprador */}
              {editingContact && (
                <form onSubmit={handleSaveEditContact} className="bg-amber-50/60 border border-amber-300 rounded-2xl p-4 shadow-sm space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between pb-1 border-b border-amber-200">
                    <h4 className="text-xs font-bold text-amber-900 flex items-center gap-1.5"><Edit3 className="w-3.5 h-3.5 text-amber-600" /><span>Editar: <strong>{editingContact.name}</strong></span></h4>
                    <button type="button" onClick={() => setEditingContact(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Nome do Comprador</label>
                      <div className="flex gap-1.5">
                        <select value={editContactTitle} onChange={(e) => setEditContactTitle(e.target.value as any)} className="text-xs px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-medium focus:outline-none focus:border-amber-500">
                          <option value="Sr.">Sr.</option><option value="Srta.">Srta.</option><option value="Sra.">Sra.</option><option value="Dr.">Dr.</option><option value="Dra.">Dra.</option>
                        </select>
                        <input type="text" required value={editContactName} onChange={(e) => setEditContactName(e.target.value)} className="flex-1 text-xs px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-amber-500 font-bold text-slate-900" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-sky-800 mb-1 flex items-center gap-1"><Building className="w-3.5 h-3.5 text-sky-600" /><span>Empresa Vinculada</span></label>
                      <select value={editContactTargetCompanyId} onChange={(e) => setEditContactTargetCompanyId(e.target.value)} className="w-full text-xs px-3 py-1.5 bg-white border-2 border-sky-300 rounded-lg font-bold text-sky-900 focus:outline-none focus:border-sky-600 shadow-sm cursor-pointer">
                        {companies.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' })).map(c => <option key={c.id} value={c.id}>{c.name}{c.id === editingContactCompanyId ? ' (Atual)' : ''}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail</label>
                      <input type="email" value={editContactEmail} onChange={(e) => setEditContactEmail(e.target.value.toLowerCase())} className="w-full text-xs px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-amber-500 text-slate-900 lowercase" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Telefone</label>
                      <input type="text" maxLength={15} value={maskPhone(editContactPhone)} onChange={(e) => setEditContactPhone(maskPhone(e.target.value))} className="w-full text-xs px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-amber-500 text-slate-900" />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button type="button" onClick={() => setEditingContact(null)} className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200/60 rounded-lg font-medium cursor-pointer">Cancelar</button>
                    <button type="submit" className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer">
                      <Save className="w-3.5 h-3.5" /><span>Salvar Comprador</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Form Novo Comprador */}
              {isAddingContact && (
                <form onSubmit={handleCreateContact} className="bg-sky-50/50 border border-sky-300 rounded-2xl p-4 shadow-sm space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between pb-1 border-b border-sky-200">
                    <h4 className="text-xs font-bold text-sky-900 flex items-center gap-1.5"><User className="w-3.5 h-3.5 text-sky-600" /><span>Novo Comprador</span></h4>
                    <button type="button" onClick={() => setIsAddingContact(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Nome Completo</label>
                      <div className="flex gap-1.5">
                        <select value={contactTitle} onChange={(e) => setContactTitle(e.target.value as any)} className="text-xs px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-medium focus:outline-none focus:border-sky-500">
                          <option value="Sr.">Sr.</option><option value="Srta.">Srta.</option><option value="Sra.">Sra.</option><option value="Dr.">Dr.</option><option value="Dra.">Dra.</option>
                        </select>
                        <input type="text" required value={contactName} onChange={(e) => setContactName(e.target.value)} className="flex-1 text-xs px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 font-bold text-slate-900" autoFocus />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-sky-800 mb-1 flex items-center gap-1"><Building className="w-3.5 h-3.5 text-sky-600" /><span>Pertence à Empresa</span></label>
                      <select value={contactCompanyId} onChange={(e) => setContactCompanyId(e.target.value)} className="w-full text-xs px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:outline-none focus:border-sky-500 cursor-pointer">
                        {companies.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' })).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail</label>
                      <input type="email" required value={contactEmail} onChange={(e) => setContactEmail(e.target.value.toLowerCase())} className="w-full text-xs px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 text-slate-900 lowercase" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Telefone</label>
                      <input type="text" maxLength={15} value={maskPhone(contactPhone)} onChange={(e) => setContactPhone(maskPhone(e.target.value))} className="w-full text-xs px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 text-slate-900" />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button type="button" onClick={() => setIsAddingContact(false)} className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200/60 rounded-lg font-medium cursor-pointer">Cancelar</button>
                    <button type="submit" className="px-4 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold shadow-sm cursor-pointer">Salvar Comprador</button>
                  </div>
                </form>
              )}

              {/* Lista de Compradores Cadastrados (Workstation Cards sem sobreposição) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base md:text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
                    <Users className="w-4 h-4 text-sky-600" />
                    <span>Compradores Cadastrados ({selectedCompany.contacts.length})</span>
                  </h3>
                </div>

                {/* Cards de Compradores */}
                <div className="space-y-2.5">
                  {(selectedCompany.contacts || [])
                    .slice()
                    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }))
                    .map((contact) => (
                    <div
                      key={contact.id}
                      className="p-3.5 sm:p-4 bg-white hover:bg-slate-50/70 border border-slate-200/90 rounded-2xl shadow-2xs hover:border-sky-300 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
                    >
                      {/* Lado Esquerdo: Identificação & Contato (Nunca colide com os botões) */}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-slate-900 leading-snug">
                            {contact.title ? `${contact.title} ` : ''}{contact.name}
                          </h4>
                          <span className="text-[10px] text-slate-500 font-mono px-1.5 py-0.5 bg-slate-100 rounded-md border border-slate-200">
                            ID: {contact.id.slice(-6)}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 sm:gap-4 text-xs text-slate-600 flex-wrap pt-0.5">
                          {contact.email ? (
                            <a 
                              href={`mailto:${contact.email}`} 
                              className="hover:text-sky-700 truncate flex items-center gap-1.5 text-slate-600 transition"
                              title={`Enviar e-mail para ${contact.email}`}
                            >
                              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate max-w-[200px] sm:max-w-[260px]">{contact.email}</span>
                            </a>
                          ) : (
                            <span className="text-slate-400 italic flex items-center gap-1 text-[11px]">
                              <Mail className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                              Não informado
                            </span>
                          )}

                          {contact.phone ? (
                            <span className="inline-flex items-center gap-1.5 font-mono text-slate-700 whitespace-nowrap">
                              <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>{contact.phone}</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 italic text-[11px]">--</span>
                          )}
                        </div>
                      </div>

                      {/* Lado Direito: Cluster de Ações (Sempre alinhado com altura uniforme) */}
                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        {onSelectBuyerForQuote && (
                          <button
                            type="button"
                            onClick={() => handleInitiateQuote(selectedCompany.name, contact, selectedCompany.defaultDeliveryLocation)}
                            className="h-8 px-3.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-xs shadow-2xs flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap active:scale-95"
                            title="Iniciar nova cotação com este comprador"
                          >
                            <span>Cotar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStartEditContact(contact, selectedCompany.id)}
                          className="h-8 px-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold rounded-xl text-xs shadow-2xs flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap active:scale-95"
                          title="Editar comprador"
                        >
                          <Edit3 className="w-3 h-3 text-slate-500 shrink-0" />
                          <span>Editar</span>
                        </button>
                        {contactIdToDelete === contact.id ? (
                          <div className="h-8 flex items-center gap-1 bg-red-50 border border-red-200 px-2 rounded-xl">
                            <span className="text-[10px] font-bold text-red-700">Excluir?</span>
                            <button type="button" onClick={() => handleDeleteContactAction(contact.id, selectedCompany.id)} className="h-6 px-1.5 bg-red-600 hover:bg-red-700 text-white rounded-md text-[10px] font-bold cursor-pointer transition">Sim</button>
                            <button type="button" onClick={() => setContactIdToDelete(null)} className="h-6 px-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-md text-[10px] cursor-pointer transition">Não</button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setContactIdToDelete(contact.id)}
                            className="h-8 w-8 flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition cursor-pointer border border-transparent hover:border-red-200"
                            title="Excluir comprador"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {selectedCompany.contacts.length === 0 && (
                    <div className="text-center py-12 text-slate-400 text-xs bg-slate-50/60 rounded-2xl border border-dashed border-slate-200">
                      <User className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="font-semibold text-slate-500">Nenhum comprador cadastrado.</p>
                      <p className="mt-0.5">Clique em "Novo Comprador" acima para adicionar.</p>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="text-center py-20 text-slate-400 text-xs">
              <Building className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="font-semibold text-slate-500">Selecione uma empresa na lista ao lado.</p>
            </div>
          )}
        </div>
      </div>

      {/* Modal de Alteração do Ícone da Empresa */}
      {iconEditCompany && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setIconEditCompany(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <Camera className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">Ícone da Empresa</h3>
                  <p className="text-[11px] text-slate-300 truncate">{iconEditCompany.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIconEditCompany(null)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white transition cursor-pointer"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCompanyIcon} className="p-5 space-y-4">
              <div className="flex items-center gap-4 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <CompanyLogoBadge
                  company={{
                    ...iconEditCompany,
                    logoUrl: iconUrlInput.trim() || undefined
                  }}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-800">
                    {iconUrlInput.trim() ? 'Pré-visualização do Ícone Personalizado' : 'Usando Favicon Automático'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    {iconUrlInput.trim()
                      ? 'Esta imagem será salva e exibida nas propostas comerciais e no cadastro da empresa.'
                      : 'Sem endereço personalizado, o sistema mantém o favicon automático do site da empresa.'}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Endereço da Foto na Internet (URL http/https)
                </label>
                <input
                  type="text"
                  value={iconUrlInput}
                  onChange={(e) => {
                    setIconUrlInput(e.target.value);
                    setIconUrlError(null);
                  }}
                  autoFocus
                  className="w-full h-10 px-3.5 bg-white border border-slate-300 hover:border-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-100 rounded-xl text-xs text-slate-900 font-mono outline-none transition"
                />
                {iconUrlError && (
                  <p className="text-[11px] font-semibold text-red-600 mt-1.5">{iconUrlError}</p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                {iconEditCompany.logoUrl ? (
                  <button
                    type="button"
                    onClick={handleResetCompanyIconToFavicon}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
                    title="Remover foto personalizada e voltar ao favicon automático"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Usar Favicon</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIconEditCompany(null)}
                    className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold cursor-pointer transition"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition active:scale-95"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Salvar Ícone</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
