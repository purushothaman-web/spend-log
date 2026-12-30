import { useEffect, useRef, useState } from 'react';
import { useProviders } from '../../lib/useProviders';

type Identity = {
  initialize(options: { client_id: string; callback: (data: { credential: string }) => void }): void;
  renderButton(el: HTMLElement, options: Record<string, string>): void;
};

let loading: Promise<Identity> | undefined;
let receive: ((token: string) => void) | undefined;

function loadGoogle(clientId: string) {
  if (!loading) {
    loading = new Promise<Identity>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onerror = () => reject(new Error('Google unavailable'));
      script.onload = () => {
        try {
          const id = (window as Window & { google?: { accounts: { id: Identity } } }).google?.accounts.id;
          if (!id) throw new Error('Google SDK unavailable');
          id.initialize({ client_id: clientId, callback: ({ credential }) => receive?.(credential) });
          resolve(id);
        } catch (error) { reject(error); }
      };
      document.head.appendChild(script);
    }).catch(error => { loading = undefined; throw error; });
  }
  return loading;
}

export function GoogleButton({ onToken, link = false }: { onToken: (token: string) => void; link?: boolean }) {
  const { googleClientId } = useProviders();
  const target = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  const [failed, setFailed] = useState(false);
  useEffect(() => { callback.current = onToken; }, [onToken]);
  useEffect(() => {
    const el = target.current;
    if (!el || !googleClientId) return;
    const handler = (token: string) => callback.current(token);
    receive = handler;
    loadGoogle(googleClientId).then(id => {
      if (receive === handler) id.renderButton(el, {
        theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with',
      });
    }).catch(() => { if (receive === handler) setFailed(true); });
    return () => {
      if (receive === handler) receive = undefined;
      el.replaceChildren();
    };
  }, [googleClientId]);
  if (!googleClientId) return link ? <p>Google sign-in is unavailable.</p> : null;
  return (
    <div className="space-y-3">
      {link && <p>Choose the Google account matching your SpendLog email to link it.</p>}
      <div ref={target} className="flex justify-center" />
      {failed && <p role="status">Google sign-in could not load. Refresh to retry.</p>}
      {!link && <p className="text-center text-xs text-[#586D67]">or use email</p>}
    </div>
  );
}
