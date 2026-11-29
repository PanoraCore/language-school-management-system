// Invoice PDF — the v1 layout (navy header bar, bill-to box, meta on the right), now with
// line items, VAT and payments. jsPDF is loaded on demand so it isn't in the main bundle.
import type { InvoiceDetail } from '../api/types';
import { enumLabel, formatDate, money } from './format';

const NAVY: [number, number, number] = [61, 79, 124];
const LIGHT: [number, number, number] = [245, 246, 250];
const GREY: [number, number, number] = [120, 126, 140];
const BLACK: [number, number, number] = [33, 33, 33];

export async function downloadInvoicePdf(invoice: InvoiceDetail) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const school = invoice.school;

  // Header bar
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold').setFontSize(17);
  doc.text(school.tradingName || school.legalName || 'Language School', 14, 12);
  doc.setFont('helvetica', 'normal').setFontSize(8.5);
  const address = [school.street, school.city, school.postcode, school.country].filter(Boolean).join(', ');
  if (address) doc.text(address, 14, 18);
  const contact = [school.phone, school.email, school.website].filter(Boolean).join('   ');
  if (contact) doc.text(contact, 14, 23);
  doc.setFont('helvetica', 'bold').setFontSize(22);
  doc.text('INVOICE', pageW - 14, 16, { align: 'right' });

  // Meta (right)
  let y = 40;
  doc.setFontSize(9);
  const meta: [string, string][] = [
    ['Invoice number', invoice.number],
    ['Issue date', formatDate(invoice.issueDate)],
    ['Due date', formatDate(invoice.dueDate)],
    ['Status', enumLabel(invoice.status)],
  ];
  if (school.vatRegistered && school.vatNumber) meta.push(['VAT number', school.vatNumber]);
  for (const [label, value] of meta) {
    doc.setFont('helvetica', 'normal').setTextColor(...GREY);
    doc.text(label, pageW - 70, y);
    doc.setFont('helvetica', 'bold').setTextColor(...BLACK);
    doc.text(value, pageW - 14, y, { align: 'right' });
    y += 6;
  }

  // Bill to (left)
  const s = invoice.student;
  const p = s.studentProfile ?? {};
  doc.setFillColor(...LIGHT);
  doc.roundedRect(14, 35, 88, 34, 2, 2, 'F');
  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(9);
  doc.text('BILL TO', 18, 41);
  doc.setTextColor(...BLACK).setFontSize(11);
  doc.text(`${s.firstName} ${s.lastName}`, 18, 48);
  doc.setFont('helvetica', 'normal').setFontSize(8.5);
  const billLines = [
    p.studentNumber && `Student no. ${p.studentNumber}`,
    [p.street, p.city, p.postcode].filter(Boolean).join(', '),
    s.email,
  ].filter(Boolean) as string[];
  billLines.forEach((line, i) => doc.text(line, 18, 54 + i * 5));

  // Lines
  autoTable(doc, {
    startY: 78,
    head: [['Description', 'Qty', 'Unit price', 'VAT', 'Total']],
    body: invoice.lines.map((l) => [l.description, String(l.quantity), money(l.unitPrice), `${l.vatRate}%`, money(l.lineTotal)]),
    theme: 'striped',
    headStyles: { fillColor: NAVY, fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: BLACK },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
    margin: { left: 14, right: 14 },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Totals
  const totals: [string, string, boolean?][] = [
    ['Subtotal', money(invoice.subtotal)],
    ['VAT', money(invoice.vatTotal)],
    ['Total', money(invoice.total), true],
    ['Paid', money(invoice.amountPaid)],
    ['Balance due', money(invoice.balance), true],
  ];
  for (const [label, value, bold] of totals) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(bold ? 10.5 : 9).setTextColor(...(bold ? NAVY : BLACK));
    doc.text(label, pageW - 70, y);
    doc.text(value, pageW - 14, y, { align: 'right' });
    y += bold ? 7 : 6;
  }

  // Payment details
  y += 4;
  if (school.bankAccountNumber || school.bankIban) {
    doc.setFillColor(...LIGHT);
    doc.roundedRect(14, y - 5, pageW - 28, 26, 2, 2, 'F');
    doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(9);
    doc.text('HOW TO PAY', 18, y + 1);
    doc.setTextColor(...BLACK).setFont('helvetica', 'normal').setFontSize(8.5);
    const bank = [
      [school.bankName, school.bankAccountName].filter(Boolean).join(' · '),
      [school.bankSortCode && `Sort code ${school.bankSortCode}`, school.bankAccountNumber && `Account ${school.bankAccountNumber}`]
        .filter(Boolean)
        .join('   '),
      [school.bankIban && `IBAN ${school.bankIban}`, school.bankSwiftBic && `BIC ${school.bankSwiftBic}`].filter(Boolean).join('   '),
    ].filter(Boolean);
    bank.forEach((line, i) => doc.text(line, 18, y + 7 + i * 5));
    doc.text(`Please use ${invoice.number} as the payment reference.`, pageW - 18, y + 1, { align: 'right' });
    y += 30;
  }

  // Footer
  const footer = [
    school.invoiceFooterNote,
    school.paymentTermsDays ? `Payment terms: ${school.paymentTermsDays} days.` : null,
    school.lateInterest ? `Late payments may incur interest at ${school.lateInterest}% per annum.` : null,
    [school.legalName, school.companiesHouseNo && `Company no. ${school.companiesHouseNo}`].filter(Boolean).join(' · '),
  ].filter(Boolean) as string[];
  doc.setTextColor(...GREY).setFontSize(8);
  const pageH = doc.internal.pageSize.getHeight();
  footer.forEach((line, i) => doc.text(line, pageW / 2, pageH - 22 + i * 4.5, { align: 'center' }));

  doc.save(`${invoice.number}.pdf`);
}
