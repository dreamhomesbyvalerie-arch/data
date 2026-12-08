/* ───────────── invoices & receipts → pieces ─────────────
   PDF text comes from PDF.js; scanned PDFs and receipt photos go to Claude (inside Claude) or to
   Tesseract OCR on the device (stand-alone). Libraries load only when the first file needs them. */
const LIBS = {
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  ocr: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
};
const INVOICE_ACCEPT = '.pdf,application/pdf,image/*,.heic,.eml,message/rfc822,.html,.htm,text/html,.txt,text/plain';
const scriptLoads = {};
function loadScript(src) {
  if (!scriptLoads[src]) scriptLoads[src] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = res; s.onerror = () => { delete scriptLoads[src]; rej({ code: 'lib_unavailable', message: src }); };
    (document.head || document.documentElement).appendChild(s);
  });
  return scriptLoads[src];
}
async function pdfLib() {
  // Loading the worker as a plain script lets PDF.js run on the page itself, which works inside Claude too.
  await loadScript(LIBS.pdf); await loadScript(LIBS.pdfWorker);
  const lib = window.pdfjsLib; lib.GlobalWorkerOptions.workerSrc = LIBS.pdfWorker; return lib;
}
async function pdfExtract(file, maxPages = 15) {
  const lib = await pdfLib();
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, disableFontFace: true }).promise;
  const pages = [];
  for (let n = 1; n <= Math.min(pdf.numPages, maxPages); n++) {
    const page = await pdf.getPage(n); const tc = await page.getTextContent(); const rows = new Map();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = Math.round(it.transform[5] / 3); const x = it.transform[4];
      const key = [...rows.keys()].find((k) => Math.abs(k - y) <= 1) ?? y;
      if (!rows.has(key)) rows.set(key, []); rows.get(key).push({ x, s: it.str, w: it.width || 0, h: Math.abs(it.transform[0]) || 10 });
    }
    const lines = [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, arr]) => {
      arr.sort((a, b) => a.x - b.x); let out = ''; let end = null;
      for (const t of arr) { if (end != null) { const gap = t.x - end; out += gap > t.h * 1.2 ? '   ' : gap > 0.8 ? ' ' : ''; } out += t.s; end = t.x + t.w; }
      return out.trim();
    });
    pages.push(lines.join('\n'));
  }
  const render = async (limit = 4) => {
    const blobs = [];
    for (let n = 1; n <= Math.min(pdf.numPages, limit); n++) {
      const page = await pdf.getPage(n); const vp = page.getViewport({ scale: Math.min(2, 1600 / page.getViewport({ scale: 1 }).width) });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: x, viewport: vp }).promise; blobs.push(await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86)));
    }
    return blobs;
  };
  return { text: pages.join('\n\n'), pages: pdf.numPages, render };
}
async function ocrImages(blobs, say) {
  await loadScript(LIBS.ocr);
  const w = await window.Tesseract.createWorker('eng', 1, { logger: (m) => { if (m.status && say) say(m.status === 'recognizing text' ? `Reading text… ${Math.round((m.progress || 0) * 100)}%` : `${cap(m.status)}…`); } });
  let text = ''; try { for (const b of blobs) text += (await w.recognize(b)).data.text + '\n'; } finally { await w.terminate(); }
  return text;
}

/* One file → candidate items. Throws {code, message} with viewer-facing copy. */
async function readInvoice(file, { useAI, say = () => {} }) {
  const nm = file.name || 'file'; const low = nm.toLowerCase(); const type = file.type || '';
  let text = '', images = [], hint = `File named “${nm}”.`, emailDate = '', marked = '', pagePhotos = [];
  if (type === 'application/pdf' || low.endsWith('.pdf')) {
    say('Reading the PDF…');
    let r; try { r = await pdfExtract(file); } catch (e) { throw { code: e?.code === 'lib_unavailable' ? 'offline' : 'bad_pdf', message: e?.code === 'lib_unavailable' ? 'The PDF reader couldn’t load. Check your connection and try again.' : 'This PDF couldn’t be opened. It may be password-protected or damaged.' }; }
    text = r.text;
    if (text.replace(/\s/g, '').length < 40) { say('No text layer, so reading the page images…'); images = await r.render(AI.on ? Math.min(4, AI.imgMax || 4) : 3); text = ''; }
  } else if (type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif|bmp)$/.test(low)) {
    try { const img = await fileToImage(file); images = [await imageToBlob(img, 1800, 0.88)]; }
    catch { throw { code: 'bad_image', message: 'This image couldn’t be opened here. Save it as JPEG or PNG and try again.' }; }
  } else if (low.endsWith('.eml') || type === 'message/rfc822') {
    const r = emlToText(await file.text()); text = r.text; emailDate = r.date; if (r.html) { const mk = htmlToMarked(r.html); marked = mk.text; images = []; pagePhotos = mk.images; } hint += ` Email from ${r.from}, subject “${r.subject}”, sent ${r.date}.`;
  } else if (/\.html?$/.test(low) || type === 'text/html') { const mk = htmlToMarked(await file.text()); text = mk.text.replace(IMG_MARK, ' '); marked = mk.text; pagePhotos = mk.images; }
  else if (type.startsWith('text/') || low.endsWith('.txt') || !type) text = await file.text();
  else throw { code: 'unsupported', message: 'Valet reads PDF, image, .eml, .html and .txt files.' };

  const store = detectStore(`${text.slice(0, 4000)} ${hint}`); const date = detectDate(text) || emailDate;
  let items = [], how = 'Valet’s reader';
  if (text.trim()) {
    if (useAI && AI.on) { say('Claude is reading it…'); try { items = normalizeAIItems(await AI.parseOrder(text, hint), store, date); how = 'Claude'; } catch { items = []; } }
    if (!items.length) { items = parseOrderText(text, { store, date }); how = 'Valet’s reader'; }
  } else if (images.length) {
    if (AI.on && AI.images) { say('Claude is reading the image…'); items = normalizeAIItems(await AI.parseOrderImages(images, hint), store, date); how = 'Claude'; }
    else if (!IN_CLAUDE) {
      say('Reading the text in the image. The first time, the reader downloads (about 10 MB)…');
      try { text = await ocrImages(images, say); } catch { throw { code: 'offline', message: 'The text reader couldn’t load. Check your connection and try again.' }; }
      items = parseOrderText(text, { store: detectStore(text) || store, date: detectDate(text) || date }); how = 'on-device text reading';
    } else throw { code: 'needs_ai', message: 'Photos and scanned invoices are read by Claude, which is turned off for this page. Upload a PDF with selectable text, or turn Claude on from the page’s permissions.' };
  }
  const orderNo = detectOrderNo(text);
  if (marked && pagePhotos.length) attachImages(items, marked, pagePhotos);
  items.forEach((x) => { if (orderNo && !x.orderNo) x.orderNo = orderNo; x._file = file; });
  return { items, how };
}

function openInvoices(files) {
  const el = openSheet({ title: 'Upload invoices', wide: true, body: `
    <p class="small muted">PDF invoices, photos or screenshots of receipts, saved order emails (.eml) and saved order pages (.html). Valet finds each piece with its price, size, color, store and order date, and keeps the invoice with the piece.</p>
    <label class="photo-drop" id="inv-drop">${icon('upload')}<strong>Choose invoices</strong><span class="small muted">or drop them here · PDF, JPG, PNG, EML, HTML, TXT · up to 20 at a time</span><input type="file" multiple accept="${INVOICE_ACCEPT}" id="inv-files" hidden></label>
    ${AI.on ? `<div class="toggle" style="border:0"><div><strong>Read them with Claude</strong><div class="small muted">Best for unusual layouts and photos. Turn off to use Valet’s own reader for text files.</div></div><input type="checkbox" class="switch" id="inv-ai" checked></div>`
      : IN_CLAUDE ? `<div class="note">${icon('info')}<span>PDFs with selectable text, emails and web pages work now. Photos and scanned PDFs need Claude features, which are off for this page.</span></div>`
      : `<div class="note">${icon('info')}<span>Photos of paper receipts are read on this device. The first one downloads the text reader (about 10 MB). Nothing is uploaded anywhere.</span></div>`}
    <div class="note">${icon('tag')}<span>Tip: on a store’s order page, use Print → Save as PDF, then upload the PDF here.</span></div>
    <div id="inv-log" class="list"></div>` });
  const run = async (list) => {
    list = [...list].slice(0, 20); if (!list.length) return;
    const useAI = AI.on && ($('#inv-ai', el)?.checked ?? true);
    $('#inv-drop', el).hidden = true; const log = $('#inv-log', el); const all = []; let failed = 0;
    for (const f of list) {
      const row = document.createElement('div'); row.className = 'li'; row.innerHTML = `<span class="spinner"></span><span class="grow" style="min-width:0"><strong style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.name)}</strong><span class="small muted" data-st>Waiting…</span></span>`;
      log.appendChild(row); const st = $('[data-st]', row); const say = (m) => (st.textContent = m);
      try {
        const r = await readInvoice(f, { useAI, say });
        r.items.forEach((x) => { if (!all.some((y) => normName(y.name) === normName(x.name) && y.price === x.price && y.purchased === x.purchased)) all.push(x); });
        row.firstElementChild.outerHTML = `<span style="color:var(--good)">${icon('check')}</span>`;
        say(r.items.length ? `${plural(r.items.length, 'piece')} found${r.items[0].store ? ' · ' + r.items[0].store : ''}${r.items[0].purchased ? ' · ' + fmtShort(r.items[0].purchased) + ' ' + r.items[0].purchased.slice(0, 4) : ''} · read by ${r.how}` : 'No clothing with prices found in this file.');
        if (!r.items.length) failed++;
      } catch (e) {
        failed++; row.firstElementChild.outerHTML = `<span style="color:var(--warn)">${icon('info')}</span>`;
        say(e?.message && e.code ? e.message : AI.errCopy(e));
      }
    }
    if (!all.length) { setSheet(el, { foot: `<button class="btn" data-more>${icon('upload')}Try other files</button><button class="btn primary" data-done>Done</button>` }); $('[data-done]', el).onclick = el.close; $('[data-more]', el).onclick = () => { el.close(); openInvoices(); }; return; }
    if (!failed) { el.close(); reviewSheet(all.map((x) => newItem(x)), { title: 'Pieces from your invoices', source: 'invoice' }); return; }
    setSheet(el, { foot: `<span class="grow small muted">${plural(failed, 'file')} had nothing to add.</span><button class="btn primary" data-review>Review ${plural(all.length, 'piece')}</button>` });
    $('[data-review]', el).onclick = () => { el.close(); reviewSheet(all.map((x) => newItem(x)), { title: 'Pieces from your invoices', source: 'invoice' }); };
  };
  $('#inv-files', el).onchange = (e) => run(e.target.files);
  const d = $('#inv-drop', el); d.ondragover = (e) => { e.preventDefault(); d.classList.add('over'); }; d.ondragleave = () => d.classList.remove('over');
  d.ondrop = (e) => { e.preventDefault(); d.classList.remove('over'); run(e.dataTransfer.files); };
  if (files?.length) run(files);
}
