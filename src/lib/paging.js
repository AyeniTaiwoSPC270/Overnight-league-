// Supabase answers with at most 1000 rows per request (the project's "max rows" setting) and says nothing about the
// rest. Tables that grow every season are read a page at a time until every row has arrived.
export const PAGE = 1000

/**
 * query(): builds the request afresh each time. It must ask for an exact count (`select(cols, { count: 'exact' })`) and
 * sort by a unique column, so the pages line up. Trusts the count rather than the page size, so it still works if the
 * project's limit is set lower than 1000.
 */
export async function allRows(query, page = PAGE) {
  const rows = []
  for (;;) {
    const { data, error, count } = await query().range(rows.length, rows.length + page - 1)
    if (error) throw new Error(error.message)
    rows.push(...data)
    if (!data.length || rows.length >= (count ?? 0)) return rows
  }
}
