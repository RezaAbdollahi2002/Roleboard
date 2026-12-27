// All document decoding takes place in the browser.
export async function readText(file) {
  if (!file || file.size > 5_000_000) throw Error('Choose a file under 5 MB.');
  const ext = file.name.split('.').pop().toLowerCase();
  let out = '';
  if (ext === 'pdf') {
    const pdf = await import('./pdf.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    const task = pdf.getDocument({
      data: await file.arrayBuffer(),
      isEvalSupported: false,
      useSystemFonts: true,
      useWorkerFetch: false,
      disableFontFace: true,
      stopAtErrors: true,
    });
    try {
      const doc = await task.promise;
      if (doc.numPages > 20) throw Error('Please use a résumé of at most 20 pages.');
      for (let i = 1; i <= doc.numPages; i++) {
        const content = await (await doc.getPage(i)).getTextContent();
        let y = null;
        for (const item of content.items) {
          if (!item.str) continue;
          if (y !== null && Math.abs(y - item.transform[5]) > 3) out += '\n';
          out += item.str + (item.hasEOL ? '\n' : ' ');
          y = item.hasEOL ? null : item.transform[5];
        }
        out += '\n';
      }
    } finally {
      await task.destroy();
    }
  } else if (ext === 'docx') {
    const buffer = await file.arrayBuffer(),
      view = new DataView(buffer),
      decode = new TextDecoder();
    const u16 = (i) => view.getUint16(i, true),
      u32 = (i) => view.getUint32(i, true);
    let end = view.byteLength - 22;
    while (end > 0 && u32(end) !== 0x06054b50) end--;
    if (!end) throw Error('This DOCX could not be opened.');
    let pointer = u32(end + 16);
    for (let i = 0; i < Math.min(u16(end + 10), 2000); i++) {
      if (u32(pointer) !== 0x02014b50) break;
      const length = u16(pointer + 28);
      const name = decode.decode(buffer.slice(pointer + 46, pointer + 46 + length));
      if (name === 'word/document.xml') {
        const header = u32(pointer + 42),
          start = header + 30 + u16(header + 26) + u16(header + 28);
        const bytes = buffer.slice(start, start + u32(pointer + 20));
        let stream = new Blob([bytes]).stream();
        if (u16(pointer + 10) === 8) stream = stream.pipeThrough(new DecompressionStream('deflate-raw'));
        const reader = stream.getReader();
        let xml = '';
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          xml += decode.decode(chunk.value, { stream: true });
          if (xml.length > 5_000_000) {
            await reader.cancel();
            throw Error('Document too large.');
          }
        }
        if (/<!DOCTYPE/i.test(xml)) throw Error('Unsupported document.');
        const doc = new DOMParser().parseFromString(xml, 'application/xml');
        out = Array.from(doc.getElementsByTagNameNS('*', 'p'))
          .map((n) => n.textContent)
          .join('\n');
        break;
      }
      pointer += 46 + length + u16(pointer + 30) + u16(pointer + 32);
    }
  } else if (['md', 'txt'].includes(ext)) out = await file.text();
  else throw Error('Choose a TXT, MD, DOCX or PDF.');
  if (!out.trim()) throw Error('No selectable text found. Paste the résumé text instead.');
  if (out.length > 100000) throw Error('Use at most 100,000 characters.');
  return out.trim();
}
export function download(name, body, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type: type + ';charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
