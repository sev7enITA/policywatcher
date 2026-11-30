export interface FixturePdfLink {
  page: number;
  destination: string;
  rect?: [number, number, number, number];
}

const pdfString = (text: string) => text.replace(/[\\()]/g, '\\$&');

/** Tiny real PDF with a computed xref. Each optional link is its own native annotation. */
export function pdfDocument(texts: string[], links: FixturePdfLink[] = []): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const pages: number[] = [];
  const add = (object: string) => objects.push(object);
  texts.forEach((text, index) => {
    const lines = text.match(/.{1,75}(?:\s|$)/g) || [text];
    const stream = `BT /F1 10 Tf 12 TL 30 700 Td ${lines.map(line => `(${pdfString(line)}) Tj T*`).join(' ')} ET`;
    const content = add(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
    const annotations = links.filter(link => link.page === index + 1).map(({ destination, rect = [30, 680, 100, 705] }) =>
      add(`<< /Type /Annot /Subtype /Link /Rect [${rect.join(' ')}] /A << /S /URI /URI (${pdfString(destination)}) >> >>`));
    pages.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >>
      /Contents ${content} 0 R /Annots [${annotations.map(id => `${id} 0 R`).join(' ')}] >>`));
  });
  objects[1] = `<< /Type /Pages /Kids [${pages.map(n => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf);
  const entries = offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.from(`${pdf}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
}
