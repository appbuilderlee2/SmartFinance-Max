import { captureDeletion, restoreDeletion, type DeletedTransaction } from '../utils/transactionUndo';
import { BACKUP_EXPORT_MARKER } from '../utils/backupReminder';
import { clearEntryDraft } from '../utils/entryDraft';
import { pinCurrency } from '../utils/ledgerCurrency';
import { writeJson } from '../utils/storage';
import { renameTransactionTags, removeTransactionTag, tagKey, normalizeTag, uniqueTags } from '../utils/tags';
import { loadTagHistory, deleteTagFromHistory } from '../utils/tagHistory';
import { observeLocalDay } from '../utils/dayBoundary';

import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { Transaction, Category, Budget, Subscription, TransactionType, Currency, WalletItem, AnnualReserve } from '../types';
import { RESERVES_KEY, validateReserve } from '../utils/planning';
import { SAVINGS_KEY, SavingsAccount, SavingsEvent, validateSavings, savingsBalance, hasSavingsHistory } from '../utils/savings';
import { WALLET_KEY, hasWalletHistory, validateWalletLedger, validateWalletPayment } from '../utils/wallet';
import { CATEGORIES } from '../constants';
import {
  clearStorageData, flushStorage, retryStorage, getSaveStatus,
  initializeStorage,
  readJson,
  readText,
  reportStorageError,
  StorageBackend,
  writeCoreData,
  writeText,
} from '../utils/storage';
import { makeId } from '../utils/id';
import { ensureSchemaVersion } from '../utils/storageVersion';
import { parseDate, isSameMonth, toLocalYMD } from '../utils/date';
import { canUseReplacement, getCategoryUsage, reassignCategoryReferences } from '../utils/categoryIntegrity';
import { canLinkCharge, linkedSchedule } from '../utils/subscriptionSchedule';
import { processDueSubscriptions } from '../utils/subscriptionProcessing';
import { fromMinorUnits, toMinorUnits } from '../utils/money';
import { processDueRecurringTransactions, removeRecurringOccurrence, editRecurringTransactions } from '../utils/recurringTransactions';
import { resetSecurityCache } from '../utils/security';
import { loadCycles, migrateCreditCardCurrencies, saveCycles } from '../utils/creditCardCycleStorage';
import { showAppAlert, showAppConfirm } from '../utils/appDialog';
import { DEFAULT_WALLET_SECTION_ORDER, isWalletSectionOrder, normalizeWalletSectionOrder, WALLET_SECTION_ORDER_KEY, type WalletSection } from '../utils/walletSections';
import { clearBase, syncOnOpen, triggerAutoBackup } from '../utils/backendSync';

export interface CreditCard {
  id: string;
  name: string;
  lastFourDigits?: string;
  annualFee: number;
  feeMonth?: number;
  cashbackType: string;
  expiryDate: string;
  creditLimit?: number;
  imageUrl?: string;
  rewardCategories?: string[];
  currency?: Currency; // Independent card currency; legacy cards are migrated to the then-current main currency.

  // Billing cycle dates (day of month, 1-31). Optional.
  statementDay?: number; // 截數日
  dueDay?: number; // 繳費日
  dueInNextMonth?: boolean; // 繳費日是否屬於截數後下一個月

  // Reminder toggles (optional; default on when dates are set)
  remindStatement?: boolean;
  remindDue?: boolean;
}

export type ThemeName = string;

const normalizeCategories = (cats: Category[]): Category[] => {
  const sorted = [...cats].sort((a, b) => {
    const aOrder = typeof a.order === 'number' ? a.order : Number.MAX_SAFE_INTEGER;
    const bOrder = typeof b.order === 'number' ? b.order : Number.MAX_SAFE_INTEGER;
    if (aOrder !== bOrder) return aOrder - bOrder;
    const nameCompare = a.name.localeCompare(b.name);
    if (nameCompare !== 0) return nameCompare;
    return a.id.localeCompare(b.id);
  });

  return sorted.map((c, idx) => ({ ...c, order: idx + 1 }));
};

interface DataContextType {
  transactions: Transaction[];
  categories: Category[];
  budgets: Budget[];
  subscriptions: Subscription[];
  walletItems: WalletItem[];
  annualReserves: AnnualReserve[];
  savingsAccounts: SavingsAccount[];
  walletSectionOrder: WalletSection[];
  saveWalletSectionOrder: (order: WalletSection[]) => Promise<void>;
  removeSavingsAccount: (id:string) => Promise<void>;
  saveSavingsAccount: (account: SavingsAccount) => Promise<void>;
  addSavingsEvent: (id:string,event:SavingsEvent) => Promise<void>;
  updateSavingsEvent: (ownerId:string,eventId:string,patch:Pick<SavingsEvent,'amount'|'date'|'note'|'destinationId'>) => Promise<void>;
  deleteSavingsEvent: (ownerId:string,eventId:string) => Promise<void>;
  saveAnnualReserve: (plan: AnnualReserve) => Promise<void>;
  removeAnnualReserve: (id: string) => Promise<void>;
  orderSavings: (ids:string[]) => Promise<void>;
  orderPasses: (ids:string[]) => Promise<void>;
  saveWalletItem: (item: WalletItem) => Promise<void>;
  removeWalletItem: (id: string) => Promise<void>;
  currency: Currency;
  creditCards: CreditCard[];
  themeColor: ThemeName;
  storageBackend: StorageBackend;
  addTransaction: (tx: Omit<Transaction, 'id'>) => void;
  saveTransaction: (tx: Transaction) => Promise<void>;
  saveEditedTransaction: (id: string, fields: Partial<Transaction>, scope?: 'only' | 'future') => Promise<void>;
  saveBudgetLimit: (categoryId: string, limit: number) => Promise<void>;
  saveCreditCardChange: (card: CreditCard) => Promise<void>;
  updateTransaction: (id: string, tx: Partial<Transaction>) => void;
  deleteTransaction: (id: string) => void;
  renameTag: (source: string, target: string) => void;
  deleteTag: (source: string) => Promise<void>;
  addSubscription: (sub: Omit<Subscription, 'id'>) => void;
  saveSubscription: (sub: Subscription) => Promise<void>;
  removeSubscription: (id: string) => Promise<void>;
  linkSubscription: (id: string, transactionId: string) => Promise<void>;
  updateSubscription: (id: string, updates: Partial<Subscription>) => void;
  deleteSubscription: (id: string) => void;
  getCategory: (id: string) => Category | undefined;
  addBudget: (budget: Omit<Budget, 'spent'>) => void;
  deleteBudget: (categoryId: string) => void;
  updateBudget: (categoryId: string, limit: number) => void;
  deleteCategory: (id: string, replacementId?: string) => boolean;
  addCategory: (cat: Category) => void;
  updateCategory: (id: string, updates: Partial<Category>) => void;
  reorderCategories: (type: TransactionType, orderedIds: string[]) => void;
  setCurrency: (c: Currency) => void;
  addCreditCard: (card: CreditCard) => void;
  deleteCreditCard: (id: string) => void;
  updateCreditCard: (id: string, updates: Partial<CreditCard>) => void;
  setCreditCards: (cards: CreditCard[]) => void;
  setThemeColor: (color: ThemeName) => void;
  resetData: (confirmed?: boolean) => Promise<void>;
}

type LedgerData = Pick<DataContextType, 'transactions' | 'categories' | 'budgets' | 'currency' | 'getCategory'> & { byMonth: Map<string, Transaction[]> };
const LedgerContext = createContext<LedgerData>(null!);
export const useLedger = () => useContext(LedgerContext);

const DataContext = createContext<DataContextType>({} as DataContextType);

export const useData = () => useContext(DataContext);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [today, setToday] = useState(() => toLocalYMD(new Date()));
  useEffect(() => observeLocalDay(setToday), []);
  const DEFAULT_THEME: ThemeName = 'blue';
  const normalizeThemeName = (value: unknown): ThemeName => {
    if (typeof value !== 'string') return DEFAULT_THEME;
    const trimmed = value.trim();
    if (!trimmed) return DEFAULT_THEME;
    // v2.4 compatibility: the original Apple Fluid theme was dark-only.
    if (trimmed === 'applefluid') return 'applefluid-dark';
    // Only allow safe class suffixes (matches `.theme-xxx` blocks in CSS)
    if (!/^[a-z0-9-]+$/i.test(trimmed)) return DEFAULT_THEME;
    return trimmed;
  };

  const [loadError, setLoadError] = useState('');
  const [storageReady, setStorageReady] = useState(false);
  const [storageBackend, setStorageBackend] = useState<StorageBackend>('indexeddb');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const saveWaiters = useRef(new Map<string, { row: Transaction; resolve: (ok: boolean) => void }>());
  const changeWaiters = useRef<Array<(ok: boolean) => void>>([]);
  const [changeRevision, setChangeRevision] = useState(0);
  const [deleted, setDeleted] = useState<DeletedTransaction | null>(null);
  const [undoError, setUndoError] = useState('');
  const [undoSaving, setUndoSaving] = useState(false);
  const undoSavingRef = useRef(false);
  const [categories, setCategories] = useState<Category[]>(CATEGORIES);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [walletItems, setWalletItems] = useState<WalletItem[]>([]);
  const [annualReserves, setAnnualReserves] = useState<AnnualReserve[]>([]);
  const [savingsAccounts, setSavingsAccounts] = useState<SavingsAccount[]>([]);
  const [walletSectionOrder, setWalletSectionOrder] = useState<WalletSection[]>(DEFAULT_WALLET_SECTION_ORDER);
  const [currency, setCurrencyState] = useState<Currency>(Currency.HKD);

  const getTxCurrency = (t: Transaction): Currency => (t.currency as Currency) || currency;

  const [creditCards, setCreditCards] = useState<CreditCard[]>([]);
  const [themeColor, setThemeColorState] = useState<ThemeName>(DEFAULT_THEME);

  // Run existing localStorage schema upgrades before the one-time IndexedDB copy.
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        ensureSchemaVersion();
      } catch (error) {
        reportStorageError('schema-migration', error);
      }
      let result;
      try { result = await initializeStorage(); }
      catch (error) { if (active) setLoadError(error instanceof Error ? error.message : '資料庫載入失敗'); return; }
      if (!active) return;
      const loadedCurrency = (readText('smartfinance_currency') as Currency) || Currency.HKD;
      setTransactions(pinCurrency(readJson<Transaction[]>('smartfinance_transactions') ?? [], loadedCurrency));
      setDeletedIds(readJson<string[]>('smartfinance_deleted_transaction_ids') ?? []);
      setCategories(normalizeCategories(readJson<Category[]>('smartfinance_categories') ?? CATEGORIES));
      setBudgets(readJson<Budget[]>('smartfinance_budgets') ?? []);
      setSubscriptions(pinCurrency(readJson<Subscription[]>('smartfinance_subscriptions') ?? [], loadedCurrency));
      setWalletItems(readJson<WalletItem[]>(WALLET_KEY) ?? []);
      setAnnualReserves(readJson<AnnualReserve[]>(RESERVES_KEY) ?? []);
      setSavingsAccounts(readJson<SavingsAccount[]>(SAVINGS_KEY) ?? []);
      setWalletSectionOrder(normalizeWalletSectionOrder(readJson<unknown>(WALLET_SECTION_ORDER_KEY)));
      const migration = migrateCreditCardCurrencies(readJson<CreditCard[]>('smartfinance_creditcards') ?? [], loadCycles(), loadedCurrency);
      setCurrencyState(loadedCurrency);
      setCreditCards(migration.cards);
      if (migration.changed) saveCycles(migration.cycles);
      setThemeColorState(normalizeThemeName(readText('smartfinance_themecolor')));
      setStorageBackend(result.backend);
      setStorageReady(true);
    })();
    return () => { active = false; };
  }, []);

  // Two-way sync open check, once local data has actually loaded: pull a
  // newer backend version when this device is clean/empty/demo, or raise
  // the conflict banner when both sides changed. Resume/reconnect checks
  // are installed by installBackendSync() in index.tsx.
  const syncCheckedRef = useRef(false);
  useEffect(() => {
    if (!storageReady || syncCheckedRef.current) return;
    syncCheckedRef.current = true;
    void syncOnOpen();
  }, [storageReady]);

  // Related entity changes commit in one database transaction.
  // The first write after hydration is a no-op replay of the loaded state,
  // so it must not trigger a backup; every later committed write does.
  const hydratedWriteRef = useRef(false);
  useEffect(() => {
    if (!storageReady) return;
    const waiters = [...saveWaiters.current.entries()].filter(([, item]) => transactions.includes(item.row));
    const changes = changeWaiters.current.splice(0);
    void writeCoreData(transactions, {
      smartfinance_categories: JSON.stringify(categories),
      smartfinance_budgets: JSON.stringify(budgets),
      smartfinance_subscriptions: JSON.stringify(subscriptions),
      [WALLET_KEY]: JSON.stringify(walletItems),
      [RESERVES_KEY]: JSON.stringify(annualReserves),
      [SAVINGS_KEY]: JSON.stringify(savingsAccounts),
      [WALLET_SECTION_ORDER_KEY]: JSON.stringify(walletSectionOrder),
      smartfinance_creditcards: JSON.stringify(creditCards),
      smartfinance_currency: currency,
      smartfinance_deleted_transaction_ids: JSON.stringify(deletedIds),
    }).then(ok => { for (const [id, waiter] of waiters) { if (saveWaiters.current.get(id) === waiter) { saveWaiters.current.delete(id); waiter.resolve(ok); } } changes.forEach(resolve => resolve(ok)); if (ok) { if (hydratedWriteRef.current) triggerAutoBackup(); hydratedWriteRef.current = true; } });
  }, [storageReady, transactions, categories, budgets, subscriptions, walletItems, annualReserves, savingsAccounts, walletSectionOrder, creditCards, currency, changeRevision, deletedIds]);

  // Budget Spending Logic (recalculate spent whenever transactions/categories/currency change)
  // Improvement: avoid JSON.stringify object-wide compare and reduce repeated date parsing.
  useEffect(() => {
    if (!storageReady) return;
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    // 1) Ensure every category has a budget row
    const existingBudgetIds = new Set(budgets.map(b => b.categoryId));
    const missingBudgets = categories
      .filter(c => c.type === TransactionType.EXPENSE)
      .filter(c => !existingBudgetIds.has(c.id))
      .map(c => ({ categoryId: c.id, limit: 0, spent: 0 }));

    const baseBudgets = missingBudgets.length ? [...budgets, ...missingBudgets] : budgets;

    // 2) Pre-compute spending per category for this month
    const spentByCategory = new Map<string, number>();
    for (const t of transactions) {
      if (t.type !== TransactionType.EXPENSE) continue;
      if (getTxCurrency(t) !== currency) continue;
      const dt = parseDate(t.date);
      if (!dt) continue;
      if (!isSameMonth(dt, currentMonth, currentYear)) continue;
      const prev = spentByCategory.get(t.categoryId) || 0;
      spentByCategory.set(t.categoryId, prev + toMinorUnits(Number(t.amount) || 0, currency));
    }

    // 3) Compute next budgets and apply only if changed
    let changed = missingBudgets.length > 0;
    const nextBudgets = baseBudgets.map((b) => {
      const spent = fromMinorUnits(spentByCategory.get(b.categoryId) || 0, currency);
      if (b.spent !== spent) changed = true;
      return { ...b, spent };
    });

    if (changed) setBudgets(nextBudgets);
  }, [storageReady, transactions, categories, currency, today]);

  const addTransaction = (tx: Omit<Transaction, 'id'>) => {
    const newTx: Transaction = {
      ...tx,
      id: makeId('tx'),
    };
    setTransactions(prev => [newTx, ...prev]);
  };

  const saveTransaction = async (row: Transaction) => {
    validateWalletPayment(row, walletItems, transactions, transactions.find(tx => tx.id === row.id));
    if (saveWaiters.current.has(row.id)) throw new Error('帳目正在儲存');
    if (getSaveStatus() === 'error') await retryStorage();
    await flushStorage();
    const committed = new Promise<boolean>(resolve => saveWaiters.current.set(row.id, { row, resolve }));
    setTransactions(previous => [row, ...previous.filter(tx => tx.id !== row.id)]);
    if (!await committed) throw new Error('儲存失敗，輸入已保留。請重試。');
    await flushStorage();
  };

  const persistCoreChange = async (change: () => void) => {
    if (getSaveStatus() === 'error') await retryStorage();
    await flushStorage();
    const committed = new Promise<boolean>(resolve => changeWaiters.current.push(resolve));
    change();
    setChangeRevision(previous => previous + 1);
    if (!await committed) throw new Error('儲存失敗，請重試。');
    await flushStorage();
  };
  const saveEditedTransaction = (id: string, fields: Partial<Transaction>, scope: 'only' | 'future' = 'only') => {
    const next = editRecurringTransactions(transactions, id, fields, scope);
    const row = next.find(tx => tx.id === id);
    const savingsOwner=savingsAccounts.find(a=>a.events.some(e=>e.kind==='interest'&&e.transactionId===id));
    if(savingsOwner && row && (row.type!==TransactionType.INCOME || row.currency!==savingsOwner.currency || row.recurrence)) throw new Error('儲蓄利息須保留原幣別及收入類型，不能設為週期帳目');
    if (row) validateWalletPayment(row, walletItems, next, transactions.find(tx => tx.id === id));
    return persistCoreChange(() => setTransactions(next));
  };
  const orderSavings = (ids:string[]) => persistCoreChange(()=>{
    setSavingsAccounts(current=>{
      const groups=new Map<string,SavingsAccount[]>();
      for(const a of current){
        const key=a.groupId||a.id;
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key)!.push(a);
      }
      const moving=new Set(ids);
      if(moving.size!==ids.length||ids.some(id=>!groups.has(id)))return current;
      let i=0;
      return [...groups.keys()].flatMap(key=>groups.get(moving.has(key)?ids[i++]:key)!);
    });
  });
  const orderPasses = (ids:string[]) => persistCoreChange(()=>{
    setWalletItems(current=>{
      const byId=new Map(current.map(item=>[item.id,item]));
      const picked=new Set(ids);
      if(picked.size!==ids.length || ids.some(id=>!byId.has(id)))return current;
      let i=0;
      return current.map(item=>picked.has(item.id)?byId.get(ids[i++])!:item);
    });
  });
  const saveWalletItem = (item: WalletItem) => {
    const previous = walletItems.find(entry => entry.id === item.id);
    if (previous && previous.kind !== item.kind) throw new Error('不可更改卡券類型');
    if (previous && (previous.currency !== item.currency || previous.openingBalance !== item.openingBalance)
      && (hasWalletHistory(previous, transactions) || item.events.length)) {
      throw new Error('卡券已有紀錄，不可更改幣別、起始餘額或數量');
    }
    const next = previous ? walletItems.map(entry => entry.id === item.id ? item : entry) : [...walletItems, item];
    validateWalletLedger(next, transactions);
    return persistCoreChange(() => setWalletItems(next));
  };
  const saveAnnualReserve = (plan: AnnualReserve) => {
    validateReserve(plan);
    return persistCoreChange(() => setAnnualReserves(previous => previous.some(item => item.id === plan.id) ? previous.map(item => item.id === plan.id ? plan : item) : [...previous, plan]));
  };
  const removeSavingsAccount = (id:string) => persistCoreChange(()=>{
    const prefix=makeId('retained');
    setSavingsAccounts(prev=>{
      const removed=prev.find(a=>a.id===id);
      if(!removed)return prev;
      const note=(e:SavingsEvent)=>[removed.name+'（已刪除）',e.note].filter(Boolean).join(' · ');
      return prev.filter(a=>a.id!==id).map(a=>{
        const events=a.events.map((e):SavingsEvent=>e.kind==='transfer' && e.destinationId===id
          ? {id:e.id,date:e.date,amount:e.amount,kind:'withdraw',note:note(e)} : e);
        for(const e of removed.events){
          if(e.kind==='transfer' && e.destinationId===a.id && removed.currency===a.currency){
            events.push({id:prefix+'-'+e.id,date:e.date,amount:e.amount,kind:'deposit',note:note(e)});
          }
        }
        return {...a,events};
      });
    });
  });
  const saveSavingsAccount = (account: SavingsAccount) => {
    validateSavings(account);
    const old=savingsAccounts.find(a=>a.id===account.id);
    const changesBalance = old && (old.currency !== account.currency || old.openingBalance !== account.openingBalance);
    if(old && ((changesBalance && hasSavingsHistory(old, savingsAccounts)) || JSON.stringify(old.events)!==JSON.stringify(account.events))) throw new Error('請使用存入、提取或利息操作更新餘額');
    if(!old && account.events.length) throw new Error('新戶口不可包含紀錄');
    return persistCoreChange(()=>setSavingsAccounts(prev=>old?prev.map(a=>a.id===account.id?account:a):[...prev,account]));
  };
  const saveWalletSectionOrder = (order: WalletSection[]) => {
    if (!isWalletSectionOrder(order)) throw new Error('錢包顯示順序不正確');
    return persistCoreChange(() => setWalletSectionOrder([...order]));
  };
  const addSavingsEvent = (id:string,event:SavingsEvent) => {
    const account=savingsAccounts.find(a=>a.id===id);
    if(!account) throw new Error('找不到儲蓄戶口');
    if(account.events.some(e=>e.id===event.id)) return Promise.resolve();
    const next={...account,events:[...account.events,event]};
    validateSavings(next);
    if(event.date>toLocalYMD(new Date())) throw new Error('請選擇今日或之前的日期');
    if(event.kind==='transfer' && !savingsAccounts.some(a=>a.id===event.destinationId && a.currency===account.currency)) throw new Error('請選擇同幣別的另一個戶口');
    if((event.kind==='withdraw'||event.kind==='transfer') && event.amount>savingsBalance(account,savingsAccounts,transactions)) throw new Error('儲蓄餘額不足');
    const interestCategory=categories.find(c=>c.type===TransactionType.INCOME && c.name==='利息收入');
    const categoryId=interestCategory?.id || makeId('interest-category');
    if(event.kind==='interest' && transactions.some(t=>t.id===event.transactionId)) throw new Error('利息帳目已存在');
    return persistCoreChange(()=>{
      setSavingsAccounts(prev=>prev.map(a=>a.id===id?next:a));
      if(event.kind==='interest') {
        if(!interestCategory) setCategories(prev=>[...prev,{id:categoryId,name:'利息收入',type:TransactionType.INCOME,icon:'Landmark',color:'bg-emerald-500'}]);
        setTransactions(prev=>[{id:event.transactionId!,amount:event.amount,date:event.date,note:event.note || `${account.name} 利息`,currency:account.currency,type:TransactionType.INCOME,categoryId},...prev]);
      }
    });
  };
  const updateSavingsEvent = (ownerId:string,eventId:string,patch:Pick<SavingsEvent,'amount'|'date'|'note'|'destinationId'>) => {
    const owner=savingsAccounts.find(a=>a.id===ownerId);
    const old=owner?.events.find(e=>e.id===eventId);
    if(!owner || !old) throw new Error('找不到儲蓄紀錄，請重新開啟');
    const event={...old,...patch,destinationId:old.kind==='transfer'?patch.destinationId:undefined};
    const nextAccounts=savingsAccounts.map(a=>a.id===ownerId?{...a,events:a.events.map(e=>e.id===eventId?event:e)}:a);
    nextAccounts.forEach(validateSavings);
    if(event.date>toLocalYMD(new Date())) throw new Error('請選擇今日或之前的日期');
    if(event.kind==='transfer' && !savingsAccounts.some(a=>a.id===event.destinationId && a.currency===owner.currency)) throw new Error('請選擇同幣別的另一個戶口');
    const interestCategory=categories.find(c=>c.type===TransactionType.INCOME && c.name==='利息收入');
    const categoryId=interestCategory?.id || makeId('interest-category');
    const linked=old.kind==='interest'?transactions.find(t=>t.id===old.transactionId):undefined;
    const nextTransactions=old.kind!=='interest'?transactions
      : linked?transactions.map(t=>t.id===old.transactionId?{...t,amount:event.amount,date:event.date,note:event.note || `${owner.name} 利息`,currency:owner.currency,type:TransactionType.INCOME}:t)
      : [{id:old.transactionId!,amount:event.amount,date:event.date,note:event.note || `${owner.name} 利息`,currency:owner.currency,type:TransactionType.INCOME,categoryId},...transactions];
    if(nextAccounts.some(a=>savingsBalance(a,nextAccounts,nextTransactions)<0)) throw new Error('儲蓄餘額不足');
    return persistCoreChange(()=>{
      setSavingsAccounts(nextAccounts);
      if(old.kind==='interest') {
        if(!interestCategory && !linked) setCategories(prev=>[...prev,{id:categoryId,name:'利息收入',type:TransactionType.INCOME,icon:'Landmark',color:'bg-emerald-500'}]);
        setTransactions(nextTransactions);
      }
    });
  };
  const deleteSavingsEvent = (ownerId:string,eventId:string) => {
    const owner=savingsAccounts.find(a=>a.id===ownerId);
    const old=owner?.events.find(e=>e.id===eventId);
    if(!owner || !old) throw new Error('找不到儲蓄紀錄，請重新開啟');
    const nextAccounts=savingsAccounts.map(a=>a.id===ownerId?{...a,events:a.events.filter(e=>e.id!==eventId)}:a);
    const nextTransactions=old.kind==='interest'?transactions.filter(t=>t.id!==old.transactionId):transactions;
    if(nextAccounts.some(a=>savingsBalance(a,nextAccounts,nextTransactions)<0)) throw new Error('刪除後儲蓄餘額不足');
    return persistCoreChange(()=>{
      setSavingsAccounts(nextAccounts);
      if(old.kind==='interest') {
        setDeletedIds(previous=>[...new Set([...previous,old.transactionId!])]);
        setTransactions(nextTransactions);
      }
    });
  };
  const removeAnnualReserve = (id: string) => persistCoreChange(() => setAnnualReserves(previous => previous.filter(item => item.id !== id)));
  const removeWalletItem = (id: string) => persistCoreChange(() => {
    setWalletItems(previous => previous.filter(item => item.id !== id));
    setTransactions(previous => previous.map(tx => tx.walletItemId === id ? { ...tx, walletItemId: undefined } : tx));
  });
  const saveBudgetLimit = (id: string, limit: number) =>
    persistCoreChange(() => updateBudget(id, limit));
  const saveCreditCardChange = (card: CreditCard) =>
    persistCoreChange(() => setCreditCards(previous => {
      const index = previous.findIndex(item => item.id === card.id);
      if (index < 0) return [...previous, card];
      return previous.map(item => item.id === card.id ? { ...item, ...card } : item);
    }));

  const renameTag = (source: string, target: string) => {
    const name = normalizeTag(target);
    if (!name) return;
    setTransactions(previous => renameTransactionTags(previous, source, name));
    writeJson('sf.tagHistory.v1', { mru: uniqueTags(loadTagHistory().map(tag => tagKey(tag) === tagKey(source) ? name : tag)) });
  };
  const deleteTag = async (source: string) => {
    if (!tagKey(source)) return;
    await persistCoreChange(() => setTransactions(previous => removeTransactionTag(previous, source)));
    deleteTagFromHistory(source);
  };

  const updateTransaction = (id: string, updatedFields: Partial<Transaction>) => {
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, ...updatedFields } : t));
  };

  const deleteTransaction = (id: string) => {
    setDeletedIds(previous => [...new Set([...previous, id])]);
    setDeleted(captureDeletion(transactions, id)); setUndoError('');
    setTransactions(prev => removeRecurringOccurrence(prev, id));
  };

  const undoDeletion = async () => {
    if (!deleted || undoSavingRef.current) return;
    const target = deleted;
    if (!categories.some(cat => cat.id === target.row.categoryId)) {
      setUndoError('原分類已移除，請先還原分類再復原帳目');
      return;
    }
    undoSavingRef.current = true;
    setUndoSaving(true);
    setUndoError('');
    try {
      validateWalletPayment(deleted.row, walletItems, transactions);
      await persistCoreChange(() => {
        setTransactions(previous => restoreDeletion(previous, target));
        setDeletedIds(previous => previous.filter(id => id !== target.row.id));
      });
      setDeleted(current => current === target ? null : current);
    } catch (error) {
      setUndoError(error instanceof Error ? error.message : '復原未能儲存，請重試。');
    } finally {
      undoSavingRef.current = false;
      setUndoSaving(false);
    }
  };

  const addSubscription = (sub: Omit<Subscription, 'id'>) => {
    const newSub = { ...sub, id: makeId('sub') };
    setSubscriptions(prev => [...prev, newSub]);
  };

  const getCategory = (id: string) => categories.find(c => c.id === id);

  const updateBudget = (categoryId: string, limit: number) => {
    setBudgets(prev => prev.map(b => b.categoryId === categoryId ? { ...b, limit } : b));
  };

  const addBudget = (budget: Omit<Budget, 'spent'>) => {
    const newBudget = { ...budget, spent: 0 };
    setBudgets(prev => [...prev, newBudget]);
  };

  const deleteBudget = (categoryId: string) => {
    setBudgets(prev => prev.filter(b => b.categoryId !== categoryId));
  };

  const updateSubscription = (id: string, updates: Partial<Subscription>) => {
    setSubscriptions(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));
  };
  const saveSubscription = (sub: Subscription) => persistCoreChange(() => setSubscriptions(previous => previous.some(s => s.id === sub.id) ? previous.map(s => s.id === sub.id ? sub : s) : [...previous, sub]));
  const removeSubscription = (id: string) => persistCoreChange(() => deleteSubscription(id));
  const linkSubscription = async (id: string, transactionId: string) => {
    const sub = subscriptions.find(s => s.id === id);
    const tx = transactions.find(t => t.id === transactionId);
    if (!sub || !tx || !canLinkCharge(sub, tx, currency)) throw new Error('請重新選擇同幣別、同金額的未連結支出');
    const schedule = linkedSchedule(sub);
    return persistCoreChange(() => {
      setTransactions(previous => previous.map(t => t.id === transactionId ? { ...t, subscriptionId: id, subscriptionOccurrenceDate: schedule.lastProcessedDate } : t));
      setSubscriptions(previous => previous.map(s => s.id === id ? { ...s, ...schedule } : s));
    });
  };

  const deleteSubscription = (id: string) => {
    setSubscriptions(prev => prev.filter(s => s.id !== id));
  };

  const deleteCategory = (id: string, replacementId?: string): boolean => {
    const source = categories.find((category) => category.id === id);
    if (!source) return false;
    const usage = getCategoryUsage(id, transactions, subscriptions, budgets);
    const isUsed = usage.transactionCount > 0 || usage.subscriptionCount > 0 || usage.hasBudget;

    if (isUsed) {
      const replacement = categories.find((category) => category.id === replacementId);
      if (!canUseReplacement(source, replacement)) return false;
      const reassigned = reassignCategoryReferences(
        id,
        replacement!.id,
        transactions,
        subscriptions,
        budgets,
        currency,
      );
      setTransactions(reassigned.transactions);
      setSubscriptions(reassigned.subscriptions);
      setBudgets(reassigned.budgets);
    } else {
      setBudgets((previous) => previous.filter((budget) => budget.categoryId !== id));
    }

    setCategories((previous) => previous.filter((category) => category.id !== id));
    return true;
  };

  const addCategory = (cat: Category) => {
    setCategories(prev => normalizeCategories([...prev, cat]));
    // Budget will be synced by the useEffect, but we can add it here optimistically if we want,
    // but the useEffect covering 'categories' change will handle it.
  };

  const updateCategory = (id: string, updates: Partial<Category>) => {
    setCategories(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
  };

  const reorderCategories = (type: TransactionType, orderedIds: string[]) => {
    const orderMap = new Map<string, number>();
    orderedIds.forEach((id, idx) => {
      orderMap.set(id, idx + 1);
    });
    setCategories(prev => prev.map(c => {
      if (c.type !== type) return c;
      const nextOrder = orderMap.get(c.id);
      if (!nextOrder) return c;
      return { ...c, order: nextOrder };
    }));
  };

  const addCreditCard = (card: CreditCard) => {
    setCreditCards(prev => [...prev, card]);
  };

  const deleteCreditCard = (id: string) => {
    setCreditCards(prev => prev.filter(c => c.id !== id));
  };

  const updateCreditCard = (id: string, updates: Partial<CreditCard>) => {
    setCreditCards(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
  };

  const resetData = async (confirmed = false) => {
    if (!confirmed && !await showAppConfirm('這將清除交易、訂閱、信用卡及其他本機紀錄。此操作無法復原。', { title: '重置所有資料？', confirmLabel: '重置資料', destructive: true })) return;

    try {
      await clearStorageData();
      clearBase();
      if (!await clearEntryDraft()) reportStorageError('entry-draft-reset', new Error('草稿未能清除'));
      try { localStorage.removeItem(BACKUP_EXPORT_MARKER); } catch { /* UI marker only */ }
      setDeleted(null);
      resetSecurityCache();
    } catch {
      await showAppAlert('資料未能重置，請先處理儲存錯誤。'); return;
    }

    // Also clear any app caches / stale service worker state (best-effort).
    // IMPORTANT: Do NOT unregister other apps' service workers on the same origin.
    try {
      if ('caches' in window) {
        caches.keys().then((keys) => {
          keys
            .filter((k) => k.startsWith('smartfinance-') || k.startsWith('smartfinance'))
            .forEach((k) => caches.delete(k));
        });
      }

      // Unregister only service workers whose scope looks like this app (best-effort).
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then((regs) => {
          regs.forEach((r) => {
            const scope = r.scope || '';
            // Only unregister OUR service worker (service-worker.js) if it is controlling
            // a scope that looks like this app. Avoid touching other SW registrations.
            if (scope.endsWith('/dist/') || scope.endsWith('/SmartFinance/')) {
              const sw: any = r.active || r.waiting || r.installing;
              const scriptUrl: string = sw?.scriptURL || '';
              if (scriptUrl.includes('service-worker.js')) {
                r.unregister();
              }
            }
          });
        });
      }
    } catch {
      // ignore
    }

    // Reset in-memory state to truly empty, so "記錄" 不會殘留舊資料
    // (and avoid subscription auto-post creating new transactions immediately).
    setTransactions([]);
    setDeletedIds([]);
    setCategories(CATEGORIES);
    setBudgets([]); // will be auto-synced to categories with limit 0
    setSubscriptions([]);
    setWalletItems([]);
    setAnnualReserves([]);
    setSavingsAccounts([]);
    setWalletSectionOrder([...DEFAULT_WALLET_SECTION_ORDER]);
    setCurrencyState(Currency.HKD);
    setCreditCards([]);
    setThemeColorState('blue');

    await showAppAlert('資料已重置');
  };

  // Persistence and application of theme (UI skin)
  useEffect(() => {
    if (!storageReady) return;
    const normalized = normalizeThemeName(themeColor);
    writeText('smartfinance_themecolor', normalized);
    const root = document.documentElement;
    const systemScheme = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      for (const className of Array.from(root.classList)) {
        if (className.startsWith('theme-')) root.classList.remove(className);
      }

      const mode = normalized.replace(/^sf3-/, 'applefluid-');
      const resolved = mode === 'applefluid-system'
        ? `applefluid-${systemScheme.matches ? 'dark' : 'light'}`
        : mode;
      root.classList.add(`theme-${resolved}`);
      root.dataset.sfTheme = normalized;
      root.dataset.sfResolvedTheme = resolved;

      if (resolved === 'light' || resolved === 'applefluid-light') root.classList.remove('dark');
      else root.classList.add('dark');
    };

    applyTheme();
    if (normalized !== 'applefluid-system' && normalized !== 'sf3-system') return;
    systemScheme.addEventListener('change', applyTheme);
    return () => systemScheme.removeEventListener('change', applyTheme);
  }, [storageReady, themeColor]);

  // Auto-create expense transactions for due subscriptions
  // Guardrail: avoid tight loops / double processing when this effect updates state.
  const isAutoPostingRef = useRef(false);
  useEffect(() => {
    if (!storageReady) return;
    if (isAutoPostingRef.current) return;
    if (!subscriptions.length) return;

    const result = processDueSubscriptions({
      subscriptions,
      transactions,
      categories,
      defaultCurrency: currency,
      makeTransactionId: () => makeId('tx'),
    });

    if (result.transactions.length || result.changed) {
      // Mark this run as “mutating” to prevent immediate re-entry.
      isAutoPostingRef.current = true;
    }

    if (result.transactions.length) {
      setTransactions(prev => [...result.transactions, ...prev]);
    }
    if (result.changed) {
      setSubscriptions(result.subscriptions);
    }

    if (result.transactions.length || result.changed) {
      // Release guard on next tick.
      setTimeout(() => { isAutoPostingRef.current = false; }, 0);
    }
  }, [storageReady, subscriptions, categories, transactions, currency, today]);

  // Generate due occurrences for transactions configured as weekly,
  // biweekly or monthly. The pure processor records source/date identity so
  // repeated effects, reloads and React StrictMode cannot double-post them.
  useEffect(() => {
    if (!storageReady) return;
    const result = processDueRecurringTransactions({
      transactions,
      makeTransactionId: () => makeId('tx'),
    });
    if (!result.changed) return;

    setTransactions((previous) => {
      const existing = new Set(previous.flatMap((transaction) => {
        if (!transaction.recurrenceSourceId) return [];
        const date = parseDate(transaction.date);
        return date ? [`${transaction.recurrenceSourceId}:${transaction.recurrenceOccurrenceDate || toLocalYMD(date)}`] : [];
      }));
      const missing = result.transactions.filter((transaction) => {
        const date = parseDate(transaction.date);
        const key = date && transaction.recurrenceSourceId
          ? `${transaction.recurrenceSourceId}:${transaction.recurrenceOccurrenceDate || toLocalYMD(date)}`
          : '';
        if (!key || existing.has(key)) return false;
        existing.add(key);
        return true;
      });
      return missing.length ? [...missing, ...previous] : previous;
    });
  }, [storageReady, transactions, today]);

  const sortedCategories = useMemo(() => {
    return [...categories].sort((a, b) => {
      const aOrder = typeof a.order === 'number' ? a.order : Number.MAX_SAFE_INTEGER;
      const bOrder = typeof b.order === 'number' ? b.order : Number.MAX_SAFE_INTEGER;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.name.localeCompare(b.name);
    });
  }, [categories]);

  const categoryMap = useMemo(() => new Map(sortedCategories.map(category => [category.id, category])), [sortedCategories]);
  const byMonth = useMemo(() => {
    const byMonth = new Map<string, Transaction[]>();
    for (const tx of transactions) {
      const date = parseDate(tx.date);
      if (!date) continue;
      const key = `${date.getFullYear()}-${date.getMonth()}`;
      const rows = byMonth.get(key) || [];
      rows.push(tx); byMonth.set(key, rows);
    }
    return byMonth;
  }, [transactions]);
  const ledger = useMemo<LedgerData>(() => ({
    transactions, categories: sortedCategories, budgets, currency, byMonth, getCategory: id => categoryMap.get(id),
  }), [transactions, sortedCategories, budgets, currency, byMonth, categoryMap]);

  if (loadError) return <div role="alert" className="p-6">{loadError}<button className="block p-3" onClick={() => window.location.reload()}>重新載入</button></div>;
  if (!storageReady) {
    return <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center">正在載入本機資料庫…</div>;
  }

  return (
    <DataContext.Provider value={{
      walletItems, orderPasses, saveWalletItem, removeWalletItem,
      annualReserves, saveAnnualReserve, removeAnnualReserve,
      savingsAccounts, orderSavings, removeSavingsAccount, saveSavingsAccount, addSavingsEvent, updateSavingsEvent, deleteSavingsEvent,
      walletSectionOrder, saveWalletSectionOrder,
      transactions,
      categories: sortedCategories,
      budgets,
      subscriptions,
      currency,
      creditCards,
      themeColor,
      storageBackend,
      addTransaction, saveTransaction, saveEditedTransaction, saveBudgetLimit, saveCreditCardChange,
      deleteTransaction,
      updateTransaction,
      renameTag,
      deleteTag,
      getCategory,
      addCategory,
      deleteCategory,
      updateCategory,
      reorderCategories,
  addBudget,
  deleteBudget,
  updateBudget,
      addSubscription,
      saveSubscription, removeSubscription, linkSubscription,
      deleteSubscription,
      updateSubscription,
      setCurrency: setCurrencyState,
      resetData,
      addCreditCard,
      deleteCreditCard,
      updateCreditCard,
      setCreditCards,
      setThemeColor: setThemeColorState
    }}>
      <LedgerContext.Provider value={ledger}>{children}</LedgerContext.Provider>
      {deleted && <div role="status" className="sf-undo-toast">
        <span>{undoError || '帳目已移除'}</span>
        <button disabled={undoSaving} onClick={() => { void undoDeletion(); }}>{undoSaving ? '儲存中…' : undoError ? '重試' : '復原'}</button>
        <button disabled={undoSaving} aria-label="關閉復原提示" onClick={() => setDeleted(null)}>✕</button>
      </div>}
    </DataContext.Provider>
  );
};
