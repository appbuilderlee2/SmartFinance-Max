import { Currency } from '../types';
type Kind='bank'|'stored'|'voucher'|'count';
type Brand=[string,string,string,string?];
const lists:Record<Kind,Brand[][]>={
 bank:[
 [['滙豐 HSBC','HSBC','bd1427','滙豐|匯豐|汇丰'],['恒生銀行','恒生','007347','恆生|hang seng'],['中銀香港','BOC','981631','中國銀行|中銀|bochk|bank of china'],['渣打銀行','SC','0066a3','渣打|standard chartered'],['東亞銀行','BEA','bf172d','東亞|bank of east asia'],['星展香港','DBS','a31826','星展'],['花旗香港','Citi','034c86','花旗|citibank'],['大新銀行','大新','006e82','大新|dah sing'],['上海商業銀行','SCB HK','a51d39'],['中信銀行（國際）','CNCBI','a10d30','中信'],['眾安銀行 ZA Bank','ZA','146b57','眾安'],['天星銀行','Airstar','2546be'],['WeLab Bank','WeLab','124dc7'],['Mox Bank','Mox','30266a'],['Wise 香港','Wise','287343']],
 [['Wise','Wise','287343'],['ANZ Plus','ANZ','0052ac'],['CommBank','CBA','885508','commonwealth'],['Westpac','WBC','b61734'],['NAB','NAB','ac1536','national australia bank'],['ING Australia','ING','bc4906'],['Up Bank','Up','b34120'],['Macquarie Bank','MQ','303b50','macquarie'],['BankSA','BSA','962432','bank sa'],['Bendigo Bank','BEN','8a1846','bendigo'],['Bankwest','BW','ac4800'],['St.George','STG','12673f','st george'],['HSBC Australia','HSBC','bd1427'],['Great Southern Bank','GSB','005751'],['Ubank','ubank','5a28a8']]
 ],
 stored:[
 [['八達通','八達通','006e77','octopus|八达通'],['香港 Starbucks Card','SBUX','006344','星巴克|starbucks'],['太平洋咖啡','PC','952137','pacific coffee'],['香港 Apple 帳戶','Apple','374151']],
 [['Adelaide MetroCARD','Metro','104f92','metrocard'],['Opal','Opal','004f86'],['myki','myki','47700d'],['go card','go','075983'],['Woolworths','W','137538','woolies'],['Coles','Coles','dc202b'],['Starbucks Australia','SBUX','006344'],['Amazon Australia','AMZ','273447','amazon']]
 ],
 voucher:[
 [['百佳 PARKnSHOP','百佳','004da0','parknshop'],['惠康 Wellcome','惠康','bb252a','wellcome'],['萬寧 Mannings','萬寧','bb4409','mannings'],['屈臣氏 Watsons','屈臣氏','007578','watsons'],['美心餅卡','美心','933531','maxims|美心'],['奇華餅卡','奇華','842322'],['大家樂','大家樂','b33c13','café de coral'],['太興','太興','995009'],['香港 IKEA','IKEA','005191'],['香港 Apple Gift Card','Apple','42455a'],['香港 HKTVmall','HKTV','196640','hktvmall']],
 [['Woolworths Gift Card','W','137538'],['Coles Gift Card','Coles','dc202b'],['WISH Gift Card','WISH','185c45'],['Bunnings','BUN','005c50'],['Kmart','K','125493'],['Target','TGT','bb1727'],['BIG W','BIG W','0060af'],['JB Hi-Fi','JB','624b05','jb hifi'],['Myer','MYER','212329'],['David Jones','DJ','313344'],['Amazon Australia Gift Card','AMZ','273447'],['Apple Gift Card AU','Apple','414458'],['IKEA Australia','IKEA','005191'],['Event Cinemas','EVENT','931938'],['HOYTS','HOYTS','ae1829'],['Palace Nova','PN','74356d']]
 ],
 count:[[['游泳次數卡','泳','03788b'],['咖啡次數卡','咖啡','81412a'],['健身次數卡','健身','44319a']],[['Swim Pass','Swim','03788b'],['Coffee Pass','Cafe','81412a'],['Gym Pass','Gym','44319a']]]
};
const groups=Object.values(lists).flat();
export function brand(name:string,bank=false){
 const n=name.toLowerCase();
 const items=(bank?lists.bank:groups.slice(2)).flat();
 return items.find(([label])=>n.includes(label.toLowerCase()))??items.find(([,, ,aliases])=>aliases?.split('|').some(a=>n.includes(a)))??items.find(([,tag])=>tag.length>1 && (/[一-龥]/.test(tag)?n.includes(tag):new RegExp('\\b'+tag+'\\b','i').test(name)));
}
export function Regional({kind,onPick}:{kind:Kind;onPick:(name:string,unit:Currency)=>void}){
 const title=kind==='bank'?'銀行':kind==='voucher'?'禮券':kind==='count'?'次數卡':'儲值卡';
 return <select aria-label={title+'範本'} className="sf-field" value="" onChange={e=>{
 const [i,j]=e.target.value.split(':').map(Number);
 if(lists[kind][i]?.[j])onPick(lists[kind][i][j][0],i?Currency.AUD:Currency.HKD);
 }}>
 <option value="" disabled>香港／澳洲 · 選擇{title}（選填）</option>
 {lists[kind].map((list,i)=><optgroup key={i} label={i?'澳洲 · AUD':'香港 · HKD'}>{list.map(([name],j)=><option key={name} value={i+':'+j}>{name}</option>)}</optgroup>)}
 </select>
}
