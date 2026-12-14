import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeXlsxFile, { type Row, type Sheet, type FileContent } from 'write-excel-file/browser';

export interface PdfTableSection {
  title: string;
  headers: string[];
  rows: (string | number)[][];
  foot?: (string | number)[][];
}

export function exportReportToPdf(options: {
  hotelName: string;
  reportTitle: string;
  subtitle: string;
  metaRows?: Array<[string, string]>;
  sections: PdfTableSection[];
  filename: string;
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Dark Navy Header Band
  doc.setFillColor(11, 25, 44);
  doc.rect(0, 0, pageWidth, 84, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(options.hotelName.toUpperCase(), 40, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(203, 213, 225);
  doc.text(options.reportTitle, 40, 56);

  doc.setFontSize(9);
  doc.text(options.subtitle, 40, 72);

  const generatedLabel = `Generated: ${new Date().toLocaleDateString('en-IN')}`;
  doc.text(generatedLabel, pageWidth - 40, 36, { align: 'right' });

  let cursorY = 104;

  // Meta key-value strip
  if (options.metaRows && options.metaRows.length > 0) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    const boxHeight = Math.ceil(options.metaRows.length / 2) * 20 + 18;
    doc.roundedRect(40, cursorY, pageWidth - 80, boxHeight, 4, 4, 'FD');

    doc.setFontSize(9.5);
    options.metaRows.forEach(([label, value], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = col === 0 ? 54 : pageWidth / 2 + 10;
      const y = cursorY + 20 + row * 20;
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      doc.text(`${label}:`, x, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(value, x + 110, y);
    });
    cursorY += boxHeight + 18;
  }

  // Table sections
  for (const section of options.sections) {
    if (cursorY > 720) {
      doc.addPage();
      cursorY = 48;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(11, 25, 44);
    doc.text(section.title, 40, cursorY);
    cursorY += 10;

    autoTable(doc, {
      startY: cursorY,
      head: [section.headers],
      body: section.rows.map((r) => r.map((c) => String(c))),
      foot: section.foot
        ? section.foot.map((r) => r.map((c) => String(c)))
        : undefined,
      margin: { left: 40, right: 40 },
      theme: 'grid',
      headStyles: {
        fillColor: [11, 25, 44],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [11, 25, 44],
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      bodyStyles: {
        fontSize: 8.5,
        textColor: [15, 23, 42],
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
    });

    const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY: number } })
      .lastAutoTable;
    cursorY = (lastAutoTable?.finalY ?? cursorY + 60) + 22;
  }

  // Footer page numbers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${options.hotelName} · Staff Attendance & Incentive Ledger · Page ${i} of ${pageCount}`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 22,
      { align: 'center' },
    );
  }

  doc.save(options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`);
}

export interface ExcelSheetInput {
  sheetName: string;
  rows: Record<string, string | number | null | undefined>[];
}

export async function exportToExcel(sheets: ExcelSheetInput[], filename: string) {
  const formattedSheets: Sheet<FileContent>[] = sheets.map((sheet) => {
    const safeName =
      sheet.sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Sheet';
    const sourceRows =
      sheet.rows.length > 0
        ? sheet.rows
        : [{ Notice: 'No records available for selected period' }];
    const keys = Object.keys(sourceRows[0]);

    const headerRow: Row = keys.map((key) => ({
      value: key,
      type: String,
      fontWeight: 'bold',
      backgroundColor: '#0B192C',
      color: '#FFFFFF',
    }));

    const bodyRows: Row[] = sourceRows.map((rowObj) =>
      keys.map((key) => {
        const val = rowObj[key];
        if (typeof val === 'number' && Number.isFinite(val)) {
          return { value: val, type: Number };
        }
        return { value: val == null ? '' : String(val), type: String };
      }),
    );

    const columns = keys.map((key) => ({
      width: Math.max(14, Math.min(34, key.length + 6)),
    }));

    return {
      sheet: safeName,
      data: [headerRow, ...bodyRows],
      columns,
    };
  });

  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  await writeXlsxFile(formattedSheets).toFile(finalName);
}

export function downloadJsonFile(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsvFile(
  rows: Record<string, string | number | null | undefined>[],
  filename: string,
) {
  const safeRows =
    rows.length > 0 ? rows : [{ Notice: 'No records available' }];
  const headers = Object.keys(safeRows[0]);
  const escapeCell = (val: unknown): string => {
    let str = val == null ? '' : String(val);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...safeRows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
