import { readEntryDraft, saveEntryDraft, clearEntryDraft, MAX_RECEIPT_BYTES, type EntryDraft } from '../utils/entryDraft';
import { makeId } from '../utils/id';
import React, { useState, useRef, useMemo, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { walletBalance, walletStatus } from '../utils/wallet';
import { formatMoney } from '../utils/money';
import { Plus, Camera, X, ChevronDown, ChevronUp } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { CategoryArt } from '../components/CategoryArt';
import { readText, writeText } from '../utils/storage';
import NumPad from '../components/NumPad';
import { getCurrencySymbol } from '../utils/currency';
import { Currency, RecurrenceFrequency, TransactionType } from '../types';
import BottomNavigation from '../components/BottomNavigation';
import { rememberTags } from '../utils/tagHistory';
import TagPicker from '../components/TagPicker';
import { localYMDToStoredISOString, toLocalYMD, parseDate } from '../utils/date';
import { calculateAmount } from '../utils/amountCalculator';
import { getCurrencyFractionDigits, parseMoneyInput } from '../utils/money';
import { chooseRecurrenceStart } from '../utils/recurrenceChoice';
import { resolveEntryDate } from '../utils/entryDate';
import { observeLocalDay } from '../utils/dayBoundary';

const AddTransaction: React.FC = () => {
  const { transactions } = useData();
  const [draft, setDraft] = useState<EntryDraft | null | undefined>();
  useEffect(() => {
    let active = true;
    void readEntryDraft().then(value => { if (active) setDraft(value && !transactions.some(tx => tx.id === value.id) ? value : null); });
    return () => { active = false; };
  }, []);
  if (draft === undefined) return <div className="min-h-screen bg-background pt-safe-top p-6 text-gray-300">正在載入草稿…</div>;
  return <EntryForm initialDraft={draft} />;
};

const EntryForm: React.FC<{ initialDraft: EntryDraft | null }> = ({ initialDraft }) => {
  const navigate = useNavigate();
  const { saveTransaction, categories, currency, transactions, walletItems } = useData();
  const [params] = useSearchParams();
  const requestedWallet = walletItems.find(item => item.id === (params.get('wallet') || initialDraft?.walletItemId) && item.kind === 'stored');
  const [walletItemId, setWalletItemId] = useState(requestedWallet?.id || '');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const draftId = useRef(initialDraft?.id || makeId('tx'));
  const saved = useRef(false);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [draftWarning, setDraftWarning] = useState(false);
  // State for NumPad visibility
  const [isNumPadOpen, setIsNumPadOpen] = useState(false);

  const [amount, setAmount] = useState<string>(initialDraft?.amount || '');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(requestedWallet && initialDraft?.transactionType === TransactionType.INCOME ? null : initialDraft?.selectedCategory || null);
  const [note, setNote] = useState(initialDraft?.note || '');
  const [dateMode, setDateMode] = useState<'today' | 'manual'>(initialDraft?.dateMode === 'manual' ? 'manual' : 'today');
  const [date, setDate] = useState(() => resolveEntryDate(initialDraft?.date, initialDraft?.dateMode));
  useEffect(() => observeLocalDay(today => {
    if (dateMode === 'today' && !savingRef.current) setDate(today);
  }), [dateMode]);
  const changeDate = (value: string) => { setDateMode('manual'); setDate(value); };
  const [recurrence, setRecurrence] = useState<RecurrenceFrequency | 'none'>(requestedWallet ? 'none' : initialDraft?.recurrence || 'none');
  const [receiptPreview, setReceiptPreview] = useState<string | null>(initialDraft?.receiptPreview || null);
  const [tags, setTags] = useState<string[]>(initialDraft?.tags || []);
  const [transactionType, setTransactionType] = useState<TransactionType>(requestedWallet ? TransactionType.EXPENSE : initialDraft?.transactionType || TransactionType.EXPENSE);
  const [txCurrency, setTxCurrency] = useState<Currency>(requestedWallet?.currency || initialDraft?.txCurrency || currency);
  const [showDetails, setShowDetails] = useState(initialDraft?.showDetails || false);

  const [categoryQuery, setCategoryQuery] = useState('');
  const [formError, setFormError] = useState('');
  const [originalIcons, setOriginalIcons] = useState(() => readText('smartfinance_category_style') === 'original');
  const categoryOptions = useMemo(() => {
    const latest = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type === transactionType) latest.set(tx.categoryId, Math.max(latest.get(tx.categoryId) || 0, parseDate(tx.date)?.getTime() || 0));
    }
    return categories.filter(c => c.type === transactionType)
      .sort((a, b) => (latest.get(b.id) || 0) - (latest.get(a.id) || 0));
  }, [categories, transactions, transactionType]);
  const matchingCategories = categoryQuery.trim() ? categoryOptions.filter(c => c.name.toLocaleLowerCase().includes(categoryQuery.trim().toLocaleLowerCase())) : [];
  const [expression, setExpression] = useState('');
  const displayRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = displayRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [expression, isNumPadOpen]);
  const [calcError, setCalcError] = useState('');
  const [evaluated, setEvaluated] = useState(false);
  const digits = getCurrencyFractionDigits(txCurrency);
  const pressKey = (key: string) => {
    setCalcError('');
    if (key === '=' || key === '✓') {
      try {
        const result = calculateAmount(expression || '0', digits);
        setExpression(result);
        setAmount(result);
        setEvaluated(true);
        if (key === '✓') setIsNumPadOpen(false);
      } catch (error) {
        setCalcError((error as Error).message);
      }
      return;
    }
    setEvaluated(false);
    let next = expression;
    if (key === 'AC') next = '';
    else if (key === '⌫') next = next.slice(0, -1);
    else if ('+−×÷'.includes(key)) next = (next || '0').replace(/[+−×÷.]$/, '') + key;
    else {
      if (evaluated) next = '';
      const current = next.split(/[+−×÷]/).pop() || '';
      if (key === '.') {
        if (!digits || current.includes('.') || current.length >= 11) return;
        next += current ? '.' : '0.';
      } else {
        if (current.length >= 12 || (current.includes('.') && current.split('.')[1].length >= digits)) return;
        next = (current === '0' ? next.slice(0,-1) : next) + key;
      }
    }
    if (next.length > 80) return setCalcError('算式過長');
    setExpression(next);
    // Only save plain amounts to the existing draft.
    if (!/[+−×÷]/.test(next)) setAmount(next || '0');
  };
  const finishInput = () => pressKey('✓');

  const changeType = (type: TransactionType) => { setTransactionType(type); setSelectedCategory(null); setCategoryQuery(''); setFormError(''); if (type === TransactionType.INCOME) setWalletItemId(''); };

  useEffect(() => {
    if (saved.current) return;
    let active = true;
    void saveEntryDraft({ id: draftId.current, amount, selectedCategory, note, date, dateMode, recurrence, receiptPreview, tags, transactionType, txCurrency, showDetails, walletItemId })
      .then(ok => { if (active) setDraftWarning(!ok); });
    return () => { active = false; };
  }, [amount, selectedCategory, note, date, dateMode, recurrence, receiptPreview, tags, transactionType, txCurrency, showDetails, walletItemId]);

  const handleSave = async () => {
    if (savingRef.current) return;
    setFormError('');
    const amountValue = parseMoneyInput(amount, txCurrency);
    if (!categories.some(c => c.id === selectedCategory && c.type === transactionType)) {
      setFormError("請選擇分類");
      return;
    }
    if (amountValue === null || amountValue <= 0) {
      setFormError(`請輸入有效金額（${txCurrency === Currency.JPY ? '不可輸入小數' : '最多兩位小數'}）`);
      return;
    }
    if (!date) {
      setFormError("請選擇日期");
      return;
    }
    const storedDate = localYMDToStoredISOString(resolveEntryDate(date, dateMode));
    if (!storedDate) {
      setFormError("日期格式不正確");
      return;
    }

    // Persist tags MRU on save as well (covers cases where user typed but didn't blur/add)
    if (tags.length > 0) {
      rememberTags(tags);
    }

    savingRef.current = true; setSaving(true);
    try {
    const row = {
      id: draftId.current,
      amount: amountValue,
      categoryId: selectedCategory!,
      note: note,
      // Store as ISO string, but make sure the UI always displays it as local date.
      date: storedDate,
      type: transactionType,
      isRecurring: recurrence !== 'none',
      recurrence: recurrence === 'none' ? undefined : recurrence,
      receiptUrl: receiptPreview || undefined,
      tags: tags,
      currency: txCurrency,
      walletItemId: walletItemId || undefined,
    };
    const recurrenceFrom = await chooseRecurrenceStart(row, transactions);
    if (recurrenceFrom === null) return;
    await saveTransaction({ ...row, recurrenceFrom });

    saved.current = true;
    if (!await clearEntryDraft()) setDraftWarning(true);
    navigate('/records');
    } catch (error) { setFormError(error instanceof Error ? error.message : '儲存失敗，請重試'); }
    finally { savingRef.current = false; setSaving(false); }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) { setFormError('請選擇圖片收據'); return; }
      if (file.size > MAX_RECEIPT_BYTES) { setFormError('收據圖片不可超過 5 MB，請先縮小圖片'); return; }
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') { setFormError(''); setReceiptPreview(reader.result); }
      };
      reader.onerror = () => setFormError('收據讀取失敗，請重試');
      reader.readAsDataURL(file);
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="sf-entry-page min-h-screen bg-background flex flex-col pt-safe-top pb-safe-bottom">
      {/* Header */}
      <div className="px-4 py-3 grid grid-cols-[1fr_auto_1fr] items-center sf-topbar sticky top-0 z-10">
        <button onClick={() => navigate(-1)} className="text-primary text-base justify-self-start">取消</button>
        <h2 className="sf-page-title" aria-label="新增帳目">記帳</h2>
        <span aria-hidden="true" />
      </div>

      <div className="sf-entry-scroll">
      <fieldset disabled={saving} className="sf-entry-content p-4 space-y-4 flex-1 pb-56 min-w-0">
        {draftWarning && <p role="alert" className="text-sm text-amber-400">草稿暫時未能保存，請勿關閉頁面</p>}
        {/* Transaction Type Toggle */}
        <div className="sf-entry-switch flex sf-control rounded-xl p-1">
          <button
            aria-pressed={transactionType === TransactionType.EXPENSE}
            onClick={() => changeType(TransactionType.EXPENSE)}
            className={`flex-1 py-2 rounded-lg text-sm transition-all duration-200 ${transactionType === TransactionType.EXPENSE ? 'bg-red-500 text-white shadow-md' : 'text-gray-400 hover:text-gray-200'
              }`}
          >
            支出
          </button>
          <button
            aria-pressed={transactionType === TransactionType.INCOME}
            onClick={() => changeType(TransactionType.INCOME)}
            className={`flex-1 py-2 rounded-lg text-sm transition-all duration-200 ${transactionType === TransactionType.INCOME ? 'bg-green-500 text-white shadow-md' : 'text-gray-400 hover:text-gray-200'
              }`}
          >
            收入
          </button>
        </div>


        {/* Amount Display */}
        <button
          type="button"
          aria-label="輸入金額"
          data-flow={transactionType === TransactionType.INCOME ? 'income' : 'expense'}
          onClick={() => { setExpression(amount); setCalcError(''); setEvaluated(false); setIsNumPadOpen(true); }}
          className={`sf-entry-amount sf-card w-full py-4 px-4 flex flex-col items-center justify-center transition-colors duration-300 cursor-pointer ${transactionType === TransactionType.INCOME ? 'bg-green-500/10 border border-green-500/20' : ''
          }`}>
          <div className="sf-entry-number flex items-baseline text-white">
            <span className="text-3xl mr-2 text-gray-400">{getCurrencySymbol(txCurrency)}</span>
            <span className={`text-6xl font-light tracking-tight ${!amount || amount === '0' ? 'text-gray-600' : 'text-white'}`}>
              {amount || '0'}
            </span>
          </div>
        </button>

        {/* Categories Grid */}
        <div>
          <div className="sf-category-heading"><h3>{transactionType === TransactionType.EXPENSE ? '支出分類' : '收入分類'} · 最近使用優先</h3>
            <button type="button" onClick={() => {
              setOriginalIcons(!originalIcons);
              void writeText('smartfinance_category_style', originalIcons ? 'art' : 'original');
            }}>{originalIcons ? '用新圖示' : '用原圖示'}</button>
          </div>
          <div className="sf-category-grid">
            {categoryOptions.map(cat => (
              <button
                key={cat.id}
                aria-pressed={selectedCategory === cat.id}
                onClick={() => { setSelectedCategory(cat.id); setFormError(''); }}
                className="flex flex-col items-center gap-2 group"
              >
                <div className={`w-12 h-12 rounded-full flex items-center justify-center transition-all duration-300 ${cat.color + ' sf-colour-icon text-white group-active:scale-95'
                  }`}>
                  <CategoryArt label={cat.name} icon={cat.icon} original={originalIcons} />
                </div>
                <span className={`sf-category-name transition-colors ${selectedCategory === cat.id ? 'text-white' : 'text-gray-500'}`}>{cat.name}</span>
              </button>
            ))}
            {/* Add New Category Button */}
            <button onClick={() => navigate('/categories')} className="flex flex-col items-center gap-2">
              <div className="w-12 h-12 rounded-full sf-control text-primary flex items-center justify-center active:scale-95 transition-transform">
                <Plus size={24} />
              </div>
              <span className="text-[10px] text-gray-500">新增</span>
            </button>
          </div>
        </div>

        {/* Date */}
        <div>
          <div className="flex justify-between items-center mb-2"><h3 className="text-gray-400 text-sm ml-1">日期</h3><button type="button" className="text-primary text-sm px-2 py-1" onClick={() => { setDateMode('today'); setDate(toLocalYMD(new Date())); }}>今天</button></div>
          <div className="sf-control rounded-xl px-4 py-3">
            <input
              aria-label="交易日期"
              type="date"
              value={date}
              onChange={e => changeDate(e.target.value)}
              onInput={e => changeDate(e.currentTarget.value)}
              className="w-full bg-transparent text-white focus:outline-none"
            />
          </div>
        </div>

        {transactionType === TransactionType.EXPENSE && walletItems.some(item => item.kind === 'stored') && <label className="block text-sm">付款方式<select aria-label="付款方式" className="sf-field w-full mt-2" value={walletItemId} onChange={e => { setWalletItemId(e.target.value); const item = walletItems.find(item => item.id === e.target.value); if (item) { setTxCurrency(item.currency); setRecurrence('none'); } }}><option value="">一般付款</option>{walletItems.filter(item => item.kind === 'stored').map(item => <option key={item.id} value={item.id} disabled={walletStatus(item, transactions) !== 'active' && item.id !== walletItemId}>{item.name} · {formatMoney(walletBalance(item, transactions), item.currency)}{walletStatus(item, transactions) === 'expired' ? ' · 已過期' : ''}</option>)}</select></label>}
        {/* Details (collapsible) */}
        <div>
          <button
            type="button"
            onClick={() => setShowDetails(v => !v)}
            className="w-full sf-panel rounded-xl px-4 py-4 flex items-center justify-between text-base text-gray-200 hover:bg-surface/80 transition-colors"
          >
            <span className="font-medium">詳細資訊</span>
            <span className="flex items-center gap-2 text-xs text-gray-500">
              {showDetails ? '收起' : '展開'}
              {showDetails ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </span>
          </button>

          {showDetails && (
            <div className="space-y-3 mt-3">
              <div>
                <label htmlFor="entry-category-search" className="block text-gray-400 text-sm mb-2 ml-1">搜尋分類</label>
                <input id="entry-category-search" placeholder="搜尋分類" className="sf-field" value={categoryQuery} onChange={event => setCategoryQuery(event.target.value)} />
                {categoryQuery.trim() && <div className="sf-category-search-results mt-2 sf-panel rounded-xl overflow-hidden">
                  {matchingCategories.length ? matchingCategories.map(cat => <button key={cat.id} type="button" aria-pressed={selectedCategory === cat.id} onClick={() => { setSelectedCategory(cat.id); setCategoryQuery(''); setFormError(''); }} className="w-full min-h-11 px-4 py-2 text-left text-gray-200 border-b border-white/10 last:border-0">{cat.name}</button>)
                    : <p className="px-4 py-3 text-sm text-gray-400">找不到分類</p>}
                </div>}
              </div>
              {/* Currency */}
              <div className="w-full sf-control rounded-xl p-4 flex items-center justify-between">
                <span className="text-gray-400 text-sm">幣別</span>
                <select
                  value={txCurrency}
                  onChange={(e) => { setTxCurrency(e.target.value as Currency); setWalletItemId(''); }}
                  className="bg-transparent text-right text-gray-300 focus:outline-none cursor-pointer"
                >
                  <option value="TWD">TWD (NT$)</option>
                  <option value="HKD">HKD (HK$)</option>
                  <option value="USD">USD ($)</option>
                  <option value="AUD">AUD (A$)</option>
                  <option value="CNY">RMB (¥)</option>
                  <option value="JPY">JPY (¥)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>

              <label className="block">備註 <span className="text-xs text-gray-400">描述呢筆交易，可留空</span>
              <input
                type="text"
                placeholder="輸入備註..."
                value={note}
                onChange={e => setNote(e.target.value)}
                className="w-full sf-control rounded-xl p-4 text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-primary transition-all"
              />

              </label>
              <TagPicker value={tags} onChange={setTags} />

              <input
                type="file"
                accept="image/*"
                className="hidden"
                ref={fileInputRef}
                onChange={handleFileChange}
              />

              {!receiptPreview ? (
                <button
                  onClick={triggerFileInput}
                  className="w-full sf-control rounded-xl p-4 flex items-center gap-3 transition-colors hover:bg-surface/80 active:bg-surface/60"
                >
                  <div className="bg-gray-700 p-2 rounded-full">
                    <Camera size={18} className="text-white" />
                  </div>
                  <span className="text-gray-400">拍攝收據或上傳照片</span>
                </button>
              ) : (
                <div className="relative w-full sf-panel rounded-xl p-2">
                  <div className="relative aspect-video rounded-lg overflow-hidden bg-black/50">
                    <img src={receiptPreview} alt="Receipt Preview" className="w-full h-full object-contain" />
                    <button
                      onClick={(e) => { e.stopPropagation(); setReceiptPreview(null); }}
                      className="absolute top-2 right-2 bg-black/50 text-white p-1 rounded-full hover:bg-black/70"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <button onClick={triggerFileInput} className="w-full py-2 text-sm text-primary mt-1">
                    更換照片
                  </button>
                </div>
              )}

              {/* Recurrence */}
              <div>
                <h3 className="text-gray-400 text-sm mb-2 ml-1">週期</h3>
                <div className="flex sf-control rounded-xl p-1">
                  {['無', '每週', '每2週', '每月'].map((label, idx) => {
                    const value = ['none', 'weekly', 'biweekly', 'monthly'][idx] as RecurrenceFrequency | 'none';
                    return (
                      <button
                        key={value}
                        disabled={!!walletItemId && value !== 'none'}
                        onClick={() => setRecurrence(value)}
                        className={`flex-1 py-2 rounded-lg text-sm transition-all duration-200 ${recurrence === value ? 'bg-primary text-white shadow-md' : 'text-gray-400 hover:text-gray-200'
                          }`}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>


      </fieldset>
      </div>

      {/* Shared navigation; hide both actions while the numeric keypad is open. */}
      {!isNumPadOpen && <BottomNavigation action={
        <div className="sf-entry-save">
          {formError && <p role="alert" className="sf-entry-error">{formError}</p>}
          <button disabled={saving} onClick={handleSave} className="w-full bg-primary text-white font-semibold py-4 rounded-2xl text-base shadow-lg active:scale-[0.99] transition-transform">{saving ? '儲存中…' : '儲存'}</button>
        </div>
      } />}

      {/* Numeric Keypad - Modal */}
      {isNumPadOpen && (
        <div 
          className="fixed inset-0 z-40 bg-black/60" 
          onClick={finishInput}
        >
          <div 
            className="sf-keyboard fixed bottom-0 left-0 right-0 z-50" role="dialog" aria-label="金額鍵盤"
            onClick={(e) => e.stopPropagation()} // Prevent closing when clicking on the pad itself
          >
            <div className="sf-key-display"><small>{txCurrency}</small><span ref={displayRef} aria-live="polite">{getCurrencySymbol(txCurrency)}{expression||'0'}</span></div>
            {calcError && <p role="alert" className="sf-entry-error mx-4">{calcError}</p>}
            <NumPad onKey={pressKey} integerOnly={!digits} />
          </div>
        </div>
      )}
    </div>
  );
};

export default AddTransaction;
