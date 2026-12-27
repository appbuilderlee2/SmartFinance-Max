import { useState } from 'react';
import { Home, Layers } from 'lucide-react';
import { findSubscriptionService, matchSubscriptionServiceByName } from '../data/subscriptionServices';
import { subscriptionLogos } from '../data/subscriptionLogos';
import { subscriptionIconImages } from '../data/subscriptionIcons';

export default function SubscriptionServiceIcon({ icon, name = '', className = '' }: { icon?: string | null; name?: string; className?: string }) {
  // Saved records without an icon auto-match by name (e.g. an insurance or
  // rent entry saved before icons existed) so they still get a recognisable
  // tile; an explicitly chosen emoji/service always wins.
  const service = icon?.startsWith('service:')
    ? findSubscriptionService(icon.slice(8))
    : !icon
      ? matchSubscriptionServiceByName(name)
      : undefined;
  const emoji = icon?.startsWith('emoji:') ? icon.slice(6) : icon?.startsWith('service:') ? undefined : icon || undefined;
  const badge = service?.badge;
  const [imageFailed, setImageFailed] = useState(false);
  const image = service && !imageFailed ? subscriptionIconImages[service.id] : undefined;
  return <span aria-hidden="true" className={`sf-service-icon ${className}`} style={service ? { background: service.background, color: service.color } : undefined}>
    {image ? <img src={image} alt="" onError={() => setImageFailed(true)} />
      : service?.logo ? <svg viewBox="0 0 24 24" fill="currentColor" focusable="false"><path d={subscriptionLogos[service.logo]} /></svg>
      : badge === 'home' ? <Home size={27} strokeWidth={2.4} />
      : badge ? <span className="sf-service-badge" style={{ fontSize: badge.length > 2 ? 17 : badge.length > 1 ? 21 : 27 }}>{badge}</span>
      : service?.emoji || emoji || (name ? Array.from(name)[0] : <Layers size={25} />)}
  </span>;
}
