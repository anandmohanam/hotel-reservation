import { useSearchParams } from 'react-router-dom';

/** Current page number stored in the URL (?page=), sent to the server on every list request. */
export function usePageParam(key = 'page'): [number, (page: number) => void] {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get(key) ?? 1) || 1);
  const setPage = (next: number) => {
    const merged = new URLSearchParams(params);
    merged.set(key, String(next));
    setParams(merged);
  };
  return [page, setPage];
}
