import React from 'react';

export default function SaarthiLogo({ size = 36, className = '' }) {
  return (
    <img
      src="/saarthi-pin.png"
      alt="Saarthi Guide Logo"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`object-contain shrink-0 ${className}`}
    />
  );
}
