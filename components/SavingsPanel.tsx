import {Regional} from './Regional';
import {BankMark,bankColor} from './BankMark';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../contexts/DataContext';
import { Currency } from '../types';
import { hasSavingsHistory, savingsBalance, savingsInterest, SavingsEvent } from '../utils/savings';
import { formatMoney, parseMoneyInput, sumMoney } from '../utils/money';
import { toLocalYMD, parseDate } from '../utils/date';
import { makeId } from '../utils/id';
import BottomSheet from './BottomSheet';

const labels={deposit:'存入',withdraw:'提取',interest:'利息',transfer:'轉帳'};
export default function SavingsPanel({query='',compact=false,hidden=false}:{query?:string;compact?:boolean;hidden?:boolean}={}){
 const {savingsAccounts:accounts,transactions,currency,removeSavingsAccount,saveSavingsAccount,addSavingsEvent,updateSavingsEvent,deleteSavingsEvent}=useData();
 const navigate=useNavigate();
 const [selected,setSelected]=useState('');
 const [sheet,setSheet]=useState<'new'|'edit'|'event-edit'|SavingsEvent['kind']|null>(null);
 const [editing,setEditing]=useState<{ownerId:string;event:SavingsEvent}|null>(null);
 const [confirmDelete,setConfirmDelete]=useState(false);
 const [name,setName]=useState(''),[unit,setUnit]=useState(currency),[amount,setAmount]=useState(''),[date,setDate]=useState(toLocalYMD(new Date())),[note,setNote]=useState(''),[destination,setDestination]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);const lock=useRef(false),operation=useRef('');
 const account=accounts.find(a=>a.id===selected);
 const [memo,setMemo]=useState('');
 const [group,setGroup]=useState('');
 const siblings=account?accounts.filter(a=>(a.groupId||a.id)===(account.groupId||account.id)):[];
 const unused=Object.values(Currency).filter(c=>!siblings.some(a=>a.currency===c));
 const today=toLocalYMD(new Date());
 const details=sheet==='new'||sheet==='edit';
 const locked=sheet==='edit' && !!account && hasSavingsHistory(account,accounts);
 const open=(action:typeof sheet)=>{
  const target=action==='edit'?account:undefined;
  operation.current=target?.id ?? makeId('savings');
  setEditing(null);
  setConfirmDelete(false);setSheet(action);
  setAmount(target?String(target.openingBalance):'');
  setUnit(target?.currency ?? currency);
  setName(target?.name ?? '');setMemo(target?.memo||'');setGroup('');
  setDate(today);setNote('');setDestination('');setError('');setBusy(false);
 };
 const openEvent=(ownerId:string,event:SavingsEvent)=>{
  const tx=event.kind==='interest'?transactions.find(t=>t.id===event.transactionId):undefined;
  operation.current=event.id;
  setEditing({ownerId,event});
  setSheet('event-edit');
  setAmount(String(tx?.amount ?? event.amount));
  setDate(tx?toLocalYMD(parseDate(tx.date)!):event.date);
  setNote(tx?.note ?? event.note);
  setDestination(event.destinationId ?? '');setError('');setBusy(false);setConfirmDelete(false);
 };
 const removeAccount=async()=>{
  if(!account||sheet!=='edit'||account.id!==operation.current||lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{await removeSavingsAccount(account.id);setSheet(null);setSelected('');}
  catch(e){setError(e instanceof Error?e.message:'未能刪除戶口');}
  finally{lock.current=false;setBusy(false);}
 };
 const removeEvent=async()=>{
  if(!editing || lock.current)return;
  // Two-step inline confirm: the native <dialog> sheet sits in the top
  // layer, so an app-level confirm dialog would be unreachable beneath it.
  if(!confirmDelete){setConfirmDelete(true);return;}
  lock.current=true;setBusy(true);setError('');
  try{await deleteSavingsEvent(editing.ownerId,editing.event.id);setSheet(null);setEditing(null);}
  catch(e){setError(e instanceof Error?e.message:'未能刪除');}
  finally{lock.current=false;setBusy(false);}
 };
 const interest=account?savingsInterest(account,transactions):[];
 async function submit(e:React.FormEvent){
  e.preventDefault();if(lock.current||(sheet==='edit'&&confirmDelete))return;lock.current=true;setBusy(true);setError('');
  try{
   if(details && !name.trim())throw new Error('請輸入戶口名稱');
   const value=parseMoneyInput(amount,details?unit:(editing?accounts.find(a=>a.id===editing.ownerId)?.currency:account?.currency) ?? currency);
   if(value===null || value<0 || (!details && value===0))throw new Error('請輸入有效金額');
   if(sheet==='new' && group && !unused.includes(unit)) throw new Error('此戶口已有該幣別');
   if(sheet==='edit' && siblings.some(a=>a.id!==account?.id && a.currency===unit)) throw new Error('此戶口已有該幣別');
   if(sheet==='new'){await saveSavingsAccount({memo:memo.trim(),...(group?{groupId:group}:{}),id:operation.current,name:name.trim(),currency:unit,openingBalance:value,events:[]});setSelected(operation.current);}
   else if(sheet==='edit'){
    if(!account || account.id!==operation.current)throw new Error('找不到原有戶口，請重新開啟');
    await saveSavingsAccount({...account,memo:memo.trim(),name:name.trim(),currency:unit,openingBalance:value});
   }
   else if(sheet==='event-edit'){
    if(!editing || editing.event.id!==operation.current)throw new Error('找不到原有紀錄，請重新開啟');
    await updateSavingsEvent(editing.ownerId,editing.event.id,{amount:value,date,note,destinationId:editing.event.kind==='transfer'?destination:undefined});
   }
   else if(account && sheet) await addSavingsEvent(account.id,{id:operation.current,kind:sheet,amount:value,date,note,destinationId:sheet==='transfer'?destination:undefined,transactionId:sheet==='interest'?`${operation.current}-interest`:undefined});
   setSheet(null);
  }catch(e){setError(e instanceof Error?e.message:'未能儲存');}finally{lock.current=false;setBusy(false);}
 }
 return <section aria-label="儲蓄戶口" data-testid="wallet-section-savings">
  <div className="sf-wallet-section-title"><h2>儲蓄</h2><button onClick={()=>open('new')}>＋ 新增戶口</button></div>
  {!account ? <>
   {!compact && [...new Set(accounts.map(a=>a.currency))].map(code=><div className="sf-sub-group p-4 mb-3" key={code}><small>{code} 儲蓄總額</small><h3 className="text-2xl font-bold">{formatMoney(sumMoney(accounts.filter(a=>a.currency===code).map(a=>savingsBalance(a,accounts,transactions)),code),code)}</h3></div>)}
   <div className="sf-sub-group ac-bank-list">{accounts.filter(a=>(a.name+' '+a.currency+' '+(a.memo||'')).toLowerCase().includes(query.trim().toLowerCase())).map(a=><button key={a.id} className="sf-wallet-row" onClick={()=>setSelected(a.id)}>
    <BankMark name={a.name}/><span><strong>{a.name}</strong><small>{a.currency}{!hidden && a.memo && ' · '+a.memo}</small></span><b>{hidden ? "••••" : formatMoney(savingsBalance(a,accounts,transactions),a.currency)}</b></button>)}{!accounts.length && <button className="sf-wallet-empty" onClick={()=>open('new')}>新增第一個儲蓄戶口</button>}</div>
  </>:<>
   <div className="flex items-center justify-between"><button className="text-primary py-3" onClick={()=>setSelected('')}>返回儲蓄戶口</button>
    <button className="text-primary py-3" onClick={()=>open('edit')}>編輯戶口</button>
   </div>
   <div className="flex gap-2 flex-wrap mb-3">
    {siblings.map(a=><button key={a.id} type="button" aria-pressed={a.id===selected} className="px-3 py-2 rounded-xl font-semibold" style={{background:a.id===selected?'rgb(var(--sf-primary))':'rgb(var(--sf-text-primary)/.08)',color:a.id===selected?'white':'inherit'}} onClick={()=>setSelected(a.id)}>{a.currency}</button>)}
    {!!unused.length && <button className="text-primary px-2 py-2" onClick={()=>{open('new');setGroup(account.groupId||account.id);setName(account.name);setMemo(account.memo||'');setUnit(unused[0]);setAmount('0')}}>＋ 新增幣別</button>}
   </div>
   <div className="sf-sub-group p-5 ac-account" style={{background:'linear-gradient(125deg,#081532,'+bankColor(account.name)+')',color:'white'}}><BankMark name={account.name}/><h3 className="break-words mt-3">{account.name} · {account.currency}</h3>{account.memo&&<p style={{overflowWrap:"anywhere"}}>{account.memo}</p>}<strong className="text-3xl block my-3 break-words">{formatMoney(savingsBalance(account,accounts,transactions),account.currency)}</strong><p>本月利息 {formatMoney(sumMoney(interest.filter(t=>toLocalYMD(parseDate(t.date)!).startsWith(today.slice(0,7))).map(t=>t.amount),account.currency),account.currency)}</p><p>今年利息 {formatMoney(sumMoney(interest.filter(t=>toLocalYMD(parseDate(t.date)!).startsWith(today.slice(0,4))).map(t=>t.amount),account.currency),account.currency)}</p></div>
   <div className="grid grid-cols-2 gap-3 my-4">{(Object.keys(labels) as SavingsEvent['kind'][]).map(kind=><button key={kind} className="sf-control rounded-xl p-3" onClick={()=>open(kind)}>{labels[kind]}</button>)}</div>
   <h3>紀錄</h3><div className="sf-sub-group">
   {[...account.events.map(e=>({...e,incoming:false,ownerId:account.id})),...accounts.flatMap(a=>a.events.filter(e=>e.kind==='transfer'&&e.destinationId===account.id).map(e=>({...e,incoming:true,ownerId:a.id})))].sort((a,b)=>b.date.localeCompare(a.date)).map(e=>{const tx=e.kind==='interest'?transactions.find(t=>t.id===e.transactionId):undefined;return <div className="sf-wallet-history" key={e.id}><div><strong>{labels[e.kind]}{e.incoming?'轉入':''}{e.kind==='interest'&&!tx?'（帳目已刪除）':''}</strong><small>{tx?toLocalYMD(parseDate(tx.date)!):e.date} · {tx?.note||e.note}</small></div><span>{formatMoney(e.kind==='interest'?(tx?.amount||0):e.amount,account.currency)}</span><button className="text-primary" onClick={()=>openEvent(e.ownerId,e)}>編輯</button>{tx&&<button className="text-primary" onClick={()=>navigate(`/view/${tx.id}`)}>查看</button>}</div>;})}
   <div className="sf-wallet-history"><span>起始結餘</span><b>{formatMoney(account.openingBalance,account.currency)}</b></div></div>
  </>}
  {sheet&&<BottomSheet key={sheet+(editing?.event.id??'')} title={sheet==='new'&&group?'新增幣別':sheet==='new'?'新增儲蓄戶口':sheet==='edit'?'編輯儲蓄戶口':sheet==='event-edit'&&editing?`編輯${labels[editing.event.kind]}紀錄`:labels[sheet as SavingsEvent['kind']]} onClose={()=>{if(!busy)setSheet(null);}}><form key={sheet+(editing?.event.id??'')} onSubmit={submit}><fieldset disabled={busy} className="sf-wallet-form">
   {error&&<p role="alert">{error}</p>}
   {sheet==='edit' && account && confirmDelete ? <div className="space-y-3">
    <h3 className="font-bold break-words">刪除 {account.name} · {account.currency}？</h3>
    <p>結餘 {formatMoney(savingsBalance(account,accounts,transactions),account.currency)} 及此幣別的戶口紀錄會永久移除。其他幣別不受影響。</p>
    <p>其他戶口的相關轉帳會轉為存入或提取，已入帳的利息收入會保留。此操作無法復原。</p>
    <button type="button" className="sf-primary-button" style={{background:'#b91c1c',color:'white'}} onClick={removeAccount}>確認刪除戶口</button>
    <button type="button" className="w-full py-3" onClick={()=>setConfirmDelete(false)}>取消</button>
   </div>:<>
   {details&&<>{!group && <Regional kind="bank" onPick={(n,c)=>{setName(n);if(sheet==='new')setUnit(c)}}/>}<label>戶口名稱<input className="sf-field" value={name} maxLength={80} onChange={e=>setName(e.target.value)}/></label><label>戶口備註<input className="sf-field" value={memo} maxLength={120} onChange={e=>setMemo(e.target.value)} placeholder="例如：旅行基金、出糧戶口"/></label><label>戶口幣別<select className="sf-field" disabled={locked} value={unit} onChange={e=>setUnit(e.target.value as Currency)}>{(group?unused:Object.values(Currency)).map(c=><option key={c}>{c}</option>)}</select></label></>}
   <label>{details?'起始結餘':'金額'}<input className="sf-field" inputMode="decimal" autoComplete="off" disabled={details&&locked} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
   {!details&&<><label>日期<input type="date" className="sf-field" value={date} max={today} onChange={e=>setDate(e.target.value)}/></label><label>備註<input className="sf-field" autoComplete="off" value={note} onChange={e=>setNote(e.target.value)}/></label></>}
   {(sheet==='transfer'||(sheet==='event-edit'&&editing?.event.kind==='transfer'))&&<label>轉入戶口<select className="sf-field" value={destination} onChange={e=>setDestination(e.target.value)}><option value="">選擇戶口</option>{accounts.filter(a=>a.id!==(editing?.ownerId??account?.id)&&a.currency===(editing?accounts.find(x=>x.id===editing.ownerId)?.currency:account?.currency)).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
   <small>{locked?'戶口已有交易，幣別及起始結餘已鎖定。調整餘額請用存入或提取。':(sheet==='interest'||(sheet==='event-edit'&&editing?.event.kind==='interest'))?'實收利息同時記入收入帳目，編輯會同步更新。':'起始結餘、存入、提取及互轉不計收支。'}</small>
   {sheet==='event-edit'&&<button type="button" className="text-red-500 py-2" onClick={removeEvent}>{confirmDelete?'確認刪除？餘額會即時更新':'刪除紀錄'}</button>}<button className="sf-primary-button">{busy?'儲存中…':'儲存'}</button>
   {sheet==='edit'&&<button type="button" className="text-red-500 py-3 w-full" onClick={()=>setConfirmDelete(true)}>刪除戶口</button>}
   </>}
  </fieldset></form></BottomSheet>}
 </section>;
}
