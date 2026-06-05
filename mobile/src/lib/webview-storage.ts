import { VISWAM_NATIVE_SHELL_KEY } from './native-shell';

/** Critical CSS so duplicate web bottom bars stay hidden before/without a web deploy. */
const NATIVE_SHELL_INLINE_CSS = [
  '.eco-bottom-nav,.sa-premium-mobile-bar,.viswam-premium-mobile-bar{display:none!important}',
  '.viswam-student-main{padding-bottom:1.25rem!important}',
  'html.viswam-native-shell nav.fixed.top-0{padding-top:0}',
  'html.viswam-native-shell div.fixed.left-0.right-0.top-0.z-30{padding-top:0!important}',
  '.sa-premium-shell .flex.min-h-screen.pb-20{padding-bottom:0!important}',
  'html.viswam-native-shell .sa-premium-shell .flex.min-h-screen.pt-14{padding-top:calc(3.5rem + env(safe-area-inset-top,0px))!important}',
  'html.viswam-native-shell .viswam-school-workspace-shell .viswam-premium-topnav{display:none!important}',
  'html.viswam-native-shell .viswam-school-workspace-shell .viswam-premium-main{padding-top:0.5rem!important}',
].join('');

/** Marks the page as running inside the VISWAM native app (hides web bottom nav). */
export function buildNativeShellBootstrap(): string {
  return `(function(){try{
    localStorage.setItem(${JSON.stringify(VISWAM_NATIVE_SHELL_KEY)},'1');
    document.documentElement.classList.add('viswam-native-shell');
    if(!document.getElementById('viswam-native-shell-inline')){
      var s=document.createElement('style');
      s.id='viswam-native-shell-inline';
      s.textContent=${JSON.stringify(NATIVE_SHELL_INLINE_CSS)};
      document.head.appendChild(s);
    }
    var m=document.querySelector('meta[name=viewport]');
    if(m){
      var c=m.getAttribute('content')||'';
      if(c.indexOf('viewport-fit')<0)m.setAttribute('content',c+', viewport-fit=cover');
    }
  }catch(e){}})();`;
}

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
  return `(function(){try{${buildNativeShellBootstrap()}${localLines.join('')}${sessionLines.join('')}}catch(e){}})();true;`;
}
