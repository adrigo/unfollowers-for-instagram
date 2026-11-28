import { describe, expect, it } from 'vitest';
import { computeVirtualRange } from '../src/ui/views/list/virtual-window';

describe('computeVirtualRange', () => {
  it('returns an empty range for 0 items', () => {
    expect(
      computeVirtualRange({
        scrollTop: 0,
        viewportHeight: 500,
        totalItems: 0,
        columns: 1,
        rowHeight: 56,
        gap: 12,
        overscanPx: 250,
      })
    ).toEqual({ startIndex: 0, endIndex: 0, topHeight: 0, bottomHeight: 0 });
  });

  it('mounts only the visible window plus overscan at the top of a large list', () => {
    const range = computeVirtualRange({
      scrollTop: 0,
      viewportHeight: 500,
      totalItems: 1000,
      columns: 1,
      rowHeight: 56,
      gap: 12,
      overscanPx: 250,
    });
    expect(range.startIndex).toBe(0);
    // (500 + 250) / 68 = 11.02 -> 12 rows
    expect(range.endIndex).toBe(12);
    expect(range.topHeight).toBe(0);
    expect(range.bottomHeight).toBe((1000 - 12) * 68 - 12);
  });

  it('unmounts cards above and below while preserving exact total scroll height', () => {
    const rowHeight = 56;
    const gap = 12;
    const totalItems = 1000;
    const expectedTotalHeight = totalItems * rowHeight + (totalItems - 1) * gap;

    const range = computeVirtualRange({
      scrollTop: 20_000,
      viewportHeight: 500,
      totalItems,
      columns: 1,
      rowHeight,
      gap,
      overscanPx: 250,
    });

    expect(range.startIndex).toBeGreaterThan(250);
    expect(range.endIndex).toBeLessThan(350);
    expect(range.endIndex - range.startIndex).toBeLessThanOrEqual(20);

    const renderedRows = range.endIndex - range.startIndex;
    const actualHeight =
      range.topHeight + gap + renderedRows * rowHeight + (renderedRows - 1) * gap + gap + range.bottomHeight;
    expect(actualHeight).toBe(expectedTotalHeight);
  });

  it('handles multi-column grid view correctly', () => {
    const range = computeVirtualRange({
      scrollTop: 1000,
      viewportHeight: 500,
      totalItems: 300,
      columns: 3,
      rowHeight: 150,
      gap: 12,
      overscanPx: 250,
    });

    // startRow = floor((1000 - 250) / 162) = 4 -> index 12
    // endRow = ceil((1000 + 500 + 250) / 162) = 11 -> index 33
    expect(range.startIndex).toBe(12);
    expect(range.endIndex).toBe(33);
    expect(range.topHeight).toBe(4 * 162 - 12);
    expect(range.bottomHeight).toBe((100 - 11) * 162 - 12);
  });

  it('clamps cleanly at the bottom of the list', () => {
    const range = computeVirtualRange({
      scrollTop: 99_999,
      viewportHeight: 500,
      totalItems: 100,
      columns: 1,
      rowHeight: 56,
      gap: 12,
      overscanPx: 250,
    });
    expect(range.endIndex).toBe(100);
    expect(range.bottomHeight).toBe(0);
  });
});
