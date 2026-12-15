import { useState } from 'react';
import { initials } from '../utils/labels.js';

/** A person's photo (resident, staff or relative), or their initials when there is none (or it fails to load). */
export function Avatar({ name, src, size = '' }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const cls = `avatar ${size ? `avatar-${size}` : ''}`.trim();
  if (src && failedSrc !== src) return <img src={src} alt="" className={cls} loading="lazy" onError={() => setFailedSrc(src)} />;
  return <span className={cls} aria-hidden="true">{initials(name)}</span>;
}
