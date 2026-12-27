import {useState} from 'react';
import {ArrowDown,ArrowUp,GripHorizontal,List,Layers,ArrowDownToLine,ArrowUpFromLine,ArrowLeftRight,Percent} from 'lucide-react';
import {BankMark,bankColor} from './BankMark';
import {brand} from './Regional';
import {useData} from '../contexts/DataContext';
import {SavingsAccount,savingsBalance} from '../utils/savings';
import {formatMoney} from '../utils/money';

export const actions={deposit:ArrowDownToLine,withdraw:ArrowUpFromLine,transfer:ArrowLeftRight,interest:Percent};
export function artwork(name:string){
 const tag=brand(name,true)?.[1];
 const base=bankColor(name);
 const colours:Record<string,string>={
  Wise:'linear-gradient(125deg,#dafa85,#9fe942)',HSBC:'linear-gradient(135deg,#fff,#e3e7ee)',
  ING:'linear-gradient(120deg,#ed6900,#bd3900)',ANZ:'linear-gradient(120deg,#0068dd,#032484)',
  Mox:'linear-gradient(130deg,#10101e 45%,#423869,#17404e)',BSA:'linear-gradient(120deg,#082957 50%,#aa1233)',
  恒生:'linear-gradient(125deg,#008257,#004938)',CBA:'linear-gradient(125deg,#ffde49,#ffbc0a)'
 };
 const pattern=tag==='HSBC'?'linear-gradient(145deg,transparent 82%,#dc002b 82% 92%,#a50025 92%)':
 tag==='Wise'?'linear-gradient(120deg,transparent 64%,#205e1420 64% 78%,transparent 78%)':
 'radial-gradient(ellipse 80% 70% at 82% 126%,#fff1 60%,#fff4 61%,transparent 63%)';
 return {background:pattern+','+(colours[tag||'']||'linear-gradient(125deg,'+base+',#101d3e)'),color:['HSBC','Wise','CBA'].includes(tag||'')?'#112512':'white'};
}

export function SavingsDeck({query,hidden,select,add}:{query:string;hidden:boolean;select:(id:string)=>void;add:()=>void}){
 const {savingsAccounts:accounts,transactions,orderSavings}=useData();
 const [flat,setFlat]=useState(false);
 const [pending,setPending]=useState(false);
 const [error,setError]=useState('');
 const grouped=new Map<string,SavingsAccount[]>();
 for(const a of accounts){
  const key=a.groupId||a.id;
  if(!grouped.has(key))grouped.set(key,[]);
  grouped.get(key)!.push(a);
 }
 const groups=[...grouped].map(([id,all])=>({id,rows:all.filter(a=>[a.name,a.currency,a.memo].join(' ').toLowerCase().includes(query.trim().toLowerCase()))})).filter(g=>g.rows.length);
 async function move(from:number,to:number){
  if(pending||from===to||to<0||to>=groups.length)return;
  const ids=groups.map(g=>g.id);
  ids.splice(to,0,ids.splice(from,1)[0]);
  setError('');setPending(true);
  try{await orderSavings(ids)}catch{setError('未能儲存戶口次序，請重試。')}finally{setPending(false)}
 }
 return <>
 <div className="sf-wallet-section-title"><h2>儲蓄</h2>
 <button style={{marginLeft:'auto',width:42,justifyContent:'center'}} aria-label={flat?'顯示堆疊':'顯示列表'} onClick={()=>setFlat(!flat)}>{flat?<Layers size={19}/>:<List size={20}/>}</button>
 <button onClick={add}>＋ 新增戶口</button></div>
 {error&&<p role="alert">{error}</p>}
 <div className={'bank-deck'+(flat?' flat':'')}>
 {groups.map(({id,rows:[a,...more]},i)=><div className="bank-pass" key={id} style={artwork(a.name)}>
 {groups.length>1&&<button className="bank-grab" disabled={pending} aria-label={'拖動第 '+(i+1)+' 個戶口'} onKeyDown={e=>{
 if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();void move(i,i+(e.key==='ArrowUp'?-1:1))}
 }} onPointerDown={e=>{
 if(!e.isPrimary||e.button!==0)return;
 const el=e.currentTarget,row=el.parentElement!,start=e.clientY;
 const cards=Array.from(row.parentElement!.children) as HTMLElement[];
 const positions=cards.map(c=>c.offsetTop);
 el.setPointerCapture(e.pointerId);
 let target=i;
 el.onpointermove=ev=>{
 const dy=ev.clientY-start;
 row.style.transform='translateY('+dy+'px) scale(1.015)';
 row.style.zIndex='10';
 target=positions.reduce((best,y,k)=>Math.abs(y-positions[i]-dy)<Math.abs(positions[best]-positions[i]-dy)?k:best,i);
 cards.forEach((card,k)=>card.classList.toggle('bank-destination',k===target&&k!==i));
 };
 const finish=(save:boolean)=>{
 el.onpointermove=el.onpointerup=el.onlostpointercapture=el.onpointercancel=null;
 row.style.transform='';row.style.zIndex='';
 cards.forEach(c=>c.classList.remove('bank-destination'));
 if(save)void move(i,target);
 };
 el.onpointerup=()=>finish(true);
 el.onlostpointercapture=el.onpointercancel=()=>finish(false);
 }}><GripHorizontal size={19}/></button>}
 <button className="bank-main" onClick={()=>select(a.id)}>
 <BankMark name={a.name}/><span><b>{a.name}</b><small>{a.currency}{!hidden&&a.memo?' · '+a.memo:''}</small></span>
 <strong>{hidden?'••••':formatMoney(savingsBalance(a,accounts,transactions),a.currency)}</strong></button>
 {!!more.length&&<div className="bank-chips">{more.map(x=><button key={x.id} aria-label={[x.name,x.currency,hidden?'':x.memo].join(' ')} onClick={()=>select(x.id)}>{x.currency}</button>)}</div>}
 {flat&&groups.length>1&&<div className="bank-chips"><button aria-label={'上移第 '+(i+1)+' 個戶口'} disabled={pending||!i} onClick={()=>move(i,i-1)}><ArrowUp size={16}/></button><button aria-label={'下移第 '+(i+1)+' 個戶口'} disabled={pending||i===groups.length-1} onClick={()=>move(i,i+1)}><ArrowDown size={16}/></button></div>}
 </div>)}
 </div>
 {!accounts.length?<button className="sf-wallet-empty" onClick={add}>新增第一個儲蓄戶口</button>:!groups.length?<p>找不到相符戶口</p>:null}
 </>
}
