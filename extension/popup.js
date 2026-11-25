/**
 * Unfollowers for Instagram - Popup Controller
 * Manages active tab status detection, script injection, and live tab navigation sync.
 */

const INSTAGRAM_ORIGINS = { origins: ['https://www.instagram.com/*'] };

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
  let activeTab = null;

  const manifest =
    typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest() : null;
  const version = manifest ? manifest.version : '';

  if (headerVersion && version) {
    headerVersion.textContent = `v${version}`;
  }

  async function checkTabStatus() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      activeTab = tab;

      statusCard.replaceChildren();

      if (tab && isInstagramUrl(tab.url)) {
        let isLoggedIn = true;
        try {
          const [res] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => {
              const match = document.cookie.match(/(?:^|; )ds_user_id=([^;]*)/);
              return Boolean(match?.[1] && match[1] !== '""');
            },
          });
          if (res && typeof res.result === 'boolean') {
            isLoggedIn = res.result;
          }
        } catch (e) {
          console.warn('Could not verify login state:', e);
        }

        if (isLoggedIn) {
          statusCard.className = 'status-card on-ig';

          const strong = document.createElement('strong');
          strong.textContent = 'Instagram tab detected!';
          const br = document.createElement('br');
          const textNode = document.createTextNode('Click below to launch overlay.');

          statusCard.appendChild(strong);
          statusCard.appendChild(br);
          statusCard.appendChild(textNode);
          launchBtn.disabled = false;
        } else {
          statusCard.className = 'status-card not-logged-in';

          const strong = document.createElement('strong');
          strong.textContent = 'Not Logged In';
          const br = document.createElement('br');
          const textNode = document.createTextNode(
            'Please log into Instagram on this tab first, then open this extension.'
          );

          statusCard.appendChild(strong);
          statusCard.appendChild(br);
          statusCard.appendChild(textNode);
          launchBtn.disabled = true;
        }
      } else {
        statusCard.className = 'status-card';

        const textPrefix = document.createTextNode('Please navigate to ');
        const a = document.createElement('a');
        a.id = 'nav-ig-link';
        a.href = 'https://www.instagram.com';
        a.target = '_blank';
        a.textContent = 'instagram.com';
        const textSuffix = document.createTextNode(' in your active tab first, then click this extension.');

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
  const grantAccessBtn = document.getElementById('grant-access-btn');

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
  await checkTabStatus();

  // Launch overlay script into active Instagram tab
  launchBtn.addEventListener('click', async () => {
    if (!activeTab?.id) return;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        files: ['index.min.js'],
      });
      window.close();
    } catch (err) {
      console.error('Failed to inject script:', err);
      alert('Failed to launch scanner. Please refresh instagram.com and try again.');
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
