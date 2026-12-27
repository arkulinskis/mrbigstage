// node tools/testing/prep_test.js: the rule engines of theme/assets/mb-prep.js (thesis questions, inside-joke signs, own words, calendar file)
const P = require('../../theme/assets/mb-prep.js'), A = require('assert');
const en = 'This thesis examines how small libraries choose what to throw away. Using semi-structured interviews with 24 participants in three cities, we ask who decides and on what grounds. Results show that staff rely on memory more than on circulation data, and that weeding reduces complaints by 18 percent. This is the first study to follow weeding decisions over a full year. However, our sample is limited to public libraries. The findings could inform training for new librarians across the sector.';
const fr = 'Cette thèse étudie la façon dont les petites bibliothèques choisissent ce qu’elles jettent. À partir de 24 entretiens menés dans trois villes, nous analysons qui décide. Les résultats montrent que le personnel se fie davantage à sa mémoire qu’aux données de prêt, et que le désherbage réduit les plaintes de 18 %. C’est la première étude à suivre ces décisions pendant un an. Cependant, notre échantillon est limité aux bibliothèques publiques.';
for (const [t, l] of [[en, 'en'], [fr, 'fr']]) {
  A.equal(P.guessLang(t), l);
  const q = P.panel(t, l, 8); A.equal(q.length, 8);
  if (process.argv[2]) q.forEach(x => console.log(x.who, x.q, '\n     <', x.from.slice(0, 90)));
  A.ok(q.filter(x => x.from).length >= 7, l + ' questions come from the text');
  q.forEach(x => { if (x.from) A.ok(t.includes(x.from), 'the source is really in the abstract: ' + x.from); A.ok(!/%s|undefined/.test(x.q)); });
  A.ok(new Set(q.map(x => x.who)).size === 3, 'all three examiners ask'); A.ok(new Set(q.map(x => x.k + x.q)).size === 8);
}
A.equal(P.panel('', 'en', 6).length, 6); A.ok(P.panel('Hello.', 'xx', 6).every(x => !x.from));
A.ok(P.panel('A costs $& and $1 leads to more than all of it, always.', 'en', 12).length);
const j = P.jokes([{ text: 'Good evening, I am Ana.' }, { text: 'Remember that night in the snow? You had to be there. ' + 'word '.repeat(60) }, { text: 'Our song.', inside: true }]);
A.equal(j.length, 2); A.equal(j[0].i, 1); A.ok(j[0].long && j[0].signs.length >= 2); A.ok(j[1].marked && !j[1].long);
const own = (t, l) => P.ownWords(t, l).map(x => x[0]).join('');
A.equal(own('my name is cool in skis and I work', 'Kulinskis'), 'my name is Kulinskis and I work');
A.equal(own('we use cooper netties every day', 'Kubernetes'), 'we use Kubernetes every day');
A.equal(own('the weather is nice today', 'Kulinskis, Riga'), 'the weather is nice today');
A.equal(own('hello there', ''), 'hello there');
const ics = P.ics('My, talk; big', [{ date: '2027-02-28', title: 'First run', text: 'a\nb ' + 'é'.repeat(80) }], '[1,2]');
A.ok(ics.includes('DTEND;VALUE=DATE:20270301') && ics.includes('SUMMARY:First run (My\\, talk\\; big)') && ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75) && !/VALARM/.test(ics));
console.log('PREP TEST PASSED');
