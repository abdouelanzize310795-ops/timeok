'use strict';
/* ---------- Outils ---------- */
const MIN = 60000, DUP = 2 * MIN, LATE_EXIT = 4 * 60 * MIN;
const JOURS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'], ORDRE = [1, 2, 3, 4, 5, 6, 0];
const N = window.Native || null;
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const p2 = n => String(n).padStart(2, '0');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const dayOf = t => { const d = new Date(t); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const at = (day, hm, plus) => { const a = day.split('-').map(Number), b = hm.split(':').map(Number); return new Date(a[0], a[1] - 1, a[2] + (plus || 0), b[0], b[1]).getTime(); };
const addDay = (day, n) => dayOf(at(day, '12:00', n));
const dow = day => new Date(at(day, '12:00')).getDay();
const hm = t => { const d = new Date(t); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
const hmin = m => Math.floor(m / 60) + ' h ' + p2(m % 60);
const money = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u00a0') + '\u00a0' + S.conf.devise;
const dfr = (day, o) => new Date(at(day, '12:00')).toLocaleDateString('fr-FR', o || {weekday: 'short', day: '2-digit', month: '2-digit'});
const mfr = m => dfr(m + '-01', {month: 'long', year: 'numeric'});
const num = v => { const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : NaN; };

/* ---------- Données ---------- */
const S = {emp: {}, hor: {}, pt: {}, conf: {devise: 'FC'}, secret: null, last: 0};
const KEY = window.PROTO ? 'pointage-proto' : 'pointage';
let mem = {};
const Store = {
  all() {
    if (N) return JSON.parse(N.loadAll());
    try { mem = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
    return Object.keys(mem).map(k => [k.split('/')[0], k.split('/')[1], mem[k]]);
  },
  flush() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} },
  put(c, id, o) {
    const j = JSON.stringify(o);
    if (N) { if (!N.put(c, id, j)) { toast('Erreur : enregistrement impossible. Vérifiez l’espace libre de la tablette.'); return false; } return true; }
    mem[c + '/' + id] = j; this.flush(); return true;
  },
  del(c, id) { if (N) return N.del(c, id); delete mem[c + '/' + id]; this.flush(); return true; },
  replace(rows) {
    if (N) return N.replaceAll(JSON.stringify(rows));
    const sec = mem['secret/pin'], lic = mem['licence/x']; mem = {}; if (sec) mem['secret/pin'] = sec; if (lic) mem['licence/x'] = lic;
    rows.forEach(r => { mem[r[0] + '/' + r[1]] = r[2]; }); this.flush(); return true;
  }
};
function load() {
  S.emp = {}; S.hor = {}; S.pt = {}; S.conf = {devise: 'FC'}; S.secret = null; S.licence = null; S.demande = null; S.last = 0;
  Store.all().forEach(([c, id, j]) => {
    const o = JSON.parse(j);
    if (c === 'conf') S.conf = o; else if (c === 'secret') S.secret = o; else if (c === 'licence') S.licence = o; else if (c === 'demande') S.demande = o; else if (c === 'clock') S.last = o.t; else if (S[c]) S[c][id] = o;
  });
}
const save = (c, o) => { if (!Store.put(c, o.id, o)) return false; S[c][o.id] = o; return true; };
async function hash(pin, salt) {
  if (N) return N.hashPin(pin, salt);
  const e = new TextEncoder();
  if (!(window.crypto && crypto.subtle)) return 'demo:' + salt + pin; // aperçu navigateur seulement
  const k = await crypto.subtle.importKey('raw', e.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-1', salt: e.encode(salt), iterations: 60000}, k, 160);
  return btoa(String.fromCharCode.apply(null, new Uint8Array(b)));
}

/* ---------- Lecteur d'empreinte ----------
   MODE TEST. Pour brancher un vrai lecteur USB, remplacer ces deux fonctions :
   - enroll()          -> renvoie le gabarit d'un doigt
   - identify(gabarit) -> renvoie l'employé reconnu, ou null                     */
const Reader = {
  simulated: true,
  enroll() { return new Promise(r => setTimeout(() => r('SIM-' + uid()), 700)); },
  identify(tpl) { return Object.values(S.emp).find(e => e.actif && e.doigts.indexOf(tpl) >= 0) || null; }
};

/* ---------- Règles de pointage et de salaire ---------- */
const nuit = h => h.fin <= h.debut;
const plan = (day, h) => ({a: at(day, h.debut), b: at(day, h.fin, nuit(h) ? 1 : 0)});
const jourTravail = (t, h) => { const d = dayOf(t); return nuit(h) && hm(t) < h.fin ? addDay(d, -1) : d; };
const ptsDe = id => Object.values(S.pt).filter(p => p.emp === id);
function pointer(e, now) {
  const h = S.hor[e.horaire], day = jourTravail(now, h), pts = ptsDe(e.id);
  const last = pts.reduce((m, p) => Math.max(m, p.entree, p.sortie || 0), 0);
  if (last && now >= last && now - last < DUP) return {type: 'dup', at: last};
  const open = pts.filter(p => !p.sortie && p.entree <= now && (p.jour === day || now <= plan(p.jour, p.h).b + LATE_EXIT)).sort((a, b) => b.entree - a.entree)[0];
  if (open) {
    const q = Object.assign({}, open, {sortie: now});
    return save('pt', q) ? {type: 'out', p: q} : {type: 'fail'};
  }
  const done = pts.find(p => p.jour === day);
  if (done) return {type: 'done', p: done};
  // L'horaire et le taux du jour sont copiés : modifier la fiche plus tard ne change pas le passé.
  const p = {id: uid(), emp: e.id, jour: day, entree: now, sortie: null, h: {debut: h.debut, fin: h.fin, jours: h.jours.slice()}, taux: e.taux, corr: []};
  return save('pt', p) ? {type: 'in', p} : {type: 'fail'};
}
const minOf = t => Math.floor(t / MIN) * MIN;
function calc(p, now) {
  const pl = plan(p.jour, p.h), prevu = p.h.jours.indexOf(dow(p.jour)) >= 0;
  const retard = prevu ? Math.max(0, Math.round((minOf(p.entree) - pl.a) / MIN)) : 0;
  const paye = prevu && p.sortie ? Math.max(0, Math.round((Math.min(minOf(p.sortie), pl.b) - Math.max(minOf(p.entree), pl.a)) / MIN)) : 0;
  return {retard, paye, prevu, manque: !p.sortie && now > pl.b + LATE_EXIT, encours: !p.sortie && now <= pl.b + LATE_EXIT};
}
const joursDuMois = m => { const a = m.split('-').map(Number), n = new Date(a[0], a[1], 0).getDate(); return Array.from({length: n}, (_, i) => m + '-' + p2(i + 1)); };
const heuresHoraire = (h, m) => { const pl = plan('2026-01-05', h); return joursDuMois(m).filter(d => h.jours.indexOf(dow(d)) >= 0).length * (pl.b - pl.a) / 3600000; };
function mois(e, m, now) {
  const pts = ptsDe(e.id).filter(p => p.jour.slice(0, 7) === m), r = {min: 0, du: 0, jours: pts.length, retards: 0, absences: 0, manque: 0, hors: 0};
  pts.forEach(p => { const c = calc(p, now); r.min += c.paye; r.du += c.paye / 60 * p.taux; if (c.retard) r.retards++; if (c.manque) r.manque++; if (!c.prevu) r.hors++; });
  const h = S.hor[e.horaire], from = e.embauche > e.cree ? e.embauche : e.cree;
  joursDuMois(m).forEach(d => { if (d >= from && (!e.sorti || d <= e.sorti) && h.jours.indexOf(dow(d)) >= 0 && plan(d, h).b < now && !pts.some(p => p.jour === d)) r.absences++; });
  return r;
}

/* ---------- Identité de l'entreprise (logo et couleur choisis dans Réglages) ---------- */
const APP = 'TimeOK', PETROLE = '#0b5f63';
const SIGNE = '<svg class="signe" viewBox="8 9 50 50" aria-hidden="true"><path d="M39 16.800A19 19 0 1 0 49.600 30" fill="none" stroke="currentColor" stroke-width="5.500" stroke-linecap="round"/><path d="M22.500 33 30.500 41 50 17" fill="none" stroke="var(--coche)" stroke-width="5.500" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const produit = '<span class="produit">' + SIGNE + '<span>Time<b>OK</b></span></span>';
const COULEURS = [[PETROLE, 'Pétrole'], ['#1d4f91', 'Bleu'], ['#2f6b3c', 'Vert'], ['#8a4a05', 'Brun'], ['#8c1d3b', 'Bordeaux'], ['#3a3f44', 'Graphite']];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = c => '#' + c.map(v => p2h(Math.round(v))).join(''), p2h = v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
const melange = (c, d, t) => c.map((v, i) => v + (d[i] - v) * t);
const lum = c => { const f = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
const okHex = h => /^#[0-9a-f]{6}$/i.test(h || '');
// Une couleur trop claire est foncée jusqu'à ce que le texte blanc reste lisible dessus.
function couleur() { let c = rgb(okHex(S.conf.couleur) ? S.conf.couleur : PETROLE); while (1.05 / (lum(c) + .05) < 5.5) c = c.map(v => v * .94); return c; }
function theme() {
  const c = couleur(), s = document.documentElement.style;
  s.setProperty('--b', hex(c)); s.setProperty('--bd', hex(melange(c, [12, 16, 18], .62))); s.setProperty('--bl', hex(melange(c, [255, 255, 255], .9))); s.setProperty('--bm', hex(melange(c, [255, 255, 255], .72)));
}
const nomEnt = () => (S.conf.ent && S.conf.ent.nom) || APP;
const logoOk = () => S.conf.logo && /^data:image\/(png|jpeg);base64,/.test(S.conf.logo.src);
const marqueIn = () => logoOk() ? '<img src="' + esc(S.conf.logo.src) + '" alt="Logo ' + esc(nomEnt()) + '">' : nomEnt() === APP ? SIGNE : '<b aria-hidden="true">' + esc(nomEnt().split(/\s+/).slice(0, 2).map(m => m[0]).join('').toUpperCase()) + '</b>';
const marque = c => '<span class="marque ' + (c || '') + (logoOk() ? '' : ' mono') + '">' + marqueIn() + '</span>';
function identHtml() {
  const cl = S.conf.logoCouleur, l = COULEURS.concat(okHex(cl) ? [[cl, 'Couleur du logo']] : []), act = okHex(S.conf.couleur) ? S.conf.couleur : PETROLE;
  return '<div class="ident">' + marque('gd') + '<div><div class="row"><button class="btn" data-a="logoChoix">' + (logoOk() ? 'Changer le logo' : 'Ajouter un logo') + '</button>' + (logoOk() ? '<button class="btn danger" data-a="logoNon">Retirer</button>' : '') + '</div><span class="soft">Image PNG ou JPG. Le logo apparaît dans l’application et sur tous les documents.</span></div></div><b>Couleur de l’entreprise</b><div class="teintes">' +
    l.map(x => '<button data-a="teinte:' + x[0] + '" aria-pressed="' + (x[0] === act) + '"><i style="background:' + x[0] + '"></i>' + x[1] + '</button>').join('') + '<label class="autre">Autre<input type="color" id="teinteLibre" value="' + act + '"></label></div>';
}
function majIdent(ch) {
  const c = Object.assign({}, S.conf, ch); if (!Store.put('conf', 'conf', c)) return; S.conf = c; theme();
  if ($('#ident')) $('#ident').innerHTML = identHtml();
  document.querySelectorAll('.marque').forEach(m => { m.innerHTML = marqueIn(); m.classList.toggle('mono', !logoOk()); });
}
function dominante(x, w, h) { // couleur vive la plus présente dans le logo
  const p = x.getImageData(0, 0, w, h).data, n = {}; let best = null;
  for (let i = 0; i < p.length; i += 16) { const a = [p[i], p[i + 1], p[i + 2]], mx = Math.max.apply(null, a), mn = Math.min.apply(null, a); if (p[i + 3] < 200 || mx - mn < 50 || mn > 200) continue; const k = a.map(v => v >> 5).join(); const o = n[k] || (n[k] = {c: 0, s: [0, 0, 0]}); o.c++; a.forEach((v, q) => { o.s[q] += v; }); if (!best || o.c > best.c) best = o; }
  return best && best.c > 20 ? hex(best.s.map(v => v / best.c)) : null;
}
function lireLogo(src) {
  const im = new Image();
  im.onerror = () => toast('Cette image ne peut pas être lue. Essayez un PNG ou un JPG.');
  im.onload = () => {
    const k = Math.min(1, 600 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
    const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
    const dom = dominante(x, c.width, c.height); let s = c.toDataURL('image/png');
    if (s.length > 500000) { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); s = c.toDataURL('image/jpeg', .9); }
    majIdent({logo: {src: s, w: c.width, h: c.height}, logoCouleur: dom}); toast(dom ? 'Logo ajouté. Vous pouvez aussi choisir « Couleur du logo ».' : 'Logo ajouté.');
  };
  im.src = src;
}

/* ---------- Interface ---------- */
let jourVu = null, view = 'login', month = dayOf(Date.now()).slice(0, 7), filt = '', kioskMsg = null, kioskT = null, form = null, waiting = {};
const nom = e => e.prenom + ' ' + e.nom;
const photo = (e, xl) => '<span class="ph c' + ((e.prenom + e.nom).split('').reduce((s, c) => s + c.charCodeAt(0), 0) % 5) + (xl ? ' xl' : '') + '">' + (e.photo ? '<img alt="" src="' + esc(e.photo) + '">' : esc((e.prenom[0] || '') + (e.nom[0] || ''))) + '</span>';
const tri = l => l.sort((a, b) => nom(a).localeCompare(nom(b), 'fr'));
const actifs = () => tri(Object.values(S.emp).filter(e => e.actif));
function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => { t.style.display = 'none'; }, 4000); }
function modal(html) { $('#modal').innerHTML = '<div class="box" role="dialog" aria-modal="true">' + html + '</div>'; $('#modal').classList.add('on'); $('#modal').scrollTop = 0; }
function closeModal() { $('#modal').classList.remove('on'); $('#modal').innerHTML = ''; form = null; acces.ask = null; acces.change = false; }
const table = (head, rows, vide) => rows.length ? '<div class="scroll stack"><table><thead><tr>' + head.map(h => '<th' + (h[0] === '>' ? ' class="r"' : '') + '>' + h.replace(/^>/, '') + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' : '<div class="panel empty">' + vide + '</div>';
const monthNav = () => '<div class="row navm"><button class="btn sq" data-a="mois:-1" aria-label="Mois précédent">‹</button><b>' + mfr(month) + '</b><button class="btn sq" data-a="mois:1" aria-label="Mois suivant">›</button></div>';

function aTraiter() {
  const now = Date.now(), l = actifs(), t = [], m = Object.values(S.pt).filter(p => calc(p, now).manque).length, sd = l.filter(e => !e.doigts.length).length, sb = l.filter(e => parVir(e) && !complet(e)).length;
  const s = (n, un, pl) => n + ' ' + (n > 1 ? pl : un);
  if (m) t.push([s(m, 'sortie manquante', 'sorties manquantes'), 'À corriger avant le calcul des salaires', 'tab:presences']);
  if (sd) t.push([s(sd, 'employé sans empreinte', 'employés sans empreinte'), 'Ne peut pas pointer', 'tab:employes']);
  if (sb) t.push([s(sb, 'compte bancaire manquant', 'comptes bancaires manquants'), 'Non inclus dans l’ordre de virement', 'tab:employes']);
  if (!S.conf.sauve || now - S.conf.sauve > 7 * 86400000) t.push([S.conf.sauve ? 'Sauvegarde à refaire' : 'Aucune sauvegarde', S.conf.sauve ? 'La dernière a plus de 7 jours' : 'Copiez les données sur une clé USB', 'tab:reglages']);
  return '<div class="carte"><h2>À traiter</h2>' + (t.length ? t.map(x => '<button class="tache" data-a="' + x[2] + '"><span><b>' + x[0] + '</b><small>' + x[1] + '</small></span>' + ic('suite') + '</button>').join('') : '<p class="rien">' + ic('ok') + 'Tout est à jour.</p>') + '</div>';
}
function semaine(fin) {
  const j = Array.from({length: 7}, (_, i) => addDay(fin, i - 6)), l = Object.values(S.emp).map(e => {
    const h = S.hor[e.horaire]; return j.map(d => ({du: d >= e.embauche && (e.actif || (e.sorti && d <= e.sorti)) && h.jours.indexOf(dow(d)) >= 0 && plan(d, h).a < Date.now(), la: Object.values(S.pt).some(p => p.emp === e.id && p.jour === d)}));
  }), c = j.map((d, i) => { const du = l.filter(x => x[i].du).length; return {d, du, la: l.filter(x => x[i].du && x[i].la).length}; }), T = c.reduce((s, x) => s + x.du, 0), P = c.reduce((s, x) => s + x.la, 0);
  return '<div class="carte"><h2>7 derniers jours</h2><p class="taux"><b>' + (T ? Math.round(P / T * 100) + ' %' : '–') + '</b> de présence</p><div class="sem">' + c.map(x => '<div title="' + x.la + ' sur ' + x.du + '"><span class="col"><i style="height:' + (x.du ? x.la / x.du * 100 : 0) + '%"></i></span><b>' + (x.du ? x.la : '–') + '</b><small>' + dfr(x.d, {weekday: 'short'}).replace('.', '') + '</small></div>').join('') + '</div></div>';
}
const dossier = e => !e.doigts.length ? 'Sans empreinte' : parVir(e) && !complet(e) ? 'Banque à compléter' : '';

const V = {
  jour() {
    const now = Date.now(), td = dayOf(now), auj = !jourVu, vu = jourVu || td, n = {la: 0, sortis: 0, retards: 0, absents: 0, repos: 0};
    const L = actifs().map(e => {
      const h0 = S.hor[e.horaire], d = auj ? jourTravail(now, h0) : vu, p = ptsDe(e.id).find(x => x.jour === d), h = p ? p.h : h0, pl = plan(d, h), z = at(d, '00:00'), rel = t => (t - z) / MIN;
      const prevu = h.jours.indexOf(dow(d)) >= 0, c = p && calc(p, now), avant = d < (e.embauche > e.cree ? e.embauche : e.cree);
      let st;
      if (p && !p.sortie) { n.la++; st = c.manque ? '<span class="tag bad">Sortie manquante</span>' : '<span class="tag in">Présent</span>'; }
      else if (p) { if (auj) n.sortis++; else n.la++; st = '<span class="tag out">' + (auj ? 'Sorti' : hmin(c.paye)) + '</span>'; }
      else if (!prevu || avant) { n.repos++; st = '<span class="tag">' + (avant ? '–' : 'Repos') + '</span>'; }
      else if (now > pl.b) { n.absents++; st = '<span class="tag bad">Absent</span>'; }
      else if (now > pl.a) { n.absents++; st = '<span class="tag bad">Pas arrivé</span>'; }
      else st = '<span class="tag">Attendu à ' + h.debut + '</span>';
      if (c && c.retard) { n.retards++; st += '<span class="tag bad">+' + hmin(c.retard) + '</span>'; }
      return {e, p, c, st, a: rel(pl.a), b: rel(pl.b), i: p ? rel(p.entree) : null, o: p ? (p.sortie ? rel(p.sortie) : c.manque ? rel(p.entree) + 20 : rel(now)) : null, live: p && !p.sortie, now: rel(now), plan: prevu && !avant};
    });
    const titre = '<div class="top"><div><h1>' + (auj ? 'Aujourd’hui' : dfr(vu, {weekday: 'long', day: 'numeric', month: 'long'}).replace(/^./, x => x.toUpperCase())) + '</h1>' + (auj ? '<span class="soft">' + dfr(td, {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}) + '</span>' : '') + '</div><div class="row navm"><button class="btn" data-a="jour:-1">‹ Veille</button><button class="btn" data-a="jour:1"' + (auj ? ' disabled' : '') + '>Lendemain ›</button></div></div>';
    if (!L.length) return titre + '<div class="panel empty">Aucun employé enregistré.<br><br><button class="btn main" data-a="emp:">Ajouter le premier employé</button></div>';
    const lo = Math.floor(Math.min.apply(null, L.map(x => Math.min(x.a, x.i === null ? 1e9 : x.i))) / 60) * 60, hi = Math.ceil(Math.max.apply(null, L.map(x => Math.max(x.b, x.o || 0))) / 60) * 60;
    const pc = m => Math.max(0, Math.min(100, (m - lo) / (hi - lo) * 100)), seg = (c, a, b) => b > a ? '<i class="' + c + '" style="left:' + pc(a) + '%;width:' + (pc(b) - pc(a)) + '%"></i>' : '', pas = Math.max(1, Math.ceil((hi - lo) / 60 / 6)) * 60;
    let axe = ''; for (let m = lo + pas; m < hi; m += pas) axe += '<span style="left:' + pc(m) + '%">' + p2(Math.floor(m / 60) % 24) + ' h</span>';
    const fig = (v, t, al, i, sur) => '<div class="fig' + (al && v ? ' alerte' : '') + '"><span class="fi">' + ic(i) + '</span><b>' + v + (sur ? '<small> / ' + sur + '</small>' : '') + '</b>' + t + '</div>';
    return titre + '<div class="figs">' + (auj ? fig(n.la, 'Présents', 0, 'employes', L.length) + fig(n.sortis, 'Sortis', 0, 'sorti') : fig(n.la, 'Venus', 0, 'employes', L.length) + fig(n.repos, 'Repos', 0, 'sorti')) + fig(n.retards, 'Retards', 1, 'retard') + fig(n.absents, 'Absents', 1, 'absent') + '</div>' +
      '<div class="duo"><div class="carte"><h2>Présence de la journée</h2><div class="frise axe"><span></span><span class="bar">' + axe + '</span><span></span></div>' + L.map(x => '<button class="frise" data-a="voir:' + x.e.id + '"><span class="who">' + photo(x.e) + '<span><b>' + esc(nom(x.e)) + '</b><small>' + (x.p ? hm(x.p.entree) + ' → ' + (x.p.sortie ? hm(x.p.sortie) : '…') : esc(x.e.poste || '–')) + '</small></span></span><span class="bar" aria-hidden="true">' + (x.plan ? seg('plan', x.a, x.b) : '') + (x.c && x.c.retard ? seg('tard', x.a, x.i) : '') + (x.p ? seg(x.live ? 'live' : 'fait', x.i, x.o) : '') + (auj && x.now > lo && x.now < hi ? '<i class="now" style="left:' + pc(x.now) + '%"></i>' : '') + '</span><span class="etat">' + x.st + '</span></button>').join('') + '</div><aside>' + aTraiter() + semaine(vu) + '</aside></div>';
  },
  employes() {
    const l = tri(Object.values(S.emp)).sort((a, b) => b.actif - a.actif);
    const n = actifs(), masse = n.reduce((s, e) => s + e.taux * e.heures, 0);
    return '<div class="top"><div><h1>Employés</h1><span class="soft">' + n.length + ' actif' + (n.length > 1 ? 's' : '') + (n.length ? ' · masse salariale prévue ' + money(masse) + ' par mois' : '') + '</span></div><button class="btn main" data-a="emp:">' + ic('ajout') + 'Ajouter un employé</button></div>' +
      (l.length ? '<label class="cherche">' + ic('cherche') + '<input id="empQ" type="search" placeholder="Rechercher un nom ou un poste" aria-label="Rechercher un employé"></label>' : '') +
      table(['Employé', 'Horaire', '>Taux horaire', '>Heures / mois', '>Salaire complet', 'Dossier'], l.map(e => { const m = dossier(e); return '<tr data-a="emp:' + e.id + '" data-q="' + esc((nom(e) + ' ' + e.poste).toLowerCase()) + '"><td><span class="who">' + photo(e) + '<span><b>' + esc(nom(e)) + '</b><small>' + esc(e.poste || '–') + '</small></span></span></td><td>' + esc(S.hor[e.horaire].nom) + '</td><td class="r num">' + money(e.taux) + '</td><td class="r num">' + e.heures + '</td><td class="r num"><b>' + money(e.taux * e.heures) + '</b></td><td>' + (!e.actif ? '<span class="tag">Archivé</span>' : m ? '<span class="tag warn">' + m + '</span>' : '<span class="tag in">Complet</span>') + '</td></tr>'; }), 'Aucun employé enregistré pour le moment.');
  },
  horaires() {
    return '<div class="top"><div><h1>Horaires de travail</h1><span class="soft">Chaque employé suit un horaire</span></div><button class="btn main" data-a="hor:">' + ic('ajout') + 'Ajouter un horaire</button></div>' +
      table(['Nom', 'Début', 'Fin', 'Jours travaillés', '>Employés'], Object.values(S.hor).map(h => '<tr data-a="hor:' + h.id + '"><td><b>' + esc(h.nom) + '</b></td><td class="num">' + h.debut + '</td><td class="num">' + h.fin + (nuit(h) ? ' (lendemain)' : '') + '</td><td>' + ORDRE.filter(d => h.jours.indexOf(d) >= 0).map(d => JOURS[d]).join(', ') + '</td><td class="r">' + actifs().filter(e => e.horaire === h.id).length + '</td></tr>'), '');
  },
  presences() {
    const now = Date.now(), l = Object.values(S.pt).filter(p => p.jour.slice(0, 7) === month && (!filt || p.emp === filt)).sort((a, b) => b.jour.localeCompare(a.jour) || b.entree - a.entree);
    return '<div class="top"><div><h1>Présences</h1><span class="soft">Entrées, sorties et corrections</span></div>' + monthNav() + '</div><div class="row"><select class="btn" id="filt" aria-label="Employé"><option value="">Tous les employés</option>' + tri(Object.values(S.emp)).map(e => '<option value="' + e.id + '"' + (filt === e.id ? ' selected' : '') + '>' + esc(nom(e)) + '</option>').join('') + '</select><button class="btn" data-a="pt:">' + ic('ajout') + 'Ajouter un pointage oublié</button><button class="btn" data-a="csvP">' + ic('fichier') + 'Exporter pour Excel</button></div>' +
      table(['Jour', 'Employé', 'Entrée', 'Sortie', '>Heures payées', 'Remarques'], l.map(p => {
        const c = calc(p, now); let r = '';
        if (c.retard) r += '<span class="tag bad">Retard ' + hmin(c.retard) + '</span>'; if (c.manque) r += '<span class="tag bad">Sortie manquante</span>'; if (c.encours) r += '<span class="tag in">En cours</span>'; if (!c.prevu) r += '<span class="tag">Jour non prévu</span>'; if (p.corr.length) r += '<span class="tag">Corrigé</span>';
        return '<tr data-a="pt:' + p.id + '"><td>' + dfr(p.jour) + '</td><td>' + esc(nom(S.emp[p.emp])) + '</td><td class="num">' + hm(p.entree) + '</td><td class="num">' + (p.sortie ? hm(p.sortie) : '–') + '</td><td class="r num">' + hmin(c.paye) + '</td><td>' + r + '</td></tr>';
      }), 'Aucun pointage ce mois-ci.') + '<p class="soft">Touchez une ligne pour la corriger.</p>';
  },
  salaires() {
    const l = lignesSalaire(), tot = l.reduce((s, x) => s + Math.round(x.r.du), 0);
    return '<div class="top"><div><h1>Salaires</h1><span class="soft">Calculés à partir des heures pointées</span></div>' + monthNav() + '</div><div class="figs"><div class="fig txt"><b>' + money(tot) + '</b>Total à payer</div><div class="fig txt"><b>' + hmin(l.reduce((s, x) => s + x.r.min, 0)) + '</b>Heures payées</div></div><div class="row"><button class="btn" data-a="csvS">' + ic('fichier') + 'Exporter pour Excel</button></div>' +
      table(['Employé', '>Salaire complet', '>Heures prévues', '>Heures payées', '>À payer', '>Retards', '>Absences', 'À vérifier'], l.map(x => '<tr data-a="voir:' + x.e.id + '"><td>' + esc(nom(x.e)) + '</td><td class="r num">' + money(x.e.taux * x.e.heures) + '</td><td class="r num">' + x.e.heures + ' h</td><td class="r num">' + hmin(x.r.min) + '<span class="jauge"><i style="width:' + Math.min(100, x.r.min / 60 / x.e.heures * 100) + '%"></i></span></td><td class="r num"><b>' + money(x.r.du) + '</b></td><td class="r">' + x.r.retards + '</td><td class="r">' + x.r.absences + '</td><td>' + (x.r.manque ? '<span class="tag bad">' + x.r.manque + ' sortie(s) manquante(s)</span>' : '') + (x.r.hors ? '<span class="tag">' + x.r.hors + ' jour(s) non prévu(s), non payé(s)</span>' : '') + '</td></tr>'), 'Aucun employé enregistré pour le moment.') +
      '<p class="soft">À payer = heures travaillées pendant l’horaire × taux horaire. Touchez un employé pour voir ses pointages.</p>';
  },
  reglages() {
    return '<div class="top"><div><h1>Réglages</h1></div></div><div class="panel"><h2>Sauvegarde</h2><p>Toutes les données sont sur cette tablette. Faites une copie chaque semaine sur une clé USB ou une carte mémoire. Le fichier contient les salaires : gardez-le en lieu sûr.</p><div class="row"><button class="btn main" data-a="backup">Sauvegarder</button><button class="btn" data-a="restore">Restaurer une sauvegarde</button></div><p class="soft">Dernière sauvegarde : ' + (S.conf.sauve ? new Date(S.conf.sauve).toLocaleString('fr-FR') : 'jamais') + '</p></div>' +
      '<div class="panel"><h2>Monnaie</h2><div class="row"><input class="champ" id="devise" maxlength="6" aria-label="Monnaie" value="' + esc(S.conf.devise) + '" style="width:120px;margin:0"><button class="btn" data-a="devise">Enregistrer</button></div></div>' +
      '<div class="panel"><h2>Heure de la tablette</h2><p>Il est <b class="num">' + hm(Date.now()) + '</b>, le ' + dfr(dayOf(Date.now()), {day: 'numeric', month: 'long', year: 'numeric'}) + '. Si l’heure recule, le pointage se bloque. Réglez l’heure de la tablette, puis validez ici.</p><button class="btn" data-a="heure">L’heure est correcte</button></div>' +
      '<div class="panel"><h2>Mot de passe RH</h2><button class="btn" data-a="newpin">Changer le mot de passe</button></div>' +
      '<div class="panel"><h2>Lecteur d’empreinte</h2><p>' + (Reader.simulated ? 'Lecteur simulé. Le lecteur USB sera relié à la version Android.' : 'Lecteur USB connecté.') + '</p></div>';
  }
};
const lignesSalaire = () => { const now = Date.now(); return tri(Object.values(S.emp)).map(e => ({e, r: mois(e, month, now)})).filter(x => x.e.actif || x.r.jours); };
const IC = {
  jour: '<path d="M4 6h10M4 12h16M4 18h7"/>', employes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.600 3.500 5.500"/>', horaires: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
  presences: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/>', salaires: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.500"/><path d="M6.500 12h.01M17.500 12h.01"/>', rapports: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
  reglages: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', kiosk: '<path d="M6 10a6 6 0 0 1 12 0v3M9 19c.8-2 1-4 1-8a2 2 0 0 1 4 0c0 4-.3 6-1.200 8.500M6 14c0 1.500-.2 2.500-.6 3.500M17.800 16.500c-.1 1-.3 2-.6 3"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', plus: '<path d="M5 7h14M5 12h14M5 17h14"/>'
};
Object.assign(IC, {
  retard: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l-3 2"/>', absent: '<circle cx="10" cy="8" r="3.5"/><path d="M3.500 20c.5-4 3-6 6.500-6 1.200 0 2.300.2 3.200.7M16 16l5 5M21 16l-5 5"/>', sorti: '<path d="M10 5H5v14h5M14 8l4 4-4 4M18 12H9"/>',
  ajout: '<path d="M12 5v14M5 12h14"/>', cherche: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>', fichier: '<path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14"/>', oeil: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>', ok: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', alerte: '<path d="M12 4 2.800 19.500h18.400zM12 10v4.500M12 17v.01"/>', suite: '<path d="m9 6 6 6-6 6"/>'
});
const ic = k => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + IC[k] + '</svg>';
const TABS = [['jour', 'Aujourd’hui'], ['employes', 'Employés'], ['horaires', 'Horaires'], ['presences', 'Présences'], ['salaires', 'Salaires'], ['rapports', 'Rapports'], ['reglages', 'Réglages']];
const COURT = ['jour', 'employes', 'rapports']; // onglets visibles en bas sur téléphone ; les autres sont dans « Plus »
function render() {
  const A = $('#app');
  theme();
  if (view === 'licence') { A.innerHTML = licHtml(); return; }
  if (view === 'login' || view === 'install') {
    const inst = view === 'install';
    A.innerHTML = '<div class="pin"><div class="cote"><div class="grand">' + produit + '</div><div><div class="clock" id="clk">' + hm(Date.now()) + '</div><p>' + dfr(dayOf(Date.now()), {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}) + '</p></div><small>' + (nomEnt() === APP ? '' : esc(nomEnt())) + '</small></div><div class="saisie">' + (inst ? '<div class="mdpbox large"><h1>Votre entreprise</h1><p class="soft">Vous pourrez tout modifier plus tard dans Réglages.</p>' + inp('Nom de l’entreprise', 'i_nom', LIC ? LIC.client : '', 'autocomplete="organization"') + '<div id="ident">' + identHtml() + '</div><div class="err" id="ferr" role="alert"></div><button class="btn main large" data-a="installOk">Commencer</button></div>' : mdpHtml()) + '</div></div>';
    return;
  }
  if (view === 'kiosk') { renderKiosk(); return; }
  A.innerHTML = '<div class="shell"><nav><div class="logo">' + marque() + '<span>' + esc(nomEnt()) + '</span></div><button class="go" data-a="kiosk">' + ic('kiosk') + 'Pointage</button>' + TABS.map(t => '<button data-a="tab:' + t[0] + '" class="t-' + t[0] + (COURT.indexOf(t[0]) < 0 ? ' s' : '') + (view === t[0] ? ' on' : '') + '">' + ic(t[0]) + t[1] + '</button>').join('') + '<button class="lock" data-a="lock">' + ic('lock') + 'Verrouiller</button><small class="app">' + produit + '</small><button class="plus' + (COURT.indexOf(view) < 0 ? ' on' : '') + '" data-a="plus">' + ic('plus') + 'Plus</button></nav><main><div class="entete">' + marque() + '<b>' + esc(nomEnt()) + '</b></div>' + licBandeau() + V[view]() + '</main></div>';
  A.querySelectorAll('.stack table').forEach(t => { const h = [].map.call(t.rows[0].cells, c => c.textContent); t.querySelectorAll('tbody tr').forEach(r => [].forEach.call(r.cells, (c, i) => { c.dataset.l = h[i]; })); });
}

/* ---------- Mot de passe RH ---------- */
const MDP_MIN = 8, acces = {msg: '', until: 0, bad: 0, ask: null, change: false, busy: false};
const champMdp = (l, id, auto) => '<label>' + l + '<span class="mdp"><input type="password" id="' + id + '" autocomplete="' + auto + '" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="64"><button type="button" data-a="oeil:' + id + '" aria-label="Afficher ou masquer">Afficher</button></span></label>';
function mdpHtml() {
  const neuf = !S.secret, ch = acces.change;
  return '<div class="mdpbox"><h1>' + (ch ? 'Changer le mot de passe' : neuf ? 'Créez le mot de passe RH' : 'Accès RH') + '</h1><p class="soft">' + (neuf || ch ? 'Au moins ' + MDP_MIN + ' caractères. Notez-le : il ne peut pas être retrouvé.' : acces.ask ? 'Entrez le mot de passe pour ouvrir l’espace RH.' : 'Entrez le mot de passe pour continuer.') + '</p>' +
    (neuf ? '' : champMdp(ch ? 'Mot de passe actuel' : 'Mot de passe', 'm_mdp', 'current-password')) + (neuf || ch ? champMdp('Nouveau mot de passe', 'm_new', 'new-password') + champMdp('Répétez le nouveau mot de passe', 'm_rep', 'new-password') : '') +
    '<div class="err" id="merr" role="alert">' + acces.msg + '</div><button class="btn main large" data-a="mdpOk">' + (neuf || ch ? 'Enregistrer' : 'Se connecter') + '</button>' + (acces.ask || ch ? '<button class="btn large" data-a="mdpNon">Annuler</button>' : '') + '</div>';
}
function drawMdp() { if (acces.ask || acces.change) modal(mdpHtml()); else render(); const f = $('.mdpbox input'); if (f && (acces.ask || acces.change)) f.focus(); }
const merr = m => { $('#merr').textContent = m; };
async function verifMdp(v) {
  if (Date.now() < acces.until) { merr('Attendez ' + Math.ceil((acces.until - Date.now()) / 1000) + ' secondes.'); return false; }
  if (v && await hash(v.normalize('NFC'), S.secret.salt) === S.secret.h) { acces.bad = 0; return true; }
  if (!v) { merr('Entrez le mot de passe.'); return false; }
  if (++acces.bad >= 5) { acces.until = Date.now() + 30000; acces.bad = 0; merr('Trop d’essais. Attendez 30 secondes.'); } else merr('Mot de passe incorrect.');
  return false;
}
async function mdpOk() {
  if (acces.busy) return; acces.busy = true;
  try {
    const neuf = !S.secret, ch = acces.change;
    if (!neuf && !await verifMdp($('#m_mdp').value)) return;
    if (neuf || ch) {
      const a = $('#m_new').value;
      if (a.length < MDP_MIN) return merr('Il faut au moins ' + MDP_MIN + ' caractères.');
      if (a !== $('#m_rep').value) return merr('Les deux nouveaux mots de passe sont différents.');
      const salt = uid() + uid(), o = {salt, h: await hash(a.normalize('NFC'), salt), mdp: 1};
      if (!Store.put('secret', 'pin', o)) return;
      S.secret = o; acces.change = false;
      if (ch) { closeModal(); toast('Mot de passe modifié.'); return; }
    }
    const f = acces.ask; acces.ask = null;
    if (f) { closeModal(); f(); } else { view = neuf && !S.conf.ent ? 'install' : 'jour'; render(); }
  } finally { acces.busy = false; }
}

/* ---------- Ouverture et retour au pointage ----------
   L'application s'ouvre sur le pointage. Sans employé enregistré, elle demande le mot de passe RH (ou l'installation). */
const VEILLE_RH = 5 * MIN; let touche = Date.now();
function accueil() {
  $('#modal').classList.contains('on') && closeModal();
  const libre = pointageOuvert(), pret = libre && S.secret && actifs().length > 0;
  view = !libre ? 'licence' : pret ? 'kiosk' : 'login'; licErr = ''; kioskMsg = null; jourVu = null; filt = '';
  if (N) N.fullscreen(pret); render(); window.scrollTo(0, 0);
}
['pointerdown', 'keydown', 'input'].forEach(t => document.addEventListener(t, () => { touche = Date.now(); }, true));
// Espace RH laissé ouvert : retour au pointage après 5 minutes ; demande de mot de passe abandonnée : après 1 minute.
setInterval(() => { const d = Date.now() - touche; if (S.secret && ((view !== 'kiosk' && view !== 'login' && view !== 'install' && view !== 'licence' && d > VEILLE_RH) || ((view === 'kiosk' || view === 'licence') && acces.ask && d > MIN))) accueil(); }, 5000);

/* ---------- Écran de pointage ---------- */
const DOIGT = '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" aria-hidden="true"><path d="M22 34C30 19 41 13 51 13c13 0 23 7 29 19"/><path d="M17 58c0-22 13-33 33-33 21 0 33 14 33 36"/><path d="M25 74c4-9 4-13 4-19 0-12 9-19 21-19s21 9 21 22c0 9-1 15-3 22"/><path d="M36 82c5-10 5-17 5-26 0-6 4-9 9-9s9 4 9 11c0 11-2 19-6 28"/><path d="M50 58c0 11-2 19-6 28"/></svg>';
function renderKiosk() {
  const now = Date.now(), m = kioskMsg;
  $('#app').innerHTML = '<div class="kiosk ' + (m ? m.cls : '') + '"><div class="row"><div class="qui">' + produit + (nomEnt() === APP ? '' : '<span class="ent">' + esc(nomEnt()) + '</span>') + '</div><button class="btn" data-a="quit">' + ic('lock') + 'Accès RH</button></div><div class="stage" role="status">' + (m ? '<div class="res">' + m.html + '</div>' : '<div class="heure"><div class="date">' + dfr(dayOf(now), {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}) + '</div><div class="clock" id="clk">' + hm(now) + '</div></div><div class="lect"><div class="rond">' + DOIGT + '</div><div class="big">Posez votre doigt</div><p>Une fois à l’arrivée, une fois au départ.</p></div>') + '</div><div class="bas"><span><i class="voyant"></i>' + (Reader.simulated ? 'Lecteur simulé' : 'Lecteur prêt') + '</span><span>Données enregistrées sur cette tablette</span></div>' +
    (Reader.simulated && !window.PROTO ? '<div class="sim"><b>Mode test.</b> Touchez un nom pour simuler son doigt.<div class="row">' + actifs().map(e => '<button class="btn" data-a="scan:' + e.id + '"' + (e.doigts.length ? '' : ' disabled') + '>' + esc(nom(e)) + (e.doigts.length ? '' : ' (sans empreinte)') + '</button>').join('') + '<button class="btn" data-a="scan:">Doigt inconnu</button></div></div>' : '') + '</div>';
}
function showScan(cls, html) { kioskMsg = {cls, html}; clearTimeout(kioskT); kioskT = setTimeout(() => { kioskMsg = null; if (view === 'kiosk') render(); }, 4000); render(); }
function onFinger(tpl) {
  if (!pointageOuvert()) return accueil();
  const now = Date.now(), e = Reader.identify(tpl), big = t => '<div class="big">' + t + '</div>';
  if (now < S.last - MIN) return showScan('no', big('L’heure de la tablette est incorrecte') + '<p>Appelez le responsable.</p>');
  if (!e) return showScan('no', big('Empreinte non reconnue') + '<p>Essuyez votre doigt et réessayez, ou appelez le responsable.</p>');
  const r = pointer(e, now), tete = photo(e, true) + big(esc(nom(e))) + (e.poste ? '<div class="poste">' + esc(e.poste) + '</div>' : '');
  if (r.type === 'in' || r.type === 'out') { S.last = now; Store.put('clock', 'last', {t: now}); }
  if (r.type === 'in') { const c = calc(r.p, now); showScan('in', tete + '<div class="hour">Entrée&nbsp;' + hm(now) + '</div><p>' + (c.retard ? 'Retard de ' + hmin(c.retard) : c.prevu ? 'À l’heure. Bonne journée !' : 'Jour non prévu dans votre horaire.') + '</p>'); }
  else if (r.type === 'out') showScan('out', tete + '<div class="hour">Sortie&nbsp;' + hm(now) + '</div><p>Présence : ' + hmin(Math.round((minOf(now) - minOf(r.p.entree)) / MIN)) + '. Au revoir !</p>');
  else if (r.type === 'dup') showScan('', tete + '<p>Déjà enregistré à ' + hm(r.at) + '.</p>');
  else if (r.type === 'done') showScan('no', tete + '<p>Entrée (' + hm(r.p.entree) + ') et sortie (' + hm(r.p.sortie) + ') déjà pointées aujourd’hui.</p>');
  else showScan('no', big('Pointage non enregistré') + '<p>Appelez le responsable.</p>');
}

/* ---------- Formulaires ---------- */
const inp = (l, id, v, x) => '<label>' + l + '<input id="' + id + '" value="' + esc(v) + '" ' + (x || '') + '></label>';
const foot = (a, extra) => '<div class="err" id="ferr" role="alert"></div><div class="row pied"><button class="btn main" data-a="' + a + '">Enregistrer</button><button class="btn" data-a="close">Annuler</button>' + (extra || '') + '</div>';
const ferr = m => { $('#ferr').textContent = m; $('#ferr').scrollIntoView({block: 'center'}); };
function formEmp(id) {
  const td = dayOf(Date.now());
  const e = id ? JSON.parse(JSON.stringify(S.emp[id])) : {id: uid(), nom: '', prenom: '', tel: '', poste: '', embauche: td, cree: td, taux: '', heures: '', horaire: Object.keys(S.hor)[0], paie: 'virement', banque: '', compte: '', titulaire: '', doigts: [], photo: '', actif: true};
  modal('<h2>' + (id ? 'Fiche employé' : 'Nouvel employé') + '</h2><div class="row"><span id="fph"></span><button class="btn" data-a="photo">Prendre une photo</button><input type="file" id="file" accept="image/*" style="display:none"></div><h2>Identité</h2><div class="grid">' +
    inp('Prénom', 'f_prenom', e.prenom) + inp('Nom', 'f_nom', e.nom) + inp('Téléphone', 'f_tel', e.tel, 'type="tel"') + '</div><h2>Contrat</h2><div class="grid">' + inp('Poste', 'f_poste', e.poste) + inp('Date d’embauche', 'f_embauche', e.embauche, 'type="date"') +
    '<label>Horaire<select id="f_horaire">' + Object.values(S.hor).map(h => '<option value="' + h.id + '"' + (h.id === e.horaire ? ' selected' : '') + '>' + esc(h.nom) + ' (' + h.debut + '–' + h.fin + ')</option>').join('') + '</select></label>' +
    inp('Paiement par heure (' + esc(S.conf.devise) + ')', 'f_taux', e.taux, 'inputmode="decimal"') + inp('Nombre d’heures par mois', 'f_heures', e.heures, 'inputmode="decimal"') + '</div><div class="hint sal" id="fsal"></div><h2>Paiement du salaire</h2><div class="grid"><label>Mode de paiement<select id="f_paie"><option value="virement">Virement bancaire</option><option value="especes"' + (e.paie === 'virement' ? '' : ' selected') + '>Espèces</option></select></label>' + inp('Banque', 'f_banque', e.banque) + inp('N° de compte', 'f_compte', e.compte) + inp('Titulaire du compte (si différent)', 'f_titulaire', e.titulaire) + '</div><h2>Empreintes</h2><div class="row" id="fdo"></div>' +
    foot('saveEmp', id ? '<button class="btn danger" data-a="archive">' + (e.actif ? 'Archiver' : 'Réactiver') + '</button>' : ''));
  form = e; syncEmp();
}
function syncEmp() {
  const e = form, t = num($('#f_taux').value), n = num($('#f_heures').value), h = S.hor[$('#f_horaire').value], m = dayOf(Date.now()).slice(0, 7);
  $('#fsal').innerHTML = 'Salaire complet : <b class="num">' + (t > 0 && n > 0 ? money(t * n) : '–') + '</b> par mois<br><span class="soft">Avec cet horaire, il y a ' + heuresHoraire(h, m) + ' h de travail en ' + mfr(m) + '.</span>';
  $('#fph').innerHTML = photo({photo: e.photo, prenom: $('#f_prenom').value, nom: $('#f_nom').value});
  $('#fdo').innerHTML = e.doigts.map((d, i) => '<span class="tag in">Doigt ' + (i + 1) + ' enregistré</span>').join('') + (e.doigts.length < 4 ? '<button class="btn" data-a="enroll">' + (e.doigts.length ? 'Ajouter un autre doigt' : 'Enregistrer un doigt') + '</button>' : '') + (e.doigts.length ? '<button class="btn danger" data-a="nofinger">Effacer les empreintes</button>' : '') + '<span class="soft">Prévoyez 2 doigts, un par main.</span>';
}
function formHor(id) {
  const h = id ? JSON.parse(JSON.stringify(S.hor[id])) : {id: uid(), nom: '', debut: '08:00', fin: '17:00', jours: [1, 2, 3, 4, 5]};
  modal('<h2>' + (id ? 'Modifier l’horaire' : 'Nouvel horaire') + '</h2>' + inp('Nom', 'h_nom', h.nom, 'placeholder="Équipe du matin"') + '<div class="grid">' + inp('Heure de début', 'h_debut', h.debut, 'type="time"') + inp('Heure de fin', 'h_fin', h.fin, 'type="time"') + '</div><b>Jours travaillés</b><div class="days">' + ORDRE.map(d => '<button data-a="day:' + d + '" aria-pressed="' + (h.jours.indexOf(d) >= 0) + '" class="' + (h.jours.indexOf(d) >= 0 ? 'on' : '') + '">' + JOURS[d] + '</button>').join('') + '</div><div class="hint">Le changement s’applique aux prochaines entrées. Les pointages déjà faits gardent leur ancien horaire.</div>' + foot('saveHor', id ? '<button class="btn danger" data-a="delHor">Supprimer</button>' : ''));
  form = h;
}
function formPt(id) {
  const p = id ? S.pt[id] : null;
  if (!p && !actifs().length) return toast('Ajoutez d’abord un employé.');
  modal('<h2>' + (p ? 'Corriger : ' + esc(nom(S.emp[p.emp])) + ', ' + dfr(p.jour) : 'Pointage oublié') + '</h2><div class="grid">' + (p ? '' : '<label>Employé<select id="p_emp">' + actifs().map(e => '<option value="' + e.id + '"' + (e.id === filt ? ' selected' : '') + '>' + esc(nom(e)) + '</option>').join('') + '</select></label>' + inp('Jour', 'p_jour', dayOf(Date.now()), 'type="date"')) +
    inp('Entrée', 'p_in', p ? hm(p.entree) : '', 'type="time"') + inp('Sortie (vide si pas encore sorti)', 'p_out', p && p.sortie ? hm(p.sortie) : '', 'type="time"') + '</div>' + inp('Motif de la correction', 'p_motif', '', 'placeholder="Oubli de pointage"') +
    (p && p.corr.length ? '<div class="hint"><b>Corrections</b><br>' + p.corr.map(c => new Date(c.t).toLocaleString('fr-FR') + ' : ' + esc(c.avant) + ' → ' + esc(c.apres) + ' (' + esc(c.motif) + ')').join('<br>') + '</div>' : '') + foot('savePt'));
  form = {id};
}
const val = id => $('#' + id).value.trim();
function savePt() {
  const old = form.id ? S.pt[form.id] : null, e = S.emp[old ? old.emp : val('p_emp')], day = old ? old.jour : val('p_jour'), a = val('p_in'), b = val('p_out'), motif = val('p_motif');
  if (!day || !a) return ferr('Indiquez le jour et l’heure d’entrée.');
  if (!motif) return ferr('Indiquez le motif.');
  if (!old && ptsDe(e.id).some(p => p.jour === day)) return ferr('Un pointage existe déjà ce jour-là. Touchez-le dans la liste pour le corriger.');
  const src = S.hor[e.horaire], h = old ? old.h : {debut: src.debut, fin: src.fin, jours: src.jours.slice()};
  const nx = nuit(h) && a < h.fin ? 1 : 0;
  // Une minute non modifiée garde l'heure exacte d'origine.
  const entree = old && hm(old.entree) === a ? old.entree : at(day, a, nx);
  let sortie = b ? (old && old.sortie && hm(old.sortie) === b ? old.sortie : at(day, b, nx)) : null;
  if (sortie && sortie <= entree) { if (nuit(h) || b < h.debut) sortie = at(day, b, nx + 1); if (sortie <= entree) return ferr('La sortie doit être après l’entrée.'); }
  if (entree > Date.now() || sortie > Date.now()) return ferr('Cette heure n’est pas encore passée.');
  const avant = old ? hm(old.entree) + '–' + (old.sortie ? hm(old.sortie) : '?') : 'aucun';
  const p = Object.assign({id: uid(), emp: e.id, jour: day, taux: e.taux, corr: []}, old || {}, {h, entree, sortie});
  p.corr = p.corr.concat({t: Date.now(), avant, apres: a + '–' + (b || '?'), motif});
  if (save('pt', p)) { closeModal(); render(); toast('Pointage enregistré.'); }
}

/* ---------- Fichiers ---------- */
function saveFile(name, mime, text, then) {
  waiting.saved = r => { if (r === 'OK') { if (then) then(); toast('Fichier enregistré.'); render(); } else if (r === 'ERR') toast('Le fichier n’a pas pu être enregistré.'); };
  if (N && text instanceof Blob) { const l = new FileReader(); l.onload = () => N.saveBase64(name, mime, String(l.result).split(',')[1]); l.onerror = () => window.onNative('saved', 'ERR'); return l.readAsDataURL(text); }
  if (N) return N.saveFile(name, mime, text);
  if (window.claude && window.claude.use) return window.claude.use('downloads').then(d => { if (!d) throw 0; return d.save({filename: name, data: new Blob([text], {type: mime})}); }).then(() => window.onNative('saved', 'OK'), e => { window.onNative('saved', null); if (!e || e.code !== 'declined') toast('Impossible d’enregistrer ici. Ouvrez le prototype dans un navigateur.'); });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type: mime})); a.download = name; a.click(); window.onNative('saved', 'OK');
}
// Une cellule qui commence par = + - @ serait lue par Excel comme une formule.
const cell = v => { let s = String(v); if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
const csv = rows => '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
const dec = n => String(Math.round(n * 100) / 100).replace('.', ',');
window.onNative = (ev, v) => { const f = waiting[ev]; delete waiting[ev]; if (f) f(v); };
function restore(text) {
  if (text == null) return;
  let d;
  try { d = JSON.parse(text); if (d.app !== 'pointage-rh' || !d.emp || !d.hor || !d.pt || !d.conf) throw 0; } catch (e) { return toast('Ce fichier n’est pas une sauvegarde valide.'); }
  const n = Object.keys(d.emp).length, k = Object.keys(d.pt).length;
  modal('<h2>Restaurer cette sauvegarde ?</h2><p>Elle date du ' + new Date(d.date).toLocaleString('fr-FR') + ' et contient ' + n + ' employé(s) et ' + k + ' pointage(s).</p><p><b>Les données actuelles de la tablette seront remplacées.</b></p><div class="row"><button class="btn danger" data-a="doRestore">Remplacer les données</button><button class="btn" data-a="close">Annuler</button></div>');
  form = d;
}

/* ---------- Actions ---------- */
const ACT = {
  tab(v) { if ($('#modal').classList.contains('on')) closeModal(); view = v; filt = ''; jourVu = null; render(); window.scrollTo(0, 0); }, close: closeModal,
  installOk() { const n = val('i_nom'); if (!n) return ferr('Indiquez le nom de l’entreprise.'); const c = Object.assign({}, S.conf, {ent: {nom: n}}); if (Store.put('conf', 'conf', c)) { S.conf = c; view = 'jour'; render(); } },
  teinte(h) { if (okHex(h)) majIdent({couleur: h}); }, logoNon() { majIdent({logo: null, logoCouleur: null}); },
  logoChoix() {
    if (N && N.pickImage) { waiting.image = v => { if (v === 'ERR') toast('Image illisible.'); else if (v) lireLogo(v); }; return N.pickImage(); }
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/png,image/jpeg,image/webp'; i.style.display = 'none'; document.body.appendChild(i);
    i.onchange = () => { const f = i.files[0]; i.remove(); if (!f) return; const l = new FileReader(); l.onload = () => lireLogo(l.result); l.readAsDataURL(f); }; i.click();
  },
  async licOk(_, b) {
    const c = $('#l_cle').value; if (!c.trim()) { $('#lerr').textContent = 'Saisissez la clé.'; return; }
    b.disabled = true; b.textContent = 'Activation…';
    try { await activerLic(c); accueil(); toast('TimeOK est activé.'); } catch (x) { b.disabled = false; b.textContent = 'Activer'; $('#lerr').textContent = x.message; }
  },
  async licVerif(_, b) { b.disabled = true; try { await activerLic(LIC.cle); if (view === 'licence') accueil(); else render(); toast(licEtat() === 'expiree' ? 'Licence toujours expirée. Contactez votre vendeur.' : LIC.fin ? 'Licence valable jusqu’au ' + dateFr(LIC.fin) + '.' : 'Licence valable.'); } catch (x) { b.disabled = false; toast(x.message); } },
  demForm() { demOuvert = true; licErr = ''; render(); window.scrollTo(0, 0); }, demRetour() { demOuvert = false; render(); },
  async demOk(_, b) {
    const d = {}; ['entreprise', 'contact', 'tel', 'email', 'ville', 'formule', 'employes'].forEach(k => { d[k] = val('d_' + k); }); d.employes = Number(d.employes);
    const x = $('#lerr'), non = m => { x.textContent = m; };
    if (!d.entreprise) return non('Indiquez le nom de l’entreprise.'); if (!d.contact) return non('Indiquez votre nom.'); if (d.tel.replace(/\D/g, '').length < 6) return non('Indiquez un numéro de téléphone valide.');
    if (!(Number.isInteger(d.employes) && d.employes > 0)) return non('Indiquez le nombre d’employés.');
    if (MAX_F[d.formule] && d.employes > MAX_F[d.formule]) return non('La formule ' + NOMS_F[d.formule] + ' va jusqu’à ' + MAX_F[d.formule] + ' employés. Choisissez une formule plus grande.');
    b.disabled = true; b.textContent = 'Envoi…';
    try { const r = await LicApi.demander(d), o = Object.assign({}, d, {jeton: r.jeton, t: Date.now()}); if (!Store.put('demande', 'x', o)) return; S.demande = o; demOuvert = false; render(); toast('Demande envoyée.'); }
    catch (e) { b.disabled = false; b.textContent = 'Envoyer la demande'; non(e.message); }
  },
  async demSuivre(_, b) {
    b.disabled = true; const x = $('#lerr');
    try {
      const r = await LicApi.suivre(S.demande.jeton);
      if (r.etat === 'acceptee') { await activerLic(r.cle); Store.del('demande', 'x'); S.demande = null; accueil(); toast('TimeOK est activé.'); return; }
      x.textContent = r.etat === 'refusee' ? 'Votre demande n’a pas été acceptée. Contactez votre vendeur ou envoyez une nouvelle demande.' : 'Votre demande est encore en attente.';
    } catch (e) { x.textContent = e.message; } b.disabled = false;
  },
  licNouvelle() { S.licence = null; LIC = null; render(); },
  mdpOk, mdpNon: closeModal,
  oeil(id, b) { const i = $('#' + id), v = i.type === 'password'; i.type = v ? 'text' : 'password'; b.textContent = v ? 'Masquer' : 'Afficher'; },
  jour(n) { const td = dayOf(Date.now()), d = addDay(jourVu || td, Number(n)); jourVu = d >= td ? null : d; render(); },
  plus() { modal('<h2>Menu</h2><div class="menu">' + TABS.filter(t => COURT.indexOf(t[0]) < 0).map(t => '<button data-a="tab:' + t[0] + '">' + ic(t[0]) + t[1] + '</button>').join('') + '<button data-a="lock">' + ic('lock') + 'Verrouiller</button></div><br><button class="btn" data-a="close">Fermer</button>'); },
  lock: accueil,
  newpin() { acces.change = true; drawMdp(); },
  kiosk() { if (!pointageOuvert()) return accueil(); if (!actifs().length) return toast('Ajoutez d’abord un employé.'); view = 'kiosk'; kioskMsg = null; if (N) N.fullscreen(true); render(); },
  quit() { acces.ask = () => { view = 'jour'; clearTimeout(kioskT); if (N) N.fullscreen(false); render(); }; drawMdp(); },
  scan(id) { onFinger(id ? S.emp[id].doigts[0] : 'inconnu'); },
  mois(n) { const a = month.split('-').map(Number); month = dayOf(new Date(a[0], a[1] - 1 + Number(n), 1, 12).getTime()).slice(0, 7); render(); },
  voir(id) { if (view === 'jour') month = (jourVu || dayOf(Date.now())).slice(0, 7); filt = id; view = 'presences'; render(); },
  emp: formEmp, hor: formHor, pt: formPt, savePt,
  async enroll(_, b) { const e = form; b.disabled = true; b.textContent = 'Posez le doigt…'; const t = await Reader.enroll(); e.doigts.push(t); if (form === e) syncEmp(); },
  nofinger() { form.doigts = []; syncEmp(); },
  photo() { const e = form; waiting.photo = v => { if (v === 'ERR') return toast('Appareil photo indisponible.'); if (v && form === e) { e.photo = v; syncEmp(); } }; if (N) N.takePhoto(); else $('#file').click(); },
  archive() { const e = Object.assign({}, S.emp[form.id]); e.actif = !e.actif; if (e.actif && !placeLibre(e.id)) return ferr('Votre licence permet ' + LIC.max + ' employés actifs.'); e.sorti = e.actif ? null : dayOf(Date.now()); if (e.actif) e.cree = dayOf(Date.now()); if (save('emp', e)) { closeModal(); render(); toast(e.actif ? 'Employé réactivé.' : 'Employé archivé. Ses pointages sont conservés.'); } },
  saveEmp() {
    const e = form;
    ['prenom', 'nom', 'tel', 'poste', 'embauche', 'horaire', 'paie', 'banque', 'compte', 'titulaire'].forEach(k => { e[k] = val('f_' + k); });
    e.taux = num(val('f_taux')); e.heures = num(val('f_heures'));
    if (!e.prenom || !e.nom) return ferr('Indiquez le prénom et le nom.');
    if (!e.embauche) return ferr('Indiquez la date d’embauche.');
    if (!(e.taux > 0)) return ferr('Indiquez le paiement par heure.');
    if (!(e.heures > 0 && e.heures <= 744)) return ferr('Indiquez le nombre d’heures par mois.');
    if (e.actif && !placeLibre(e.id)) return ferr('Votre licence permet ' + LIC.max + ' employés actifs. Archivez un employé ou changez de formule.');
    if (save('emp', e)) { closeModal(); render(); toast(e.doigts.length ? 'Employé enregistré.' : 'Employé enregistré, mais sans empreinte : il ne pourra pas pointer.'); }
  },
  day(d, b) { d = Number(d); const i = form.jours.indexOf(d); if (i < 0) form.jours.push(d); else form.jours.splice(i, 1); b.classList.toggle('on', i < 0); b.setAttribute('aria-pressed', i < 0); },
  saveHor() {
    const h = form; h.nom = val('h_nom'); h.debut = val('h_debut'); h.fin = val('h_fin');
    if (!h.nom) return ferr('Donnez un nom à l’horaire.');
    if (!h.debut || !h.fin || h.debut === h.fin) return ferr('Indiquez une heure de début et une heure de fin différentes.');
    if (!h.jours.length) return ferr('Choisissez au moins un jour.');
    if (save('hor', h)) { closeModal(); render(); toast('Horaire enregistré.'); }
  },
  delHor() {
    if (Object.values(S.emp).some(e => e.horaire === form.id)) return ferr('Des employés utilisent cet horaire. Donnez-leur d’abord un autre horaire.');
    if (Object.keys(S.hor).length < 2) return ferr('Il faut garder au moins un horaire.');
    if (Store.del('hor', form.id)) { delete S.hor[form.id]; closeModal(); render(); }
  },
  devise() { const v = val('devise'); if (!v) return; const c = Object.assign({}, S.conf, {devise: v}); if (Store.put('conf', 'conf', c)) { S.conf = c; render(); toast('Monnaie enregistrée.'); } },
  heure() { S.last = Date.now(); Store.put('clock', 'last', {t: S.last}); toast('Heure validée.'); },
  csvS() { saveFile('salaires-' + month + '.csv', 'text/csv', csv([['Employé', 'Poste', 'Taux horaire', 'Heures prévues', 'Salaire complet', 'Heures payées', 'À payer (' + S.conf.devise + ')', 'Jours pointés', 'Retards', 'Absences', 'Sorties manquantes', 'Jours non prévus']].concat(lignesSalaire().map(x => [nom(x.e), x.e.poste, dec(x.e.taux), dec(x.e.heures), Math.round(x.e.taux * x.e.heures), dec(x.r.min / 60), Math.round(x.r.du), x.r.jours, x.r.retards, x.r.absences, x.r.manque, x.r.hors])))); },
  csvP() { const now = Date.now(); saveFile('presences-' + month + '.csv', 'text/csv', csv([['Jour', 'Employé', 'Entrée', 'Sortie', 'Retard (min)', 'Heures payées', 'Corrections']].concat(Object.values(S.pt).filter(p => p.jour.slice(0, 7) === month && (!filt || p.emp === filt)).sort((a, b) => a.entree - b.entree).map(p => { const c = calc(p, now); return [p.jour, nom(S.emp[p.emp]), hm(p.entree), p.sortie ? hm(p.sortie) : '', c.retard, dec(c.paye / 60), p.corr.map(x => x.motif).join(' / ')]; })))); },
  backup() { const t = Date.now(); saveFile('sauvegarde-pointage-' + dayOf(t) + '.json', 'application/json', JSON.stringify({app: 'pointage-rh', v: 1, date: t, emp: S.emp, hor: S.hor, pt: S.pt, conf: S.conf}), () => { S.conf = Object.assign({}, S.conf, {sauve: t}); Store.put('conf', 'conf', S.conf); }); },
  restore() { waiting.opened = v => v === 'ERR' ? toast('Fichier illisible.') : restore(v); if (N) return N.openFile(); const i = document.createElement('input'); i.type = 'file'; i.onchange = () => { const r = new FileReader(); r.onload = () => window.onNative('opened', r.result); r.readAsText(i.files[0]); }; i.click(); },
  doRestore() {
    const d = form, rows = [['conf', 'conf', JSON.stringify(d.conf)]];
    ['emp', 'hor', 'pt'].forEach(c => Object.keys(d[c]).forEach(id => rows.push([c, id, JSON.stringify(d[c][id])])));
    const ok = Store.replace(rows); closeModal(); if (ok) load(); render(); toast(ok ? 'Sauvegarde restaurée.' : 'La restauration a échoué. Rien n’a été modifié.');
  }
};
document.addEventListener('click', ev => { const b = ev.target.closest('[data-a]'); if (!b || b.disabled) return; const s = b.dataset.a, i = s.indexOf(':'); ACT[i < 0 ? s : s.slice(0, i)](i < 0 ? '' : s.slice(i + 1), b); });
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.closest && ev.target.closest('.mdp') && ev.target.tagName === 'INPUT') { ev.preventDefault(); mdpOk(); } });
document.addEventListener('input', ev => { if (ev.target.id === 'empQ') { const q = ev.target.value.trim().toLowerCase(); document.querySelectorAll('tr[data-q]').forEach(t => { t.hidden = t.dataset.q.indexOf(q) < 0; }); } if (ev.target.id && ev.target.id.slice(0, 2) === 'f_') syncEmp(); });
document.addEventListener('change', ev => {
  if (ev.target.id === 'teinteLibre') majIdent({couleur: ev.target.value});
  if (ev.target.id === 'filt') { filt = ev.target.value; render(); }
  if (ev.target.id === 'file' && ev.target.files[0]) {
    const im = new Image(); im.onload = () => { const c = document.createElement('canvas'), k = Math.min(1, 240 / Math.min(im.width, im.height)); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); window.onNative('photo', c.toDataURL('image/jpeg', .85)); }; im.src = URL.createObjectURL(ev.target.files[0]);
  }
});
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'l_cle') $('[data-a=licOk]').click(); });
window.onBack = () => { if ($('#modal').classList.contains('on')) closeModal(); else if (view !== 'kiosk' && view !== 'login' && view !== 'licence' && view !== 'install' && view !== 'jour') ACT.tab('jour'); };
setInterval(() => { const c = $('#clk'); if (c && c.textContent !== hm(Date.now())) c.textContent = hm(Date.now()); }, 1000);

