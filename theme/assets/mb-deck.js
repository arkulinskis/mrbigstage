/* mb-deck.js: your slides on the stage. MB.Deck keeps a PDF in this browser (IndexedDB, never uploaded), opens it with
   Mozilla's pdf.js (loaded only when somebody adds slides) and draws one page at a time, sharp, ahead of the clicker.
     MB.Deck.add(id, file)   -> {name, pages, cut}   rejects with an Error whose .message can be shown
     MB.Deck.open(id)        -> {name, pages, notes, page(i), ready(i), warm(i), close()} or null
     MB.Deck.notes(id, list) / del(id) / clear() / count()
   A page that can't be drawn becomes a plain "could not be drawn" picture: a bad file never stops a run. */
(function () {
  'use strict';
  var MB = window.MB = window.MB || {};
  var MAX_MB = 80, MAX_PAGES = 200, KEEP = 8, W = 1920, H = 1080, SLOW = 15000;
  var dbP = null, libP = null;

  function db() {
    if (!dbP) dbP = new Promise(function (res, rej) {
      try {
        var r = indexedDB.open('mrbigstage-decks', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('decks', { keyPath: 'id' }); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { dbP = null; rej(r.error); };
      } catch (e) { dbP = null; rej(e); }
    });
    return dbP;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction('decks', mode), out = fn(t.objectStore('decks'));
        t.oncomplete = function () { res(out ? out.result : null); };
        t.onerror = t.onabort = function () { rej(t.error || new Error('This browser could not store it.')); };
      });
    });
  }
  function lib() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!libP) libP = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = '_/theme/pdf.min.js'; s.async = true;
      s.onload = function () {
        if (!window.pdfjsLib) { libP = null; return rej(new Error('The slide reader did not start.')); }
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('_/theme/pdf.worker.min.js', document.baseURI).href;
        res(window.pdfjsLib);
      };
      s.onerror = function () { libP = null; rej(new Error('The slide reader could not be loaded. Check your connection.')); };
      document.head.appendChild(s);
    });
    return libP;
  }
  function within(p, ms, what) {
    return new Promise(function (res, rej) {
      var t = setTimeout(function () { rej(new Error(what)); }, ms);
      p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
    });
  }
  function say(e) {
    var n = e && e.name;
    if (n === 'PasswordException') return new Error('This PDF is locked with a password. Export it again without one.');
    if (n === 'InvalidPDFException' || n === 'MissingPDFException') return new Error('This file is damaged or isn\'t really a PDF. Export it again and pick the new file.');
    if (n === 'QuotaExceededError') return new Error('This browser has no room left for these slides. Remove another deck or some recordings, or export a smaller PDF.');
    return e instanceof Error && e.message ? e : new Error('These slides could not be opened.');
  }
  function load(blob) {
    return Promise.all([lib(), blob.arrayBuffer()]).then(function (r) {
      // no code from the file is ever run: isEvalSupported off, no forms, no scripts, no outside fonts
      var task = r[0].getDocument({ data: new Uint8Array(r[1]), isEvalSupported: false, enableXfa: false, stopAtErrors: false, disableFontFace: false });
      return within(task.promise, 30000, 'This PDF took too long to open. Try exporting it again, or with fewer pictures.').catch(function (e) { try { task.destroy(); } catch (x) {} throw e; });
    });
  }
  function plain(title, small) {
    var c = document.createElement('canvas'); c.width = W; c.height = H; var x = c.getContext('2d');
    x.fillStyle = '#17171a'; x.fillRect(0, 0, W, H); x.fillStyle = '#f3efe8'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '900 110px Archivo, Arial Black, sans-serif'; x.fillText(title, W / 2, H / 2 - 40);
    x.fillStyle = '#c9c3ba'; x.font = '600 44px Inter, Arial, sans-serif'; x.fillText(small, W / 2, H / 2 + 70);
    c.failed = true; return c;
  }
  function draw(pdf, i) {
    var task = null;
    return within(pdf.getPage(i + 1).then(function (pg) {
      var v = pg.getViewport({ scale: 1 }), k = Math.min(W / v.width, H / v.height), vp = pg.getViewport({ scale: k });
      var c = document.createElement('canvas'); c.width = Math.max(2, Math.round(vp.width)); c.height = Math.max(2, Math.round(vp.height));
      var x = c.getContext('2d', { alpha: false }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      task = pg.render({ canvasContext: x, viewport: vp, intent: 'display' });
      return task.promise.then(function () { pg.cleanup(); return c; });
    }), SLOW, 'slow page').catch(function (e) {
      try { if (task) task.cancel(); } catch (x) {}
      console.warn('slide ' + (i + 1) + ' not drawn: ' + (e && e.message));
      return plain('Slide ' + (i + 1), 'This page could not be drawn. Your talk goes on.');
    });
  }

  MB.Deck = {
    maxMb: MAX_MB, maxPages: MAX_PAGES,
    add: function (id, file) {
      var name = String(file && file.name || 'Slides'), low = name.toLowerCase();
      if (/\.(pptx?|key|odp|ppsx?)$/.test(low)) return Promise.reject(new Error('That is a ' + (/key$/.test(low) ? 'Keynote' : 'PowerPoint') + ' file. In that program choose File, Export (or Save as), PDF, then pick the PDF here.'));
      if (!file || !file.size) return Promise.reject(new Error('That file is empty.'));
      if (file.size > MAX_MB * 1048576) return Promise.reject(new Error('That PDF is ' + Math.round(file.size / 1048576) + ' MB. The most we can hold is ' + MAX_MB + ' MB: export it with smaller pictures.'));
      return file.slice(0, 1024).text().then(function (head) {
        if (head.indexOf('%PDF-') < 0) throw new Error('This file isn\'t a PDF, even if its name says so. Export your slides as a PDF and pick that one.');
        return load(file);
      }).then(function (pdf) {
        var n = pdf.numPages;
        if (!n) throw new Error('There are no pages in this PDF.');
        return draw(pdf, 0).then(function (first) {
          pdf.destroy();
          if (first.failed) throw new Error('The first page of this PDF can\'t be drawn. Export it again and pick the new file.');
          var rec = { id: id, name: name.replace(/\.pdf$/i, '').slice(0, 80), pages: Math.min(n, MAX_PAGES), blob: file, notes: null, at: Date.now() };
          return tx('readwrite', function (st) { st.put(rec); }).then(function () { return tx('readonly', function (st) { return st.getAll(); }); }).then(function (all) {
            all.sort(function (a, b) { return b.at - a.at; });
            var old = all.slice(KEEP);
            return old.length ? tx('readwrite', function (st) { old.forEach(function (o) { st.delete(o.id); }); }) : null;
          }).then(function () { return { name: rec.name, pages: rec.pages, cut: n > MAX_PAGES ? n : 0 }; });
        });
      }).catch(function (e) { throw say(e); });
    },
    info: function (id) { return tx('readonly', function (st) { return st.get(id); }).then(function (r) { return r ? { name: r.name, pages: r.pages, notes: r.notes } : null; }, function () { return null; }); },
    open: function (id) {
      return tx('readonly', function (st) { return st.get(id); }).then(function (rec) {
        if (!rec || !rec.blob) return null;
        return load(rec.blob).then(function (pdf) {
          var cache = {}, order = [], closed = false;
          var D = {
            name: rec.name, pages: rec.pages, notes: rec.notes || null,
            /* the page as a canvas; the newest five stay in memory */
            page: function (i) {
              if (closed || i < 0 || i >= rec.pages) return Promise.resolve(null);
              if (!cache[i]) { cache[i] = { p: null, c: null }; cache[i].p = draw(pdf, i).then(function (c) { if (cache[i]) cache[i].c = c; return c; }); }
              order = order.filter(function (k) { return k !== i; }); order.push(i);
              while (order.length > 5) delete cache[order.shift()];
              return cache[i].p;
            },
            ready: function (i) { return cache[i] && cache[i].c || null; },
            warm: function (i) { return Promise.all([D.page(i + 1), D.page(i)]).then(function (r) { return r[1]; }); },
            close: function () { closed = true; cache = {}; order = []; try { pdf.destroy(); } catch (e) {} }
          };
          return D;
        });
      }).catch(function (e) { throw say(e); });
    },
    notes: function (id, list) {
      return tx('readonly', function (st) { return st.get(id); }).then(function (r) {
        if (!r) return false;
        r.notes = (list || []).map(function (t) { return String(t || '').slice(0, 1500); });
        return tx('readwrite', function (st) { st.put(r); }).then(function () { return true; });
      });
    },
    del: function (id) { return tx('readwrite', function (st) { st.delete(id); }); },
    clear: function () { return tx('readwrite', function (st) { st.clear(); }); },
    count: function () { return tx('readonly', function (st) { return st.count(); }).catch(function () { return 0; }); },
    /* cue cards for a deck: slide N shows note N. No notes written yet: the talk's own cards, in order; more cards than
       slides: the rest join the last slide, so no line is ever lost. */
    cards: function (deck, talkCards) {
      var out = [], i, own = deck.notes, tc = (talkCards || []).map(function (c) { return (c && c.text) || ''; });
      for (i = 0; i < deck.pages; i++) out.push({ text: own ? own[i] || '' : i === deck.pages - 1 ? tc.slice(i).join(' / ') : tc[i] || '', slide: '', page: i, inside: !own && !!(talkCards && talkCards[i] && talkCards[i].inside) });
      return out;
    }
  };
})();
