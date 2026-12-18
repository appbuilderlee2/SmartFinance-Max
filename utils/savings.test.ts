import { expect,it } from 'vitest';
import { hasSavingsHistory,savingsBalance,savingsInterest,validateSavings,SavingsAccount,SAVINGS_KEY } from './savings';
import { Currency,Transaction,TransactionType } from '../types';
import {validateBackupSnapshot,parseBackupJson,parseBackupCsv,backupToCsv} from './backup';
const a:SavingsAccount={id:'a',name:'儲蓄',currency:Currency.AUD,openingBalance:5000,events:[{id:'deposit',kind:'deposit',amount:500,date:'2026-10-30',note:''},{id:'interest',kind:'interest',amount:20,date:'2026-10-30',note:'',transactionId:'tx'}]};
const tx:Transaction={id:'tx',type:TransactionType.INCOME,currency:Currency.AUD,categoryId:'interest',amount:20,date:'2026-10-30',note:''};
it('counts interest once and follows edited and deleted ledger entries',()=>{expect(savingsBalance(a,[a],[tx])).toBe(5520);expect(savingsBalance(a,[a],[{...tx,amount:30}])).toBe(5530);expect(savingsBalance(a,[a],[])).toBe(5500);expect(savingsInterest(a,[tx]).length).toBe(1);});
it('moves funds between accounts without altering their combined balance',()=>{const b={...a,id:'b',openingBalance:0,events:[]};const source={...a,events:[...a.events,{id:'transfer',kind:'transfer' as const,amount:100,date:'2026-10-30',note:'',destinationId:'b'}]};expect(savingsBalance(source,[source,b],[tx])).toBe(5420);expect(savingsBalance(b,[source,b],[tx])).toBe(100);});
it('rejects bad money and invalid dates',()=>{expect(()=>validateSavings({...a,openingBalance:-1})).toThrow();expect(()=>validateSavings({...a,events:[{...a.events[0],amount:0.001}]})).toThrow();expect(()=>validateSavings({...a,events:[{...a.events[0],date:'2026-02-30'}]})).toThrow();});
it('round trips savings and interest links in JSON and CSV backups',()=>{const backup=parseBackupJson(JSON.stringify({format:'smartfinance-backup',storage:{[SAVINGS_KEY]:JSON.stringify([a]),smartfinance_transactions:JSON.stringify([tx])}}));expect(parseBackupCsv(backupToCsv(backup)).storage).toEqual(backup.storage);});
it('protects an account with only incoming transfers',()=>{
 const b={...a,id:'b',events:[]};
 expect(hasSavingsHistory(b,[a,b])).toBe(false);
 const source:SavingsAccount={...a,events:[{id:'t',kind:'transfer',amount:100,date:'2026-10-30',note:'',destinationId:'b'}]};
 expect(hasSavingsHistory(b,[source,b])).toBe(true);
});
it('prevents restoring transfers with missing or mismatched destination accounts',()=>{
 const source:SavingsAccount={...a,events:[{id:'t',kind:'transfer',amount:100,date:'2026-10-30',note:'',destinationId:'b'}]};
 const dest={...a,id:'b',events:[]};
 const check=(rows:SavingsAccount[])=>validateBackupSnapshot({[SAVINGS_KEY]:JSON.stringify(rows)});
 expect(()=>check([source])).toThrow();
 expect(()=>check([source,{...dest,currency:Currency.HKD}])).toThrow();
 expect(()=>check([source,dest])).not.toThrow();
});
