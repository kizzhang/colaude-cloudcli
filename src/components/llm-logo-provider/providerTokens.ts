import type { LLMProvider } from '../../types/app';

export type ProviderToken = {
  label: string;
  shortLabel: string;
  cssVar: string;
};

export const PROVIDER_TOKENS: Record<LLMProvider, ProviderToken> = {
  claude: { label: 'Claude', shortLabel: 'CLA', cssVar: 'var(--provider-claude)' },
  codex: { label: 'ChatGPT', shortLabel: 'GPT', cssVar: 'var(--provider-codex)' },
  cursor: { label: 'Cursor', shortLabel: 'CUR', cssVar: 'var(--provider-cursor)' },
  gemini: { label: 'Gemini', shortLabel: 'GEM', cssVar: 'var(--provider-gemini)' },
};

export const PROVIDER_ORDER: LLMProvider[] = ['claude', 'codex', 'cursor', 'gemini'];

export function resolveProviderToken(provider: LLMProvider | string | null | undefined): ProviderToken {
  if (provider && provider in PROVIDER_TOKENS) {
    return PROVIDER_TOKENS[provider as LLMProvider];
  }
  return PROVIDER_TOKENS.claude;
}
