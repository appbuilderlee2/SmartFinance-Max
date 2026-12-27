import {Regional,brand} from '../components/Regional';
import {brandIcons} from '../components/BrandIcons';
import {poolArt} from '../components/BankMark';
import { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { GripHorizontal, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, MoreHorizontal, Eye, EyeOff, Ticket, Waves, Plus, Search, Pencil } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { Currency, WalletItem } from '../types';
import { hasWalletHistory, walletBalance, walletStatus, walletLabels, walletIcons } from '../utils/wallet';
import { formatMoney, parseMoneyInput, sumMoney } from '../utils/money';
import { parseLocalYMD, toLocalYMD, parseDate } from '../utils/date';
import { makeId } from '../utils/id';
import { showAppConfirm } from '../utils/appDialog';
import { observeLocalDay } from '../utils/dayBoundary';
import { useEffect } from 'react';
import BottomSheet from '../components/BottomSheet';
import SubscriptionServiceIcon from '../components/SubscriptionServiceIcon';
import { subscriptionAmount, nextChargeDate, completedOneOff } from '../utils/subscriptionSchedule';
import SavingsPanel from '../components/SavingsPanel';
import { moveWalletSection, type WalletSection } from '../utils/walletSections';

import { savingsBalance, savingsInterest } from '../utils/savings';
type Kind = WalletItem['kind'];
export default function Wallet({mode='all'}:{mode?:'savings'|'passes'|'all'}) {
  const savingsOnly=mode==='savings',passesOnly=mode==='passes';
  const { savingsAccounts, walletItems, orderPasses, transactions, subscriptions, currency, saveWalletItem, removeWalletItem, walletSectionOrder, saveWalletSectionOrder } = useData();
  const navigate = useNavigate(), [params, setParams] = useSearchParams();
  const selected = walletItems.find(item => item.id === params.get('id'));
  const [today, setToday] = useState(() => toLocalYMD(new Date()));
  useEffect(() => observeLocalDay(setToday), []);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'savings' | 'subscription' | 'cards' | Kind>(savingsOnly?'savings':'all');
  const [status, setStatus] = useState('active');
  const [sheet, setSheet] = useState<'choose' | 'order' | Kind | 'edit' | 'add' | 'use' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await action(); setSheet(null); } catch (e) { setError(e instanceof Error ? e.message : '未能儲存'); }
    finally { lock.current = false; setBusy(false); }
  }
  const openSheet = (value: typeof sheet) => { setError(''); setSheet(value); };
  const remaining = (item: WalletItem) => item.kind === 'stored' ? formatMoney(walletBalance(item, transactions), item.currency) : `${walletBalance(item, transactions)} ${item.kind === 'count' ? '次' : '張'}`;
  const statusLabel = (item: WalletItem) => ({ active: item.expiresOn ? `有效至 ${item.expiresOn}` : '無到期日', used: '已用完', expired: '已過期' }[walletStatus(item, transactions, today)]);
  const matches = (name: string) => name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const visible = walletItems.filter(item => (filter === 'all' || filter === 'cards' || filter === item.kind) && matches(item.name) && (status === 'all' || walletStatus(item, transactions, today) === status));
  const subs = subscriptions.filter(sub => sub.status !== 'cancelled' && !completedOneOff(sub) && matches(sub.name)).sort((a,b) => (nextChargeDate(a) || '9999').localeCompare(nextChargeDate(b) || '9999'));
  const history = selected ? [
    ...selected.events.map(event => ({ id: event.id, date: event.date, label: event.kind === 'add' ? (selected.kind === 'stored' ? '增值' : '增加數量') : '使用', amount: `${event.kind === 'add' ? '+' : '−'}${selected.kind === 'stored' ? formatMoney(event.amount, selected.currency) : event.amount}`, note: event.note, transaction: false })),
    ...transactions.filter(tx => tx.walletItemId === selected.id).map(tx => ({ id: tx.id, date: toLocalYMD(parseDate(tx.date)!), label: '支出', amount: `−${formatMoney(tx.amount, selected.currency)}`, note: tx.note, transaction: true })),
  ].sort((a,b) => b.date.localeCompare(a.date)) : [];
  const shownOrder=walletSectionOrder.filter(s=>!passesOnly||s!=='savings');
  const sectionLabels: Record<WalletSection, string> = { savings: '儲蓄', subscriptions: '訂閱與定期項目', cards: '卡券' };
  async function moveSection(section: WalletSection, direction: -1 | 1) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const next=moveWalletSection(shownOrder,section,direction);
      let i=0;
      await saveWalletSectionOrder(walletSectionOrder.map(s=>shownOrder.includes(s)?next[i++]:s));
    }
    catch (e) { setError(e instanceof Error ? e.message : '未能儲存順序'); }
    finally { lock.current = false; setBusy(false); }
  }
  const [hidden, hide] = useState(false);
  const [searching, search] = useState(false);
  const [summaryUnit,setSummaryUnit]=useState(currency);
  const codes = [...new Set(savingsAccounts.map(a=>a.currency))];
  const limit = parseLocalYMD(today)!;
  limit.setDate(limit.getDate()+7);
  const due = [...visible].sort((a,b)=>(a.expiresOn||"9999").localeCompare(b.expiresOn||"9999")).find(i=>i.expiresOn && i.expiresOn<=toLocalYMD(limit) && walletStatus(i,transactions,today)==='active');
  function move(from:number,to:number,list:WalletItem[]){
    if(from<0||to<0||from===to||to>=list.length)return;
    const ids=list.map(a=>a.id);
    ids.splice(to,0,ids.splice(from,1)[0]);
    void run(()=>orderPasses(ids));
  }
  const stack=selected && !visible.includes(selected)?walletItems:visible;
  const pos=selected?stack.indexOf(selected):-1;
  function pass(item:WalletItem,full:boolean){
    const preset=brand(item.name);
    const tone=/coles/i.test(item.name)?'red':/woolworth|woolies/i.test(item.name)?'green':/泳|swim/i.test(item.name)?'pool':item.kind;
    const art=tone==='pool'?{backgroundImage:'linear-gradient(#07859a 0%,#07859a 25%,transparent 54%),url('+poolArt+')',backgroundSize:'100% 100%,100% 74%',backgroundPosition:'bottom',backgroundRepeat:'no-repeat'}:preset && tone===item.kind?{backgroundColor:'#'+preset[2],backgroundImage:'radial-gradient(ellipse at 100% 100%,#ffffff28,transparent 54%),repeating-radial-gradient(circle at 110% 140%,transparent 0 12px,#ffffff13 13px 14px)'}:undefined;
    const hue=Array.from(item.name).reduce((v,c)=>(v*31+c.charCodeAt(0))%360,223);
    return <button type="button" aria-label={full?'收起卡券':undefined}
      className={'ticket '+tone+(full?' sf-wallet-balance enlarged':'')}
      style={art || (tone===item.kind?{backgroundColor:'hsl('+hue+' 60% 32%)'}:undefined)}
      onClick={()=>{setParams(full?{}:{id:item.id});setError('')}}>
      <span className="ticket-top">{tone==='pool'?<Waves/>:(tone==='green'||tone==='red')?<img src={tone==='green'?brandIcons.wool:brandIcons.coles} alt="" style={{width:36,height:36,borderRadius:10}}/>:preset?<small style={{display:'inline-block',flexShrink:0}}>{preset[1]}</small>:walletIcons[item.kind]}<span className="pass-name">{item.name}</span>
        {!full&&<b>{hidden?'••••':item.kind==='count'?walletBalance(item,transactions)+' / '+(item.openingBalance+item.events.reduce((n,e)=>n+(e.kind==='add'?e.amount:0),0)):remaining(item)}</b>}
      </span>
      {full&&<strong>{hidden?'••••':remaining(item)}</strong>}
      <span className="pass-foot">{statusLabel(item)}{item.kind==='voucher'&&!hidden&&<span>每張 {formatMoney(item.faceValue || 0,item.currency)}</span>}</span>
    </button>
  }
  const sections: Record<WalletSection, React.ReactNode> = {
    savings: !passesOnly && (filter === 'all' || filter === 'savings') ? <SavingsPanel compact hidden={hidden} query={query} /> : null,
    subscriptions: (filter === 'all' || filter === 'subscription') ? <section data-testid="wallet-section-subscriptions"><div className="sf-wallet-section-title"><h2>訂閱與定期項目</h2><button onClick={() => navigate('/subscriptions', { state: { from: passesOnly?'/passes':'/wallet' } })}>管理全部 <ChevronRight size={16} /></button></div><div className="sf-sub-group">{subs.slice(0, filter === 'subscription' ? subs.length : 3).map(sub => <button className="sf-wallet-row" key={sub.id} onClick={() => navigate(`/subscriptions/${sub.id}/edit`, { state: { from: passesOnly?'/passes':'/wallet' } })}><SubscriptionServiceIcon icon={sub.icon} name={sub.name} /><span><strong>{sub.name}</strong><small>{sub.status === 'paused' ? '已暫停' : sub.nextBillingDate ? `下次 ${nextChargeDate(sub)}` : '不再續訂'}</small></span><b>{hidden ? "••••" : formatMoney(subscriptionAmount(sub, nextChargeDate(sub)), sub.currency || currency)}</b><ChevronRight size={18} /></button>)}{!subs.length && <button className="sf-wallet-empty" onClick={() => navigate('/add-subscription')}>{query ? '找不到訂閱' : '新增訂閱或定期項目'} <Plus size={18} /></button>}</div></section> : null,
    cards: filter !== 'subscription' && filter !== 'savings' ? <section data-testid="wallet-section-cards" className="sf-wallet-cards"><div className="sf-wallet-section-title"><h2>卡券</h2><select aria-label="卡券狀態" value={status} onChange={e => setStatus(e.target.value)}><option value="active">可使用</option><option value="used">已用完</option><option value="expired">已過期</option><option value="all">全部狀態</option></select></div>
      {filter!=='all' && <nav className="ac-tabs">{([['cards','全部'],['stored','儲值卡'],['count','次數卡'],['voucher','禮券']] as const).map(([k,v])=><button key={k} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{v}</button>)}</nav>}
      <div className="deck">{visible.map((item,index)=>
        <div className="pass-slot" key={item.id} data-slot={index}>
          {pass(item,false)}
          {visible.length>1 && <button type="button" className="pass-grip" aria-label={'拖動第 '+(index+1)+' 張卡券排序'} disabled={busy}
            onKeyDown={e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();move(index,index+(e.key==='ArrowUp'?-1:1),visible)}}}
            onPointerDown={e=>{
              if(!e.isPrimary||e.button!==0)return;
              const handle=e.currentTarget, row=handle.parentElement!;
              handle.setPointerCapture(e.pointerId);
              const start=e.clientY, rows=Array.from(row.parentElement!.children) as HTMLElement[];
              let target=index, active=false;
              const activate=()=>{active=true;row.classList.add('moving')};
              const timer=window.setTimeout(activate,240);
              handle.onpointermove=ev=>{
                const delta=ev.clientY-start;
                if(!active && Math.abs(delta)<5)return;
                activate();
                row.style.transform='translateY('+delta+'px)';
                target=index;
                rows.forEach((r,k)=>{
                  r.classList.remove('drop-before','drop-after');
                  const dy=r.offsetTop-row.offsetTop;
                  if(k<index && delta<dy+32)target=Math.min(target,k);
                  if(k>index && delta>dy-32)target=Math.max(target,k);
                });
                if(target!==index)rows[target].classList.add(target<index?'drop-before':'drop-after');
              };
              const end=(commit:boolean)=>{
                clearTimeout(timer);
                handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=null;
                rows.forEach(r=>r.classList.remove('moving','drop-before','drop-after'));
                row.style.transform='';
                if(commit && active)move(index,target,visible);
              };
              handle.onpointerup=()=>end(true);
              handle.onpointercancel=handle.onlostpointercapture=()=>end(false);
            }}><GripHorizontal size={19}/></button>}
        </div>)}</div>
      {!visible.length && <div className="sf-wallet-empty sf-sub-group">{walletItems.length ? '沒有符合條件的卡券' : '儲值卡、次數卡及禮券放喺呢度'}<button className="text-primary" onClick={() => openSheet('choose')}>新增</button></div>}</section> : null,
  };
  return <main className="sf-wallet sf-hub-page"><style>{walletStyle}</style>
    <header className="sf-wallet-header">{selected ? <><button aria-label="返回錢包" onClick={() => { setParams({}); setError(''); }}><ChevronLeft /></button><h1>{selected.name}</h1><button aria-label="編輯卡券" onClick={() => openSheet('edit')}><Pencil size={18} /><span className="ml-1 text-sm">編輯</span></button></> : <><h1 className="sf-page-title" style={{marginRight:"auto"}}>{savingsOnly?"儲蓄":"錢包"}</h1><button aria-label="開關搜尋" onClick={()=>{search(!searching);setQuery('')}}><Search size={21}/></button>{passesOnly&&<button aria-label={hidden?'顯示金額':'隱藏金額'} onClick={()=>hide(!hidden)}>{hidden?<EyeOff/>:<Eye/>}</button>}{!savingsOnly&&<><button aria-label="調整錢包區塊順序" onClick={()=>openSheet('order')}><MoreHorizontal/></button><button aria-label="新增錢包項目" onClick={() => openSheet('choose')}><Plus /></button></>}</>}</header>
    {error && !sheet && <p role="alert" className="sf-entry-error">{error}</p>}
    {params.get('id') && !selected && <p role="status">卡券已移除<button className="text-primary p-3" onClick={() => setParams({})}>返回錢包</button></p>}
    {selected ? <>
      {pass(selected,true)}
      {stack.length>1&&<div className="pass-position">
        <button disabled={busy||pos<=0} onClick={()=>move(pos,pos-1,stack)}><ArrowUp size={17}/>上移</button>
        <span aria-live="polite">{pos+1} / {stack.length}</span>
        <button disabled={busy||pos===stack.length-1} onClick={()=>move(pos,pos+1,stack)}>下移<ArrowDown size={17}/></button>
      </div>}
      <div className="sf-wallet-actions"><button className="sf-primary-button" disabled={walletStatus(selected, transactions, today) !== 'active'} onClick={() => selected.kind === 'stored' ? navigate(`/add?wallet=${encodeURIComponent(selected.id)}`) : openSheet('use')}>{selected.kind === 'stored' ? '使用並記帳' : '使用'}</button><button className="sf-control rounded-2xl" onClick={() => openSheet('add')}>{selected.kind === 'stored' ? '增值' : '增加數量'}</button></div>
      {selected.notes && <p className="sf-wallet-note">{selected.notes}</p>}
      <section><h2>使用紀錄</h2><div className="sf-sub-group">{history.length ? history.map(event => <div key={event.id} className="sf-wallet-history"><div><strong>{event.label}</strong><small>{event.date}{event.note ? ` · ${event.note}` : ''}</small></div><span>{event.amount}</span>{event.transaction ? <button aria-label="查看支出" onClick={() => navigate(`/view/${event.id}`)}><ChevronRight size={20} /></button> : <button disabled={busy} className="text-primary" onClick={() => run(async () => { if (!await showAppConfirm('移除此紀錄並重新計算餘額？', { title: '刪除紀錄', confirmLabel: '刪除', destructive: true })) return; await saveWalletItem({ ...selected, events: selected.events.filter(item => item.id !== event.id) }); })}>刪除</button>}</div>) : <p className="p-5 text-gray-400">尚未有使用紀錄</p>}</div></section>
      <button disabled={busy} className="sf-wallet-delete" onClick={() => run(async () => { if (!await showAppConfirm('將移除卡券及使用紀錄，已有支出會保留。', { title: '刪除卡券？', confirmLabel: '刪除卡券', destructive: true })) return; await removeWalletItem(selected.id); setParams({}); })}>刪除卡券</button>
    </> : <>
      {searching && <label className="sf-service-search"><Search size={20}/><input autoFocus aria-label="搜尋錢包" value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜尋名稱" type="search"/></label>}
      {!passesOnly&&<div className="ac-hero sf-wave">
        <button aria-label={hidden?'顯示金額':'隱藏金額'} onClick={()=>hide(!hidden)}>{hidden?<EyeOff/>:<Eye/>}</button>
        {codes.length>1&&<select className="summary-unit" aria-label="總儲蓄幣別" value={codes.includes(summaryUnit)?summaryUnit:codes[0]} onChange={e=>setSummaryUnit(e.target.value as Currency)}>{codes.map(c=><option key={c}>{c}</option>)}</select>}
        {[codes.includes(summaryUnit)?summaryUnit:codes[0]||currency].map(code=>{
          const group=savingsAccounts.filter(a=>a.currency===code);
          const total=sumMoney(group.map(a=>savingsBalance(a,savingsAccounts,transactions)),code);
          const interest=sumMoney(group.flatMap(a=>savingsInterest(a,transactions)).filter(t=>{
            const d=parseDate(t.date);
            return d && toLocalYMD(d).startsWith(today.slice(0,7));
          }).map(t=>t.amount),code);
          return <div key={code}>{code} 總儲蓄<strong aria-label="總儲蓄餘額"><span className="sr-only">總儲蓄 </span>{hidden?'••••':formatMoney(total,code)}</strong>本月利息　{hidden?'••••':formatMoney(interest,code)}</div>
        })}
      </div>}
      {!savingsOnly&&<nav className="ac-tabs" aria-label="錢包分類">{([['all','全部'],['savings','儲蓄戶口'],['subscription','訂閱'],['cards','卡券']] as const).filter(([k])=>!passesOnly||k!=='savings').map(([key,label])=><button key={key} aria-pressed={filter===key || (key==='cards' && ['stored','count','voucher'].includes(filter))} onClick={()=>setFilter(key)}>{label}</button>)}</nav>}
      {due && <button className="ac-alert" onClick={()=>setParams({id:due.id})}><Ticket size={18}/>{due.name} · {due.expiresOn===today?'今日':due.expiresOn} 到期<ChevronRight size={16}/></button>}
      {walletSectionOrder.map(section => <div key={section} className="sf-wallet-section-slot">{sections[section]}</div>)}
    </>}
    {sheet && <BottomSheet title={sheet === 'choose' ? '新增錢包項目' : sheet === 'order' ? '調整顯示順序' : sheet === 'edit' ? '編輯卡券' : sheet === 'add' ? (selected?.kind === 'stored' ? '增值' : '增加數量') : sheet === 'use' ? '使用卡券' : `新增${walletLabels[sheet]}`} onClose={() => { if (!busy) { setSheet(null); setError(''); } }}>
      {error && <p role="alert" className="sf-entry-error">{error}</p>}
      {sheet === 'order' ? <div className="sf-wallet-order-list">{shownOrder.map((section, index) => <div className="sf-wallet-order-row" key={section}><strong>{sectionLabels[section]}</strong><div><button type="button" disabled={busy || index === 0} aria-label={`上移${sectionLabels[section]}`} onClick={() => void moveSection(section, -1)}><ArrowUp size={20} /></button><button type="button" disabled={busy || index === shownOrder.length - 1} aria-label={`下移${sectionLabels[section]}`} onClick={() => void moveSection(section, 1)}><ArrowDown size={20} /></button></div></div>)}</div>
      : sheet === 'choose' ? <div className="sf-wallet-choices"><button onClick={() => navigate('/add-subscription')}>訂閱／定期項目<ChevronRight /></button>{(['stored','count','voucher'] as const).map(kind => <button key={kind} onClick={() => openSheet(kind)}>{walletIcons[kind]} {walletLabels[kind]}<ChevronRight /></button>)}</div>
      : (sheet === 'add' || sheet === 'use') && selected ? <WalletAction key={sheet} item={selected} action={sheet} busy={busy} onSave={(amount, date, note, eventId) => run(async () => {
        if (sheet === 'use' && selected.expiresOn && date > selected.expiresOn) throw new Error('使用日期已超過到期日');
        await saveWalletItem({ ...selected, events: [...selected.events.filter(event => event.id !== eventId), { id: eventId, kind: sheet, amount, date, note }] });
      })} onError={setError} />
      : <WalletForm key={sheet} original={sheet === 'edit' ? selected : undefined} kind={sheet === 'edit' ? selected!.kind : sheet as Kind} currency={currency} busy={busy} onError={setError} onSave={item => run(async () => { await saveWalletItem(item); setParams({ id: item.id }); })} />}
    </BottomSheet>}
  </main>;
}

function WalletForm({ original, kind, currency, busy, onSave, onError }: { original?: WalletItem; kind: Kind; currency: Currency; busy: boolean; onSave: (item: WalletItem) => void; onError: (message: string) => void }) {
  const { transactions } = useData();
  const locked = !!original && hasWalletHistory(original, transactions);
  const id = useRef(original?.id || makeId('wallet'));
  const [name, setName] = useState(original?.name || '');
  const [unit, setUnit] = useState(original?.currency || currency);
  const [amount, setAmount] = useState(original ? String(original.openingBalance) : '');
  const [face, setFace] = useState(String(original?.faceValue || ''));
  const [expires, setExpires] = useState(original?.expiresOn || '');
  const [notes, setNotes] = useState(original?.notes || '');
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const balance = kind === 'stored' ? parseMoneyInput(amount, unit) : /^\d+$/.test(amount) ? Number(amount) : null;
    const faceValue = face ? parseMoneyInput(face, unit) : 0;
    if (!name.trim() || balance === null || balance < 0 || faceValue === null || faceValue < 0) { onError('請輸入名稱及有效餘額或數量'); return; }
    onSave({ id: id.current, name: name.trim(), kind, currency: unit, openingBalance: balance, faceValue: kind === 'voucher' ? faceValue : undefined, expiresOn: expires || undefined, notes, events: original?.events || [] });
  };
  return <form onSubmit={submit}><fieldset disabled={busy} className="sf-wallet-form">
    <Regional kind={kind} onPick={(n,c)=>{setName(n);if(!original)setUnit(c)}}/>
    <label>名稱<input autoComplete="off" className="sf-field" value={name} onChange={e => setName(e.target.value)} placeholder={kind === 'stored' ? '例如超市禮品卡' : kind === 'count' ? '例如游泳十次卡' : '例如餐飲禮券'} /></label>
    <label>幣別<select aria-label="幣別" className="sf-field" disabled={locked} value={unit} onChange={e => setUnit(e.target.value as Currency)}>{Object.values(Currency).map(code => <option key={code}>{code}</option>)}</select></label>
    {locked ? <small>已有紀錄，幣別及起始{kind === 'stored' ? '餘額' : '數量'}已鎖定。仍可修改名稱、到期日及備註。</small>
      : <label>{kind === 'stored' ? '現有餘額' : '現有數量'}<input className="sf-field" inputMode={kind === 'stored' ? 'decimal' : 'numeric'} value={amount} onChange={e => setAmount(e.target.value)} /></label>}
    {kind === 'voucher' && <label>每張面額（可留空）<input className="sf-field" inputMode="decimal" value={face} onChange={e => setFace(e.target.value)} /></label>}
    <label>到期日（可留空）<input className="sf-field" type="date" value={expires} onChange={e => setExpires(e.target.value)} /></label>
    <label>備註<input className="sf-field" value={notes} onChange={e => setNotes(e.target.value)} /></label>
    {!original && kind === 'stored' && <p className="text-sm text-gray-400">餘額及增值不計支出，使用時記帳。</p>}
    <button className="sf-primary-button" type="submit">{busy ? '儲存中…' : '儲存卡券'}</button>
  </fieldset></form>;
}
function WalletAction({ item, action, busy, onSave, onError }: { item: WalletItem; action: 'add' | 'use'; busy: boolean; onSave: (amount: number, date: string, note: string, eventId: string) => void; onError: (message: string) => void }) {
  const eventId = useRef(makeId('wallet-event'));
  const [amount, setAmount] = useState(action === 'use' ? '1' : '');
  const [date, setDate] = useState(toLocalYMD(new Date()));
  const [note, setNote] = useState('');
  return <form onSubmit={e => { e.preventDefault(); const value = item.kind === 'stored' ? parseMoneyInput(amount, item.currency) : /^\d+$/.test(amount) ? Number(amount) : null; if (value === null || value <= 0 || !parseLocalYMD(date) || date > toLocalYMD(new Date())) { onError('請輸入有效金額／整數數量及今日或之前的日期'); return; } onSave(value, date, note, eventId.current); }}><fieldset disabled={busy} className="sf-wallet-form">
    <label>{item.kind === 'stored' ? '增值金額' : '數量'}<input className="sf-field" inputMode={item.kind === 'stored' ? 'decimal' : 'numeric'} value={amount} onChange={e => setAmount(e.target.value)} /></label>
    <label>日期<input className="sf-field" type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
    <label>備註<input className="sf-field" value={note} onChange={e => setNote(e.target.value)} /></label>
    {item.kind === 'stored' && <p className="text-sm text-gray-400">增值只更新餘額。</p>}
    <button className="sf-primary-button">{busy ? '儲存中…' : '確認'}</button>
  </fieldset></form>;
}
const walletStyle = `
.sf-wallet:has(.ac-hero) .sf-wallet-header{gap:0;margin-bottom:8px}
.sf-wallet:has(.ac-hero) .sf-wallet-header h1{margin-right:auto;font-weight:800}
.sf-wallet:has(.ac-hero) .sf-wallet-header button{color:inherit}
.ac-hero{border-radius:20px;padding:18px;color:white;background:repeating-radial-gradient(ellipse at 130% 135%,transparent 0 6px,#67ceff33 7px,transparent 8px),linear-gradient(115deg,#021744,#0057dc);font-size:14px;position:relative;isolation:isolate;overflow:hidden}
.ac-hero:before{content:"";position:absolute;inset:0;background:linear-gradient(100deg,#021744 25%,transparent);z-index:-1}
.ac-hero button{float:right;width:44px;height:44px;display:grid;place-items:center}
.summary-unit{float:right;margin:4px 8px 0 0;padding:6px 10px;background:#ffffff25;color:white;border-radius:12px;font-size:14px}.summary-unit option{color:#111;background:white}.ac-hero strong{clear:both;display:block;font-size:clamp(24px,7.8vw,34px);letter-spacing:-1px;overflow-wrap:anywhere;margin:2px 0}
.ac-hero div+div{border-top:1px solid #ffffff40;margin-top:12px;padding-top:12px}
.ac-tabs,.ac-alert{display:flex;align-items:center;background:rgb(var(--sf-text-primary)/.07);border-radius:13px;margin:12px 0;padding:3px}
.ac-tabs button{flex:1;min-height:39px;border-radius:10px;font-weight:600;font-size:14px}
.ac-tabs button[aria-pressed=true]{background:rgb(var(--sf-primary));color:white}
.ac-alert{background:#ffa50029;width:100%;text-align:left;gap:9px;padding:12px;font-size:14px;overflow-wrap:anywhere}
.ac-alert svg{flex:none}.ac-alert svg:first-child{color:#f58a00}.ac-alert svg:last-child{margin-left:auto}
.sf-wallet:has(.ac-hero) .sf-wallet-row{min-height:56px;padding:9px 12px;gap:9px}
.sf-wallet:has(.ac-hero) .sf-wallet-section-title{margin:8px 0 3px}
.sf-wallet:has(.ac-hero) .sf-wallet-row strong{font-weight:600;font-size:15px}
 .deck{position:relative;isolation:isolate;padding:5px 0 20px}
.pass-slot{position:relative;border-radius:19px;transition:box-shadow .18s}
.ticket{display:flex;flex-direction:column;justify-content:space-between;width:100%;min-height:clamp(175px,50vw,242px);border-radius:19px;color:white;text-align:left;padding:14px 16px;background-image:radial-gradient(ellipse at 98% 110%,#ffffff36,transparent 56%),repeating-radial-gradient(circle at 110% 140%,transparent 0 14px,#ffffff12 15px 16px);box-shadow:0 -2px 9px #00133430,inset 0 1px 1px #ffffff80;overflow:hidden}
.ticket.green{background-color:#126328}.ticket.red{background-color:#cf1425}.ticket.pool{background-color:#07859a}
.ticket-top,.pass-foot,.pass-position,.pass-position button{display:flex;align-items:center;gap:9px}
.ticket-top{width:100%;min-height:38px;font-weight:700;font-size:17px}
.ticket-top>*{flex-shrink:0}.ticket-top .pass-name{min-width:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ticket-top b{font-size:16px;max-width:46%;overflow-wrap:anywhere;text-align:right;font-variant-numeric:tabular-nums}
.ticket-top small,.pass-foot{padding:5px 8px;background:#00133555;border-radius:9px;font-size:12px}
.pass-foot{flex-wrap:wrap;margin-top:16px}
.pass-slot:not(:last-child) .ticket{min-height:0;padding-bottom:36px;margin-bottom:-24px}
.pass-slot:not(:last-child) .pass-foot{display:none}
.pass-slot:has(.pass-grip) .ticket{padding-left:42px}
.pass-grip{position:absolute;left:0;top:7px;width:42px;height:52px;display:grid;place-items:center;touch-action:none;user-select:none;-webkit-touch-callout:none;color:white;cursor:grab}
.pass-slot.moving{z-index:5;box-shadow:0 12px 26px #00133066}
.pass-slot.drop-before{box-shadow:0 -5px rgb(var(--sf-primary))}
.pass-slot.drop-after{box-shadow:0 5px rgb(var(--sf-primary));z-index:2}
.ticket.enlarged{margin:8px 0 14px;padding:20px;min-height:clamp(195px,56vw,275px);animation:pass-open .24s ease-out}
.enlarged .pass-name{white-space:normal;overflow-wrap:anywhere}
.ticket.enlarged strong{font-size:clamp(26px,8vw,40px);max-width:100%;text-shadow:0 2px 9px #00133166}
.pass-position{justify-content:space-between;margin-bottom:12px;font-size:14px}
.pass-position button{padding:10px 14px;border-radius:14px;background:rgb(var(--sf-text-primary)/.07);min-height:44px}
.pass-position button:disabled{opacity:.35}
@keyframes pass-open{from{opacity:.6;transform:translateY(12px) scale(.94)}}
@media(prefers-reduced-motion:reduce){.ticket.enlarged{animation:none}}
.ac-bank-list .sf-wallet-row{transition:background .18s}
.ac-bank-list .sf-wallet-row:active{background:rgb(var(--sf-primary)/.12)}
.ac-bank-list .sf-wallet-row b{font-variant-numeric:tabular-nums}
.ac-account{border-radius:20px;box-shadow:0 8px 20px #0013381c}
.ac-account p{font-size:14px;line-height:1.85;color:#e3f1ff}
`;
