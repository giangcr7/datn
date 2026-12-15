import ExcelJS from 'exceljs';
import { reportTime, type ReportDocument } from './report-document';

export async function exportReportXlsx(document: ReportDocument) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = document.institutionName;
  workbook.created = new Date(document.generatedAt);
  for (const table of document.tables) {
    const sheet = workbook.addWorksheet(table.name, {
      views: [{ state: 'frozen', ySplit: 6 }],
      pageSetup: {
        paperSize: 9,
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: '6:6',
      },
    });
    sheet.columns = table.widths.map((width) => ({ width }));
    sheet.addRows([
      [document.institutionName],
      ['Thời điểm xuất', reportTime(document.generatedAt) + ' (giờ Việt Nam)'],
      ['Điều kiện lọc', document.filters],
      ['Tổng số văn bằng', document.total],
      [],
      table.headers,
      ...table.rows,
    ]);
    for (const rowIndex of [1]) {
      sheet.mergeCells(rowIndex, 1, rowIndex, table.headers.length);
      sheet.getRow(rowIndex).font = {
        name: 'Arial',
        size: 12,
        bold: true,
        color: { argb: 'FF17395C' },
      };
      sheet.getRow(rowIndex).height = 30;
    }
    sheet.mergeCells(3, 2, 3, table.headers.length);
    sheet.getRow(3).height = Math.max(
      32,
      Math.ceil(document.filters.length / 110) * 16,
    );
    sheet.autoFilter = {
      from: { row: 6, column: 1 },
      to: { row: Math.max(6, sheet.rowCount), column: table.headers.length },
    };
    sheet.eachRow((row, rowIndex) => {
      if (rowIndex > 1) row.font = { name: 'Arial', size: 11 };
      row.alignment = { vertical: 'middle', wrapText: true };
      if (rowIndex === 6) {
        row.font = {
          name: 'Arial',
          size: 11,
          bold: true,
          color: { argb: 'FFFFFFFF' },
        };
        row.height = 36;
        row.eachCell((cell) => {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF17395C' },
          };
        });
      } else if (rowIndex > 6) {
        row.height = Math.min(
          409,
          Math.max(
            34,
            ...table.widths.map(
              (width, index) =>
                Math.ceil(
                  String(table.rows[rowIndex - 7][index] ?? '').length /
                    Math.max(1, width - 2),
                ) * 17,
            ),
          ),
        );
        row.eachCell((cell) => {
          if (rowIndex % 2 === 0)
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFF0F5FA' },
            };
          if (typeof cell.value === 'string') cell.numFmt = '@';
        });
      }
    });
    sheet.headerFooter.oddFooter = '&RTrang &P / &N';
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
