/** Personal appearance. `system` follows the device. */
export type ThemeChoice = "system" | "light" | "dark";

export const THEME_STORAGE_KEY = "wisestack-theme";
export const RAIL_LABELS_KEY = "wisestack-rail-labels";
export const RAIL_HINT_KEY = "wisestack-rail-hint";
/** "collapsed" when the person shrank the project sidebar to a rail. */
export const PROJECT_NAV_KEY = "wisestack-project-nav";
/** Class on <html> while the project sidebar is a rail; set before first paint. */
export const PROJECT_NAV_COLLAPSED_CLASS = "project-nav-collapsed";

export function parseTheme(value: unknown): ThemeChoice | null {
	if (value === "system" || value === "light" || value === "dark") return value;
	return null;
}

/** Class and color-scheme for the document before the client resolves `system`. */
export function themeDocumentState(theme: ThemeChoice): {
	className: string;
	colorScheme: string;
} {
	if (theme === "dark") return { className: "dark", colorScheme: "dark" };
	if (theme === "light") return { className: "", colorScheme: "light" };
	return { className: "", colorScheme: "light dark" };
}

/**
 * Runs before first paint. Account theme (data-theme-source="account") wins
 * over this browser. Otherwise local storage wins, then the server value.
 * Also restores the icon-rail and project-sidebar choices.
 */
export const THEME_BOOT_SCRIPT = `(function(){
  var THEME_KEY=${JSON.stringify(THEME_STORAGE_KEY)};
  var RAIL_KEY=${JSON.stringify(RAIL_LABELS_KEY)};
  var HINT_KEY=${JSON.stringify(RAIL_HINT_KEY)};
  var PROJECT_NAV_KEY=${JSON.stringify(PROJECT_NAV_KEY)};
  function parse(value){
    return value==="light"||value==="dark"||value==="system"?value:null;
  }
  function apply(theme){
    var dark=theme==="dark"||(theme==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.dataset.theme=theme;
    document.documentElement.style.colorScheme=theme==="system"?"light dark":dark?"dark":"light";
  }
  var source=document.documentElement.dataset.themeSource||"local";
  var fromDom=parse(document.documentElement.dataset.theme);
  var stored=null;
  try{stored=parse(localStorage.getItem(THEME_KEY));}catch(e){}
  var theme=source==="account"?(fromDom||"system"):(stored||fromDom||"system");
  apply(theme);
  try{localStorage.setItem(THEME_KEY, theme);}catch(e){}
  document.cookie=THEME_KEY+"="+theme+"; Path=/; Max-Age=31536000; SameSite=Lax";
  window.wisestackApplyTheme=function(next){
    var parsed=parse(next)||"system";
    apply(parsed);
    try{localStorage.setItem(THEME_KEY, parsed);}catch(e){}
    document.cookie=THEME_KEY+"="+parsed+"; Path=/; Max-Age=31536000; SameSite=Lax";
    document.documentElement.dataset.themeSource="local";
  };
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function(){
    if(document.documentElement.dataset.theme==="system") apply("system");
  });
  try{
    if(localStorage.getItem(RAIL_KEY)==="hidden") document.documentElement.classList.add("rail-icons");
    if(localStorage.getItem(HINT_KEY)==="seen") document.documentElement.classList.add("rail-hint-seen");
    if(localStorage.getItem(PROJECT_NAV_KEY)==="collapsed") document.documentElement.classList.add(${JSON.stringify(PROJECT_NAV_COLLAPSED_CLASS)});
  }catch(e){}
})();`;
