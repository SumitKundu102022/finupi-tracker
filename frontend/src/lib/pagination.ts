export const DESKTOP_PAGE_SIZE = 10;
export const MOBILE_PAGE_SIZE = 5;
export const MOBILE_BREAKPOINT_QUERY = '(max-width: 767px)';

export interface PaginationMeta {
  totalItems: number;
  pageSize: number;
  totalPages: number;
  currentPage: number;
  start: number;
  end: number;
  canPrevious: boolean;
  canNext: boolean;
}

export function pageSizeForWidth(width: number): number {
  return width < 768 ? MOBILE_PAGE_SIZE : DESKTOP_PAGE_SIZE;
}

export function getResponsivePageSize(): number {
  if (typeof window === 'undefined') return DESKTOP_PAGE_SIZE;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(MOBILE_BREAKPOINT_QUERY).matches ? MOBILE_PAGE_SIZE : DESKTOP_PAGE_SIZE;
  }
  return pageSizeForWidth(window.innerWidth);
}

export function getPaginationMeta(totalItems: number, currentPage: number, pageSize: number): PaginationMeta {
  const safeTotal = Math.max(0, totalItems);
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeSize));
  const clampedPage = Math.min(Math.max(1, currentPage), totalPages);
  const start = safeTotal === 0 ? 0 : (clampedPage - 1) * safeSize + 1;
  const end = safeTotal === 0 ? 0 : Math.min(clampedPage * safeSize, safeTotal);

  return {
    totalItems: safeTotal,
    pageSize: safeSize,
    totalPages,
    currentPage: clampedPage,
    start,
    end,
    canPrevious: clampedPage > 1,
    canNext: safeTotal > 0 && clampedPage < totalPages,
  };
}
