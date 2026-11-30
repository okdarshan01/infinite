function stream(data: Buffer | string, options = '') {
  const body = Buffer.from(data);
  return Buffer.concat([
    Buffer.from('<< /Length ' + body.length + options + ' >>\nstream\n'),
    body,
    Buffer.from('\nendstream'),
  ]);
}

export function syntheticPdf(
  options: {
    pages?: number;
    bytes?: number;
    imageOnly?: boolean;
    title?: string;
    scriptCanary?: boolean;
  } = {},
) {
  const {
    pages = 3,
    bytes,
    imageOnly = false,
    title = 'Synthetic field guide',
    scriptCanary = false,
  } = options;
  const objects: (string | Buffer)[] = [
    '<< /Type /Catalog /Pages 2 0 R /Outlines 5 0 R >>',
    '<< /Type /Pages /Count ' +
      pages +
      ' /Kids [' +
      Array.from({ length: pages }, (_, index) => 8 + 2 * index + ' 0 R').join(
        ' ',
      ) +
      '] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Title (' + title + ') /Author (Sample Press) >>',
    '<< /Type /Outlines /First 6 0 R /Last 6 0 R /Count 1 >>',
    '<< /Title (Last chapter) /Parent 5 0 R /Dest [' +
      (8 + 2 * (pages - 1)) +
      ' 0 R /Fit] >>',
    stream(
      Buffer.from([49, 90, 80, 255, 252, 246, 255, 252, 246, 49, 90, 80]),
      ' /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8',
    ),
  ];
  for (let index = 1; index <= pages; index += 1) {
    const resources = imageOnly
      ? '/XObject << /Im0 7 0 R >>'
      : '/Font << /F1 3 0 R >>';
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 432 552] /Resources << ' +
        resources +
        ' >> /Contents ' +
        (objects.length + 2) +
        ' 0 R >>',
      stream(
        imageOnly
          ? 'q 180 0 0 180 72 240 cm /Im0 Do Q'
          : 'BT /F1 19 Tf 48 476 Td (Field guide page ' +
              index +
              ') Tj 0 -32 Td /F1 13 Tf (A steady reading practice builds momentum.) Tj ET',
      ),
    );
  }
  if (scriptCanary) {
    const action = objects.length + 1 + ' 0 R';
    objects[0] =
      '<< /Type /Catalog /Pages 2 0 R /Outlines 5 0 R /OpenAction ' +
      action +
      ' /Names << /JavaScript << /Names [(Canary) ' +
      action +
      '] >> >> >>';
    // The canary uses ordinary PDF scripting APIs and contains no host access.
    objects.push(
      '<< /S /JavaScript /JS (global.__pdfScriptRan = true; app.alert\\("PDF script canary"\\);) >>',
    );
  }
  function assemble() {
    const chunks = [Buffer.from('%PDF-1.4\n')];
    let offset = chunks[0].length;
    const offsets = objects.map((body, index) => {
      const start = offset;
      const chunk = Buffer.concat([
        Buffer.from(index + 1 + ' 0 obj\n'),
        Buffer.from(body),
        Buffer.from('\nendobj\n'),
      ]);
      chunks.push(chunk);
      offset += chunk.length;
      return start;
    });
    const xref =
      'xref\n0 ' +
      (objects.length + 1) +
      '\n0000000000 65535 f \n' +
      offsets
        .map((value) => String(value).padStart(10, '0') + ' 00000 n \n')
        .join('') +
      'trailer\n<< /Size ' +
      (objects.length + 1) +
      ' /Root 1 0 R /Info 4 0 R >>\nstartxref\n' +
      offset +
      '\n%%EOF\n';
    return Buffer.concat([...chunks, Buffer.from(xref)]);
  }
  if (bytes) {
    // Size-test data is a valid, unreferenced PDF stream. It adds transfer load without changing the first page.
    objects.push(stream(''));
    const size = assemble().length;
    if (bytes < size + 100)
      throw new Error('Requested synthetic PDF size is too small');
    objects[objects.length - 1] = stream(Buffer.alloc(bytes - size - 100, 65));
    const assembled = assemble();
    return Buffer.concat([
      assembled,
      Buffer.alloc(bytes - assembled.length, 32),
    ]);
  }
  return assemble();
}

export const corruptedPdf = Buffer.from(
  '%PDF-1.4\nBroken object data.\n%%EOF\n',
);
export const renamedPdf = Buffer.from('Synthetic text file');
