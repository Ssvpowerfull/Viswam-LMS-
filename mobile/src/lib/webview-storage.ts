/** Build JS injected before WebView content loads to mirror web localStorage/sessionStorage. */
export function buildWebStorageInjection(
  localStorageEntries: Record<string, string>,
  sessionStorageEntries: Record<string, string> = {},
): string {
  const localLines = Object.entries(localStorageEntries).map(
    ([key, value]) => `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)});`,
  );
  const sessionLines = Object.entries(sessionStorageEntries).map(
    ([key, value]) => `sessionStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)});`,
  );
  return `(function(){try{${localLines.join('')}${sessionLines.join('')}}catch(e){}})();true;`;
}
