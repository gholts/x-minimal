type Sent = { ok: boolean; error?: string };

export const send = __DEV__
  ? (name: string, text: string) =>
      new Promise<Sent>((resolve) =>
        GM_xmlhttpRequest({
          method: 'POST',
          url: `${__RECEIVER__}/capture`,
          headers: { 'content-type': 'text/plain', 'x-rx-name': name, 'x-rx-token': __RECEIVER_TOKEN__ },
          data: text,
          onload: (r) => resolve({ ok: r.status >= 200 && r.status < 300, error: `HTTP ${r.status}` }),
          onerror: () => resolve({ ok: false, error: 'no answer' }),
        }),
      )
  : async (_name: string, _text: string): Promise<Sent> => ({ ok: false, error: 'dev builds only' });
