import { useEffect, useState } from 'react';
import { apiRequest } from './apiClient';

type Providers = { googleClientId: string | null; gemini: boolean };

export function useProviders() {
  const [providers, setProviders] = useState<Providers>({ googleClientId: null, gemini: false });
  useEffect(() => {
    let active = true;
    apiRequest<Providers>('/api/v1/auth/providers')
      .then(data => { if (active && data) setProviders(data); })
      .catch(() => { /* Optional integrations must never block password sign-in. */ });
    return () => { active = false; };
  }, []);
  return providers;
}
