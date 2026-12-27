import { Category, Currency, Subscription, Transaction, TransactionType } from '../types';
import { parseDate, parseLocalYMD, toLocalYMD } from './date';
import { advanceSubscriptionDate, nextChargeDate, subscriptionActive, subscriptionAmount } from './subscriptionSchedule';

type ProcessInput = {
  subscriptions: Subscription[];
  transactions: Transaction[];
  categories: Category[];
  defaultCurrency: Currency;
  today?: Date;
  makeTransactionId: () => string;
};

type ProcessResult = {
  subscriptions: Subscription[];
  transactions: Transaction[];
  changed: boolean;
};

function transactionYmd(transaction: Transaction): string | null {
  const parsed = parseDate(transaction.date);
  return parsed ? toLocalYMD(parsed) : null;
}

export function processDueSubscriptions(input: ProcessInput): ProcessResult {
  const todayYmd = toLocalYMD(input.today || new Date());
  const generated: Transaction[] = [];
  let changed = false;
  const matchedLegacy = new Set<string>();

  const expenseCategories = input.categories.filter((item) => item.type === TransactionType.EXPENSE);
  const pickCategoryId = (subscription: Subscription) => {
    if (subscription.categoryId && expenseCategories.some((item) => item.id === subscription.categoryId)) {
      return subscription.categoryId;
    }
    return expenseCategories.find((item) => item.name.includes('訂閱'))?.id
      || expenseCategories.find((item) => item.name.includes('娛樂'))?.id
      || expenseCategories[0]?.id
      || '';
  };

  const updated = input.subscriptions.map((subscription) => {
    if (!subscriptionActive(subscription)) return subscription;
    if (subscription.recordingMode === 'track') {
      // Track-only: never post to the ledger. Once the charge date has
      // passed, roll the stored date forward by whole cycles so the next
      // charge date is shown; due today stays today and rolls tomorrow.
      // One-off (non-renewing) plans stay put for manual review.
      if (subscription.autoRenewal === false) return subscription;
      const initial = parseLocalYMD(subscription.nextBillingDate);
      const charge = parseLocalYMD(nextChargeDate(subscription));
      if (!initial || !charge) return subscription;
      const anchorDay = subscription.billingAnchorDay || initial.getDate();
      let nextDate = charge;
      let lastSkipped = '';
      let iterations = 0;
      while (toLocalYMD(nextDate) < todayYmd && iterations < 500) {
        lastSkipped = toLocalYMD(nextDate);
        nextDate = advanceSubscriptionDate(nextDate, { ...subscription, billingAnchorDay: anchorDay });
        iterations += 1;
      }
      if (!lastSkipped) return subscription;
      changed = true;
      return {
        ...subscription,
        nextBillingDate: toLocalYMD(nextDate),
        billingAnchorDay: anchorDay,
        // Mark skipped track periods as processed so switching to auto
        // later never backfills them.
        lastProcessedDate: subscription.lastProcessedDate && subscription.lastProcessedDate > lastSkipped
          ? subscription.lastProcessedDate : lastSkipped,
      };
    }
    const initial = parseLocalYMD(subscription.nextBillingDate);
    if (!initial) return subscription;

    let nextDate = initial;
    const anchorDay = subscription.billingAnchorDay || initial.getDate();
    const subscriptionCurrency = subscription.currency || input.defaultCurrency;
    let iterations = 0;
    let processed = false;
    let lastProcessed = subscription.lastProcessedDate || '';

    while (toLocalYMD(nextDate) <= todayYmd && iterations < 500) {
      const dueYmd = toLocalYMD(nextDate);
      if (subscription.trialEndDate && dueYmd < subscription.trialEndDate) { const trialEnd = parseLocalYMD(subscription.trialEndDate); if (!trialEnd) break; nextDate = trialEnd; continue; }
      if (!lastProcessed || lastProcessed < dueYmd) {
        const note = `訂閱：${subscription.name}`;
        const sameOccurrence = (tx: Transaction) => tx.type === TransactionType.EXPENSE
          && (tx.subscriptionOccurrenceDate || transactionYmd(tx)) === dueYmd;
        const linked = input.transactions.some(tx => tx.subscriptionId === subscription.id && sameOccurrence(tx));
        // A legacy row without an ID can cover only one subscription.
        const legacy = !linked && input.transactions.find(tx => !tx.subscriptionId && !matchedLegacy.has(tx.id)
          && tx.note === note && tx.amount === subscriptionAmount(subscription, dueYmd)
          && (tx.currency || input.defaultCurrency) === subscriptionCurrency && sameOccurrence(tx));
        if (legacy) matchedLegacy.add(legacy.id);
        if (!linked && !legacy) {
          generated.push({
            id: input.makeTransactionId(),
            amount: subscriptionAmount(subscription, dueYmd),
            date: dueYmd,
            note,
            categoryId: pickCategoryId(subscription),
            type: TransactionType.EXPENSE,
            isRecurring: true,
            subscriptionId: subscription.id,
            subscriptionOccurrenceDate: dueYmd,
            currency: subscriptionCurrency,
            tags: [],
          });
        }
        processed = true;
        lastProcessed = dueYmd;
      }

      if (subscription.autoRenewal === false) break;
      nextDate = advanceSubscriptionDate(nextDate, { ...subscription, billingAnchorDay: anchorDay });
      iterations += 1;
    }

    if (!processed) return subscription;
    changed = true;
    return {
      ...subscription,
      nextBillingDate: subscription.autoRenewal === false ? '' : toLocalYMD(nextDate),
      lastProcessedDate: lastProcessed,
      currency: subscriptionCurrency,
      billingAnchorDay: anchorDay,
    };
  });

  return { subscriptions: updated, transactions: generated, changed };
}
