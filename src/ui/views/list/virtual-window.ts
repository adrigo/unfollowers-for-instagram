export interface VirtualRangeParams {
  scrollTop: number;
  viewportHeight: number;
  totalItems: number;
  columns: number;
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
// exact top/bottom spacer heights that account for flex/grid row gaps.
export function computeVirtualRange(params: VirtualRangeParams): VirtualRange {
  const { totalItems, overscanPx } = params;
  if (totalItems <= 0) {
    return { startIndex: 0, endIndex: 0, topHeight: 0, bottomHeight: 0 };
  }

  const columns = Math.max(1, Math.floor(params.columns));
  const rowHeight = Math.max(1, params.rowHeight);
  const gap = Math.max(0, params.gap);
  const rowStride = rowHeight + gap;
  const totalRows = Math.ceil(totalItems / columns);

  const scrollTop = Math.max(0, params.scrollTop);
  const viewportHeight = Math.max(rowStride, params.viewportHeight);

  const startRow = Math.max(0, Math.floor((scrollTop - overscanPx) / rowStride));
  const endRow = Math.min(totalRows, Math.ceil((scrollTop + viewportHeight + overscanPx) / rowStride));

  const startIndex = Math.min(totalItems, startRow * columns);
  const endIndex = Math.min(totalItems, Math.max(startIndex, endRow * columns));

  // Flex/grid inserts one `gap` between a visible spacer and the adjacent card row.
  const topHeight = startRow > 0 ? Math.max(0, startRow * rowStride - gap) : 0;
  const bottomHeight = endRow < totalRows ? Math.max(0, (totalRows - endRow) * rowStride - gap) : 0;

  return { startIndex, endIndex, topHeight, bottomHeight };
}
