/* mb-prep.js: small rule engines that work on the speaker's own words, in this browser. Nothing here calls a server.
     MB.Prep.panel(abstract, lang, n)  -> questions for a thesis defence, each with the sentence it comes from
     MB.Prep.jokes(cards)              -> signs that a card may be an inside joke, with the words that gave it away
     MB.Prep.ownWords(text, list)      -> the text with the speaker's own names and terms put back where they were misheard
     MB.Prep.ics(title, items)         -> a calendar file (no reminders, no server)
     MB.Prep.defence.load/save/clear   -> the prepared panel, kept on this device
   They are rules, not understanding, and every result shows the words it was based on. Tests: tools/testing/prep_test.js */
(function (root) {
  'use strict';
  var MB = root.MB = root.MB || {}, P = MB.Prep = {};

  function rx(src) { return new RegExp('(^|[^\\p{L}\\d])(' + src + ')(?![\\p{L}])', 'iu'); }   // \b does not know é
  function find(re, s) { var m = re.exec(s); return m ? { at: m.index + m[1].length, text: m[2] } : null; }
  P.sentences = function (text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim()
      .replace(/\b(et al|e\.g|i\.e|etc|vs|cf|Dr|Mr|Mrs|Ms|Prof|Fig|No|approx|p\. ex|env|M|Mme)\./g, function (m) { return m.replace(/\./g, '\u0001'); })
      .replace(/(\d)\.(\d)/g, '$1\u0001$2');
    return (t.match(/[^.!?]+[.!?]+["”»)]*|[^.!?]+$/g) || []).map(function (s) { return s.replace(/\u0001/g, '.').trim(); }).filter(function (s) { return s.split(/\s+/).length >= 4; });
  };
  function clip(s, at, n) {   // up to n words from the match, cut at the end of the clause when there is one
    var part = s.slice(at).replace(/[.!?]+["”»)]*$/, ''), w = part.split(/\s+/), out = [];
    for (var i = 0; i < w.length && i < n; i++) { out.push(w[i]); if (i >= 3 && /[,;:]$/.test(w[i])) break; }
    return out.join(' ').replace(/[,;:]$/, '') + (out.length < w.length && !/[,;:]$/.test(out[out.length - 1]) ? '…' : '');
  }

  /* ------------------------------------------------------------------ the thesis panel
     who: 0 asks about the method, 1 about the evidence, 2 about the bigger picture */
  var RULES = {
    en: [
      { k: 'aim', who: 2, about: 'why it matters', re: 'aims? (?:to|at)|(?:we|I) (?:ask|investigate|examine|explore|study|address|test|propose)|(?:this|the) (?:thesis|study|paper|dissertation|work|research) (?:asks|investigates|examines|explores|studies|presents|proposes|addresses|argues|develops|considers|looks)', q: 'You write “%s”. Why does that question matter, and to whom?', hint: 'Name one person or group who is better off with the answer.' },
      { k: 'sample', who: 0, about: 'the sample', re: '\\d[\\d,.]* (?:\\p{L}+ )?(?:participants?|patients?|students?|interviews?|people|samples?|cases?|companies|firms|respondents?|images?|texts?|schools?|teachers?|children|households?|observations?|women|men|adults|documents?|cities|countries|sites|species|trials)', q: 'You rely on “%s”. How did you choose them, and who is missing?', hint: 'How they were chosen, then one group you could not reach.', n: 5 },
      { k: 'method', who: 0, about: 'the method', re: '(?:using|by means of|based on|through|with|conducted|applied|developed) (?:\\p{L}+[ -]){0,4}(?:interviews?|surveys?|questionnaires?|models?|modelling|simulations?|regressions?|experiments?|datasets?|data|case stud(?:y|ies)|analysis|analyses|framework|learning|network|observations?|corpus|fieldwork|trials?|method|approach|algorithm|archives?|ethnography)', q: 'You chose “%s”. What did you consider instead, and why did you leave it?', hint: 'Name the other option fairly, then the reason yours fits better.' },
      { k: 'result', who: 1, about: 'the main result', re: '(?:we|I) (?:find|found|show|showed|demonstrate|demonstrated|observe|observed|conclude)|(?:the |our |my )?(?:results?|findings?|analysis|analyses|data|evidence) (?:shows?|showed|suggests?|suggested|indicates?|indicated|reveals?|revealed|demonstrates?|confirms?)', q: 'You say “%s”. What is your strongest evidence, and what else could explain it?', hint: 'One piece of evidence, one other explanation, and why you prefer yours.', n: 14 },
      { k: 'figure', who: 1, about: 'a figure', re: '\\d+(?:[.,]\\d+)? ?(?:%|percent|per cent|points)', back: 5, q: 'You report “%s”. How sure are you of that figure, and what would change it?', hint: 'Where the number comes from, how much it could move, and why.' },
      { k: 'cause', who: 1, about: 'cause and effect', re: 'because of|leads? to|led to|causes?|caused|results? in|resulted in|due to|drives?|improves?|improved|reduces?|reduced|increases?|increased|affects?|influences?', back: 4, q: '“%s” sounds like cause and effect. How do you know it is more than a link?', hint: 'What you controlled for, and what you could not.' },
      { k: 'compare', who: 1, about: 'the comparison', re: '(?:better|more|less|higher|lower|faster|greater|fewer|stronger) (?:\\p{L}+ ){0,3}than|outperforms?|outperformed|compared (?:to|with)', back: 4, q: '“%s”: compared with what exactly, and was that fair?', hint: 'Name the comparison, then one way it favours your side.' },
      { k: 'new', who: 2, about: 'what is new', re: 'first (?:study|time|to)|for the first time|novel|new (?:\\p{L}+ )?(?:method|approach|model|framework|evidence|way|understanding|theory)|contributes?|contribution|gap|little is known|understudied|overlooked', q: 'You claim “%s”. Who came closest before you, and what did they miss?', hint: 'Give them credit in one sentence, then your step further.' },
      { k: 'limit', who: 0, about: 'the limits', re: 'limited|limitations?|however|although|despite|future (?:work|research|studies)|further research', q: 'You write “%s”. How much does that weaken your conclusion?', hint: 'Say what still stands, and what does not.' },
      { k: 'wide', who: 2, about: 'how far it goes', re: 'all|always|every|never|in general|generally|universal(?:ly)?|worldwide|across', back: 2, q: '“%s” reaches far. Where would it stop being true?', hint: 'One place or group where you would not expect it to hold.' },
      { k: 'use', who: 2, about: 'the use of it', re: 'implications?|should|policy|policies|practitioners?|recommend(?:s|ations?)?|could (?:help|inform|support|be used)|can (?:help|inform|support|be used)', back: 2, q: 'You mention “%s”. What should somebody do differently next week because of your work?', hint: 'One person, one action.' }
    ],
    fr: [
      { k: 'aim', who: 2, about: 'l’intérêt du sujet', re: 'vise à|a pour (?:but|objectif)|nous (?:étudions|examinons|explorons|proposons|analysons|cherchons|interrogeons)|j’(?:étudie|examine|analyse)|(?:cette|ce|la présente) (?:thèse|étude|recherche|mémoire|travail) (?:étudie|examine|explore|propose|analyse|cherche|interroge|porte|présente|s’intéresse)', q: 'Vous écrivez « %s ». Pourquoi cette question compte-t-elle, et pour qui ?', hint: 'Nommez une personne ou un groupe que la réponse aide.' },
      { k: 'sample', who: 0, about: 'l’échantillon', re: '\\d[\\d,. ]* (?:\\p{L}+ )?(?:participants?|participantes?|patients?|patientes?|étudiants?|étudiantes?|élèves|entretiens?|entrevues?|personnes|échantillons?|cas|entreprises|répondants?|répondantes?|images?|textes?|écoles?|enseignants?|enseignantes?|enfants|ménages|observations?|femmes|hommes|adultes|documents?|villes|pays|sites|espèces|essais)', q: 'Vous vous appuyez sur « %s ». Comment ont-ils été choisis, et qui manque ?', hint: 'Le mode de choix, puis un groupe que vous n’avez pas pu joindre.', n: 5 },
      { k: 'method', who: 0, about: 'la méthode', re: '(?:à l’aide|au moyen|à partir|par|avec|selon|grâce à|en utilisant|reposant sur|fondée? sur|basée? sur) (?:\\p{L}+[ ’-]){0,4}(?:entretiens?|entrevues?|enquêtes?|questionnaires?|modèles?|modélisation|simulations?|régressions?|expériences?|données|études? de cas|analyses?|cadre|apprentissage|réseau|observations?|corpus|terrain|essais?|méthode|approche|algorithme|archives?|ethnographie)', q: 'Vous avez choisi « %s ». Quelle autre voie avez-vous envisagée, et pourquoi l’avoir écartée ?', hint: 'Présentez l’autre option honnêtement, puis la raison de votre choix.' },
      { k: 'result', who: 1, about: 'le résultat principal', re: '(?:nous|je) (?:montrons|montre|constatons|constate|observons|observe|démontrons|démontre|concluons|conclus)|(?:les |nos |mes |l’)?(?:résultats?|données|analyses?) (?:montrent?|suggèrent?|indiquent?|révèlent?|confirment?|démontrent?)', q: 'Vous dites « %s ». Quelle est votre preuve la plus solide, et quelle autre explication est possible ?', hint: 'Une preuve, une autre explication, et pourquoi vous préférez la vôtre.', n: 14 },
      { k: 'figure', who: 1, about: 'un chiffre', re: '\\d+(?:[.,]\\d+)? ?(?:%|pour cent|points)', back: 5, q: 'Vous avancez « %s ». Quelle confiance avez-vous dans ce chiffre, et qu’est-ce qui le ferait changer ?', hint: 'D’où vient le chiffre, de combien il peut bouger, et pourquoi.' },
      { k: 'cause', who: 1, about: 'la cause et l’effet', re: 'à cause de|en raison de|entraînent?|provoquent?|causent?|mènent? à|conduisent? à|conduit à|améliorent?|réduisent?|réduit|augmentent?|influencent?|influe|favorisent?', back: 4, q: '« %s » ressemble à une relation de cause à effet. Comment savez-vous que ce n’est pas un simple lien ?', hint: 'Ce que vous avez contrôlé, et ce que vous n’avez pas pu contrôler.' },
      { k: 'compare', who: 1, about: 'la comparaison', re: '(?:plus|moins|meilleure?s?|supérieure?s?|inférieure?s?) (?:\\p{L}+ ){0,3}(?:que|à)|par rapport à|comparée?s? (?:à|aux?)', back: 4, q: '« %s » : par rapport à quoi exactement, et la comparaison est-elle juste ?', hint: 'Nommez la comparaison, puis une façon dont elle vous avantage.' },
      { k: 'new', who: 2, about: 'la nouveauté', re: 'première? (?:étude|fois)|pour la première fois|inédite?s?|nouve(?:au|lle|l) (?:\\p{L}+ )?(?:méthode|approche|modèle|cadre|regard|théorie|outil)|contribue|contribution|lacune|peu étudiée?s?|méconnue?s?', q: 'Vous affirmez « %s ». Qui s’en était le plus approché avant vous, et que manquait-il ?', hint: 'Reconnaissez leur apport en une phrase, puis votre pas de plus.' },
      { k: 'limit', who: 0, about: 'les limites', re: 'limitée?s?|limites?|cependant|toutefois|néanmoins|bien que|malgré|recherches? (?:futures?|ultérieures?)', q: 'Vous écrivez « %s ». À quel point cela affaiblit-il votre conclusion ?', hint: 'Dites ce qui tient toujours, et ce qui ne tient plus.' },
      { k: 'wide', who: 2, about: 'la portée', re: 'tous|toutes|toujours|jamais|chaque|en général|généralement|universel(?:le|lement)?|partout', back: 2, q: '« %s » va loin. Où cela cesserait-il d’être vrai ?', hint: 'Un lieu ou un groupe où vous ne vous y attendriez pas.' },
      { k: 'use', who: 2, about: 'l’utilité', re: 'implications?|devrai(?:t|ent)|politiques? publiques?|praticiens?|praticiennes?|recommand(?:e|ons|ations?)|pourrai(?:t|ent) (?:aider|servir|éclairer)|permet(?:tra|trait|tent)? de', back: 2, q: 'Vous évoquez « %s ». Que devrait-on faire autrement dès la semaine prochaine grâce à votre travail ?', hint: 'Une personne, une action.' }
    ]
  };
  var TERM = { en: { about: 'a term', q: 'You use the term “%s”. Define it in one sentence for somebody outside your field.', hint: 'Plain words, then one example.' }, fr: { about: 'un terme', q: 'Vous employez le terme « %s ». Définissez-le en une phrase pour quelqu’un d’un autre domaine.', hint: 'Des mots simples, puis un exemple.' } };
  var GENERAL = {
    en: [[2, 'what to remember', 'If we remember only one thing from your thesis, what should it be?', 'One sentence. Then stop.'], [0, 'starting again', 'What would you do differently if you started again tomorrow?', 'One real change, and what it would have given you.'], [1, 'the weak point', 'Which part of your argument would a critic attack first?', 'Name it yourself, then how you would answer.'],
      [2, 'what comes next', 'What is the next question your work opens?', 'One question somebody could start on.'], [0, 'a surprise', 'What surprised you most along the way?', 'The surprise, then what you did with it.'], [1, 'being wrong', 'What result would have proved you wrong?', 'Say it plainly: it shows the test was real.']],
    fr: [[2, 'l’essentiel', 'Si nous ne retenons qu’une chose de votre thèse, laquelle ?', 'Une phrase. Puis arrêtez-vous.'], [0, 'recommencer', 'Que feriez-vous autrement si vous recommenciez demain ?', 'Un vrai changement, et ce qu’il vous aurait apporté.'], [1, 'le point faible', 'Quelle partie de votre argument un critique attaquerait-il d’abord ?', 'Nommez-la vous-même, puis votre réponse.'],
      [2, 'la suite', 'Quelle est la prochaine question que votre travail ouvre ?', 'Une question que quelqu’un pourrait commencer.'], [0, 'une surprise', 'Qu’est-ce qui vous a le plus surpris en chemin ?', 'La surprise, puis ce que vous en avez fait.'], [1, 'avoir tort', 'Quel résultat aurait prouvé que vous aviez tort ?', 'Dites-le simplement : cela montre que le test était réel.']]
  };
  P.guessLang = function (t) { t = ' ' + String(t || '').toLowerCase() + ' '; var n = function (l) { return l.reduce(function (a, w) { return a + t.split(' ' + w + ' ').length - 1; }, 0); }; return n(['le', 'la', 'les', 'des', 'une', 'est', 'dans', 'nous', 'et']) > n(['the', 'of', 'and', 'is', 'in', 'to', 'we', 'a']) ? 'fr' : 'en'; };
  function term(list, lang) {   // an acronym, else the long word used most often
    var all = list.join(' '), m = /(?:^|[^\p{L}])(\p{Lu}{2,6})(?![\p{L}])/u.exec(all), best = null;
    if (m) best = m[1];
    else {
      var stop = lang === 'fr' ? /^(cette|résultats?|recherches?|thèse|étude|analyse|données|également|plusieurs|notamment)$/ : /^(research|results?|thesis|analysis|between|through|different|studies|however|findings|participants)$/, cnt = {};
      (all.toLowerCase().match(/\p{L}{8,}/gu) || []).forEach(function (w) { if (!stop.test(w)) cnt[w] = (cnt[w] || 0) + 1; });
      best = Object.keys(cnt).filter(function (w) { return cnt[w] >= 2; }).sort(function (a, b) { return cnt[b] - cnt[a] || b.length - a.length; })[0] || null;
    }
    if (!best) return null;
    var low = best.toLowerCase(), from = list.filter(function (s) { return s.toLowerCase().indexOf(low) >= 0; })[0];
    return from ? { word: best, from: from } : null;
  }
  P.panel = function (abstract, lang, n) {
    lang = RULES[lang] ? lang : 'en'; n = n || 6;
    var list = P.sentences(abstract), used = {}, out = [];
    RULES[lang].forEach(function (r) {
      var re = rx(r.re), hit = null;
      list.forEach(function (s, i) { var f = find(re, s); if (f && (!hit || (used[hit.i] || 0) > (used[i] || 0))) hit = { s: s, i: i, at: f.at }; });
      if (!hit) return;
      used[hit.i] = (used[hit.i] || 0) + 1;
      var at = hit.at;
      if (r.back) { var before = hit.s.slice(0, at).trim().split(/\s+/).filter(Boolean), keep = before.slice(-r.back); at = hit.s.lastIndexOf(keep.join(' '), hit.at); if (at < 0) at = hit.at;
        // never start in the clause before, nor on a joining word
        var lead = hit.s.slice(at, hit.at), cut = Math.max(lead.lastIndexOf(', '), lead.lastIndexOf('; '), lead.lastIndexOf(': ')); if (cut >= 0) at += cut + 2;
        var join; while ((join = /^(?:and|that|but|which|et|que|mais|qui) /i.exec(hit.s.slice(at, hit.at)))) at += join[0].length; }
      out.push({ k: r.k, who: r.who, about: r.about, q: r.q.replace('%s', function () { return clip(hit.s, at, r.n || 11).replace(/ (?:and|or|et|ou)(?: \S+){0,2}…$/, '…'); }), from: hit.s, hint: r.hint });
    });
    var t = term(list, lang);
    if (t) out.push({ k: 'term', who: 0, about: TERM[lang].about, q: TERM[lang].q.replace('%s', function () { return t.word; }), from: t.from, hint: TERM[lang].hint });
    // turn by turn round the table, so no examiner asks everything
    var seats = [[], [], []], turn = []; out.forEach(function (q) { seats[q.who].push(q); });
    while (seats.some(function (s) { return s.length; })) seats.forEach(function (s) { if (s.length) turn.push(s.shift()); });
    var pick = turn.slice(0, n), g = GENERAL[lang].slice();
    while (pick.length < n && g.length) { var x = g.shift(); pick.push({ k: 'general', who: x[0], about: x[1], q: x[2], from: '', hint: x[3] }); }
    return pick;
  };
  P.defence = {
    load: function () { try { var d = JSON.parse(localStorage.getItem('mb.defence') || 'null'); return d && Array.isArray(d.questions) ? d : null; } catch (e) { return null; } },
    save: function (d) { try { localStorage.setItem('mb.defence', JSON.stringify(d)); return true; } catch (e) { return false; } },
    clear: function () { localStorage.removeItem('mb.defence'); }
  };

  /* ------------------------------------------------------------------ signs of an inside joke (never a judgement of what is funny) */
  var SIGNS = [
    ['remember (?:when|that|the|how)|(?:do )?you remember|tu te souviens|vous vous souvenez', 'It asks people to remember. Only those who were there can.'],
    ['that (?:night|time|trip|weekend|summer|party|holiday|day)|cette (?:nuit|fois|soirée)', 'It points at an event the room has not heard about yet.'],
    ['you know who(?: you are)?|you know what I mean|we all know|those who know|if you know,? you know|vous savez qui', 'It winks at people who already know.'],
    ['you had to be there|long story|don[’\']t ask|let[’\']s just say|enough said|what happened (?:in|at)|stays in|no names|il fallait être là', 'It says a story exists and then keeps it back.'],
    ['as (?:we|he|she|they) (?:always |used to )?says?|we always say|our (?:joke|word|song|thing)|inside joke|(?:nick)?named|a\\.?k\\.?a\\.?|also known as|the (?:gang|lads|boys|girls|crew|group chat)', 'It uses a word or a name that belongs to a small group.']
  ];
  P.jokes = function (cards, wpm) {
    var out = [];
    (cards || []).forEach(function (c, i) {
      var text = String(c && c.text || ''), secs = Math.round(text.split(/\s+/).filter(Boolean).length / (wpm || 140) * 60), hits = [];
      SIGNS.forEach(function (s) { var f = find(rx(s[0]), text); if (f) hits.push({ words: f.text, why: s[1] }); });
      if (hits.length || (c && c.inside)) out.push({ i: i, secs: secs, long: secs > 20, marked: !!(c && c.inside), signs: hits });
    });
    return out;
  };

  /* ------------------------------------------------------------------ the speaker's own words
     Speech recognition writes "cool in skis" for a surname it never met. Where the sound of the letters is close to one
     of the words on the speaker's list, their word goes back in. Scores never use recognised words at all. */
  function plain(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ph/g, 'f').replace(/(ck|c|q)/g, 'k').replace(/z/g, 's').replace(/w/g, 'v').replace(/y/g, 'i').replace(/[^\p{L}\d]/gu, '').replace(/(.)\1+/g, '$1'); }
  function dist(a, b) {
    var p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) { var d = p[0]; p[0] = i; for (j = 1; j <= b.length; j++) { var t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, d + (a[i - 1] === b[j - 1] ? 0 : 1)); d = t; } }
    return p[b.length];
  }
  P.list = function (s) { return String(s || '').split(/[,\n;]/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length > 1; }).slice(0, 60); };
  P.ownWords = function (text, list) {
    var own = (Array.isArray(list) ? list : P.list(list)).map(function (w) { return { w: w, p: plain(w), n: w.split(/\s+/).length }; }).filter(function (o) { return o.p; });
    text = String(text || ''); if (!own.length) return [[text, false]];
    var tok = [], re = /[\p{L}\d'’-]+/gu, m; while ((m = re.exec(text))) tok.push([m.index, m.index + m[0].length, m[0]]);
    var out = [], from = 0, i = 0;
    while (i < tok.length) {
      var best = null;
      own.forEach(function (o) {
        for (var n = 1; n <= o.n + 2 && i + n <= tok.length; n++) {
          var heard = text.slice(tok[i][0], tok[i + n - 1][1]); if (/[.!?,]\s/.test(heard)) break;
          var h = plain(heard), len = Math.max(h.length, o.p.length), s = h === o.p ? 1 : len < 6 ? 0 : 1 - dist(h, o.p) / len;
          if (s >= (n > o.n ? 0.72 : 0.78) && (!best || s > best.s)) best = { s: s, n: n, o: o, heard: heard };
        }
      });
      if (best) { if (tok[i][0] > from) out.push([text.slice(from, tok[i][0]), false]); out.push([best.o.w, best.heard]); from = tok[i + best.n - 1][1]; i += best.n; } else i++;
    }
    if (from < text.length) out.push([text.slice(from), false]);
    return out;
  };

  /* ------------------------------------------------------------------ calendar file: whole-day entries, no alarms */
  P.ics = function (title, items, key) {
    var e = function (s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); };
    var fold = function (l) { var out = '', b = 0; Array.from(l).forEach(function (ch) { var n = unescape(encodeURIComponent(ch)).length; if (b + n > 73) { out += '\r\n '; b = 1; } out += ch; b += n; }); return out; };
    var next = function (d) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10).replace(/-/g, ''); };
    var stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MrBigStage//Countdown plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    items.forEach(function (it) {
      L.push('BEGIN:VEVENT', 'UID:' + String(key || 'talk').replace(/[^\w]/g, '') + '-' + it.date + '@mrbigstage', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + it.date.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + next(it.date), 'SUMMARY:' + e(it.title + ' (' + title + ')'), 'DESCRIPTION:' + e(it.text), 'TRANSP:TRANSPARENT', 'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  };
  P.saveIcs = function (title, items, key) {
    var a = document.createElement('a'), url = URL.createObjectURL(new Blob([P.ics(title, items, key)], { type: 'text/calendar;charset=utf-8' }));
    a.href = url; a.download = 'plan-' + (String(title).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50) || 'talk') + '.ics';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 20000);
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = P;
})(typeof window !== 'undefined' ? window : globalThis);
