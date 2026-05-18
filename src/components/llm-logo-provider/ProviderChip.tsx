import type { CSSProperties, MouseEvent } from 'react';

import type { LLMProvider } from '../../types/app';

import SessionProviderLogo from './SessionProviderLogo';
import { resolveProviderToken } from './providerTokens';

type ProviderChipVariant = 'pill' | 'underline' | 'dot' | 'kicker' | 'logo';

type ProviderChipProps = {
  provider: LLMProvider | string | null | undefined;
  count?: number;
  variant?: ProviderChipVariant;
  active?: boolean;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  className?: string;
  showLabel?: boolean;
};

/**
 * Single source of truth for provider color/label/logo rendering across
 * project cards, compare view, search filters and the activity heatmap legend.
 */
export default function ProviderChip({
  provider,
  count,
  variant = 'pill',
  active = true,
  onClick,
  className = '',
  showLabel = true,
}: ProviderChipProps) {
  const token = resolveProviderToken(provider);
  const dataProvider = (provider ?? 'claude') as string;
  const isInactive = !active || count === 0;

  const baseStyle: CSSProperties = {
    opacity: isInactive ? 0.55 : 1,
  };

  if (variant === 'dot') {
    return (
      <span
        data-provider={dataProvider}
        className={`editorial-provider-dot inline-block h-2 w-2 rounded-full ${className}`}
        style={baseStyle}
        title={token.label}
      />
    );
  }

  if (variant === 'logo') {
    const Wrapper = onClick ? 'button' : 'span';
    const formatted =
      typeof count === 'number' && count > 0 ? (count > 999 ? '999+' : String(count)) : '';
    return (
      <Wrapper
        type={onClick ? 'button' : undefined}
        onClick={onClick}
        data-provider={dataProvider}
        className={`inline-flex items-center gap-1.5 leading-none ${
          onClick ? 'cursor-pointer transition-opacity hover:opacity-80' : ''
        } ${className}`}
        style={baseStyle}
        title={typeof count === 'number' ? `${token.label} · ${count}` : token.label}
      >
        <SessionProviderLogo provider={dataProvider} className="h-3.5 w-3.5" />
        {typeof count === 'number' && (
          <span className="inline-block min-w-[3ch] text-center text-[10px] tabular-nums">
            {formatted}
          </span>
        )}
      </Wrapper>
    );
  }

  if (variant === 'kicker') {
    return (
      <span
        data-provider={dataProvider}
        className={`editorial-kicker editorial-provider-underline pb-0.5 ${className}`}
        style={baseStyle}
      >
        {token.label}
      </span>
    );
  }

  if (variant === 'underline') {
    const Wrapper = onClick ? 'button' : 'span';
    return (
      <Wrapper
        type={onClick ? 'button' : undefined}
        onClick={onClick}
        data-provider={dataProvider}
        className={`editorial-provider-underline inline-flex items-center gap-1.5 pb-0.5 ${
          onClick ? 'cursor-pointer hover:opacity-80' : ''
        } ${className}`}
        style={baseStyle}
      >
        <SessionProviderLogo provider={dataProvider} className="h-3.5 w-3.5" />
        {showLabel && <span className="editorial-kicker">{token.label}</span>}
        {typeof count === 'number' && (
          <span className="editorial-body text-xs tabular-nums">{count}</span>
        )}
      </Wrapper>
    );
  }

  // pill (default)
  const Wrapper = onClick ? 'button' : 'span';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      data-provider={dataProvider}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 ${
        onClick ? 'cursor-pointer hover:bg-black/5 dark:hover:bg-white/5' : ''
      } ${className}`}
      style={{
        ...baseStyle,
        borderColor: 'var(--provider-color, var(--editorial-rule))',
      }}
    >
      <SessionProviderLogo provider={dataProvider} className="h-3.5 w-3.5" />
      {showLabel && <span className="editorial-kicker">{token.label}</span>}
      {typeof count === 'number' && (
        <span className="editorial-body text-xs tabular-nums">{count}</span>
      )}
    </Wrapper>
  );
}
