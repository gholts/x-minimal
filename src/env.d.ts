declare const __E2E__: boolean;
declare const __DEV__: boolean;
declare const __RECEIVER__: string;
declare const __RECEIVER_TOKEN__: string;
declare const __ALIASES__: { name: string; op: string; v: string; attr: string }[];
declare module '*.css' {
  const css: string;
  export default css;
}

declare const GM_info: { script: { version: string; homepageURL?: string } };
declare function GM_getValue<T>(key: string): T | undefined;
declare function GM_setValue(key: string, value: unknown): void;
declare function GM_addValueChangeListener<T>(
  key: string,
  listener: (key: string, oldValue: T | undefined, newValue: T | undefined, remote: boolean) => void,
): number;
declare function GM_registerMenuCommand(caption: string, run: () => void): void;
declare function GM_openInTab(url: string, options: { active: boolean; insert: boolean }): void;
declare function GM_xmlhttpRequest(details: {
  method: 'POST';
  url: string;
  headers: Record<string, string>;
  data: string;
  onload: (response: { status: number }) => void;
  onerror: () => void;
}): void;
