import { t } from '../../i18n';
import { progressViewHtml, setupProgressView } from '../components/progress-view';
import { html, setElementHTML } from '../html';

// Shown while a scan runs; returns controls for its status line and progress bar
export function renderScanning(bodyEl: HTMLElement) {
  setElementHTML(
    bodyEl,
    progressViewHtml({
      title: t('scan.title'),
      status: t('scan.starting'),
      footer: html`
        <div class="iu-callout iu-callout-info">
          <strong>${t('scan.headsUp')}</strong> ${t('scan.headsUpText')}
        </div>
      `,
    })
  );
  return setupProgressView(bodyEl);
}
