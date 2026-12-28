import React, { useEffect, useState } from 'react';
import { cardFaceSources } from '../utils/cardFaceIcon';

// Card image with layered fallback: a user-set imageUrl is tried first,
// then the embedded real card face matched by name, then the caller's
// generic placeholder. A stale/broken custom path (e.g. a relative
// /images/... URL that 404s under the GitHub Pages subpath) therefore
// never shows the browser's broken-image glyph. Each source is only
// tried once, and the chain resets when the card or its image changes.
export default function CardFaceImage({ card, className, fallback = null }: {
  card: { name: string; imageUrl?: string };
  className?: string;
  fallback?: React.ReactNode;
}) {
  const sources = cardFaceSources(card);
  const [index, setIndex] = useState(0);
  const sourceKey = sources.join('\n');
  useEffect(() => { setIndex(0); }, [sourceKey]);
  const src = sources[index];
  if (!src) return <>{fallback}</>;
  return (
    <img
      src={src}
      alt={card.name}
      className={className}
      onError={() => setIndex(i => (i < sources.length ? i + 1 : i))}
    />
  );
}
