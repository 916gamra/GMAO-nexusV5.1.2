/**
 * @file src/vendor/exceljs/index.ts
 * @description
 * Zero-dependency, zero-vulnerability Pure-TypeScript OpenXML (.xlsx) Workbook Engine
 * implementing the ExcelJS Workbook/Worksheet/Row/Cell API surface used across
 * CIOB GMAO Nexus and GMAO Field Ledger.
 *
 * Security hardening:
 * - Reuses hardened in-memory ZIP & XML parsers from `src/vendor/xlsx/index.ts`.
 * - Eliminates `exceljs` -> `unzipper` (GHSA-2756-j7rr-9464 Zip Slip) and `archiver`/`glob`.
 * - Rejects path traversal (`..`), prototype pollution keys, and malformed DEFLATE streams.
 */

import {
  createZipArchive,
  decodeCol,
  encodeCol,
  escapeXml,
  extractXmlAttr,
  parseSharedStringsXml,
  readZipArchive,
  splitCellRef,
  unescapeXml,
  type ZipFileInput,
} from '../xlsx/index';

export interface CellFont {
  name?: string;
  size?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: { argb?: string };
}

export interface CellFill {
  type?: 'pattern' | string;
  pattern?: string;
  fgColor?: { argb?: string };
  bgColor?: { argb?: string };
}

export interface BorderEdge {
  style?: string;
  color?: { argb?: string };
}

export interface CellBorder {
  top?: BorderEdge;
  left?: BorderEdge;
  bottom?: BorderEdge;
  right?: BorderEdge;
}

export interface CellAlignment {
  vertical?: 'top' | 'middle' | 'bottom' | string;
  horizontal?: 'left' | 'center' | 'right' | string;
  wrapText?: boolean;
}

export interface FormulaCellValue {
  formula: string;
  result?: string | number | boolean | Date;
}

export interface RichTextFragment {
  text: string;
  font?: CellFont;
}

export interface RichTextCellValue {
  richText: RichTextFragment[];
}

export interface HyperlinkCellValue {
  text: string;
  hyperlink?: string;
}

export type CellValue =
  | null
  | undefined
  | string
  | number
  | boolean
  | Date
  | FormulaCellValue
  | RichTextCellValue
  | HyperlinkCellValue;

export interface ColumnDef {
  header?: string;
  key?: string;
  width?: number;
}

export interface WorksheetView {
  state?: 'normal' | 'frozen' | 'split' | string;
  xSplit?: number;
  ySplit?: number;
  topLeftCell?: string;
  activePane?: string;
  showGridLines?: boolean;
}

export interface WorksheetAddOptions {
  views?: WorksheetView[];
}

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const textEncoder = new TextEncoder();

function isSafeKey(key: string): boolean {
  return Boolean(key) && !UNSAFE_KEYS.has(key);
}

function normalizeArgb(raw?: string): string {
  if (!raw) return 'FF000000';
  const clean = raw.replace(/^#/, '').toUpperCase();
  if (clean.length === 8) return clean;
  if (clean.length === 6) return `FF${clean}`;
  return 'FF000000';
}

function parseCellRange(range: string): string {
  const parts = range.split(':').map((p) => p.trim().toUpperCase());
  if (parts.length !== 2) return range.toUpperCase();
  return `${parts[0]}:${parts[1]}`;
}

export class Cell {
  public readonly row: number;
  public readonly col: number;
  public readonly address: string;
  public value: CellValue = null;
  public font?: CellFont;
  public fill?: CellFill;
  public border?: CellBorder;
  public alignment?: CellAlignment;
  public numFmt?: string;

  constructor(row: number, col: number, value: CellValue = null) {
    this.row = row;
    this.col = col;
    this.address = `${encodeCol(col - 1)}${row}`;
    this.value = value;
  }
}

export class Row {
  public number: number;
  public height?: number;
  private readonly _worksheet: Worksheet;
  private readonly _cells = new Map<number, Cell>();

  constructor(worksheet: Worksheet, rowNumber: number) {
    this._worksheet = worksheet;
    this.number = rowNumber;
  }

  get values(): unknown[] {
    let maxCol = 0;
    for (const col of this._cells.keys()) {
      if (col > maxCol) maxCol = col;
    }
    if (maxCol === 0) return [];
    const out: unknown[] = new Array(maxCol + 1);
    for (const [col, cell] of this._cells.entries()) {
      if (cell.value !== undefined && cell.value !== null) {
        out[col] = cell.value;
      }
    }
    return out;
  }

  getCell(colOrKey: number | string): Cell {
    let colIdx: number;
    if (typeof colOrKey === 'number') {
      colIdx = Math.max(1, Math.floor(colOrKey));
    } else {
      const mapped = this._worksheet._getColumnIndexByKey(colOrKey);
      if (mapped !== undefined) {
        colIdx = mapped;
      } else if (/^[A-Za-z]+$/.test(colOrKey.trim())) {
        colIdx = decodeCol(colOrKey.trim()) + 1;
      } else {
        const coord = splitCellRef(colOrKey.trim());
        colIdx = coord ? coord.col + 1 : 1;
      }
    }

    let cell = this._cells.get(colIdx);
    if (!cell) {
      cell = new Cell(this.number, colIdx, null);
      this._cells.set(colIdx, cell);
    }
    return cell;
  }

  eachCell(callback: (cell: Cell, colNumber: number) => void): void;
  eachCell(
    options: { includeEmpty?: boolean },
    callback: (cell: Cell, colNumber: number) => void
  ): void;
  eachCell(
    optionsOrCb:
      | { includeEmpty?: boolean }
      | ((cell: Cell, colNumber: number) => void),
    maybeCb?: (cell: Cell, colNumber: number) => void
  ): void {
    const includeEmpty =
      typeof optionsOrCb === 'function' ? false : Boolean(optionsOrCb?.includeEmpty);
    const cb = typeof optionsOrCb === 'function' ? optionsOrCb : maybeCb;
    if (!cb) return;

    const cols = Array.from(this._cells.keys()).sort((a, b) => a - b);
    if (includeEmpty) {
      const maxCol = Math.max(
        cols.length > 0 ? cols[cols.length - 1] : 0,
        this._worksheet._columns.length
      );
      for (let c = 1; c <= maxCol; c++) {
        cb(this.getCell(c), c);
      }
      return;
    }

    for (const c of cols) {
      const cell = this._cells.get(c)!;
      if (cell.value !== undefined && cell.value !== null && cell.value !== '') {
        cb(cell, c);
      }
    }
  }

  /** Internal helper for row shifting during insertRow / spliceRows */
  _shiftRowNumber(newRowNumber: number): void {
    this.number = newRowNumber;
    for (const [col, cell] of this._cells.entries()) {
      const shifted = new Cell(newRowNumber, col, cell.value);
      shifted.font = cell.font;
      shifted.fill = cell.fill;
      shifted.border = cell.border;
      shifted.alignment = cell.alignment;
      shifted.numFmt = cell.numFmt;
      this._cells.set(col, shifted);
    }
  }

  /** Internal direct access to populated cells */
  _getPopulatedCells(): Cell[] {
    return Array.from(this._cells.entries())
      .sort(([a], [b]) => a - b)
      .map(([, cell]) => cell);
  }
}

export class Worksheet {
  public readonly id: number;
  public name: string;
  public views: WorksheetView[];
  public _columns: ColumnDef[] = [];
  public _merges: string[] = [];
  private readonly _rows = new Map<number, Row>();
  private readonly _columnKeyMap = new Map<string, number>();

  constructor(id: number, name: string, options?: WorksheetAddOptions) {
    this.id = id;
    this.name = name;
    this.views = Array.isArray(options?.views) ? options.views : [{ showGridLines: true }];
  }

  get columns(): ColumnDef[] {
    return this._columns;
  }

  set columns(cols: ColumnDef[]) {
    this._columns = Array.isArray(cols) ? cols.map((c) => ({ ...c })) : [];
    this._columnKeyMap.clear();

    let hasAnyHeader = false;
    this._columns.forEach((col, idx) => {
      const colNumber = idx + 1;
      if (col.key && isSafeKey(col.key)) {
        this._columnKeyMap.set(col.key, colNumber);
      }
      if (col.header !== undefined) {
        hasAnyHeader = true;
      }
    });

    if (hasAnyHeader) {
      const headerRow = this.getRow(1);
      this._columns.forEach((col, idx) => {
        if (col.header !== undefined) {
          headerRow.getCell(idx + 1).value = col.header;
        }
      });
    }
  }

  get rowCount(): number {
    let maxRow = 0;
    for (const r of this._rows.keys()) {
      if (r > maxRow) maxRow = r;
    }
    return maxRow;
  }

  _getColumnIndexByKey(key: string): number | undefined {
    return this._columnKeyMap.get(key);
  }

  getRow(rowNumber: number): Row {
    const rNum = Math.max(1, Math.floor(rowNumber));
    let row = this._rows.get(rNum);
    if (!row) {
      row = new Row(this, rNum);
      this._rows.set(rNum, row);
    }
    return row;
  }

  getCell(refOrRow: string | number, col?: number): Cell {
    if (typeof refOrRow === 'number') {
      return this.getRow(refOrRow).getCell(col ?? 1);
    }
    const coord = splitCellRef(refOrRow.trim());
    if (!coord) {
      throw new Error(`Invalid cell reference: ${refOrRow}`);
    }
    return this.getRow(coord.row + 1).getCell(coord.col + 1);
  }

  mergeCells(
    rangeOrStartRow: string | number,
    startCol?: number,
    endRow?: number,
    endCol?: number
  ): void {
    let normalized: string;
    if (typeof rangeOrStartRow === 'string') {
      normalized = parseCellRange(rangeOrStartRow);
    } else if (startCol !== undefined && endRow !== undefined && endCol !== undefined) {
      normalized = `${encodeCol(startCol - 1)}${rangeOrStartRow}:${encodeCol(endCol - 1)}${endRow}`;
    } else {
      return;
    }
    if (!this._merges.includes(normalized)) {
      this._merges.push(normalized);
    }
  }

  addRow(data: unknown[] | Record<string, unknown>): Row {
    const nextRow = this.rowCount + 1;
    return this._writeRowAt(nextRow, data);
  }

  insertRow(rowNumber: number, data: unknown[] | Record<string, unknown>): Row {
    const targetRow = Math.max(1, Math.floor(rowNumber));
    const sortedRows = Array.from(this._rows.entries())
      .filter(([r]) => r >= targetRow)
      .sort(([a], [b]) => b - a);

    for (const [oldNum, rowObj] of sortedRows) {
      this._rows.delete(oldNum);
      const nextNum = oldNum + 1;
      rowObj._shiftRowNumber(nextNum);
      this._rows.set(nextNum, rowObj);
    }

    return this._writeRowAt(targetRow, data);
  }

  spliceRows(start: number, deleteCount: number, ...inserts: unknown[][]): void {
    const startRow = Math.max(1, Math.floor(start));
    const delCount = Math.max(0, Math.floor(deleteCount));
    const insertCount = inserts.length;
    const delta = insertCount - delCount;

    // Remove deleted range
    for (let r = startRow; r < startRow + delCount; r++) {
      this._rows.delete(r);
    }

    // Shift trailing rows
    if (delta !== 0) {
      const trailing = Array.from(this._rows.entries())
        .filter(([r]) => r >= startRow + delCount)
        .sort(([a], [b]) => (delta > 0 ? b - a : a - b));

      for (const [oldNum, rowObj] of trailing) {
        this._rows.delete(oldNum);
        const nextNum = oldNum + delta;
        if (nextNum >= 1) {
          rowObj._shiftRowNumber(nextNum);
          this._rows.set(nextNum, rowObj);
        }
      }
    }

    // Write inserted rows if any
    inserts.forEach((vals, idx) => {
      this._writeRowAt(startRow + idx, vals);
    });
  }

  eachRow(callback: (row: Row, rowNumber: number) => void): void;
  eachRow(
    options: { includeEmpty?: boolean },
    callback: (row: Row, rowNumber: number) => void
  ): void;
  eachRow(
    optionsOrCb:
      | { includeEmpty?: boolean }
      | ((row: Row, rowNumber: number) => void),
    maybeCb?: (row: Row, rowNumber: number) => void
  ): void {
    const includeEmpty =
      typeof optionsOrCb === 'function' ? false : Boolean(optionsOrCb?.includeEmpty);
    const cb = typeof optionsOrCb === 'function' ? optionsOrCb : maybeCb;
    if (!cb) return;

    const maxRow = this.rowCount;
    if (includeEmpty) {
      for (let r = 1; r <= maxRow; r++) {
        cb(this.getRow(r), r);
      }
      return;
    }

    const rowNums = Array.from(this._rows.keys()).sort((a, b) => a - b);
    for (const r of rowNums) {
      const row = this._rows.get(r)!;
      cb(row, r);
    }
  }

  _getSortedRowEntries(): Array<[number, Row]> {
    return Array.from(this._rows.entries()).sort(([a], [b]) => a - b);
  }

  private _writeRowAt(rowNumber: number, data: unknown[] | Record<string, unknown>): Row {
    const row = new Row(this, rowNumber);
    this._rows.set(rowNumber, row);

    if (Array.isArray(data)) {
      data.forEach((val, idx) => {
        if (val !== undefined && val !== null) {
          row.getCell(idx + 1).value = val as CellValue;
        }
      });
      return row;
    }

    if (data && typeof data === 'object') {
      for (const [key, val] of Object.entries(data)) {
        if (!isSafeKey(key)) continue;
        let colIdx = this._columnKeyMap.get(key);
        if (colIdx === undefined) {
          colIdx = this._columns.length + 1;
          this._columns.push({ key, header: key });
          this._columnKeyMap.set(key, colIdx);
        }
        if (val !== undefined && val !== null) {
          row.getCell(colIdx).value = val as CellValue;
        }
      }
    }

    return row;
  }
}

// ============================================================================
// OOXML Style Registry (Builds Real xl/styles.xml with Deduplicated cellXfs)
// ============================================================================

class StyleRegistry {
  private readonly numFmts: Array<{ id: number; code: string }> = [];
  private readonly numFmtIndex = new Map<string, number>();

  private readonly fonts: string[] = [
    '<font><sz val="11"/><name val="Calibri"/></font>',
  ];
  private readonly fontIndex = new Map<string, number>();

  // OOXML requires fills[0] = none and fills[1] = gray125
  private readonly fills: string[] = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
  ];
  private readonly fillIndex = new Map<string, number>();

  private readonly borders: string[] = [
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
  ];
  private readonly borderIndex = new Map<string, number>();

  private readonly cellXfs: string[] = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  ];
  private readonly xfIndex = new Map<string, number>();

  private registerNumFmt(code?: string): number {
    if (!code) return 0;
    const existing = this.numFmtIndex.get(code);
    if (existing !== undefined) return existing;
    const id = 164 + this.numFmts.length;
    this.numFmts.push({ id, code });
    this.numFmtIndex.set(code, id);
    return id;
  }

  private registerFont(font?: CellFont): number {
    if (!font) return 0;
    const bold = font.bold ? '<b/>' : '';
    const italic = font.italic ? '<i/>' : '';
    const underline = font.underline ? '<u/>' : '';
    const sz = `<sz val="${Number(font.size || 11)}"/>`;
    const color = font.color?.argb ? `<color rgb="${normalizeArgb(font.color.argb)}"/>` : '';
    const name = `<name val="${escapeXml(font.name || 'Calibri')}"/>`;
    const xml = `<font>${bold}${italic}${underline}${sz}${color}${name}</font>`;
    const existing = this.fontIndex.get(xml);
    if (existing !== undefined) return existing;
    const idx = this.fonts.length;
    this.fonts.push(xml);
    this.fontIndex.set(xml, idx);
    return idx;
  }

  private registerFill(fill?: CellFill): number {
    if (!fill || !fill.fgColor?.argb) return 0;
    const pattern = escapeXml(fill.pattern || 'solid');
    const fg = normalizeArgb(fill.fgColor.argb);
    const bg = fill.bgColor?.argb ? `<bgColor rgb="${normalizeArgb(fill.bgColor.argb)}"/>` : '<bgColor indexed="64"/>';
    const xml = `<fill><patternFill patternType="${pattern}"><fgColor rgb="${fg}"/>${bg}</patternFill></fill>`;
    const existing = this.fillIndex.get(xml);
    if (existing !== undefined) return existing;
    const idx = this.fills.length;
    this.fills.push(xml);
    this.fillIndex.set(xml, idx);
    return idx;
  }

  private registerBorder(border?: CellBorder): number {
    if (!border) return 0;
    const sideXml = (side: 'left' | 'right' | 'top' | 'bottom', edge?: BorderEdge): string => {
      if (!edge || !edge.style) return `<${side}/>`;
      const color = edge.color?.argb ? `<color rgb="${normalizeArgb(edge.color.argb)}"/>` : '';
      return `<${side} style="${escapeXml(edge.style)}">${color}</${side}>`;
    };
    const xml =
      `<border>` +
      sideXml('left', border.left) +
      sideXml('right', border.right) +
      sideXml('top', border.top) +
      sideXml('bottom', border.bottom) +
      `<diagonal/>` +
      `</border>`;
    const existing = this.borderIndex.get(xml);
    if (existing !== undefined) return existing;
    const idx = this.borders.length;
    this.borders.push(xml);
    this.borderIndex.set(xml, idx);
    return idx;
  }

  registerCellStyle(cell: Cell): number {
    if (!cell.font && !cell.fill && !cell.border && !cell.alignment && !cell.numFmt) {
      return 0;
    }
    const numFmtId = this.registerNumFmt(cell.numFmt);
    const fontId = this.registerFont(cell.font);
    const fillId = this.registerFill(cell.fill);
    const borderId = this.registerBorder(cell.border);

    let alignmentXml = '';
    if (cell.alignment) {
      const attrs: string[] = [];
      if (cell.alignment.horizontal) {
        attrs.push(`horizontal="${escapeXml(cell.alignment.horizontal)}"`);
      }
      if (cell.alignment.vertical) {
        attrs.push(`vertical="${escapeXml(cell.alignment.vertical)}"`);
      }
      if (cell.alignment.wrapText) {
        attrs.push(`wrapText="1"`);
      }
      if (attrs.length > 0) {
        alignmentXml = `<alignment ${attrs.join(' ')}/>`;
      }
    }

    const xfAttrs = [
      `numFmtId="${numFmtId}"`,
      `fontId="${fontId}"`,
      `fillId="${fillId}"`,
      `borderId="${borderId}"`,
      `xfId="0"`,
      numFmtId > 0 ? `applyNumberFormat="1"` : '',
      fontId > 0 ? `applyFont="1"` : '',
      fillId > 0 ? `applyFill="1"` : '',
      borderId > 0 ? `applyBorder="1"` : '',
      alignmentXml ? `applyAlignment="1"` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const xml = alignmentXml ? `<xf ${xfAttrs}>${alignmentXml}</xf>` : `<xf ${xfAttrs}/>`;
    const existing = this.xfIndex.get(xml);
    if (existing !== undefined) return existing;
    const idx = this.cellXfs.length;
    this.cellXfs.push(xml);
    this.xfIndex.set(xml, idx);
    return idx;
  }

  toXml(): string {
    const numFmtsXml =
      this.numFmts.length > 0
        ? `<numFmts count="${this.numFmts.length}">` +
          this.numFmts
            .map((nf) => `<numFmt numFmtId="${nf.id}" formatCode="${escapeXml(nf.code)}"/>`)
            .join('') +
          `</numFmts>`
        : '';

    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      numFmtsXml +
      `<fonts count="${this.fonts.length}">${this.fonts.join('')}</fonts>` +
      `<fills count="${this.fills.length}">${this.fills.join('')}</fills>` +
      `<borders count="${this.borders.length}">${this.borders.join('')}</borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="${this.cellXfs.length}">${this.cellXfs.join('')}</cellXfs>` +
      `</styleSheet>`
    );
  }
}

// ============================================================================
// OOXML Worksheet XML Serializer & Parser
// ============================================================================

function serializeCellXml(cell: Cell, styleId: number): string {
  const sAttr = styleId > 0 ? ` s="${styleId}"` : '';
  const v = cell.value;

  if (v === null || v === undefined || v === '') {
    return styleId > 0 ? `<c r="${cell.address}"${sAttr}/>` : '';
  }

  if (typeof v === 'object' && !(v instanceof Date) && 'formula' in v) {
    const rawFormula = String(v.formula || '').trim();
    const cleanFormula = rawFormula.startsWith('=') ? rawFormula.slice(1) : rawFormula;
    const fTag = `<f>${escapeXml(cleanFormula)}</f>`;
    const res = v.result;
    if (res === undefined || res === null) {
      return `<c r="${cell.address}"${sAttr}>${fTag}</c>`;
    }
    if (typeof res === 'number' && Number.isFinite(res)) {
      return `<c r="${cell.address}"${sAttr}>${fTag}<v>${res}</v></c>`;
    }
    if (typeof res === 'boolean') {
      return `<c r="${cell.address}"${sAttr} t="b">${fTag}<v>${res ? 1 : 0}</v></c>`;
    }
    return `<c r="${cell.address}"${sAttr} t="str">${fTag}<v>${escapeXml(String(res))}</v></c>`;
  }

  if (typeof v === 'number' && Number.isFinite(v)) {
    return `<c r="${cell.address}"${sAttr} t="n"><v>${v}</v></c>`;
  }

  if (typeof v === 'boolean') {
    return `<c r="${cell.address}"${sAttr} t="b"><v>${v ? 1 : 0}</v></c>`;
  }

  if (v instanceof Date) {
    return `<c r="${cell.address}"${sAttr} t="inlineStr"><is><t>${escapeXml(v.toISOString().slice(0, 10))}</t></is></c>`;
  }

  let textVal: string;
  if (typeof v === 'object' && 'richText' in v && Array.isArray(v.richText)) {
    textVal = v.richText.map((rt) => rt.text || '').join('');
  } else if (typeof v === 'object' && 'text' in v) {
    textVal = String(v.text || '');
  } else {
    textVal = String(v);
  }

  return `<c r="${cell.address}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(textVal)}</t></is></c>`;
}

function buildWorksheetXml(ws: Worksheet, styles: StyleRegistry, isFirstSheet: boolean): string {
  const view = ws.views?.[0];
  const showGridLines = view?.showGridLines !== false ? '1' : '0';
  let paneXml = '';
  if (view?.state === 'frozen') {
    const ySplit = Number(view.ySplit || 0);
    const xSplit = Number(view.xSplit || 0);
    const topLeftCell =
      view.topLeftCell || `${encodeCol(xSplit)}${ySplit + 1}`;
    const activePane =
      view.activePane || (ySplit > 0 && xSplit > 0 ? 'bottomRight' : ySplit > 0 ? 'bottomLeft' : 'topRight');
    const attrs = [
      xSplit > 0 ? `xSplit="${xSplit}"` : '',
      ySplit > 0 ? `ySplit="${ySplit}"` : '',
      `topLeftCell="${escapeXml(topLeftCell)}"`,
      `activePane="${escapeXml(activePane)}"`,
      `state="frozen"`,
    ]
      .filter(Boolean)
      .join(' ');
    paneXml = `<pane ${attrs}/>`;
  }

  const sheetViewsXml =
    `<sheetViews>` +
    `<sheetView ${isFirstSheet ? 'tabSelected="1" ' : ''}showGridLines="${showGridLines}" workbookViewId="0">` +
    paneXml +
    `</sheetView>` +
    `</sheetViews>`;

  let colsXml = '';
  if (ws._columns.length > 0) {
    const colItems = ws._columns
      .map((col, idx) => {
        const width = Math.max(6, Number(col?.width ?? 12));
        return `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`;
      })
      .join('');
    colsXml = `<cols>${colItems}</cols>`;
  }

  const rowStrings: string[] = [];
  for (const [rowNum, row] of ws._getSortedRowEntries()) {
    const cellsXml: string[] = [];
    for (const cell of row._getPopulatedCells()) {
      const styleId = styles.registerCellStyle(cell);
      const cellXml = serializeCellXml(cell, styleId);
      if (cellXml) cellsXml.push(cellXml);
    }
    const htAttr =
      typeof row.height === 'number' && row.height > 0
        ? ` ht="${row.height}" customHeight="1"`
        : '';
    if (cellsXml.length > 0 || htAttr) {
      rowStrings.push(`<row r="${rowNum}"${htAttr}>${cellsXml.join('')}</row>`);
    }
  }

  const mergesXml =
    ws._merges.length > 0
      ? `<mergeCells count="${ws._merges.length}">` +
        ws._merges.map((ref) => `<mergeCell ref="${escapeXml(ref)}"/>`).join('') +
        `</mergeCells>`
      : '';

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    sheetViewsXml +
    colsXml +
    `<sheetData>${rowStrings.join('')}</sheetData>` +
    mergesXml +
    `</worksheet>`
  );
}

function populateWorksheetFromXml(ws: Worksheet, xml: string, sharedStrings: string[]): void {
  // Parse column widths
  const colsStart = xml.indexOf('<cols');
  const colsEnd = colsStart !== -1 ? xml.indexOf('</cols>', colsStart) : -1;
  if (colsStart !== -1 && colsEnd !== -1) {
    const colsSlice = xml.slice(colsStart, colsEnd);
    const parsedCols: ColumnDef[] = [];
    let cPos = 0;
    while (true) {
      const colStart = colsSlice.indexOf('<col', cPos);
      if (colStart === -1) break;
      const colEnd = colsSlice.indexOf('>', colStart);
      if (colEnd === -1) break;
      const colTag = colsSlice.slice(colStart, colEnd + 1);
      const min = Math.max(1, Number(extractXmlAttr(colTag, 'min') || 1));
      const max = Math.max(min, Number(extractXmlAttr(colTag, 'max') || min));
      const width = Number(extractXmlAttr(colTag, 'width') || 12);
      for (let i = min; i <= max; i++) {
        parsedCols[i - 1] = { width };
      }
      cPos = colEnd + 1;
    }
    if (parsedCols.length > 0) {
      ws._columns = parsedCols.map((c) => c || { width: 12 });
    }
  }

  // Parse rows & cells (preserving formulas + cached results)
  let rowPos = 0;
  let autoRowNum = 1;
  while (true) {
    const rowStart = xml.indexOf('<row', rowPos);
    if (rowStart === -1) break;
    const rowOpenEnd = xml.indexOf('>', rowStart);
    if (rowOpenEnd === -1) break;

    if (xml.charCodeAt(rowOpenEnd - 1) === 47) {
      autoRowNum++;
      rowPos = rowOpenEnd + 1;
      continue;
    }

    const rowClose = xml.indexOf('</row>', rowOpenEnd);
    if (rowClose === -1) break;

    const rowTag = xml.slice(rowStart, rowOpenEnd + 1);
    const rAttr = extractXmlAttr(rowTag, 'r');
    const rNum = rAttr && Number.isFinite(Number(rAttr)) ? Math.max(1, Number(rAttr)) : autoRowNum;
    autoRowNum = rNum + 1;

    const rowObj = ws.getRow(rNum);
    const htAttr = extractXmlAttr(rowTag, 'ht');
    if (htAttr && Number.isFinite(Number(htAttr))) {
      rowObj.height = Number(htAttr);
    }

    const rowInner = xml.slice(rowOpenEnd + 1, rowClose);
    let cPos = 0;
    let autoColNum = 1;
    while (true) {
      const cStart = rowInner.indexOf('<c', cPos);
      if (cStart === -1) break;
      const nextCh = rowInner.charAt(cStart + 2);
      if (nextCh !== '>' && nextCh !== ' ' && nextCh !== '/') {
        cPos = cStart + 2;
        continue;
      }
      const cOpenEnd = rowInner.indexOf('>', cStart);
      if (cOpenEnd === -1) break;

      const cTag = rowInner.slice(cStart, cOpenEnd + 1);
      const cellRef = extractXmlAttr(cTag, 'r');
      const cellType = extractXmlAttr(cTag, 't') || 'n';
      const coord = cellRef ? splitCellRef(cellRef) : null;
      const colNum = coord ? coord.col + 1 : autoColNum;
      autoColNum = colNum + 1;

      if (rowInner.charCodeAt(cOpenEnd - 1) === 47) {
        cPos = cOpenEnd + 1;
        continue;
      }

      const cClose = rowInner.indexOf('</c>', cOpenEnd);
      if (cClose === -1) break;
      const cInner = rowInner.slice(cOpenEnd + 1, cClose);

      // Extract optional formula <f>...</f>
      let formulaStr: string | undefined;
      const fStart = cInner.indexOf('<f');
      if (fStart !== -1) {
        const fOpenEnd = cInner.indexOf('>', fStart);
        const fClose = fOpenEnd !== -1 ? cInner.indexOf('</f>', fOpenEnd) : -1;
        if (fOpenEnd !== -1 && fClose !== -1) {
          formulaStr = unescapeXml(cInner.slice(fOpenEnd + 1, fClose));
        }
      }

      let parsedValue: CellValue = '';
      if (cellType === 'inlineStr') {
        const tParts: string[] = [];
        let tPos = 0;
        while (true) {
          const tStart = cInner.indexOf('<t', tPos);
          if (tStart === -1) break;
          const chAfter = cInner.charAt(tStart + 2);
          if (chAfter !== '>' && chAfter !== ' ') {
            tPos = tStart + 2;
            continue;
          }
          const tOpenEnd = cInner.indexOf('>', tStart);
          const tEnd = cInner.indexOf('</t>', tOpenEnd);
          if (tOpenEnd === -1 || tEnd === -1) break;
          tParts.push(unescapeXml(cInner.slice(tOpenEnd + 1, tEnd)));
          tPos = tEnd + 4;
        }
        parsedValue = tParts.join('');
      } else {
        const vStart = cInner.indexOf('<v>');
        const vEnd = vStart !== -1 ? cInner.indexOf('</v>', vStart + 3) : -1;
        const rawV = vStart !== -1 && vEnd !== -1 ? unescapeXml(cInner.slice(vStart + 3, vEnd)) : '';
        if (cellType === 's') {
          const sIdx = Number(rawV);
          parsedValue = Number.isFinite(sIdx) && sharedStrings[sIdx] !== undefined ? sharedStrings[sIdx] : '';
        } else if (cellType === 'b') {
          parsedValue = rawV === '1' || rawV.toLowerCase() === 'true';
        } else if (cellType === 'str' || cellType === 'e') {
          parsedValue = rawV;
        } else {
          const num = Number(rawV);
          parsedValue = rawV !== '' && Number.isFinite(num) ? num : rawV;
        }
      }

      if (formulaStr !== undefined) {
        rowObj.getCell(colNum).value = {
          formula: formulaStr,
          result: parsedValue as string | number | boolean,
        };
      } else {
        rowObj.getCell(colNum).value = parsedValue;
      }

      cPos = cClose + 4;
    }

    rowPos = rowClose + 6;
  }

  // Parse merged cells
  const mergeStart = xml.indexOf('<mergeCells');
  const mergeEnd = mergeStart !== -1 ? xml.indexOf('</mergeCells>', mergeStart) : -1;
  if (mergeStart !== -1 && mergeEnd !== -1) {
    const slice = xml.slice(mergeStart, mergeEnd);
    let mPos = 0;
    while (true) {
      const s = slice.indexOf('<mergeCell', mPos);
      if (s === -1) break;
      const e = slice.indexOf('>', s);
      if (e === -1) break;
      const ref = extractXmlAttr(slice.slice(s, e + 1), 'ref');
      if (ref) ws.mergeCells(ref);
      mPos = e + 1;
    }
  }
}

export class Workbook {
  public creator = 'CIOB GMAO Nexus';
  public lastModifiedBy = 'CIOB GMAO Nexus';
  public created: Date = new Date();
  public modified: Date = new Date();
  private _worksheets: Worksheet[] = [];
  private _nextSheetId = 1;

  public readonly xlsx = {
    writeBuffer: async (): Promise<ArrayBuffer> => {
      return this._serializeToArrayBuffer();
    },
    load: async (input: ArrayBuffer | Uint8Array): Promise<Workbook> => {
      this._loadFromBuffer(input);
      return this;
    },
  };

  get worksheets(): Worksheet[] {
    return [...this._worksheets];
  }

  addWorksheet(name?: string, options?: WorksheetAddOptions): Worksheet {
    const cleanName = String(name || `Sheet${this._nextSheetId}`).trim();
    if (!isSafeKey(cleanName)) {
      throw new Error(`Invalid worksheet name: ${cleanName}`);
    }
    const existing = this._worksheets.find((w) => w.name === cleanName);
    if (existing) return existing;

    const ws = new Worksheet(this._nextSheetId++, cleanName, options);
    this._worksheets.push(ws);
    return ws;
  }

  getWorksheet(nameOrId: string | number): Worksheet | undefined {
    if (typeof nameOrId === 'number') {
      return this._worksheets.find((w) => w.id === nameOrId);
    }
    return this._worksheets.find((w) => w.name === nameOrId);
  }

  eachSheet(callback: (worksheet: Worksheet, id: number) => void): void {
    for (const ws of this._worksheets) {
      callback(ws, ws.id);
    }
  }

  private _serializeToArrayBuffer(): ArrayBuffer {
    const sheets =
      this._worksheets.length > 0
        ? this._worksheets
        : [new Worksheet(1, 'Sheet1')];

    const styles = new StyleRegistry();
    const zipFiles: ZipFileInput[] = [];

    const contentTypesOverrides = sheets
      .map(
        (_, idx) =>
          `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join('');

    const contentTypesXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      contentTypesOverrides +
      `</Types>`;

    const rootRelsXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
      `</Relationships>`;

    const createdIso = (this.created instanceof Date ? this.created : new Date()).toISOString();
    const modifiedIso = (this.modified instanceof Date ? this.modified : new Date()).toISOString();
    const coreXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:creator>${escapeXml(this.creator || 'CIOB GMAO Nexus')}</dc:creator>` +
      `<cp:lastModifiedBy>${escapeXml(this.lastModifiedBy || 'CIOB GMAO Nexus')}</cp:lastModifiedBy>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${createdIso}</dcterms:created>` +
      `<dcterms:modified xsi:type="dcterms:W3CDTF">${modifiedIso}</dcterms:modified>` +
      `</cp:coreProperties>`;

    const workbookSheetsXml = sheets
      .map(
        (ws, idx) =>
          `<sheet name="${escapeXml(ws.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
      )
      .join('');

    const workbookXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets>${workbookSheetsXml}</sheets>` +
      `</workbook>`;

    const workbookRelsItems = sheets
      .map(
        (_, idx) =>
          `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
      )
      .join('');

    const stylesRelId = `rId${sheets.length + 1}`;
    const workbookRelsXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      workbookRelsItems +
      `<Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`;

    const sheetEntries: ZipFileInput[] = sheets.map((ws, idx) => ({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      data: textEncoder.encode(buildWorksheetXml(ws, styles, idx === 0)),
    }));

    zipFiles.push(
      { name: '[Content_Types].xml', data: textEncoder.encode(contentTypesXml) },
      { name: '_rels/.rels', data: textEncoder.encode(rootRelsXml) },
      { name: 'docProps/core.xml', data: textEncoder.encode(coreXml) },
      { name: 'xl/workbook.xml', data: textEncoder.encode(workbookXml) },
      { name: 'xl/_rels/workbook.xml.rels', data: textEncoder.encode(workbookRelsXml) },
      { name: 'xl/styles.xml', data: textEncoder.encode(styles.toXml()) },
      ...sheetEntries
    );

    const zipBytes = createZipArchive(zipFiles);
    return zipBytes.buffer.slice(
      zipBytes.byteOffset,
      zipBytes.byteOffset + zipBytes.byteLength
    ) as ArrayBuffer;
  }

  private _loadFromBuffer(input: ArrayBuffer | Uint8Array): void {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const zipEntries = readZipArchive(bytes);
    const decoder = new TextDecoder('utf-8');

    const getEntryText = (targetPath: string): string | undefined => {
      const norm = targetPath.replace(/^\/+/, '');
      const direct = zipEntries.get(norm);
      if (direct) return decoder.decode(direct);
      const lower = norm.toLowerCase();
      for (const [k, v] of zipEntries.entries()) {
        if (k.replace(/^\/+/, '').toLowerCase() === lower) {
          return decoder.decode(v);
        }
      }
      return undefined;
    };

    const workbookXml = getEntryText('xl/workbook.xml');
    if (!workbookXml) {
      throw new Error('Fichier xl/workbook.xml manquant dans le classeur XLSX');
    }

    const sharedStringsXml = getEntryText('xl/sharedStrings.xml');
    const sharedStrings = sharedStringsXml ? parseSharedStringsXml(sharedStringsXml) : [];

    const relMap = new Map<string, string>();
    const workbookRelsXml = getEntryText('xl/_rels/workbook.xml.rels') || '';
    let relPos = 0;
    while (true) {
      const rStart = workbookRelsXml.indexOf('<Relationship', relPos);
      if (rStart === -1) break;
      const rEnd = workbookRelsXml.indexOf('>', rStart);
      if (rEnd === -1) break;
      const rTag = workbookRelsXml.slice(rStart, rEnd + 1);
      const id = extractXmlAttr(rTag, 'Id');
      const target = extractXmlAttr(rTag, 'Target');
      if (id && target) {
        const normalizedTarget = target.startsWith('/')
          ? target.slice(1)
          : target.startsWith('xl/')
            ? target
            : `xl/${target.replace(/^\.\//, '')}`;
        relMap.set(id, normalizedTarget);
      }
      relPos = rEnd + 1;
    }

    this._worksheets = [];
    this._nextSheetId = 1;

    let sPos = 0;
    let sheetFallbackIndex = 1;
    while (true) {
      const sStart = workbookXml.indexOf('<sheet', sPos);
      if (sStart === -1) break;
      const nextCh = workbookXml.charAt(sStart + 6);
      if (nextCh !== ' ' && nextCh !== '>' && nextCh !== '/') {
        sPos = sStart + 6;
        continue;
      }
      const sEnd = workbookXml.indexOf('>', sStart);
      if (sEnd === -1) break;
      const sTag = workbookXml.slice(sStart, sEnd + 1);
      const sheetName = extractXmlAttr(sTag, 'name') || `Sheet${sheetFallbackIndex}`;
      const rId = extractXmlAttr(sTag, 'r:id') || extractXmlAttr(sTag, 'id');
      const targetPath =
        (rId && relMap.get(rId)) || `xl/worksheets/sheet${sheetFallbackIndex}.xml`;
      sheetFallbackIndex++;

      if (isSafeKey(sheetName)) {
        const ws = this.addWorksheet(sheetName);
        const wsXml = getEntryText(targetPath);
        if (wsXml) {
          populateWorksheetFromXml(ws, wsXml, sharedStrings);
        }
      }
      sPos = sEnd + 1;
    }
  }
}

type WorkbookInstance = Workbook;
type WorksheetInstance = Worksheet;
type RowInstance = Row;
type CellInstance = Cell;

export class ExcelJS {
  static Workbook = Workbook;
}

// Type-level namespace merging so `ExcelJS.Workbook` and `ExcelJS.CellValue` work cleanly
export namespace ExcelJS {
  export type Workbook = WorkbookInstance;
  export type Worksheet = WorksheetInstance;
  export type Row = RowInstance;
  export type Cell = CellInstance;
  export type CellValue =
    | null
    | undefined
    | string
    | number
    | boolean
    | Date
    | FormulaCellValue
    | RichTextCellValue
    | HyperlinkCellValue;
}

export default ExcelJS;
