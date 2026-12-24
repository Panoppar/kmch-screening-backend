/** ISO 8601 ("...Z" / "+07:00") -> MySQL DATETIME literal ("YYYY-MM-DD HH:MM:SS.mmm"), UTC. */
export function toSqlDateTime(iso: string): string {
  return new Date(iso).toISOString().replace('T', ' ').replace('Z', '');
}
