import type { UserNode } from '../../../types';
import type { createCardCache } from '../../components/user-card';
import { computeVirtualRange } from './virtual-window';

const OVERSCAN_PX = 250;
const DEFAULT_ROW_HEIGHT = 58;

export interface VirtualListOptions {
  listEl: HTMLElement;
  getItems: () => UserNode[];
  cards: ReturnType<typeof createCardCache>;
  syncCard: (cardEl: HTMLElement, user: UserNode) => void;
}

export interface VirtualListController {
  render: (force?: boolean) => void;
  reset: () => void;
}

// Mounts only the visible slice of cards (+ overscan) inside `listEl`, using top/bottom
// spacers to preserve exact scroll height for large lists.
export function createVirtualList({ listEl, getItems, cards, syncCard }: VirtualListOptions): VirtualListController {
  let lastRangeStart = -1;
  let lastRangeEnd = -1;
  let measuredRowHeight = 0;

  const topSpacer = document.createElement('div');
  topSpacer.className = 'iu-virtual-spacer';
  topSpacer.setAttribute('aria-hidden', 'true');

  const bottomSpacer = document.createElement('div');
  bottomSpacer.className = 'iu-virtual-spacer';
  bottomSpacer.setAttribute('aria-hidden', 'true');

  const getLayoutMetrics = () => {
    const style = getComputedStyle(listEl);
    const gap = Number.parseFloat(style.rowGap || style.gap) || 12;
    const rowHeight = measuredRowHeight || DEFAULT_ROW_HEIGHT;
    return { rowHeight, gap };
  };

  const render = (force = false) => {
    const items = getItems();
    if (items.length === 0) return;

    const { rowHeight, gap } = getLayoutMetrics();
    const range = computeVirtualRange({
      scrollTop: listEl.scrollTop,
      viewportHeight: listEl.clientHeight || 500,
      totalItems: items.length,
      rowHeight,
      gap,
      overscanPx: OVERSCAN_PX,
    });

    if (!force && range.startIndex === lastRangeStart && range.endIndex === lastRangeEnd) {
      return;
    }
    lastRangeStart = range.startIndex;
    lastRangeEnd = range.endIndex;

    const slice = items.slice(range.startIndex, range.endIndex);
    const cardEls = cards.getCards(slice);
    const fragment = document.createDocumentFragment();

    if (range.topHeight > 0) {
      topSpacer.style.height = `${range.topHeight}px`;
      fragment.append(topSpacer);
    }
    slice.forEach((user, i) => {
      syncCard(cardEls[i], user);
      fragment.append(cardEls[i]);
    });
    if (range.bottomHeight > 0) {
      bottomSpacer.style.height = `${range.bottomHeight}px`;
      fragment.append(bottomSpacer);
    }

    listEl.replaceChildren(fragment);

    // Refine row height from the real rendered card once per container width
    if (!measuredRowHeight && cardEls[0]) {
      const realHeight = cardEls[0].getBoundingClientRect().height;
      if (realHeight > 0 && Math.abs(realHeight - rowHeight) > 1) {
        measuredRowHeight = realHeight;
        render(true);
      }
    }
  };

  let scrollRaf = 0;
  listEl.addEventListener(
    'scroll',
    () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        if (listEl.isConnected) render(false);
      });
    },
    { passive: true }
  );

  if (typeof ResizeObserver !== 'undefined') {
    const resizeObserver = new ResizeObserver(() => {
      if (!listEl.isConnected) {
        resizeObserver.disconnect();
        return;
      }
      measuredRowHeight = 0;
      render(true);
    });
    resizeObserver.observe(listEl);
  }

  return {
    render,
    reset: () => {
      lastRangeStart = -1;
      lastRangeEnd = -1;
      listEl.scrollTop = 0;
    },
  };
}
