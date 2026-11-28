import { type TranslationKey, t } from '../../i18n';
import type { SortOption } from '../../types';
import { html, query, type SafeHtml, setElementHTML } from '../html';
import { ICONS } from '../icons';

const letters = (text: string) => html`<span class="iu-sort-glyph">${text}</span>`;

const SORT_OPTIONS: { value: SortOption; icon: SafeHtml; labelKey: TranslationKey }[] = [
  { value: 'unfollowed-recent', icon: ICONS.newUnfollower, labelKey: 'sort.recent' },
  { value: 'name-asc', icon: letters('AZ'), labelKey: 'sort.nameAsc' },
  { value: 'name-desc', icon: letters('ZA'), labelKey: 'sort.nameDesc' },
  { value: 'private-first', icon: ICONS.private, labelKey: 'sort.privateFirst' },
  { value: 'verified-first', icon: ICONS.verified, labelKey: 'sort.verifiedFirst' },
];

const labelFor = (value: SortOption) => {
  const opt = SORT_OPTIONS.find((o) => o.value === value)!;
  return html`${opt.icon} ${t(opt.labelKey)}`;
};

export const sortDropdownHtml = (selected: SortOption): SafeHtml => html`
  <div class="iu-custom-dropdown" id="iu-sort-dropdown">
    <div class="iu-dropdown-trigger" id="iu-sort-trigger" role="button" tabindex="0" aria-haspopup="listbox" aria-expanded="false">
      <span class="iu-sort-label" id="iu-sort-trigger-content">${labelFor(selected)}</span>
      <span class="iu-arrow" id="iu-sort-arrow">▼</span>
    </div>
    <div class="iu-dropdown-options" id="iu-sort-options" role="listbox">
      ${SORT_OPTIONS.map((o) => html`<div class="iu-dropdown-option" role="option" tabindex="0" data-value="${o.value}">${o.icon} ${t(o.labelKey)}</div>`)}
    </div>
  </div>
`;

export function setupSortDropdown(root: ParentNode, onChange: (sortBy: SortOption) => void) {
  const dropdown = query(root, '#iu-sort-dropdown');
  const trigger = query<HTMLElement>(root, '#iu-sort-trigger');
  const options = query(root, '#iu-sort-options');
  const triggerContent = query(root, '#iu-sort-trigger-content');
  const arrow = query(root, '#iu-sort-arrow');

  // Single place to open/close the dropdown so the arrow always matches its state
  const setOpen = (open: boolean) => {
    options.classList.toggle('show', open);
    trigger.setAttribute('aria-expanded', String(open));
    arrow.textContent = open ? '▲' : '▼';
  };

  const toggle = () => setOpen(!options.classList.contains('show'));

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    toggle();
  });
  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggle();
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  });

  // Close on outside clicks; unregister once this view is gone
  const closeOnOutsideClick = () => {
    if (!options.isConnected) {
      document.removeEventListener('click', closeOnOutsideClick);
      return;
    }
    setOpen(false);
  };
  document.addEventListener('click', closeOnOutsideClick);

  options.querySelectorAll<HTMLElement>('.iu-dropdown-option').forEach((opt) => {
    const select = () => {
      const value = opt.dataset.value as SortOption;
      setElementHTML(triggerContent, labelFor(value));
      setOpen(false);
      onChange(value);
    };
    opt.addEventListener('click', select);
    opt.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        select();
        trigger.focus();
      } else if (e.key === 'Escape') {
        setOpen(false);
        trigger.focus();
      }
    });
  });

  return {
    setDisabled(disabled: boolean) {
      if (disabled) setOpen(false);
      dropdown.classList.toggle('is-disabled', disabled);
      trigger.tabIndex = disabled ? -1 : 0;
    },
  };
}
