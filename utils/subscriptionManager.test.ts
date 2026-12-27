import { expect, test } from 'vitest';
import { Currency, Subscription, TransactionType } from '../types';
import { processDueSubscriptions } from './subscriptionProcessing';
import { canLinkCharge, linkedSchedule, subscriptionForecast, subscriptionMonthly, nextChargeDate, subscriptionAmount, completedOneOff } from './subscriptionSchedule';
import { subscriptionCalendar } from './subscriptionCalendar';
import { createBackupFromSnapshot, parseBackupJson } from './backup';
const base: Subscription = { id:'s', name:'Service', amount:10, currency:Currency.AUD, billingCycle:'Monthly', nextBillingDate:'2026-01-31', recordingMode:'auto', status:'active' };
const process = (s: Subscription, today = new Date(2026,3,30)) => processDueSubscriptions({subscriptions:[s], transactions:[], categories:[{id:'1', name:'訂閱',type:TransactionType.EXPENSE, icon:'x',color:'red'}],defaultCurrency:Currency.AUD, today,makeTransactionId:()=>Math.random().toString()});
test('paused, cancelled and tracking plans never post entries',()=>{
 for (const s of [{...base,status:'paused' as const},{...base,status:'cancelled' as const},{...base,recordingMode:'track' as const}]) expect(process(s).transactions).toHaveLength(0);
 // Paused/cancelled dates stay put; track-only rolls to the next charge date.
 expect(process({...base,status:'paused' as const}).subscriptions[0].nextBillingDate).toBe('2026-01-31');
 expect(process({...base,recordingMode:'track' as const}).subscriptions[0].nextBillingDate).toBe('2026-04-30');
});
test('quarterly billing preserves month-end anchor and forecast agrees with posting',()=>{
 const s: Subscription={...base,billingCycle:'Custom',intervalCount:3,intervalUnit:'months'};
 const result=process(s,new Date(2026,9,31));
 expect(result.transactions.map(t=>t.date)).toEqual(['2026-01-31','2026-04-30','2026-07-31','2026-10-31']);
 expect(subscriptionForecast(s,'2026-01-01','2026-10-31').map(t=>t.date)).toEqual(result.transactions.map(t=>t.date));
 expect(subscriptionMonthly(s,'2026-01-01')).toBeCloseTo(10/3);
});
test('trial waits until first payment and scheduled price affects future periods only',()=>{
 const s: Subscription={...base,nextBillingDate:'2026-02-28',trialEndDate:'2026-02-28',priceChange:{amount:15,effectiveDate:'2026-03-01'}};
 expect(process(s,new Date(2026,1,27)).transactions).toHaveLength(0);
 expect(process(s,new Date(2026,2,28)).transactions.map(t=>t.amount)).toEqual([10,15]);
});
test('linked occurrence identity prevents duplicate posting even after transaction date edits',()=>{
 const tx={id:'manual',type:TransactionType.EXPENSE,amount:10,currency:Currency.AUD,date:'2026-02-01',note:'manual',categoryId:'1',subscriptionId:'s',subscriptionOccurrenceDate:'2026-01-31'};
 const result=processDueSubscriptions({subscriptions:[base],transactions:[tx],categories:[],defaultCurrency:Currency.AUD,today:new Date(2026,0,31),makeTransactionId:()=> 'duplicate'});
 expect(result.transactions).toHaveLength(0);
});
test('30-day forecast excludes paused subscriptions and supports weekly multiple charges',()=>{
 expect(subscriptionForecast({...base,status:'paused'},'2026-01-01','2026-02-01')).toEqual([]);
 expect(subscriptionForecast({...base,nextBillingDate:'2026-01-01',billingCycle:'Weekly'},'2026-01-01','2026-01-30')).toHaveLength(5);
});
test('calendar exports and backups preserve subscription features',()=>{
 const s: Subscription={...base,trialEndDate:'2026-01-31',cardId:'card',managementUrl:'https://example.com',priceChange:{amount:20,effectiveDate:'2026-03-01'}};
 const backup=createBackupFromSnapshot({smartfinance_subscriptions:JSON.stringify([s])},'test');
 expect(JSON.parse(parseBackupJson(JSON.stringify(backup)).storage.smartfinance_subscriptions)[0]).toEqual(s);
 expect(subscriptionCalendar(s,new Date(2026,0,1))).toContain('BEGIN:VALARM');
 expect(subscriptionCalendar({...s,status:'cancelled'},new Date(2026,0,1))).not.toContain('BEGIN:VEVENT');
});

test('trial extension and scheduled price agree with posted entries and retain original anchor', () => {
 const plan = { ...base, trialEndDate:'2026-02-12', priceChange:{ amount:16, effectiveDate:'2026-02-01' } };
 expect(nextChargeDate(plan)).toBe('2026-02-12');
 expect(subscriptionAmount(plan, nextChargeDate(plan))).toBe(16);
 const forecast = subscriptionForecast(plan, '2026-01-01', '2026-04-30');
 expect(forecast.map(row => row.date)).toEqual(['2026-02-12','2026-03-31','2026-04-30']);
 expect(process(plan).transactions.map(({date, amount}) => ({ date, amount }))).toEqual(forecast);
});
test('only hide a one-off after its final charge', () => {
 const plan = { ...base, autoRenewal:false };
 expect(completedOneOff(plan)).toBe(false);
 expect(completedOneOff(process(plan).subscriptions[0])).toBe(true);
});
test('linking uses saved currency and the effective post-trial price and billing date',()=>{
 const plan={...base,trialEndDate:'2026-03-12',priceChange:{amount:16,effectiveDate:'2026-02-01'}};
 const tx=process(plan).transactions[0];
 const expense={...tx,subscriptionId:undefined};
 expect(canLinkCharge(plan,expense,Currency.HKD)).toBe(true);
 expect(canLinkCharge(plan,{...expense,currency:Currency.HKD},Currency.HKD)).toBe(false);
 expect(canLinkCharge(plan,{...expense,amount:10},Currency.HKD)).toBe(false);
 expect(canLinkCharge({...plan,status:'cancelled'},expense,Currency.HKD)).toBe(false);
 expect(linkedSchedule(plan)).toEqual({lastProcessedDate:'2026-03-12',nextBillingDate:'2026-04-30',billingAnchorDay:31});
 expect(linkedSchedule({...plan,autoRenewal:false}).nextBillingDate).toBe('');
});
