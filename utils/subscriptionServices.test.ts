import { describe, expect, it } from 'vitest';
import { filterSubscriptionServices, findSubscriptionService, matchSubscriptionServiceByName, serviceGroups, subscriptionServices } from '../data/subscriptionServices';
import { subscriptionIconImages } from '../data/subscriptionIcons';

describe('subscription catalogue', () => {
  it('has unique stable identifiers and valid populated groups', () => {
    expect(new Set(subscriptionServices.map(s => s.id)).size).toBe(subscriptionServices.length);
    for (const group of serviceGroups.slice(1)) {
      expect(filterSubscriptionServices('', group).length).toBeGreaterThan(0);
    }
    expect(subscriptionServices.every(s => serviceGroups.includes(s.group))).toBe(true);
  });
  it('retains previously saved service identifiers', () => {
    for (const id of ['netflix', 'spotify', 'youtube', 'icloud', 'chatgpt', 'disney', 'prime', 'dropbox']) {
      expect(findSubscriptionService(id)?.id).toBe(id);
    }
    expect(findSubscriptionService('unknown')).toBeUndefined();
  });
  it('searches English aliases, Chinese names and categories', () => {
    expect(filterSubscriptionServices('  NBN ')).toContainEqual(findSubscriptionService('internet'));
    expect(filterSubscriptionServices('房租')).toContainEqual(findSubscriptionService('rent'));
    expect(filterSubscriptionServices('保險')).toHaveLength(8);
    expect(filterSubscriptionServices('保險').map(s=>s.id)).toContain('budget-direct');
    expect(filterSubscriptionServices('OPENAI', 'AI')).toHaveLength(1);
    expect(filterSubscriptionServices('OPENAI', '住屋')).toHaveLength(0);
    expect(filterSubscriptionServices('不存在的服務')).toHaveLength(0);
  });
  it('auto-matches saved subscriptions without an icon by name', () => {
    expect(matchSubscriptionServiceByName('Medibank Extra')?.id).toBe('medibank');
    expect(matchSubscriptionServiceByName('RAA Insurance')?.id).toBe('raa');
    expect(matchSubscriptionServiceByName('屋租')?.id).toBe('rent');
    expect(matchSubscriptionServiceByName('Netflix')?.id).toBe('netflix');
    expect(matchSubscriptionServiceByName('Disney+ 家人')?.id).toBe('disney');
    expect(matchSubscriptionServiceByName('Apple Music')?.id).toBe('apple-music');
    expect(matchSubscriptionServiceByName('Google AI')?.id).toBe('gemini');
    expect(matchSubscriptionServiceByName('自訂服務')).toBeUndefined();
    expect(matchSubscriptionServiceByName('')).toBeUndefined();
    expect(matchSubscriptionServiceByName(null)).toBeUndefined();
  });
  it('gives priority services recognisable brand-colour badges', () => {
    expect(findSubscriptionService('medibank')).toMatchObject({ badge: 'm+', background: '#003da5' });
    expect(findSubscriptionService('raa')).toMatchObject({ badge: 'RAA', background: '#ffd200' });
    expect(findSubscriptionService('rent')).toMatchObject({ badge: 'home' });
    expect(subscriptionIconImages.medibank).toMatch(/^data:image\/jpeg;base64,/);
    expect(subscriptionIconImages.raa).toMatch(/^data:image\/jpeg;base64,/);
    expect(subscriptionIconImages.rent).toBeUndefined();
  });
  it('does not invent billing terms, prices or bank authorisations', () => {
    for (const service of subscriptionServices) {
      expect(service).not.toHaveProperty('amount');
      expect(service).not.toHaveProperty('billingCycle');
      expect(service).not.toHaveProperty('recordingMode');
      expect(service).not.toHaveProperty('currency');
    }
  });
});
