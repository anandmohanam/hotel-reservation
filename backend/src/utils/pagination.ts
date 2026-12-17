import type { PaginationMeta } from '../types/api';

export interface PageRequest {
  page: number;
  limit: number;
}

export function toSkip({ page, limit }: PageRequest): number {
  return (page - 1) * limit;
}

export function buildMeta({ page, limit }: PageRequest, total: number): PaginationMeta {
  return { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}
