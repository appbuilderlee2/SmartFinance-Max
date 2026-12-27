import { describe, expect, it } from 'vitest';
import { Currency, TransactionType } from '../types';
import { processDueSubscriptions } from './subscriptionProcessing';

const categories = [{ id: 'entertainment', name: '娛樂', icon: 'Film', color: 'bg-purple-500', type: TransactionType.EXPENSE }];

describe('subscription processing', () => {
  it('posts every overdue monthly charge once and advances the next date', () => {
    let id = 0;
    const result = processDueSubscriptions({
      subscriptions: [{ id: 'netflix', name: 'Netflix', amount: 20, billingCycle: 'Monthly', nextBillingDate: '2026-05-15' }],
      transactions: [],
      categories,
      defaultCurrency: Currency.HKD,
      today: new Date(2026, 6, 20),
      makeTransactionId: () => `tx-${++id}`,
    });
    expect(result.transactions.map((item) => item.date)).toEqual(['2026-05-15', '2026-06-15', '2026-07-15']);
    expect(result.subscriptions[0].nextBillingDate).toBe('2026-08-15');
  });

  it('recognises an existing ISO transaction without split-T timezone logic', () => {
    const result = processDueSubscriptions({
      subscriptions: [{ id: 'netflix', name: 'Netflix', amount: 20, billingCycle: 'Monthly', nextBillingDate: '2026-07-15' }],
      transactions: [{
        id: 'existing', amount: 20, date: new Date(2026, 6, 15).toISOString(), note: '訂閱：Netflix',
        categoryId: 'entertainment', type: TransactionType.EXPENSE, subscriptionId: 'netflix',
      }],
      categories,
      defaultCurrency: Currency.HKD,
      today: new Date(2026, 6, 20),
      makeTransactionId: () => 'should-not-be-used',
    });
    expect(result.transactions).toHaveLength(0);
    expect(result.subscriptions[0].nextBillingDate).toBe('2026-08-15');
  });

  it('posts a non-renewing subscription once and closes its schedule', () => {
    const result = processDueSubscriptions({
      subscriptions: [{ id: 'once', name: 'Once', amount: 5, billingCycle: 'Monthly', nextBillingDate: '2026-07-01', autoRenewal: false }],
      transactions: [],
      categories,
      defaultCurrency: Currency.HKD,
      today: new Date(2026, 6, 20),
      makeTransactionId: () => 'tx-once',
    });
    expect(result.transactions).toHaveLength(1);
    expect(result.subscriptions[0].nextBillingDate).toBe('');
  });

  it('ignores invalid billing dates instead of rolling them over', () => {
    const result = processDueSubscriptions({
      subscriptions: [{ id: 'bad', name: 'Bad', amount: 5, billingCycle: 'Monthly', nextBillingDate: '2026-02-31' }],
      transactions: [],
      categories,
      defaultCurrency: Currency.HKD,
      today: new Date(2026, 6, 20),
      makeTransactionId: () => 'tx-bad',
    });
    expect(result.transactions).toHaveLength(0);
    expect(result.changed).toBe(false);
  });

  it('keeps each subscription currency when posting a transaction', () => {
    const result = processDueSubscriptions({
      subscriptions: [{
        id: 'aud-service', name: 'Australian service', amount: 12.5, currency: Currency.AUD,
        billingCycle: 'Monthly', nextBillingDate: '2026-07-01',
      }],
      transactions: [],
      categories,
      defaultCurrency: Currency.HKD,
      today: new Date(2026, 6, 1),
      makeTransactionId: () => 'aud-charge',
    });
    expect(result.transactions[0].currency).toBe(Currency.AUD);
    expect(result.subscriptions[0].currency).toBe(Currency.AUD);
  });

  it('preserves a month-end anchor across short months and reloads', () => {
    const first = processDueSubscriptions({
      subscriptions: [{
        id: 'month-end', name: 'Month end', amount: 10, billingCycle: 'Monthly', nextBillingDate: '2026-01-31',
      }],
      transactions: [],
      categories,
      defaultCurrency: Currency.HKD,
      today: new Date(2026, 1, 28),
      makeTransactionId: () => crypto.randomUUID(),
    });
    expect(first.transactions.map(item => item.date)).toEqual(['2026-01-31', '2026-02-28']);
    expect(first.subscriptions[0].nextBillingDate).toBe('2026-03-31');
    expect(first.subscriptions[0].billingAnchorDay).toBe(31);

    const second = processDueSubscriptions({
      subscriptions: first.subscriptions,
      transactions: first.transactions,
      categories,
      defaultCurrency: Currency.HKD,
      today: new Date(2026, 3, 30),
      makeTransactionId: () => crypto.randomUUID(),
    });
    expect(second.transactions.map(item => item.date)).toEqual(['2026-03-31', '2026-04-30']);
    expect(second.subscriptions[0].nextBillingDate).toBe('2026-05-31');
  });

  it('restores a leap-day annual anchor in the next leap year', () => {
    const result = processDueSubscriptions({
      subscriptions: [{
        id: 'leap', name: 'Leap', amount: 10, billingCycle: 'Yearly',
        nextBillingDate: '2024-02-29', billingAnchorDay: 29,
      }],
      transactions: [],
      categories,
      defaultCurrency: Currency.HKD,
      today: new Date(2028, 1, 29),
      makeTransactionId: () => crypto.randomUUID(),
    });
    expect(result.transactions.map(item => item.date)).toEqual([
      '2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29',
    ]);
  });
});

describe('track-only subscriptions roll forward without posting', () => {
  const track = (patch: Record<string, unknown> = {}) => ({
    id: 'tracked', name: 'Tracked', amount: 10, billingCycle: 'Monthly' as const,
    nextBillingDate: '2026-05-15', recordingMode: 'track' as const, status: 'active' as const, ...patch,
  });
  const run = (subscription: ReturnType<typeof track>, today: Date) => processDueSubscriptions({
    subscriptions: [subscription], transactions: [], categories,
    defaultCurrency: Currency.HKD, today, makeTransactionId: () => 'should-not-be-used',
  });

  it('rolls a monthly plan past several cycles to the next charge date, posting nothing', () => {
    const result = run(track(), new Date(2026, 6, 20));
    expect(result.transactions).toHaveLength(0);
    expect(result.changed).toBe(true);
    expect(result.subscriptions[0].nextBillingDate).toBe('2026-08-15');
    expect(result.subscriptions[0].lastProcessedDate).toBe('2026-07-15');
  });

  it('rolls one cycle when only just past due', () => {
    const result = run(track({ nextBillingDate: '2026-07-15' }), new Date(2026, 6, 16));
    expect(result.subscriptions[0].nextBillingDate).toBe('2026-08-15');
    expect(result.transactions).toHaveLength(0);
  });

  it('leaves due-today and future dates untouched', () => {
    for (const date of ['2026-07-20', '2026-08-15']) {
      const result = run(track({ nextBillingDate: date }), new Date(2026, 6, 20));
      expect(result.changed).toBe(false);
      expect(result.subscriptions[0].nextBillingDate).toBe(date);
      expect(result.transactions).toHaveLength(0);
    }
  });

  it('does not advance paused, cancelled or one-off plans', () => {
    for (const patch of [{ status: 'paused' }, { status: 'cancelled' }, { autoRenewal: false }]) {
      const result = run(track(patch), new Date(2026, 6, 20));
      expect(result.changed).toBe(false);
      expect(result.subscriptions[0].nextBillingDate).toBe('2026-05-15');
      expect(result.transactions).toHaveLength(0);
    }
  });

  it('preserves the month-end anchor: Jan 31 -> Feb 28 -> Mar 31', () => {
    const result = run(track({ nextBillingDate: '2026-01-31' }), new Date(2026, 2, 30));
    expect(result.subscriptions[0].nextBillingDate).toBe('2026-03-31');
    expect(result.subscriptions[0].billingAnchorDay).toBe(31);
    const later = run(result.subscriptions[0] as ReturnType<typeof track>, new Date(2026, 3, 1));
    expect(later.subscriptions[0].nextBillingDate).toBe('2026-04-30');
  });

  it('rolls weekly, yearly and custom cycles', () => {
    expect(run(track({ billingCycle: 'Weekly', nextBillingDate: '2026-07-01' }), new Date(2026, 6, 20))
      .subscriptions[0].nextBillingDate).toBe('2026-07-22');
    expect(run(track({ billingCycle: 'BiWeekly', nextBillingDate: '2026-07-01' }), new Date(2026, 6, 20))
      .subscriptions[0].nextBillingDate).toBe('2026-07-29');
    expect(run(track({ billingCycle: 'Yearly', nextBillingDate: '2024-02-29', billingAnchorDay: 29 }), new Date(2026, 2, 1))
      .subscriptions[0].nextBillingDate).toBe('2027-02-28');
    expect(run(track({ billingCycle: 'Custom', intervalCount: 10, intervalUnit: 'days', nextBillingDate: '2026-07-01' }), new Date(2026, 6, 20))
      .subscriptions[0].nextBillingDate).toBe('2026-07-21');
    expect(run(track({ billingCycle: 'Custom', intervalCount: 3, intervalUnit: 'months', nextBillingDate: '2026-01-31' }), new Date(2026, 6, 20))
      .subscriptions[0].nextBillingDate).toBe('2026-07-31');
  });

  it('waits for a future trial end, then rolls from the trial end date', () => {
    const plan = track({ nextBillingDate: '2026-01-31', trialEndDate: '2026-02-12' });
    const during = run(plan, new Date(2026, 1, 1));
    expect(during.changed).toBe(false);
    expect(during.subscriptions[0].nextBillingDate).toBe('2026-01-31');
    const after = run(plan, new Date(2026, 2, 1));
    expect(after.subscriptions[0].nextBillingDate).toBe('2026-03-31');
    expect(after.subscriptions[0].lastProcessedDate).toBe('2026-02-12');
    expect(after.transactions).toHaveLength(0);
  });

  it('switching to auto after rolling never backfills skipped track periods', () => {
    const rolled = run(track(), new Date(2026, 6, 20)).subscriptions[0];
    const asAuto = { ...rolled, recordingMode: 'auto' as const };
    const sameDay = processDueSubscriptions({
      subscriptions: [asAuto], transactions: [], categories,
      defaultCurrency: Currency.HKD, today: new Date(2026, 6, 20), makeTransactionId: () => 'tx',
    });
    expect(sameDay.transactions).toHaveLength(0);
    const nextDue = processDueSubscriptions({
      subscriptions: [asAuto], transactions: [], categories,
      defaultCurrency: Currency.HKD, today: new Date(2026, 7, 15), makeTransactionId: () => 'tx',
    });
    expect(nextDue.transactions.map((item) => item.date)).toEqual(['2026-08-15']);
  });

  it('caps iterations for a very old date instead of looping forever', () => {
    const result = run(track({ billingCycle: 'Weekly', nextBillingDate: '2000-01-03' }), new Date(2026, 6, 20));
    expect(result.changed).toBe(true);
    expect(result.subscriptions[0].nextBillingDate > '2000-01-03').toBe(true);
    expect(result.transactions).toHaveLength(0);
  });
});

it('keeps separate subscriptions with identical service, date and price and consumes a legacy match once',()=>{
 const plan={name:'Music',amount:10,billingCycle:'Monthly' as const,nextBillingDate:'2026-10-01'};
 let n=0;
 const input={subscriptions:['a','b'].map(id=>({...plan,id})),categories,defaultCurrency:Currency.AUD,today:new Date(2026,9,1),makeTransactionId:()=>String(++n)};
 const posted=processDueSubscriptions({...input,transactions:[]}).transactions;
 expect(posted.map(t=>t.subscriptionId)).toEqual(['a','b']);
 expect(processDueSubscriptions({...input,transactions:posted}).transactions).toHaveLength(0);
 expect(processDueSubscriptions({...input,transactions:[{...posted[0],subscriptionId:undefined}]}).transactions).toHaveLength(1);
});
