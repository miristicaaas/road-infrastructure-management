/**
 * Penulis lembar Excel bergaya (murni tanpa DOM) untuk formulir dinas yang memiliki
 * header bertingkat, sel gabungan, garis tabel, format angka, dan rumus.
 *
 * Gaya sel ditulis sebagai objek biasa; gaya yang sama otomatis dipakai bersama:
 *   { font, size, bold, format, h, v, wrap, border: { left, right, top, bottom } }
 */
import { columnName, escapeXml, packageXlsxEntries } from './table.js';

const FIRST_CUSTOM_FORMAT_ID = 164;

function createStyleRegistry(baseFont) {
  const register = (list) => (xml) => {
    const found = list.indexOf(xml);
    return found >= 0 ? found : list.push(xml) - 1;
  };
  const fonts = [];
  const borders = [];
  const formats = [];
  const xfs = [];
  const addFont = register(fonts);
  const addBorder = register(borders);
  const addFormat = register(formats);
  const addXf = register(xfs);

  const fontXml = ({ font = baseFont.font, size = baseFont.size, bold = false } = {}) =>
    `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="FF000000"/><name val="${escapeXml(font)}"/></font>`;
  const borderXml = (border = {}) => `<border>${['left', 'right', 'top', 'bottom'].map((side) => (border[side]
    ? `<${side} style="${border[side]}"><color indexed="64"/></${side}>`
    : `<${side}/>`)).join('')}<diagonal/></border>`;

  addFont(fontXml());
  addBorder(borderXml());
  addXf('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>');

  return {
    indexOf(style) {
      if (!style) return 0;
      const formatId = !style.format || style.format === 'General'
        ? 0
        : FIRST_CUSTOM_FORMAT_ID + addFormat(style.format);
      const alignment = [
        style.h ? `horizontal="${style.h}"` : '',
        style.v ? `vertical="${style.v}"` : '',
        style.wrap ? 'wrapText="1"' : '',
      ].filter(Boolean).join(' ');
      return addXf(`<xf numFmtId="${formatId}" fontId="${addFont(fontXml(style))}" fillId="0" borderId="${addBorder(borderXml(style.border))}" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">${alignment ? `<alignment ${alignment}/>` : ''}</xf>`);
    },
    toXml() {
      const wrap = (tag, items) => `<${tag} count="${items.length}">${items.join('')}</${tag}>`;
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        + (formats.length
          ? wrap('numFmts', formats.map((code, i) => `<numFmt numFmtId="${FIRST_CUSTOM_FORMAT_ID + i}" formatCode="${escapeXml(code)}"/>`))
          : '')
        + wrap('fonts', fonts)
        + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
        + wrap('borders', borders)
        + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        + wrap('cellXfs', xfs)
        + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
        + '</styleSheet>';
    },
  };
}

function cellXml(address, cell, styleIndex) {
  const attrs = `r="${address}"${styleIndex ? ` s="${styleIndex}"` : ''}`;
  const { value, formula } = cell;
  const isNumber = typeof value === 'number' && Number.isFinite(value);
  if (formula) return `<c ${attrs}><f>${escapeXml(formula)}</f>${isNumber ? `<v>${value}</v>` : ''}</c>`;
  if (value === null || value === undefined || value === '') return `<c ${attrs}/>`;
  if (isNumber) return `<c ${attrs}><v>${value}</v></c>`;
  return `<c ${attrs} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

/**
 * @param {object} sheet
 * @param {string} sheet.name nama lembar kerja
 * @param {number[]} sheet.widths lebar tiap kolom mulai dari A
 * @param {{ height?: number, cells: ({ value?: any, formula?: string, style?: object } | null)[] }[]} sheet.rows
 * @param {string[]} [sheet.merges] daftar rentang sel gabungan, mis. "A6:C8"
 * @param {number} [sheet.headerEndRow] baris terakhir header (dibekukan & diulang saat dicetak)
 * @param {number} [sheet.headerStartRow] baris pertama header yang diulang saat dicetak
 */
export function buildSheetXlsxEntries({ name, widths, rows, merges = [], headerStartRow = 0, headerEndRow = 0, baseFont = { font: 'Calibri', size: 11 } }) {
  const styles = createStyleRegistry(baseFont);
  const rowsXml = rows.map(({ height, cells }, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const heightAttr = height ? ` ht="${height}" customHeight="1"` : '';
    return `<row r="${rowNumber}"${heightAttr}>${cells.map((cell, colIndex) => (cell
      ? cellXml(`${columnName(colIndex)}${rowNumber}`, cell, styles.indexOf(cell.style))
      : '')).join('')}</row>`;
  }).join('');

  const pane = headerEndRow
    ? `<pane ySplit="${headerEndRow}" topLeftCell="A${headerEndRow + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${headerEndRow + 1}" sqref="A${headerEndRow + 1}"/>`
    : '';
  const body = '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
    + `<sheetViews><sheetView tabSelected="1" workbookViewId="0">${pane}</sheetView></sheetViews>`
    + '<sheetFormatPr defaultRowHeight="15"/>'
    + `<cols>${widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${rowsXml}</sheetData>`
    + (merges.length ? `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>` : '')
    + '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>'
    + '<pageSetup orientation="landscape" fitToHeight="0"/>';
  const definedNamesXml = headerStartRow && headerEndRow
    ? `<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${escapeXml(name)}'!$${headerStartRow}:$${headerEndRow}</definedName></definedNames>`
    : '';
  return packageXlsxEntries(name, styles.toXml(), body, { definedNamesXml });
}
