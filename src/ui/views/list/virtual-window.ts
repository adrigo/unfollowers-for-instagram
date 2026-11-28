export interface VirtualRangeParams {
  scrollTop: number;
  viewportHeight: number;
  totalItems: number;
  rowHeight: number;
  gap: number;
  overscanPx: number;
}

export interface VirtualRange {
  startIndex: number;
  endIndex: number;
  topHeight: number;
  bottomHeight: number;
}

// Compute the visible slice of items plus overscan above and below, along with
// exact top/bottom spacer heights that account for flex row gaps.
export function computeVirtualRange(params: VirtualRangeParams): VirtualRange {
  const { totalItems, overscanPx } = params;
  if (totalItems <= 0) {
    return { startIndex: 0, endIndex: 0, topHeight: 0, bottomHeight: 0 };
  }

  const rowHeight = Math.max(1, params.rowHeight);
  const gap = Math.max(0, params.gap);
  const rowStride = rowHeight + gap;

  const scrollTop = Math.max(0, params.scrollTop);
  const viewportHeight = Math.max(rowStride, params.viewportHeight);

  const startIndex = Math.max(0, Math.min(totalItems, Math.floor((scrollTop - overscanPx) / rowStride)));
  const endIndex = Math.min(
    totalItems,
    Math.max(startIndex, Math.ceil((scrollTop + viewportHeight + overscanPx) / rowStride))
  );

  // Flex inserts one `gap` between a visible spacer and the adjacent card row.
  const topHeight = startIndex > 0 ? Math.max(0, startIndex * rowStride - gap) : 0;
  const bottomHeight = endIndex < totalItems ? Math.max(0, (totalItems - endIndex) * rowStride - gap) : 0;

  return { startIndex, endIndex, topHeight, bottomHeight };
}
