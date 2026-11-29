export interface ParsedQuery {
  pattern: string;
  /** 1-based line, when the query ends with `:line`. */
  line?: number;
  /** 1-based column, when the query ends with `:line:col`. */
  column?: number;
}

/** Parse IntelliJ-style "name:line[:column]" queries. */
export function parseQuery(raw: string): ParsedQuery {
  const query = raw.trim();
  const m = /^(.*?):(\d+)(?::(\d+))?:?$/.exec(query);
  if (!m || !m[1]) return { pattern: query };
  const result: ParsedQuery = { pattern: m[1], line: Math.max(1, parseInt(m[2], 10)) };
  if (m[3] !== undefined) result.column = Math.max(1, parseInt(m[3], 10));
  return result;
}
