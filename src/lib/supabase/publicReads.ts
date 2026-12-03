/** All callers supply a stable sort ending in a unique key. Count lets a
 * project impose a smaller REST row cap without silently truncating results. */
interface ReadError { message: string; code?: string }
interface ReadResult<T> { data: T[]; error: ReadError | null }
interface Page<T> {
  data: T[] | null;
  error: ReadError | null;
  count: number | null;
}

export async function readPublicPages<T>(
  read: (start: number, end: number) => PromiseLike<Page<T>>,
): Promise<ReadResult<T>> {
  const data: T[] = [];
  for (;;) {
    const page = await read(data.length, data.length + 499);
    if (page.error) return { data: [], error: page.error };
    const rows = page.data ?? [];
    data.push(...rows);
    if (page.count !== null && data.length >= page.count) return { data, error: null };
    if (!rows.length) {
      if (page.count !== null) return { data: [], error: { message: "Incomplete league data. Please refresh." } };
      return { data, error: null };
    }
  }
}

/** Keep UUID filters short enough for a single GET. A failed batch must
 * never become a partially ranked leaderboard or incomplete roster. */
export async function readPublicChildren<T>(
  parentIds: readonly string[],
  read: (ids: string[]) => Promise<ReadResult<T>>,
): Promise<ReadResult<T>> {
  const ids = [...new Set(parentIds)];
  const data: T[] = [];
  for (let start = 0; start < ids.length; start += 75) {
    const result = await read(ids.slice(start, start + 75));
    if (result.error) return { data: [], error: result.error };
    data.push(...result.data);
  }
  return { data, error: null };
}
