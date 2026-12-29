/** RFC 4180 parsing with quotes, embedded newlines and a detected delimiter. */
export function detectDelimiter(text: string): string {
  const head = text.slice(0, 5000).split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, "");
  return [";", ",", "\t", "|"].map((d) => [d, head.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
}
export interface CsvRow { line: number; cells: string[] }
export function parseCsv(input: string, delimiter = detectDelimiter(input)): CsvRow[] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: CsvRow[] = [];
  let cells: string[] = [], cell = "", quoted = false, line = 1, start = 1;
  const endRow = () => {
    cells.push(cell); cell = "";
    if (cells.length > 1 || cells[0].trim() !== "") rows.push({ line: start, cells });
    cells = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\n") line++;
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"' && cell.trim() === "") { quoted = true; cell = ""; }
    else if (c === delimiter) { cells.push(cell); cell = ""; }
    else if (c === "\n") { endRow(); start = line; }
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || cells.length) endRow();
  return rows;
}
export function toCsv(rows: (string | number | null)[][], delimiter = ";"): string {
  const esc = (v: string | number | null) => {
    const s = v === null ? "" : String(v);
    return /["\r\n]/.test(s) || s.includes(delimiter) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\ufeff" + rows.map((r) => r.map(esc).join(delimiter)).join("\r\n") + "\r\n";
}
