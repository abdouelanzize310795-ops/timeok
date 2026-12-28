'use strict';
/* ---------- Rapports et ordre de virement ----------
   Chaque rapport est un « document » : le même contenu sert à l'aperçu, au PDF et à l'Excel (CSV). */
const LET = 'zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept dix-huit dix-neuf'.split(' ');
const DIZ = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
function cent(n, fin) { // n < 1000 ; fin : rien ne suit, donc « cents » et « vingts » prennent un s
  const c = Math.floor(n / 100), r = n % 100; let s = c ? (c > 1 ? LET[c] + ' cent' + (r || !fin ? '' : 's') : 'cent') : '';
  if (!r) return s;
  let t; const d = Math.floor(r / 10), u = r % 10;
  if (r < 20) t = LET[r];
  else if (d < 7) t = DIZ[d] + (u === 1 ? ' et un' : u ? '-' + LET[u] : '');
  else if (d === 7) t = r === 71 ? 'soixante et onze' : 'soixante-' + LET[r - 60];
  else t = r === 80 ? 'quatre-vingt' + (fin ? 's' : '') : 'quatre-vingt-' + LET[r - 80];
  return s ? s + ' ' + t : t;
}
function lettres(n) {
  if (!n) return 'zéro';
  const md = Math.floor(n / 1e9), mi = Math.floor(n / 1e6) % 1000, k = Math.floor(n / 1000) % 1000, r = n % 1000, o = [];
  if (md) o.push(cent(md, true) + ' milliard' + (md > 1 ? 's' : ''));
  if (mi) o.push(cent(mi, true) + ' million' + (mi > 1 ? 's' : ''));
  if (k) o.push(k === 1 ? 'mille' : cent(k, false) + ' mille');
  if (r) o.push(cent(r, true));
  return o.join(' ');
}
const enLettres = n => { const d = S.conf.devise === 'FC' ? 'francs comoriens' : S.conf.devise; return lettres(n) + (n >= 1e6 && n % 1e6 === 0 && S.conf.devise === 'FC' ? ' de ' : ' ') + d; };
const ent = () => S.conf.ent || {};
const parVir = e => e.paie === 'virement';
const complet = e => parVir(e) && e.banque && e.compte;

function alertes() {
  const now = Date.now(), a = [], l = lignesSalaire(), m = l.reduce((s, x) => s + x.r.manque, 0);
  if (month >= dayOf(now).slice(0, 7)) a.push('Le mois n’est pas terminé : les montants vont encore changer.');
  if (m) a.push(m + ' sortie(s) manquante(s), comptée(s) 0 heure. Corrigez-les dans Présences.');
  return a;
}
const DOC = {
  presences() {
    const l = lignesSalaire();
    return {titre: 'Rapport de présences', sous: mfr(month), fichier: 'rapport-presences', head: ['Employé', 'Poste', '>Jours pointés', '>Retards', '>Absences', '>Sorties manquantes', '>Heures payées'],
      rows: l.map(x => [nom(x.e), x.e.poste || '–', x.r.jours, x.r.retards, x.r.absences, x.r.manque, hmin(x.r.min)])};
  },
  pointages() {
    const now = Date.now(), l = Object.values(S.pt).filter(p => p.jour.slice(0, 7) === month).sort((a, b) => nom(S.emp[a.emp]).localeCompare(nom(S.emp[b.emp]), 'fr') || a.jour.localeCompare(b.jour));
    return {titre: 'Détail des pointages', sous: mfr(month), fichier: 'detail-pointages', head: ['Employé', 'Jour', 'Entrée', 'Sortie', '>Retard', '>Heures payées', 'Correction'],
      rows: l.map(p => { const c = calc(p, now); return [nom(S.emp[p.emp]), dfr(p.jour), hm(p.entree), p.sortie ? hm(p.sortie) : '–', c.retard ? hmin(c.retard) : '–', hmin(c.paye), p.corr.map(x => x.motif).join(' / ')]; })};
  },
  salaires() {
    const l = lignesSalaire(), t = l.reduce((s, x) => s + Math.round(x.r.du), 0);
    return {titre: 'Rapport des salaires', sous: mfr(month), fichier: 'rapport-salaires', head: ['Employé', '>Taux horaire', '>Heures prévues', '>Salaire complet', '>Heures payées', '>À payer', 'Paiement'],
      rows: l.map(x => [nom(x.e), money(x.e.taux), x.e.heures + ' h', money(x.e.taux * x.e.heures), hmin(x.r.min), money(x.r.du), parVir(x.e) ? 'Virement' : 'Espèces']), foot: ['Total', '', '', '', '', money(t), '']};
  },
  virement() {
    const c = ent(), dus = lignesSalaire().filter(x => Math.round(x.r.du) > 0), l = dus.filter(x => complet(x.e)), t = l.reduce((s, x) => s + Math.round(x.r.du), 0);
    const hors = dus.filter(x => parVir(x.e) && !complet(x.e)), esp = dus.filter(x => !parVir(x.e)), infos = [];
    if (hors.length) infos.push('Non inclus, coordonnées bancaires incomplètes : ' + hors.map(x => nom(x.e)).join(', ') + '.');
    if (esp.length) infos.push('Non inclus, payés en espèces : ' + esp.map(x => nom(x.e)).join(', ') + '.');
    const manque = !c.nom || !c.banque || !c.compte;
    return {titre: 'Ordre de virement', sous: 'Réf. OV-' + month + ' · Salaires de ' + mfr(month), fichier: 'ordre-de-virement', infos,
      bloque: manque ? 'Complétez d’abord le nom, la banque et le compte de l’entreprise dans Réglages.' : !l.length ? 'Aucun salaire à virer ce mois-ci.' : '',
      avant: ['À l’attention de : ' + (c.banque || '–'), (c.ville ? c.ville + ', le ' : 'Le ') + dfr(dayOf(Date.now()), {day: 'numeric', month: 'long', year: 'numeric'}), '', 'Madame, Monsieur,', 'Par le débit de notre compte n° ' + (c.compte || '–') + ', veuillez virer les montants suivants aux bénéficiaires ci-dessous, au titre des salaires de ' + mfr(month) + '.'],
      head: ['N°', 'Bénéficiaire', 'Banque', 'N° de compte', '>Montant'], rows: l.map((x, i) => [i + 1, x.e.titulaire || nom(x.e), x.e.banque, x.e.compte, money(x.r.du)]), foot: ['', 'Total', '', '', money(t)],
      apres: ['Montant total en lettres : ' + enLettres(t) + '.', 'Nombre de virements : ' + l.length], signe: [c.signataire, c.fonction].filter(Boolean).join(', ') || 'Le responsable'};
  }
};
const LISTE = [['virement', 'Ordre de virement', 'À signer et à remettre à la banque'], ['salaires', 'Rapport des salaires', 'Heures payées et montant à payer par employé'], ['presences', 'Rapport de présences', 'Jours, retards et absences par employé'], ['pointages', 'Détail des pointages', 'Toutes les entrées et sorties du mois']];

V.rapports = () => {
  const a = alertes();
  const v = DOC.virement(), act = k => '<div class="row"><button class="btn main" data-a="voirDoc:' + k + '">' + ic('oeil') + 'Voir</button><button class="btn" data-a="pdf:' + k + '">' + ic('fichier') + 'PDF</button><button class="btn" data-a="xls:' + k + '">' + ic('fichier') + 'Excel</button></div>';
  return '<div class="top"><div><h1>Rapports</h1><span class="soft">Documents à imprimer, signer ou transmettre</span></div>' + monthNav() + '</div>' + (a.length ? '<div class="hint warn"><b>Documents provisoires</b><br>' + a.join('<br>') + '</div>' : '') +
    '<div class="ordre"><div><h2>Ordre de virement</h2><strong>' + v.foot[4] + '</strong>' + (v.rows.length ? 'à virer à ' + v.rows.length + ' employé' + (v.rows.length > 1 ? 's' : '') : 'Aucun salaire à virer ce mois-ci') + '</div>' + act('virement') + '</div>' +
    LISTE.slice(1).map(x => '<div class="rap"><div><h2>' + x[1] + '</h2><span class="soft">' + x[2] + '</span></div>' + act(x[0]) + '</div>').join('');
};
const alR = h => h[0] === '>', sansR = h => h.replace(/^>/, '');
ACT.voirDoc = k => {
  const d = DOC[k](), prov = alertes().length, tr = (r, t) => '<tr>' + r.map((c, i) => '<' + t + (alR(d.head[i]) ? ' class="r"' : '') + '>' + esc(c) + '</' + t + '>').join('') + '</tr>';
  modal((d.bloque ? '<div class="hint warn"><b>' + d.bloque + '</b></div>' : '') + (d.infos || []).map(t => '<div class="hint warn">' + esc(t) + '</div>').join('') +
    '<div class="doc">' + '<div class="papier">' + (logoOk() ? marque('doc-l') : '<span></span>') + '<div><b>' + esc(nomEnt()) + '</b>' + [ent().adresse, ent().ville].filter(Boolean).map(t => '<br>' + esc(t)).join('') + '</div></div>' + (prov ? '<span class="tag bad">PROVISOIRE</span>' : '') + '<h1>' + d.titre + '</h1><p class="soft">' + esc(d.sous) + '</p>' + (d.avant || []).filter(Boolean).map(t => '<p>' + esc(t) + '</p>').join('') +
    (d.rows.length ? '<div class="scroll"><table><thead>' + tr(d.head.map(sansR), 'th') + '</thead><tbody>' + d.rows.map(r => tr(r, 'td')).join('') + (d.foot ? tr(d.foot, 'th') : '') + '</tbody></table></div>' : '<div class="empty">Aucune donnée pour ce mois.</div>') +
    (d.apres || []).map(t => '<p>' + esc(t) + '</p>').join('') + (d.signe ? '<p style="text-align:right;margin-bottom:60px">' + esc(d.signe) + '<br><span class="soft">Signature et cachet</span></p>' : '') + '</div>' +
    '<div class="row"><button class="btn main" data-a="pdf:' + k + '">Extraire en PDF</button><button class="btn" data-a="xls:' + k + '">Excel</button><button class="btn" data-a="close">Fermer</button></div>');
  $('#modal .box').style.maxWidth = '900px';
};
const verif = d => { const m = d.bloque || (d.rows.length ? '' : 'Aucune donnée pour ce mois.'); if (m) toast(m); return !m; };
const propre = s => String(s).replace(/[\u00a0\u202f]/g, ' '); // espaces absents des polices PDF
function fairePdf(d) {
  const p = new window.jspdf.jsPDF(), L = p.internal.pageSize.getWidth(), H = p.internal.pageSize.getHeight(), M = 16; let y = 20;
  const txt = (t, size, o) => { p.setFontSize(size); p.setFont('helvetica', o && o.b ? 'bold' : 'normal'); const l = p.splitTextToSize(propre(t), L - 2 * M); if (y + l.length * size * .42 > H - 18) { p.addPage(); y = 20; } p.text(l, o && o.r ? L - M : M, y, o && o.r ? {align: 'right'} : {}); y += l.length * size * .42 + 2.5; };
  const lg = logoOk() ? S.conf.logo : null, brand = couleur().map(Math.round);
  if (lg) { const z = Math.min(46 / lg.w, 20 / lg.h); p.addImage(lg.src, lg.src.slice(11, 14) === 'png' ? 'PNG' : 'JPEG', M, 11, lg.w * z, lg.h * z, undefined, 'FAST'); }
  p.setFont('helvetica', 'bold'); p.setFontSize(12); p.text(propre(nomEnt()), L - M, 17, {align: 'right'}); p.setFont('helvetica', 'normal'); p.setFontSize(9.5); p.setTextColor(90);
  [ent().adresse, ent().ville].filter(Boolean).forEach((t, i) => p.text(propre(t), L - M, 22.5 + i * 4.6, {align: 'right'})); p.setTextColor(0);
  p.setDrawColor.apply(p, brand); p.setLineWidth(.7); p.line(M, 35, L - M, 35); y = 46;
  if (alertes().length) { p.setTextColor(179, 32, 44); txt('PROVISOIRE', 10, {b: 1}); p.setTextColor(0); }
  txt(d.titre, 19, {b: 1}); txt(d.sous, 11); y += 3;
  (d.avant || []).forEach(t => { if (t) txt(t, 11); else y += 3; });
  const cs = {}; d.head.forEach((h, i) => { if (alR(h)) cs[i] = {halign: 'right', minCellWidth: d.foot && d.foot[i] ? 27 : 0}; });
  p.autoTable({startY: y + 1, margin: {left: M, right: M, bottom: 18}, theme: 'grid', styles: {fontSize: 9, textColor: 20, lineColor: 190}, headStyles: {fillColor: brand, textColor: 255}, footStyles: {fillColor: melange(brand, [255, 255, 255], .9).map(Math.round), textColor: 20}, showFoot: 'lastPage', columnStyles: cs,
    head: [d.head.map(h => ({content: propre(sansR(h)), styles: {halign: alR(h) ? 'right' : 'left'}}))], body: d.rows.map(r => r.map(propre)), foot: d.foot ? [d.foot.map((c, i) => ({content: propre(c), styles: {halign: alR(d.head[i]) ? 'right' : 'left'}}))] : undefined});
  y = p.lastAutoTable.finalY + 10; (d.apres || []).forEach(t => txt(t, 11));
  if (d.signe) { if (y > H - 60) { p.addPage(); y = 20; } y += 8; txt(d.signe, 11, {b: 1, r: 1}); txt('Signature et cachet', 10, {r: 1}); }
  const n = p.getNumberOfPages(); for (let i = 1; i <= n; i++) { p.setPage(i); p.setFontSize(9); p.setFont('helvetica', 'normal'); p.setTextColor(90); p.text('Document généré par TimeOK le ' + new Date().toLocaleDateString('fr-FR'), M, H - 9); p.text('Page ' + i + ' / ' + n, L - M, H - 9, {align: 'right'}); }
  return p.output('blob');
}
ACT.pdf = k => { const d = DOC[k](); if (verif(d)) saveFile(d.fichier + '-' + month + '.pdf', 'application/pdf', fairePdf(d)); };
// Dans Excel, les montants doivent rester des nombres : on retire la monnaie et les espaces.
const brut = (c, h) => { const s = propre(c), m = s.match(/^(\d+) h (\d\d)$/); if (!alR(h)) return s; if (m) return dec(+m[1] + m[2] / 60); return s.replace(S.conf.devise, '').replace(/ h$/, '').replace(/ /g, ''); };
ACT.xls = k => {
  const d = DOC[k](); if (!verif(d)) return;
  const tete = d.head.map(h => sansR(h) + (/Montant|payer|complet|Taux/.test(h) ? ' (' + S.conf.devise + ')' : /Heures|Retard$/.test(h) ? ' (en heures)' : ''));
  saveFile(d.fichier + '-' + month + '.csv', 'text/csv', csv([[d.titre + (alertes().length ? ' (PROVISOIRE)' : '')], [propre(d.sous)], [], tete].concat(d.rows.map(r => r.map((c, i) => brut(c, d.head[i]))), d.foot ? [d.foot.map((c, i) => brut(c, d.head[i]))] : [])));
};

/* Coordonnées de l'entreprise */
const EC = [['nom', 'Nom de l’entreprise'], ['adresse', 'Adresse'], ['ville', 'Ville'], ['banque', 'Banque'], ['compte', 'N° de compte à débiter'], ['signataire', 'Nom du signataire'], ['fonction', 'Fonction du signataire']];
const vieux = V.reglages;
V.reglages = () => vieux().replace('</h1></div></div>', '</h1></div></div>' + licPanneau() + '<div class="panel"><h2>Logo et couleur</h2><div id="ident">' + identHtml() + '</div></div><div class="panel"><h2>Entreprise</h2><p class="soft">Ces informations apparaissent sur les rapports et l’ordre de virement.</p><div class="grid">' + EC.map(x => inp(x[1], 'e_' + x[0], ent()[x[0]] || '')).join('') + '</div><button class="btn main" data-a="saveEnt">Enregistrer</button></div>');
ACT.saveEnt = () => { const o = {}; EC.forEach(x => { o[x[0]] = val('e_' + x[0]); }); const c = Object.assign({}, S.conf, {ent: o}); if (Store.put('conf', 'conf', c)) { S.conf = c; render(); toast('Entreprise enregistrée.'); } };
