import { useState } from 'react';
import { getCompanyLogo } from '../utils/companyLogo';

interface CompanyLogoProps {
  companyName: string;
  companyLink?: string;
  size?: number;
  className?: string;
}

function initials(name: string) {
  const words = name.replace(/^the\s+/i, '').match(/[\p{L}\p{N}]+/gu) ?? [];
  const first = words[0];
  if (!first) return '?';
  if (first.length === 2 && first === first.toUpperCase()) return first;
  return (Array.from(first)[0] + (Array.from(words[1] ?? '')[0] ?? '')).toUpperCase();
}

export function CompanyLogo({ companyName, companyLink, size = 40, className = '' }: Readonly<CompanyLogoProps>) {
  const name = companyName.trim();
  const src = getCompanyLogo(name, companyLink, size);
  const [failedSource, setFailedSource] = useState<string>();

  return (
    <span className={`inline-flex items-center justify-center overflow-hidden rounded-full bg-gray-200 font-semibold text-gray-700 ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.35 }}>
      {src && src !== failedSource ? (
        <img key={src} src={src} width={size} height={size} alt={`${name} logo`}
          className="size-full bg-white object-contain" referrerPolicy="strict-origin"
          onError={() => setFailedSource(src)} />
      ) : (
        <span aria-hidden="true">{initials(name)}</span>
      )}
    </span>
  );
}
