import React, { useState } from 'react';

const unwrapImageUrl = (url) => {
  try {
    const marker = url.indexOf('g:ce/');
    const encoded = (marker >= 0 ? url.slice(marker + 5).split(/[?#]/)[0].replace(/\//g, '') : url.split('/').filter(Boolean).pop().split('?')[0]).replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '='));
    return /^https?:\/\//i.test(decoded) ? decoded : '';
  } catch { return ''; }
};

const ProductImage = ({ src, fallbackSrc, alt, className = '' }) => {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [retried, setRetried] = useState(false);
  const [failed, setFailed] = useState(false);
  const handleError = () => {
    if (!retried) {
      const fallback = fallbackSrc || unwrapImageUrl(src);
      setRetried(true);
      if (fallback && fallback !== src) { setCurrentSrc(fallback); return; }
    }
    setFailed(true);
  };
  if (failed) return <div role="img" aria-label={`${alt}; image unavailable`} className={`flex items-center justify-center bg-gray-50 text-center text-xs text-gray-500 p-3 ${className}`}>Image unavailable</div>;
  return <img src={currentSrc} alt={alt} loading="lazy" className={className} onError={handleError} />;
};

export default ProductImage;
