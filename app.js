'use strict';
/* Blue Line : sprint 14 jours → repos → marathon 90 jours. Tout l'état = des fiches { v, t } dans « fiches ».
   Clés : cfg, ok:<séance>:<étape>, min:<séance>:<étape>:<appareil>, ph:<séance>, txt:<séance>:<nom>, w:<mot> (révision), x:<mot> (mot ajouté), c:<exercice>, jog:<date>:<case> */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const garder = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Mémoire de l’appareil pleine'); } };

// ---------- Fiches et synchronisation ----------
let fiches = lire('bl-fiches', {}), aEnvoyer = lire('bl-envoi', {}), lien = lire('bl-lien', null), etatSync = '', enSync = false, minuterie = 0;
const appareil = lire('bl-app', null) || (() => { const a = Math.random().toString(36).slice(2, 7); garder('bl-app', a); return a; })();
const get = (k, d) => fiches[k] && fiches[k].v !== null ? fiches[k].v : d;
function set(k, v) {
  fiches[k] = { v, t: Math.max(Date.now(), (fiches[k]?.t || 0) + 1) }; aEnvoyer[k] = 1;
  garder('bl-fiches', fiches); garder('bl-envoi', aEnvoyer);
  clearTimeout(minuterie); minuterie = setTimeout(synchro, 2500);
}
(function brancherParLien() {
  const p = new URLSearchParams(location.hash.slice(1)), d = p.get('d'), j = p.get('j');
  if (d && j && /^[\w-]{20,}$/.test(d)) { lien = { d, j }; garder('bl-lien', lien); }
  // Sur iPhone, l'adresse garde le code : c'est elle que « Sur l'écran d'accueil » enregistre.
  if (location.hash && !/iPhone|iPad/.test(navigator.userAgent)) history.replaceState(null, '', location.pathname);
})();
async function synchro() {
  if (!lien || enSync) return;
  if (!navigator.onLine) { etatSync = 'hors ligne'; return; }
  enSync = true;
  const envoi = {}; Object.keys(aEnvoyer).slice(0, 400).forEach(k => { if (fiches[k]) envoi[k] = fiches[k]; });
  try {
    const r = await fetch('https://script.google.com/macros/s/' + lien.d + '/exec', { method: 'POST', body: JSON.stringify({ jeton: lien.j, fiches: envoi }), signal: AbortSignal.timeout(20000) }).then(x => x.json());
    if (!r.ok) throw new Error(r.erreur);
    Object.keys(envoi).forEach(k => { if (fiches[k].t === envoi[k].t) delete aEnvoyer[k]; });
    let neuf = false;
    for (const k in r.fiches) if (!fiches[k] || r.fiches[k].t > fiches[k].t) { fiches[k] = r.fiches[k]; neuf = true; }
    garder('bl-fiches', fiches); garder('bl-envoi', aEnvoyer);
    etatSync = 'à jour'; if (neuf && !occupe()) afficher();
  } catch (e) { etatSync = 'en attente'; }
  enSync = false; pastille();
  if (etatSync === 'à jour' && Object.keys(aEnvoyer).length) { clearTimeout(minuterie); minuterie = setTimeout(synchro, 1500); }
}
const occupe = () => $('#etape').open || $('#feuille').open || revision;

// ---------- Dates et phases ----------
const JOUR = 864e5;
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const date = s => { const [a, m, j] = s.split('-').map(Number); return new Date(a, m - 1, j); };
const plus = (s, n) => { const d = date(s); d.setDate(d.getDate() + n); return iso(d); };
const ecart = (a, b) => Math.round((date(b) - date(a)) / JOUR);
const dire = (s, o = { weekday: 'long', day: 'numeric', month: 'long' }) => date(s).toLocaleDateString('fr-FR', o);
const auj = () => iso(new Date());
const cfg = () => Object.assign({ debut: '2026-12-28', n: 1, repos: 7, marathon: 90, heure: '18:30' }, get('cfg', {}));
const reglage = o => set('cfg', Object.assign({}, cfg(), o));
function phase(jour = auj()) {
  const c = cfg(), i = ecart(c.debut, jour);
  if (i < 0) return { p: 'avant', reste: -i };
  if (i < 14) return { p: 'sprint', i };
  if (i < 14 + c.repos) return { p: 'repos', i: i - 14, long: c.repos };
  const m = i - 14 - c.repos;
  if (m < c.marathon) return { p: 'marathon', i: m };
  return { p: 'repos', i: m - c.marathon, long: 0 };
}
const sid = (p, i) => (p === 'sprint' ? 's' : 'm') + cfg().n + '-' + String(i + 1).padStart(2, '0');

// ---------- Séances : 50 / 30 / 20 ----------
const ETAPES = { in: ['Écoute', .5], pat: ['Repère', .3], out: ['Parle', .2] };
const courte = s => get('court:' + s, false);
const duree = (p, s) => p === 'marathon' ? (courte(s) ? 30 : 60) : (courte(s) ? 60 : 180);
const cible = (p, s, e) => Math.round(duree(p, s) * ETAPES[e][1]);
const fait = (s, e) => !!get('ok:' + s + ':' + e, false);
const complet = s => Object.keys(ETAPES).every(e => fait(s, e));
const secondes = (s, e) => Object.keys(fiches).reduce((t, k) => k.startsWith('min:' + s + ':' + e + ':') ? t + (fiches[k].v || 0) : t, 0);
const ajouter = (s, e, n) => { const k = 'min:' + s + ':' + e + ':' + appareil; set(k, Math.max(0, get(k, 0) + n)); };
const totaux = () => { const t = { in: 0, pat: 0, out: 0 }; for (const k in fiches) { const m = k.match(/^min:[^:]+:(in|pat|out):/); if (m) t[m[1]] += fiches[k].v || 0; } return t; };
const hm = s => { const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''); };
function contenu(p, i) {
  if (p === 'sprint') return JOURS[i];
  const j = JOURS[i % 14], vids = JOURS.flatMap(x => x.v), faibles = tempsFaibles();
  return { ...j, t: 'Jour ' + (i + 1), but: MISSIONS[i % MISSIONS.length], k: faibles.slice(0, 2), v: [0, 1, 2].map(n => vids[(i * 3 + n) % vids.length]), o: MISSIONS[i % MISSIONS.length], libre: true };
}

// ---------- Chrono (continue même si l'écran s'éteint) ----------
let chrono = lire('bl-chrono', null); // { s, e, dep }
function arreter(max = 4 * 3600) {
  if (!chrono) return;
  const n = Math.min(max, Math.round((Date.now() - chrono.dep) / 1000));
  if (n > 2) ajouter(chrono.s, chrono.e, n);
  chrono = null; localStorage.removeItem('bl-chrono');
}
function lancer(s, e) { arreter(); chrono = { s, e, dep: Date.now() }; garder('bl-chrono', chrono); }
const vif = (s, e) => secondes(s, e) + (chrono && chrono.s === s && chrono.e === e ? (Date.now() - chrono.dep) / 1000 : 0);

// ---------- Mots : 4 révisions de plus en plus espacées ----------
const PAUSES = [1, 7, 16, 35];
const cle = en => en.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
const fabrique = {};
JOURS.forEach(j => j.p.forEach(([en, fr, ex]) => fabrique[cle(en)] = { en, fr, ex }));
function motsActifs() { // expressions des jours ouverts + mots ajoutés
  const r = {};
  for (const k in fiches) {
    if (k.startsWith('x:') && fiches[k].v) r[k.slice(2)] = fiches[k].v;
    if (k.startsWith('w:') && fabrique[k.slice(2)]) r[k.slice(2)] = fabrique[k.slice(2)];
  }
  return r;
}
function aRevoir() {
  const m = motsActifs(), t = auj(), dus = [], neufs = [];
  for (const id in m) { const w = get('w:' + id, null); if (!w) neufs.push(id); else if (w.n < 4 && w.d <= t) dus.push(id); }
  const vus = Object.keys(fiches).filter(k => k.startsWith('w:') && fiches[k].v?.p === t).length;
  dus.sort((a, b) => get('w:' + a).d < get('w:' + b).d ? -1 : 1);
  return dus.concat(neufs.slice(0, Math.max(0, 8 - vus))).slice(0, 30);
}
const trou = m => m.trou || (m.ex || '').replace(new RegExp(m.en.replace(/ ?\+ -ing|…/g, '').split(' / ')[0].trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '____');
function noter(id, su) {
  const w = get('w:' + id, { n: 0, d: '' }), n = su ? w.n + 1 : 0;
  set('w:' + id, { n, d: n >= 4 ? '9999-12-31' : plus(auj(), PAUSES[n]), ...(w.p ? { p: w.p } : !w.d ? { p: auj() } : {}) });
}
let revision = null;

// ---------- Conjugaison (banque de Nabih, 14 temps) ----------
const norm = s => String(s).toLowerCase().replace(/[’‘`´]/g, "'").replace(/[.!?,;:"()]/g, ' ').replace(/\s+/g, ' ').trim();
function variantes(brut) {
  const s = norm(brut).replace(/\bwon't\b/g, 'will not').replace(/\bcan't\b|\bcan not\b/g, 'cannot').replace(/n't\b/g, ' not').replace(/'m\b/g, ' am').replace(/'re\b/g, ' are').replace(/'ve\b/g, ' have').replace(/'ll\b/g, ' will');
  let r = [s];
  [["'d", [' would', ' had']], ["'s", [' is', ' has']]].forEach(([k, l]) => { r = r.flatMap(x => x.includes(k) ? l.map(y => x.split(k).join(y)) : [x]); });
  r = r.flatMap(x => { const m = x.match(/^(i|you|he|she|it|we|they|someone|there)\s+(.+)$/); return m ? [x, m[2]] : [x]; });
  return r.map(x => x.replace(/\s+/g, ' ').trim());
}
const juste = (saisi, ok) => { const v = new Set(variantes(saisi)); return ok.some(a => variantes(a).some(x => v.has(x))); };
function scoreTemps(k) { let c = 0, w = 0; CONJ.items.forEach(i => { if (i.t === k) { const r = get('c:' + i.id, null); if (r) { c += r.c; w += r.w; } } }); return { n: c + w, a: c + w ? c / (c + w) : null }; }
const tempsFaibles = () => CONJ.order.map(k => [k, scoreTemps(k)]).sort((a, b) => (a[1].a ?? .5) - (b[1].a ?? .5)).map(x => x[0]);
function exercices(cles, n) {
  const t = auj(), poids = i => { const r = get('c:' + i.id, null); if (!r) return 1; const due = plus(r.d, r.ok ? (r.c > 1 ? 30 : 7) : 1) <= t; return due ? (r.ok ? 2 : 0) : 9; };
  const tas = cles.map(k => CONJ.items.filter(i => i.t === k).sort((a, b) => poids(a) - poids(b))), r = [];
  for (let x = 0; r.length < n && x < 20; x++) for (const l of tas) if (l[x] && r.length < n) r.push(l[x]);
  return r;
}

// ---------- Voix ----------
const dossier = () => new Promise((ok, ko) => { const r = indexedDB.open('bl-voix', 1); r.onupgradeneeded = () => r.result.createObjectStore('v', { keyPath: 't' }); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const voixToutes = async () => { const d = await dossier(); return new Promise((ok, ko) => { const r = d.transaction('v').objectStore('v').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); };
const voixGarder = async o => { const d = await dossier(); return new Promise((ok, ko) => { const x = d.transaction('v', 'readwrite'); x.objectStore('v').put(o); x.oncomplete = ok; x.onerror = () => ko(x.error); }); };
let micro = null;
async function enregistrer(s, zone) {
  if (micro) { micro.stop(); return; }
  if (!navigator.mediaDevices || !window.MediaRecorder) return toast('Pas de micro ici. Utilise Dictaphone.');
  try {
    const flux = await navigator.mediaDevices.getUserMedia({ audio: true }), m = new MediaRecorder(flux), bouts = [], dep = Date.now(), txt = $('.rec-t', zone);
    micro = m; $('.rond', zone).classList.add('on'); $('.rond', zone).setAttribute('aria-label', 'Arrêter');
    const tic = setInterval(() => txt.textContent = mmss((Date.now() - dep) / 1000) + ' · touche pour arrêter', 250);
    m.ondataavailable = e => e.data.size && bouts.push(e.data);
    m.onstop = async () => {
      clearInterval(tic); flux.getTracks().forEach(t => t.stop()); micro = null;
      $('.rond', zone).classList.remove('on'); $('.rond', zone).setAttribute('aria-label', 'Enregistrer'); txt.textContent = 'Enregistré. Touche pour recommencer.';
      try { await voixGarder({ t: dep, s, j: auj(), d: Math.round((Date.now() - dep) / 1000), b: new Blob(bouts, { type: m.mimeType }) }); if (s === 'jour0') set('ok:jour0', 1); } catch (e) { toast('Enregistrement impossible à garder'); }
      montrerVoix(s, $('.voix', zone));
    };
    m.start(1000);
  } catch (e) { toast('Micro refusé : autorise-le dans les réglages du navigateur'); }
}
async function montrerVoix(s, z) {
  if (!z) return;
  try { const l = (await voixToutes()).filter(x => !s || x.s === s).sort((a, b) => a.t - b.t);
    z.innerHTML = ''; l.forEach(x => { const d = document.createElement('div'); d.innerHTML = `<p class="petit gris">${x.s === 'jour0' ? 'Jour 0' : esc(dire(x.j, { day: 'numeric', month: 'short' }))} · ${mmss(x.d)}</p><audio controls preload="metadata"></audio>`; $('audio', d).src = URL.createObjectURL(x.b); z.append(d); });
    if (!l.length && !s) z.innerHTML = '<p class="gris">Aucune voix sur cet appareil. Elles restent là où tu les enregistres.</p>'; } catch (e) { z.textContent = ''; }
}
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function parler(t) {
  if (!window.speechSynthesis) return toast('Pas de voix sur cet appareil');
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t.replace(/…|\+ -ing/g, '')); u.lang = 'en-US'; u.rate = .95;
  const v = speechSynthesis.getVoices().find(x => x.lang === 'en-US' && /Samantha|Ava|Google US/.test(x.name)); if (v) u.voice = v; speechSynthesis.speak(u);
}
const SON = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 010 6M19 6.5a8 8 0 010 11"/></svg>';

// ---------- Petits outils ----------
let tt; function toast(t) { const e = $('#toast'), hote = $$('dialog').filter(d => d.open).pop() || document.body; hote.append(e); e.textContent = t; requestAnimationFrame(() => e.classList.add('on')); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 2600); }
async function copier(t, m = 'Copié') { try { await navigator.clipboard.writeText(t); } catch (e) { const a = document.createElement('textarea'); a.value = t; ($$('dialog').filter(d => d.open).pop() || document.body).append(a); a.select(); document.execCommand('copy'); a.remove(); } toast(m); }
function feuille(h) { const f = $('#feuille'); f.innerHTML = h + '<button class="btn" data-a="fermer">Fermer</button>'; if (!f.open) f.showModal(); f.scrollTop = 0; return f; }
function telecharger(nom, texte, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texte], { type })); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

// ---------- Les 3 prompts ----------
const PROMPTS = {
  1: (s, c) => { const p = (get('ph:' + s, []).filter(x => x && x.trim())), l = p.length ? p : c.s; return `I'm a French speaker learning English. My level is B1+/B2 and I'm aiming for C1. Here are sentences I found today while listening:\n${l.map((x, i) => (i + 1) + '. ' + x).join('\n')}\n\n1. Pick the ONE most useful pattern in these sentences. Don't give me the rule yet: ask me 2 questions so I find it myself.\n2. After my answer, confirm or correct my rule in simple words, and tell me the typical mistake French speakers make with it.\n3. Give me 3 everyday examples with the same pattern.\n4. Quiz me with 5 short exercises (fill in the blank or transform the sentence), one at a time. Wait for my answer before correcting.\nKeep everything in simple English.`; },
  2: (s, c) => `Here is what I said or wrote in English today. My mission was: "${c.o}"\nI tried to use: ${c.p.map(x => x[0]).join(' / ')}.\n\n"""\n${get('txt:' + s + ':prod', '').trim() || '[colle ton texte ici]'}\n"""\n\n1. Correct only what is wrong or sounds unnatural, as a table: what I said / better / why (one short line).\n2. Show me my 2 most important mistakes and one sentence each to practice.\n3. Rewrite my text the way a New Yorker my age would say it, same ideas, same length.\n4. Ask me one follow-up question so I have to speak again.`,
  3: (s, c) => `Let's role-play in English. You are an American in New York. Situation, based on today's topic: "${c.o}"\nRules:\n- Talk like in real life: short turns, one question at a time.\n- Never switch to French, even if I do. If I'm stuck, help me with a simpler English word.\n- Don't correct me during the conversation.\n- Try to make me use: ${c.p.map(x => x[0]).join(' / ')}.\nAfter 10 minutes, or when I say "stop", give me my 5 most useful corrections and one thing I did well.\nStart now with your first line.`
};
const boutonPrompt = (n, t) => `<div class="pile"><button class="btn" data-a="prompt" data-n="${n}">${t}</button></div>`;

// ---------- Écrans ----------
let onglet = 'jour', ouvert = null; // ouvert = { p, i, s, e }
function pastille() { const n = aRevoir().length, b = $('#n-mots'); b.hidden = !n; b.textContent = n; $$('#nav button').forEach(x => x.dataset.o === onglet ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')); const s = $('#sync'); if (s) s.textContent = lien ? 'Synchronisation : ' + (etatSync || 'en cours') : 'Cet appareil n’est pas encore branché aux autres.'; }
function afficher() { if (onglet !== 'mots') revision = null; ({ jour: vueJour, plan: vuePlan, mots: vueMots, bilan: vueBilan })[onglet](); pastille(); }

const dossard = (haut, num, titre, sous, bas = '') => `<div class="dossard"><i class="trou"></i><i class="trou d"></i><div class="haut">${haut}</div><div class="num ${String(num).length > 2 ? 'long' : ''}">${num}</div><div class="theme"><h1 style="font-size:34px">${esc(titre)}</h1><p>${esc(sous)}</p></div>${bas}</div>`;
const talons = (p, s) => { const suiv = Object.keys(ETAPES).find(e => !fait(s, e)); return `<div class="talons">${Object.entries(ETAPES).map(([e, [n]]) => `<button class="talon ${fait(s, e) ? 'fait' : e === suiv ? 'suivant' : ''}" data-a="etape" data-e="${e}"><b>${n}</b><span>${fait(s, e) ? 'fait' : cible(p, s, e) + ' min'}</span></button>`).join('')}</div>`; };
const route = ici => `<div class="route" role="img" aria-label="${JOURS.filter((_, i) => complet(sid('sprint', i))).length} jours terminés sur 14">${JOURS.map((_, i) => `<i class="${complet(sid('sprint', i)) ? 'ok' : i === ici ? 'ici' : ''}"></i>`).join('')}</div>`;
const rangMots = () => { const n = aRevoir().length; return n ? `<button class="rang" data-a="reviser"><span class="n">${n}</span><span><b>Mots à revoir</b><small>Échauffement, ${Math.max(1, Math.round(n * .4))} min</small></span><span class="puce">Ouvrir</span></button>` : ''; };

function vueJour() {
  const f = phase(), v = $('#vue');
  if (f.p === 'avant') {
    const pret = [['ok:jour0', 'Enregistre ta voix du jour 0', 'Deux minutes, sans préparer', 'jour0'], ['ok:tel', 'Mets l’appli sur ton iPhone', 'Un QR code à scanner', 'tel'], ['ok:agenda', 'Bloque les séances dans ton agenda', '14 créneaux d’un coup', 'agenda']];
    v.innerHTML = `<div class="cols"><div>${dossard('SPRINT ANGLAIS', 'J-' + f.reste, 'Départ ' + dire(cfg().debut), '14 jours, 3 heures par jour, ou 1 heure les jours chargés.')}</div>
      <div><button class="btn go" data-a="partir">Partir aujourd’hui</button><div><h2>Avant le départ</h2><div>${pret.map(([k, t, d, a]) => `<button class="rang ${get(k, 0) ? 'ok' : ''}" data-a="${a}"><span><b>${t}</b><small>${d}</small></span><span class="puce">${get(k, 0) ? 'Fait' : 'Ouvrir'}</span></button>`).join('')}</div></div></div></div>`;
    return;
  }
  if (f.p === 'repos') {
    const j = auj(), cases = [['ci', 'Écouter quelque chose de facile'], ['voix', 'Une note vocale'], ['journal', 'Trois lignes de journal']], suite = f.long ? plus(j, f.long - f.i) : null;
    v.innerHTML = `<div class="cols"><div>${dossard('REPOS ACTIF', f.i + 1, '15 minutes, pas plus', 'Tu gardes l’oreille en anglais sans te cramer.')}</div>
      <div><div class="bloc">${cases.map(([k, t]) => `<button class="case" role="checkbox" aria-checked="${!!get('jog:' + j + ':' + k, 0)}" data-a="jog" data-k="${k}">${t}</button>`).join('')}</div>
      <label>Journal du jour<textarea rows="4" data-txt="txt:j-${j}:journal" placeholder="Today I…">${esc(get('txt:j-' + j + ':journal', ''))}</textarea></label>${rangMots()}
      <p class="gris">${suite ? 'Le marathon commence ' + esc(dire(suite)) + '.' : 'Prêt à repartir ?'}</p>${suite ? '' : '<button class="btn go" data-a="resprint">Relancer un sprint</button>'}</div></div>`;
    return;
  }
  const s = sid(f.p, f.i), c = contenu(f.p, f.i), suiv = Object.keys(ETAPES).find(e => !fait(s, e));
  const manques = f.p === 'sprint' ? JOURS.map((_, i) => i).filter(i => i < f.i && !complet(sid('sprint', i))) : [];
  v.dataset.p = f.p; v.dataset.i = f.i;
  v.innerHTML = `<div class="cols"><div>${dossard(f.p === 'sprint' ? 'SPRINT ANGLAIS · JOUR' : 'MARATHON · JOUR', f.i + 1, f.p === 'sprint' ? c.t : 'Aujourd’hui', c.but, talons(f.p, s))}</div>
    <div>${f.p === 'sprint' && f.i < 3 && !get('ok:jour0', 0) ? `<button class="rang" data-a="jour0"><span class="n">0</span><span><b>D’abord, ta voix du jour 0</b><small>2 minutes, 5 questions, sans préparer</small></span><span class="puce">Ouvrir</span></button>` : ''}${suiv ? `<button class="btn go" data-a="etape" data-e="${suiv}">${vif(s, suiv) > 60 ? 'Reprendre' : 'Commencer'} : ${ETAPES[suiv][0].toLowerCase()}, ${cible(f.p, s, suiv)} min</button>` : `<div class="bloc"><h2>Journée terminée.</h2><p class="gris">${hm(Object.keys(ETAPES).reduce((t, e) => t + secondes(s, e), 0))} d’anglais aujourd’hui. ${f.i === 13 && f.p === 'sprint' ? 'Le sprint est fini, place au repos.' : 'À demain.'}</p></div>`}
    <div class="choix"><button data-a="court" data-v="0" aria-pressed="${!courte(s)}">Séance normale<br><b>${f.p === 'sprint' ? '3 h' : '1 h'}</b></button><button data-a="court" data-v="1" aria-pressed="${!!courte(s)}">Jour chargé<br><b>${f.p === 'sprint' ? '1 h' : '30 min'}</b></button></div>
    <div>${rangMots()}${manques.length ? `<button class="rang" data-a="jour" data-i="${manques[0]}"><span class="n">${manques[0] + 1}</span><span><b>${manques.length > 1 ? manques.length + ' jours à rattraper' : 'Un jour à rattraper'}</b><small>Quand tu peux, sans tout reprendre</small></span><span class="puce">Ouvrir</span></button>` : ''}</div>
    ${f.p === 'sprint' ? route(f.i) : ''}</div></div>`;
}
function ficheJour(i) {
  const s = sid('sprint', i), c = JOURS[i], d = plus(cfg().debut, i);
  const f = feuille(`<p class="gris">${esc(dire(d))}</p><h1>${i + 1}. ${esc(c.t)}</h1><p>${esc(c.but)}</p><div class="bloc" style="padding:0">${talons('sprint', s).replace('border-top', 'x')}</div><div><h3>À écouter</h3>${c.v.map(x => `<p class="petit" style="margin-top:6px"><b>${esc(x[2])}</b> <span class="gris">${esc(x[3])}, ${x[1]} min</span></p>`).join('')}</div><div><h3>Ta mission</h3><p>${esc(c.o)}</p></div>`);
  f.dataset.p = 'sprint'; f.dataset.i = i;
}
function vuePlan() {
  const c = cfg(), f = phase(), finS = plus(c.debut, 13), dR = plus(c.debut, 14), dM = plus(dR, c.repos), fM = plus(dM, c.marathon - 1), court = { day: 'numeric', month: 'short' };
  $('#vue').innerHTML = `<h1>Parcours</h1>${route(f.p === 'sprint' ? f.i : -1)}<div class="cols"><div><h2>Sprint, 14 jours</h2><div>${JOURS.map((j, i) => { const s = sid('sprint', i), ok = complet(s); return `<button class="rang ${ok ? 'ok' : f.p === 'sprint' && f.i === i ? 'ici' : ''}" data-a="jour" data-i="${i}"><span class="n">${i + 1}</span><span><b>${esc(j.t)}</b><small>${esc(dire(plus(c.debut, i), { weekday: 'short', day: 'numeric', month: 'short' }))}</small></span><span class="puce">${ok ? 'Fait' : f.p === 'sprint' && f.i === i ? 'Aujourd’hui' : ''}</span></button>`; }).join('')}</div></div>
    <div><h2>Après le sprint</h2><div class="bloc pile"><h3>Repos actif, ${c.repos} jours</h3><p class="gris">${dire(dR, court)} au ${dire(plus(dM, -1), court)} : 15 minutes par jour pour ne pas perdre l’élan.</p></div><div class="bloc pile"><h3>Marathon, ${c.marathon} jours</h3><p class="gris">${dire(dM, court)} au ${dire(fM, court)} : une heure par jour, avec les temps que tu rates le plus.</p></div>
    <button class="btn" data-a="reglages">Changer les dates</button>
    <details><summary>La méthode en clair</summary><div class="pile"><p><b>50 % écoute.</b> Du vrai anglais que tu comprends à 80 ou 90 %.</p><p><b>30 % repère.</b> Tu trouves la règle toi-même, puis tu t’entraînes.</p><p><b>20 % parle.</b> Tu réutilises le jour même. C’est là que ça rentre.</p><p><b>4 ou 5 expressions par jour</b>, pas plus, revues à 1, 7, 16 puis 35 jours d’intervalle.</p><p class="petit gris">Méthode de Vika Luts, « how I’m learning multiple languages in 2027 ». <a href="https://youtu.be/qYDa2RPSts4" target="_blank" rel="noopener">Revoir la vidéo</a></p></div></details></div></div>`;
}
function vueMots() {
  const v = $('#vue');
  if (revision) {
    if (!revision.l.length) { const n = revision.bons, t = revision.faits; revision = null; v.innerHTML = `<div class="etroit pile"><h1>C’est revu.</h1><p class="gris">${n} sur ${t} du premier coup. Les ratés reviennent demain.</p><button class="btn go" data-a="onglet" data-o="jour">Retour à la séance</button></div>`; return; }
    const id = revision.l[0], m = motsActifs()[id]; if (!m) { revision.l.shift(); return vueMots(); }
    v.innerHTML = `<div class="etroit pile"><div class="ligne"><button class="lien" data-a="stop-rev">Arrêter</button><span class="gris">${revision.l.length} restants</span></div>
      <button class="carte" data-a="voir" ${revision.vu ? 'disabled style="color:inherit"' : ''}><span class="fr">${esc(m.fr)}</span><span class="tr">${esc(revision.vu ? m.ex || '' : trou(m))}</span>${revision.vu ? `<span class="en">${esc(m.en)}</span>` : '<span class="puce">Dis-le à voix haute, puis touche</span>'}</button>
      ${revision.vu ? `<div class="deux"><button class="btn" data-a="note" data-v="0">Raté</button><button class="btn" data-a="note" data-v="1" style="background:var(--bleu);color:var(--papier)">Je l’ai</button></div><button class="btn fin" style="margin-inline:auto" data-a="dire" data-t="${esc(m.ex || m.en)}">Écouter</button>` : ''}</div>`;
    return;
  }
  const m = motsActifs(), ids = Object.keys(m), n = aRevoir().length, su = ids.filter(i => get('w:' + i, { n: 0 }).n >= 4).length;
  v.innerHTML = `<div class="etroit pile"><h1>${n ? n + (n > 1 ? ' mots à revoir' : ' mot à revoir') : 'Rien à revoir'}</h1><p class="gris">${ids.length ? `${ids.length} dans ta boîte, ${su} ancrés.` : 'Tes premières expressions arrivent avec l’étape « Repère » du jour 1.'}</p>${n ? '<button class="btn go" data-a="reviser">Réviser</button>' : ''}<button class="btn" data-a="mot">Ajouter un mot</button>
    <div>${ids.reverse().map(i => { const w = get('w:' + i, null); return `<div class="expr"><div><b>${esc(m[i].en)}</b><span class="gris">${esc(m[i].fr)}</span></div><span class="puce">${!w ? 'nouveau' : w.n >= 4 ? 'ancré' : w.n + ' / 4'}</span><button class="son" data-a="dire" data-t="${esc(m[i].en)}" aria-label="Écouter ${esc(m[i].en)}">${SON}</button></div>`; }).join('')}</div></div>`;
}
function vueBilan() {
  const t = totaux(), T = t.in + t.pat + t.out, pc = x => T ? Math.round(x / T * 100) : 0, objectif = 42 + cfg().marathon;
  const notes = CONJ.order.map(k => [k, scoreTemps(k)]).filter(x => x[1].n).sort((a, b) => a[1].a - b[1].a);
  $('#vue').innerHTML = `<h1>Progrès</h1><div class="cols"><div><div class="bloc"><p class="gros">${(T / 3600).toFixed(1).replace('.', ',')} h</p><p class="gris" style="margin-top:10px">d’anglais. Le sprint en vise 42, avec le marathon ${objectif}.</p></div>
    <div><h2>Ton équilibre</h2><div class="barre" style="margin-top:12px">${T ? ['in', 'pat', 'out'].map(e => `<i style="flex:${t[e] || .001}"></i>`).join('') : '<i style="flex:50;opacity:.3"></i><i style="flex:30;opacity:.3"></i><i style="flex:20;opacity:.3"></i>'}</div><div class="leg">${Object.entries(ETAPES).map(([e, [n, p]]) => `<div><b>${pc(t[e])} %</b><span class="petit gris">${n}, vise ${p * 100}</span></div>`).join('')}</div></div>
    <details><summary>Combien d’heures jusqu’au C1 ?</summary><p>Cambridge compte environ 200 heures guidées pour passer de B2 à C1. Sprint et marathon t’en donnent ${objectif} : le sprint te débloque à l’oral, c’est la régularité ensuite qui fait le niveau.</p></details></div>
    <div><div><h2>Tes temps, du plus fragile au plus solide</h2>${notes.length ? notes.map(([k, a]) => `<button class="temps" data-a="lecon" data-k="${k}"><b>${esc(CONJ.lessons[k].name)}</b><span class="gris">${Math.round(a.a * 100)} %</span><span class="jauge"><i style="width:${a.a * 100}%"></i></span></button>`).join('') : '<p class="gris" style="margin-top:8px">Fais tes premiers exercices, le classement s’affiche ici.</p>'}</div>
    <div><h2>Ta voix</h2><div class="voix pile" id="voix"></div></div>
    <button class="btn" data-a="reglages">Réglages</button><p class="petit gris" id="sync"></p></div></div>`;
  montrerVoix(null, $('#voix'));
}

// ---------- L'étape plein écran ----------
function ouvrir(p, i, e) {
  const s = sid(p, i), c = contenu(p, i); ouvert = { p, i, s, e, c, vi: 0, st: true };
  const d = $('#etape'); $('#feuille').open && $('#feuille').close();
  d.innerHTML = `<div class="tete"><div class="ligne"><button class="x" data-a="quitter" aria-label="Fermer">×</button><h3 style="flex:1">${ETAPES[e][0]}</h3><button class="chrono" data-a="chrono"></button></div><div class="jauge"><i></i></div></div><div class="corps">${{ in: pageEcoute, pat: pageRepere, out: pageParle }[e](s, c)}
    <div class="pile"><button class="btn go" data-a="fini">${fait(s, e) ? 'Déjà fait, revenir' : 'C’est fait'}</button><button class="btn" data-a="plus15">J’ai fait 15 min ailleurs</button></div></div>`;
  if (!d.open) d.showModal(); d.scrollTop = 0; document.body.style.overflow = 'hidden';
  if (e === 'pat') { ouvert.ex = exercices(c.k, courte(s) ? 6 : 10); ouvert.x = 0; ouvert.b = 0; exo(); }
  if (e === 'out') montrerVoix(s, $('.voix', d));
  tic();
}
// Passages : 'pod' = on peut faire autre chose, 'conc' = assis, on note. À la fin de chaque vidéo, l'appli s'arrête et le dit à voix haute.
const passages = (s, c) => courte(s) ? [{ v: 0, m: 'conc' }] : [{ v: 0, m: 'pod' }, { v: 0, m: 'conc' }, ...c.v.slice(1).map((_, n) => ({ v: n + 1, m: 'pod' }))];
const MODES = { pod: ['Podcast', 'Tu peux ranger, cuisiner, marcher. Ça s’arrête tout seul à la fin.'], conc: ['Concentré', 'Assieds-toi. Mets pause et note 3 phrases que tu n’aurais pas su dire.'] };
const pasFaits = s => get('pas:' + s, []);
const listePas = (s, c) => passages(s, c).map((x, n) => { const v = c.v[x.v], ok = pasFaits(s).includes(n); return `<button class="rang ${ok ? 'ok' : n === ouvert.pi ? 'ici' : ''}" data-a="video" data-n="${n}"><span class="n">${n + 1}</span><span><b>${MODES[x.m][0]}${x.v === 0 && x.m === 'conc' && n ? ', la même vidéo' : ''}</b><small>${esc(v[2])}</small></span><span class="puce">${ok ? 'Fait' : v[1] + ' min'}</span></button>`; }).join('');
const pageEcoute = (s, c) => `<div class="pile"><div id="mode" class="bloc"></div><div id="ecran"></div><div class="choix"><button data-a="st" data-v="0">Sans sous-titres</button><button data-a="st" data-v="1">Sous-titres anglais</button></div></div>
  <div><h2>${courte(s) ? 'Une vidéo suffit' : 'Dans cet ordre'}</h2><div id="passages"></div><p class="gris">Du temps en plus ? Prends ce que tu aimes, en anglais.</p></div>
  <div class="pile"><h2>Vole 3 phrases</h2><p class="gris">Celles que tu aimerais savoir sortir. Elles servent à l’étape suivante.</p>${[0, 1, 2].map(n => `<textarea rows="1" data-ph="${n}" aria-label="Phrase ${n + 1}" autocapitalize="sentences" lang="en">${esc(get('ph:' + s, [])[n] || '')}</textarea>`).join('')}<button class="btn fin" data-a="mot">Ajouter un mot à ma boîte</button></div>`;
const pageRepere = (s, c) => `<div class="pile"><h2>Trouve la règle</h2><ul class="phrases" lang="en">${c.s.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p><b>${esc(c.q)}</b></p><textarea rows="2" data-txt="txt:${s}:regle" placeholder="Ma règle, avec mes mots">${esc(get('txt:' + s + ':regle', ''))}</textarea><details class="regle"><summary>Voir la réponse</summary><p>${c.r}</p></details></div>
  <div class="pile"><h2>Entraîne-toi</h2><div id="exo" class="bloc"></div></div>
  <div><h2>5 expressions du jour</h2>${c.p.map(x => `<div class="expr"><div><b lang="en">${esc(x[0])}</b><span class="gris">${esc(x[1])}</span><br><span lang="en">${esc(x[2])}</span></div><button class="son" data-a="dire" data-t="${esc(x[2])}" aria-label="Écouter">${SON}</button></div>`).join('')}</div>
  <div class="pile"><h2>Creuse tes 3 phrases avec Claude</h2>${boutonPrompt(1, 'Copier le prompt 1')}<a class="btn" href="https://claude.ai/new" target="_blank" rel="noopener">Ouvrir Claude</a></div>`;
const pageParle = (s, c) => `<div class="pile"><h2>Répète en décalé, ${courte(s) ? 3 : 10} min</h2><p class="gris">Relance la vidéo, parle par-dessus une demi-seconde après la personne. Copie sa mélodie, pas seulement ses mots.</p><a class="btn" href="https://www.youtube.com/watch?v=${c.v[0][0]}" target="_blank" rel="noopener">Ouvrir la vidéo</a></div>
  <div class="pile"><h2>Ta mission</h2><p class="mission">${esc(c.o)}</p><p class="gris">Place au moins 3 de ces expressions :</p><p lang="en"><b>${c.p.map(x => esc(x[0])).join(' &nbsp;/&nbsp; ')}</b></p>${magneto()}</div>
  <div class="pile"><h2>Fais-toi corriger</h2><p class="gris">Touche le micro du clavier et redis ton texte, ou écris 5 phrases.</p><textarea rows="5" data-txt="txt:${s}:prod" lang="en" placeholder="So, basically…">${esc(get('txt:' + s + ':prod', ''))}</textarea>${boutonPrompt(2, 'Copier le prompt 2 : corrige-moi')}${boutonPrompt(3, 'Copier le prompt 3 : jeu de rôle')}<a class="btn" href="https://claude.ai/new" target="_blank" rel="noopener">Ouvrir Claude</a></div>`;
const magneto = () => `<div class="rec"><button class="rond" data-a="rec" aria-label="Enregistrer"></button><span class="rec-t">Touche et parle</span></div><div class="voix pile"></div>`;
function choisirPas(n) { const x = passages(ouvert.s, ouvert.c)[n]; ouvert.pi = n; ouvert.vi = x.v; ouvert.st = x.m === 'conc'; montrerPas(); }
function montrerPas() {
  const { s, c, pi } = ouvert, x = passages(s, c)[pi]; $('#passages').innerHTML = listePas(s, c);
  $('#mode').innerHTML = `<h3>${pi + 1}. ${MODES[x.m][0]}</h3><p>${MODES[x.m][1]}</p>`;
  $$('[data-a=st]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.v === '1') === ouvert.st));
}
function annoncer(t) { if (!window.speechSynthesis) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'fr-FR'; const v = speechSynthesis.getVoices().find(x => x.lang === 'fr-FR' && /Thomas|Audrey|Google/.test(x.name)); if (v) u.voice = v; speechSynthesis.speak(u); }
function finVideo() {
  const { s, c, pi } = ouvert, l = passages(s, c); arreter(); tic();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
  const faits = [...new Set([...pasFaits(s), pi])]; set('pas:' + s, faits);
  const suiv = l.findIndex((_, n) => !faits.includes(n)); let titre, texte;
  if (suiv < 0) { titre = 'Écoute terminée'; texte = 'Note tes 3 phrases plus bas, puis touche « C’est fait ».'; annoncer('Écoute terminée. Note tes trois phrases, puis passe à la suite.'); }
  else { const x = l[suiv], conc = x.m === 'conc'; choisirPas(suiv); titre = conc ? 'Stop. Maintenant, concentre-toi' : 'Stop. Tu peux te relâcher'; texte = MODES[x.m][1];
    annoncer(conc ? 'Stop. Le mode podcast est fini. Assieds-toi devant l’écran : maintenant, tu te concentres.' : 'Stop. La vidéo est finie. La suivante, tu peux l’écouter en mode podcast.'); }
  $('#mode').innerHTML = ''; $('#mode').hidden = true;
  $('#ecran').innerHTML = `<div class="bloc pile" role="status"><h2>${titre}</h2><p>${texte}</p><p class="gris">Le chrono est en pause.</p>${suiv < 0 ? '' : `<button class="btn go" data-a="lire">Lancer : ${MODES[l[suiv].m][0].toLowerCase()}, ${c.v[l[suiv].v][1]} min</button>`}</div>`;
  $('#etape').scrollTo({ top: 0 });
}
// Le lecteur YouTube prévient par message quand la vidéo est finie (état 0).
addEventListener('message', e => {
  if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin) || !ouvert) return;
  const cadre = $('iframe.video'); if (!cadre || e.source !== cadre.contentWindow) return;
  let d; try { d = JSON.parse(e.data); } catch (x) { return; }
  cadre.dataset.lie = 1; if (d.event === 'infoDelivery' && d.info?.duration) cadre.dataset.duree = d.info.duration;
  const etat = d.event === 'onStateChange' ? d.info : d.info?.playerState;
  if (etat === 1) cadre.dataset.joue = 1;
  if (etat === 0 && cadre.dataset.joue) finVideo();
});
setInterval(() => { const c = $('iframe.video'); if (c && !c.dataset.lie) c.contentWindow.postMessage('{"event":"listening","id":"bl","channel":"widget"}', 'https://www.youtube-nocookie.com'); }, 700);
function video() {
  $('#mode').hidden = false; montrerPas();
  const x = ouvert.c.v[ouvert.vi];
  $('#ecran').innerHTML = navigator.onLine ? `<iframe class="video" src="https://www.youtube-nocookie.com/embed/${x[0]}?enablejsapi=1&origin=${encodeURIComponent(location.origin)}&autoplay=1&playsinline=1&rel=0&hl=en&cc_lang_pref=en&cc_load_policy=${ouvert.st ? 1 : 0}" title="${esc(x[2])}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>` : '<p class="bloc">Pas de réseau : la vidéo attendra. L’étape « Repère » marche hors ligne.</p>';
}
const vignette = () => { const x = ouvert.c.v[ouvert.vi]; $('#ecran').innerHTML = `<button class="video" data-a="lire" aria-label="Lire ${esc(x[2])}"><img src="https://i.ytimg.com/vi/${x[0]}/hqdefault.jpg" alt=""></button>`; };
function exo() {
  const z = $('#exo'), it = ouvert.ex[ouvert.x];
  if (!it) { z.innerHTML = `<h3>${ouvert.b} sur ${ouvert.ex.length}</h3><p class="gris">Les ratés reviennent demain.</p><button class="btn" data-a="encore">Encore une série</button>`; return; }
  const p = it.s.split('{}'); let n = 0;
  z.innerHTML = `<div class="ligne"><span class="gris">${ouvert.x + 1} sur ${ouvert.ex.length}</span><button class="lien" data-a="lecon" data-k="${it.t}">Voir la leçon</button></div><form id="f-exo"><p class="exo" lang="en">${p.map((t, i) => esc(t) + (i < p.length - 1 ? `<input type="text" aria-label="Trou ${++n}" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" size="${Math.max(7, it.a[i][0].length)}">` : '')).join('')}</p>${it.fr ? `<p class="gris">${esc(it.fr)}</p>` : ''}<div class="avis pile" aria-live="polite"></div><button class="btn" style="margin-top:12px">Vérifier</button></form>`;
}
function corriger(f) {
  const it = ouvert.ex[ouvert.x], ch = $$('input', f);
  if (f.dataset.ok) { ouvert.x++; exo(); $('#exo input')?.focus({ preventScroll: true }); return; }
  const vide = ch.find(x => !x.value.trim()); if (vide) return vide.focus();
  const r = ch.map((x, i) => juste(x.value, it.a[i])), ok = r.every(Boolean); ch.forEach((x, i) => { x.classList.add(r[i] ? 'ok' : 'ko'); x.readOnly = true; });
  const a = get('c:' + it.id, { c: 0, w: 0 }); set('c:' + it.id, { c: a.c + (ok ? 1 : 0), w: a.w + (ok ? 0 : 1), ok: ok ? 1 : 0, d: auj() }); if (ok) ouvert.b++;
  let i = 0; const plein = it.s.replace(/\{\}/g, () => it.a[i++][0]).replace(/\s*\([^)]*\)/g, '');
  $('.avis', f).innerHTML = `<p class="${ok ? 'ok-t' : 'ko-t'}">${ok ? 'Juste.' : 'Raté. La bonne phrase :'}</p>${ok ? '' : `<p lang="en"><b>${esc(plein[0].toUpperCase() + plein.slice(1))}</b></p>`}<p class="petit">${esc(it.w)}</p>`;
  f.dataset.ok = 1; const b = $('button.btn', f); b.textContent = 'Suivant'; b.focus({ preventScroll: true });
}
function lecon(k) { const l = CONJ.lessons[k]; feuille(`<h2>${esc(l.name)}</h2><p>${l.fr}</p><p><b>Forme.</b> ${l.forme}</p><p><b>Quand.</b> ${l.quand}</p><p><b>Mots qui l’annoncent.</b> ${l.mots}</p><ul class="phrases">${l.ex.map(x => `<li>${x}</li>`).join('')}</ul>${l.piege ? `<p><b>Piège.</b> ${l.piege}</p>` : ''}`); }
function tic() {
  if (!ouvert || !$('#etape').open) return;
  const { p, s, e } = ouvert, n = vif(s, e), b = $('.chrono'), m = chrono && chrono.s === s && chrono.e === e;
  if (!b) return; b.textContent = mmss(n); b.classList.toggle('marche', !!m); b.setAttribute('aria-label', (m ? 'Arrêter' : 'Lancer') + ' le chrono, ' + mmss(n));
  $('#etape .jauge i').style.width = Math.min(100, n / 60 / cible(p, s, e) * 100) + '%';
}
setInterval(tic, 500);
function quitter() { if (micro) micro.stop(); arreter(); $('#etape').close(); $('#etape').innerHTML = ''; ouvert = null; document.body.style.overflow = ''; afficher(); window.scrollTo(0, 0); }

// ---------- Réglages, téléphone, agenda ----------
const adresse = () => 'https://nabihelhoub.github.io/blue-line/#d=' + lien.d + '&j=' + lien.j;
function telephone() {
  if (!lien) return feuille('<h2>Brancher cet appareil</h2><p>Ouvre Blue Line sur ton Mac, « Mets l’appli sur ton iPhone », puis scanne le QR code. Ou colle le lien ici.</p><input type="url" id="l-lien" placeholder="https://…" aria-label="Lien de branchement"><button class="btn go" data-a="coller">Brancher</button>');
  const q = qrcode(0, 'M'); q.addData(adresse()); q.make();
  feuille(`<h2>Mets l’appli sur ton iPhone</h2><div id="qr">${q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</div><ol style="padding-left:22px"><li>Ouvre l’appareil photo et vise le code.</li><li>Dans Safari : Share, puis « Add to Home Screen ».</li><li>Ouvre Blue Line depuis l’icône.</li></ol><p class="petit gris">Ce code donne accès à ton carnet. Ne le partage pas.</p><button class="btn" data-a="tel-ok">C’est fait</button><button class="btn" data-a="copier-lien">Copier le lien</button>`);
}
function agenda() { feuille(`<h2>Bloque les 14 séances</h2><label>Heure de début<input type="time" id="h-ag" value="${esc(cfg().heure)}"></label><label>Durée<span class="choix" id="d-ag"><button data-a="duree" data-v="180" aria-pressed="true">3 h</button><button data-a="duree" data-v="60" aria-pressed="false">1 h</button></span></label><p class="gris">Ouvre le fichier sur ton Mac : Calendrier ajoute tout, avec un rappel 10 minutes avant.</p><button class="btn go" data-a="ics">Créer le fichier d’agenda</button>`); }
function ics() {
  const h = $('#h-ag').value || '18:30', d = +$('#d-ag [aria-pressed=true]').dataset.v, z = x => x.toISOString().replace(/[-:]|\.\d+/g, ''), t = x => x.replace(/[,;\\]/g, '\\$&');
  const l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Blue Line//FR'];
  JOURS.forEach((j, i) => { const a = date(plus(cfg().debut, i)); a.setHours(...h.split(':').map(Number)); l.push('BEGIN:VEVENT', 'UID:bl-' + cfg().n + '-' + (i + 1) + '@blue-line', 'DTSTAMP:' + z(new Date()), 'DTSTART:' + z(a), 'DTEND:' + z(new Date(+a + d * 6e4)), 'SUMMARY:' + t(`Anglais, jour ${i + 1} : ${j.t}`), 'URL:https://nabihelhoub.github.io/blue-line/', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Anglais', 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT'); });
  l.push('END:VCALENDAR'); telecharger('sprint-anglais.ics', l.join('\r\n'), 'text/calendar'); reglage({ heure: h }); set('ok:agenda', 1); $('#feuille').close(); afficher();
}
function reglages() {
  const c = cfg();
  feuille(`<h2>Réglages</h2><label>Premier jour du sprint<input type="date" id="r-debut" value="${c.debut}"></label><p class="petit gris">Tu as raté des jours ? Décale la date : ce que tu as fait reste fait.</p><label>Jours de repos avant le marathon<input type="text" inputmode="numeric" id="r-repos" value="${c.repos}"></label><button class="btn go" data-a="r-ok">Enregistrer</button><button class="btn" data-a="tel">Brancher un appareil</button><button class="btn" data-a="agenda">Séances dans l’agenda</button><button class="btn" data-a="sauver">Télécharger une sauvegarde</button><p class="petit gris" id="sync"></p>`); pastille();
}
function ajoutMot() { feuille('<form id="f-mot" class="pile"><h2>Un mot de plus</h2><label>En anglais<input type="text" name="en" autocapitalize="off" autocomplete="off" required lang="en"></label><label>En français<input type="text" name="fr" autocomplete="off" required></label><label>La phrase où tu l’as entendu<textarea name="ex" rows="2" lang="en"></textarea></label><button class="btn go">Ajouter</button></form>'); }
function jour0() { const f = feuille(`<h2>Ta voix du jour 0</h2><ol class="pile" lang="en" style="padding-left:1.3em"><li>What’s your name and where do you live?</li><li>What do you do?</li><li>What do you do for fun?</li><li>Why do you want to move to New York?</li><li>What’s hard for you in English?</li></ol><p class="gris">Deux minutes, sans notes. Le jour 14, tu referas la même et tu compareras.</p>${magneto()}`); f.dataset.s = 'jour0'; montrerVoix('jour0', $('.voix', f)); }

// ---------- Actions ----------
const ici = el => { const h = el.closest('[data-p]'); return [h.dataset.p, +h.dataset.i]; };
const A = {
  onglet: b => { onglet = b.dataset.o; afficher(); window.scrollTo(0, 0); },
  partir: () => { reglage({ debut: auj() }); afficher(); }, resprint: () => { reglage({ debut: auj(), n: cfg().n + 1 }); afficher(); },
  etape: b => { const [p, i] = ici(b); ouvrir(p, i, b.dataset.e); if (b.dataset.e === 'in') { const n = passages(ouvert.s, ouvert.c).findIndex((_, n) => !pasFaits(ouvert.s).includes(n)); choisirPas(Math.max(0, n)); vignette(); } },
  court: b => { const [p, i] = ici(b); set('court:' + sid(p, i), b.dataset.v === '1'); afficher(); },
  jour: b => ficheJour(+b.dataset.i), quitter,
  chrono: () => { chrono && chrono.s === ouvert.s && chrono.e === ouvert.e ? arreter() : lancer(ouvert.s, ouvert.e); tic(); },
  plus15: () => { ajouter(ouvert.s, ouvert.e, 900); tic(); toast('15 min ajoutées'); },
  fini: () => { const { s, e, c } = ouvert; set('ok:' + s + ':' + e, 1); if (e === 'pat') c.p.forEach(x => { const k = 'w:' + cle(x[0]); if (!get(k, null)) set(k, { n: 0, d: plus(auj(), 1) }); }); quitter(); },
  lire: () => { window.speechSynthesis?.cancel(); if (!chrono) lancer(ouvert.s, ouvert.e); video(); tic(); },
  video: b => { choisirPas(+b.dataset.n); A.lire(); $('#etape').scrollTo({ top: 0 }); },
  st: b => { ouvert.st = b.dataset.v === '1'; $$('[data-a=st]').forEach(x => x.setAttribute('aria-pressed', x === b)); if ($('iframe.video')) video(); },
  encore: () => { ouvert.ex = exercices(ouvert.c.k, 10); ouvert.x = ouvert.b = 0; exo(); },
  lecon: b => lecon(b.dataset.k), dire: b => parler(b.dataset.t),
  prompt: b => copier(PROMPTS[b.dataset.n](ouvert.s, ouvert.c), 'Copié. Colle-le dans Claude.'),
  rec: b => { const f = b.closest('dialog'); enregistrer(f.id === 'etape' ? ouvert.s : 'jour0', f); },
  fermer: () => $('#feuille').close(),
  reviser: () => { revision = { l: aRevoir(), vu: false, bons: 0, faits: 0 }; onglet = 'mots'; afficher(); window.scrollTo(0, 0); },
  'stop-rev': () => { revision = null; afficher(); }, voir: () => { revision.vu = true; vueMots(); $('[data-v="1"]').focus({ preventScroll: true }); },
  note: b => { const su = b.dataset.v === '1'; noter(revision.l.shift(), su); revision.faits++; if (su) revision.bons++; revision.vu = false; vueMots(); pastille(); },
  mot: ajoutMot, jour0, tel: telephone, agenda, reglages, ics,
  'tel-ok': () => { set('ok:tel', 1); $('#feuille').close(); }, 'copier-lien': () => copier(adresse(), 'Lien copié'),
  coller: () => { try { const p = new URLSearchParams(new URL($('#l-lien').value.trim()).hash.slice(1)); if (!p.get('d') || !p.get('j')) throw 0; lien = { d: p.get('d'), j: p.get('j') }; garder('bl-lien', lien); $('#feuille').close(); toast('Branché'); synchro(); } catch (e) { toast('Ce lien n’est pas le bon'); } },
  duree: b => $$('[data-a=duree]').forEach(x => x.setAttribute('aria-pressed', x === b)),
  'r-ok': () => { const d = $('#r-debut').value, r = parseInt($('#r-repos').value, 10); if (!d || !(r >= 0 && r < 60)) return toast('Vérifie les dates'); reglage({ debut: d, repos: r }); $('#feuille').close(); },
  sauver: () => telecharger('blue-line-' + auj() + '.json', JSON.stringify(fiches, null, 1), 'application/json'),
  jog: b => { const k = 'jog:' + auj() + ':' + b.dataset.k, v = get(k, 0) ? 0 : 1; set(k, v); b.setAttribute('aria-checked', !!v); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && A[b.dataset.a]) { if (b.tagName === 'BUTTON') e.preventDefault(); A[b.dataset.a](b); return; } const n = e.target.closest('#nav button'); if (n) A.onglet(n); });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'f-exo') corriger(e.target);
  if (e.target.id === 'f-mot') { const d = Object.fromEntries(new FormData(e.target)), id = cle(d.en); if (!id) return; set('x:' + id, { en: d.en.trim(), fr: d.fr.trim(), ex: d.ex.trim() }); $('#feuille').close(); toast('Ajouté à ta boîte'); } });
let ts; const sauveTexte = el => { if (el.dataset.txt) set(el.dataset.txt, el.value.slice(0, 6000)); if (el.dataset.ph && ouvert) set('ph:' + ouvert.s, $$('[data-ph]').map(x => x.value.slice(0, 400))); };
document.addEventListener('input', e => { if (e.target.dataset.txt || e.target.dataset.ph) { clearTimeout(ts); ts = setTimeout(() => sauveTexte(e.target), 400); } });
document.addEventListener('change', e => { clearTimeout(ts); sauveTexte(e.target); });
$('#etape').addEventListener('cancel', e => { if (e.target.id === 'etape') { e.preventDefault(); quitter(); } });
$('#feuille').addEventListener('close', () => { document.body.append($('#toast')); if (micro && !ouvert) micro.stop(); if (!ouvert) afficher(); });

// ---------- Démarrage ----------
let jourVu = auj();
function reveil() { if (document.visibilityState !== 'visible') return; synchro(); if (jourVu !== auj()) { jourVu = auj(); if (!occupe()) afficher(); } reg?.update().catch(() => { }); }
let reg = null;
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const avait = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(r => reg = r).catch(() => { });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (avait && !occupe()) location.reload(); });
}
document.addEventListener('visibilitychange', reveil); addEventListener('pageshow', reveil); addEventListener('online', synchro);
navigator.storage?.persist?.();
arreter(45 * 60); // appli fermée en plein chrono : on compte 45 min au plus
afficher(); synchro();
