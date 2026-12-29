/** The text can't be read as CSV; the message says which row and why. */
export class CsvError extends Error {}

/** Splits CSV text into rows of cells: quoted cells may hold commas, line breaks and doubled quotes. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let state: "plain" | "quoted" | "closed" = "plain";
  const endCell = () => {
    row.push(cell);
    cell = "";
    state = "plain";
  };
  const endRow = () => {
    endCell();
    if (row.some((value) => value !== "")) rows.push(row);
    row = [];
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (state === "quoted") {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') {
        cell += '"';
        index++;
      } else state = "closed";
    } else if (char === ",") endCell();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      endRow();
    } else if (state === "closed") {
      if (char.trim() !== "") throw new CsvError(`CSV row ${rows.length + 1}: text after a closing quote. Write a quote inside a cell as "".`);
    } else if (char === '"' && cell.trim() === "") {
      cell = "";
      state = "quoted";
    } else cell += char;
  }
  if (state === "quoted") throw new CsvError(`CSV row ${rows.length + 1}: a double quote is opened but never closed`);
  endRow();
  return rows;
}

/** One quoted cell. Text a spreadsheet would run as a formula (=, +, -, @) is kept as text. */
export function csvCell(value: unknown): string {
  let text = value == null ? "" : typeof value === "string" ? value : value instanceof Date ? value.toISOString() : JSON.stringify(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
