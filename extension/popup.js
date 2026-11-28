import { de } from './locales/de.js';
import { en } from './locales/en.js';
import { es } from './locales/es.js';
import { fr } from './locales/fr.js';
import { it } from './locales/it.js';
import { pt } from './locales/pt.js';

/**
 * Unfollowers for Instagram - Popup Controller
 * Manages active tab status detection, script injection, i18n, and live tab navigation sync.
 */

const INSTAGRAM_ORIGINS = { origins: ['https://www.instagram.com/*'] };
const LANG_STORAGE_KEY = 'iu_lang';

const POPUP_I18N = { en, es, pt, fr, de, it };

function getPopupLocale() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && Object.hasOwn(POPUP_I18N, saved)) return saved;
  } catch {
    // ignore
  }
  const code = (navigator.language || 'en').toLowerCase().slice(0, 2);
  return Object.hasOwn(POPUP_I18N, code) ? code : 'en';
}

function isInstagramUrl(url) {
  if (!url) return false;
  try {
    const { hostname } = new URL(url);
    return hostname === 'www.instagram.com';
  } catch {
    return false;
  }
}

if (typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent)) {
  document.documentElement.classList.add('is-mobile');
}

document.addEventListener('DOMContentLoaded', async () => {
  const statusCard = document.getElementById('status-card');
  const launchBtn = document.getElementById('launch-btn');
  const headerVersion = document.getElementById('header-version');
  const langDropdown = document.getElementById('lang-dropdown');
  const langSelect = document.getElementById('lang-select');
  const langOptions = document.querySelectorAll('.lang-option');
  const accessText = document.getElementById('access-text');
  const grantAccessBtn = document.getElementById('grant-access-btn');
  const footerPrivacy = document.getElementById('footer-privacy');
  const footerDisclaimer = document.getElementById('footer-disclaimer');
  let activeTab = null;
  let currentLang = getPopupLocale();
  let userPickedInPopup = false;

  const tr = () => POPUP_I18N[currentLang] || POPUP_I18N.en;

  async function syncLangToInstagramTab(tabId, lang) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        args: [LANG_STORAGE_KEY, lang],
        func: (key, value) => {
          try {
            localStorage.setItem(key, value);
          } catch {
            // ignore
          }
          const sel = document.getElementById('iu-lang-select');
          if (sel) {
            sel.dispatchEvent(new CustomEvent('iu-lang-sync', { detail: value }));
          }
        },
      });
    } catch {
      // Tab may not allow scripting yet
    }
  }

  const setLangMenuOpen = (open) => {
    if (!langDropdown || !langSelect) return;
    langDropdown.classList.toggle('open', open);
    langSelect.setAttribute('aria-expanded', String(open));
  };

  const applyStaticTranslations = () => {
    const strings = tr();
    document.documentElement.lang = currentLang;
    if (langSelect) langSelect.textContent = currentLang.toUpperCase();
    langOptions.forEach((opt) => {
      const active = opt.dataset.lang === currentLang;
      opt.classList.toggle('active', active);
      opt.setAttribute('aria-selected', String(active));
    });
    if (accessText) accessText.textContent = strings.accessText;
    if (grantAccessBtn) grantAccessBtn.textContent = strings.accessBtn;
    if (launchBtn) launchBtn.textContent = strings.launchBtn;
    if (footerPrivacy) footerPrivacy.textContent = strings.footerPrivacy;
    if (footerDisclaimer) footerDisclaimer.textContent = strings.footerDisclaimer;
  };

  applyStaticTranslations();

  if (langSelect && langDropdown) {
    langSelect.addEventListener('click', (e) => {
      e.stopPropagation();
      setLangMenuOpen(!langDropdown.classList.contains('open'));
    });

    langOptions.forEach((opt) => {
      opt.addEventListener('click', async () => {
        const next = opt.dataset.lang;
        if (!next || !Object.hasOwn(POPUP_I18N, next)) return;
        currentLang = next;
        userPickedInPopup = true;
        try {
          localStorage.setItem(LANG_STORAGE_KEY, currentLang);
        } catch {
          // ignore
        }
        setLangMenuOpen(false);
        applyStaticTranslations();
        if (activeTab?.id && isInstagramUrl(activeTab.url)) {
          await syncLangToInstagramTab(activeTab.id, currentLang);
        }
        checkTabStatus();
      });
    });

    document.addEventListener('click', (e) => {
      if (!langDropdown.contains(e.target)) setLangMenuOpen(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && langDropdown.classList.contains('open')) {
        setLangMenuOpen(false);
        langSelect.focus();
      }
    });
  }

  const manifest =
    typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest() : null;
  const version = manifest ? manifest.version : '';

  if (headerVersion && version) {
    headerVersion.textContent = `v${version}`;
  }

  async function checkTabStatus() {
    const strings = tr();
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      activeTab = tab;

      statusCard.replaceChildren();

      if (tab && isInstagramUrl(tab.url)) {
        let isLoggedIn = true;
        try {
          const [res] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            args: [LANG_STORAGE_KEY],
            func: (key) => {
              const match = document.cookie.match(/(?:^|; )ds_user_id=([^;]*)/);
              let savedLang = null;
              try {
                savedLang = localStorage.getItem(key);
              } catch {
                // ignore
              }
              return {
                isLoggedIn: Boolean(match?.[1] && match[1] !== '""'),
                savedLang,
              };
            },
          });
          if (res?.result && typeof res.result === 'object') {
            isLoggedIn = Boolean(res.result.isLoggedIn);
            const tabLang = res.result.savedLang;
            if (!userPickedInPopup && tabLang && Object.hasOwn(POPUP_I18N, tabLang) && tabLang !== currentLang) {
              currentLang = tabLang;
              try {
                localStorage.setItem(LANG_STORAGE_KEY, currentLang);
              } catch {
                // ignore
              }
              applyStaticTranslations();
            }
          }
        } catch (e) {
          console.warn('Could not verify login state:', e);
        }

        const updatedStrings = tr();
        const renderStatusMessage = (className, title, body) => {
          statusCard.className = className;
          const strong = document.createElement('strong');
          strong.textContent = title;
          statusCard.append(strong, document.createElement('br'), document.createTextNode(body));
        };

        if (isLoggedIn) {
          renderStatusMessage('status-card on-ig', updatedStrings.detectedTitle, updatedStrings.detectedBody);
          launchBtn.disabled = false;
        } else {
          renderStatusMessage('status-card not-logged-in', updatedStrings.notLoggedTitle, updatedStrings.notLoggedBody);
          launchBtn.disabled = true;
        }
      } else {
        statusCard.className = 'status-card';

        const textPrefix = document.createTextNode(strings.navPrefix);
        const a = document.createElement('a');
        a.id = 'nav-ig-link';
        a.href = 'https://www.instagram.com';
        a.target = '_blank';
        a.textContent = 'instagram.com';
        const textSuffix = document.createTextNode(strings.navSuffix);

        statusCard.appendChild(textPrefix);
        statusCard.appendChild(a);
        statusCard.appendChild(textSuffix);

        launchBtn.disabled = true;

        a.addEventListener('click', async (e) => {
          e.preventDefault();
          if (activeTab?.id) {
            await chrome.tabs.update(activeTab.id, { url: 'https://www.instagram.com' });
          } else {
            await chrome.tabs.create({ url: 'https://www.instagram.com' });
          }
        });
      }
    } catch (err) {
      console.error('Failed to check tab status:', err);
    }
  }

  // Firefox lets users switch off site access. Without it tab URLs are hidden from the
  // background worker, so the toolbar icon can't tell when a tab is on Instagram.
  const accessCard = document.getElementById('access-card');

  try {
    accessCard.hidden = await chrome.permissions.contains(INSTAGRAM_ORIGINS);
  } catch (err) {
    console.warn('Could not check site access:', err);
  }

  grantAccessBtn.addEventListener('click', async () => {
    // permissions.request must be the first call in the click handler (user gesture).
    // Firefox may close the popup while its prompt is open; the background worker
    // listens for permissions.onAdded and refreshes the icons either way.
    try {
      const granted = await chrome.permissions.request(INSTAGRAM_ORIGINS);
      if (granted) {
        accessCard.hidden = true;
        await checkTabStatus();
      }
    } catch (err) {
      console.error('Failed to request site access:', err);
    }
  });

  // Initial check
  statusCard.textContent = tr().checking;
  await checkTabStatus();

  // Launch overlay script into active Instagram tab
  launchBtn.addEventListener('click', async () => {
    if (!activeTab?.id) return;
    try {
      await syncLangToInstagramTab(activeTab.id, currentLang);
      await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        files: ['index.min.js'],
      });
      window.close();
    } catch (err) {
      console.error('Failed to inject script:', err);
      alert(tr().launchError);
    }
  });

  // Listen for live tab navigation while popup is open
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (activeTab?.id && tabId !== activeTab.id) return;
    if (changeInfo.url || changeInfo.status === 'complete') {
      checkTabStatus();
    }
  });

  chrome.tabs.onActivated.addListener(() => {
    checkTabStatus();
  });
});
