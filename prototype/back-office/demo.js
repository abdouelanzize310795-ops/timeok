'use strict';
/* PROTOTYPE SEULEMENT : garde les licences dans ce navigateur. En vrai, elles sont sur le serveur (serveur.mjs). */
const K = 'timeok-backoffice', J = 86400000, R = document.getElementById('bo');
const SIGNE = '<svg class="signe" viewBox="8 9 50 50" aria-hidden="true"><path d="M39 16.8A19 19 0 1 0 49.6 30" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/><path d="M22.5 33 30.5 41 50 17" fill="none" stroke="#5fd3b0" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let L = null; try { L = JSON.parse(localStorage.getItem(K)); } catch (e) {}
const garder = () => { try { localStorage.setItem(K, JSON.stringify(L)); } catch (e) {} }, note = (l, m) => { l.journal.push({t: Date.now(), m}); garder(); }, copie = o => JSON.parse(JSON.stringify(o));
const activer = (l, t) => { l.appareil = hexa(16); if (!l.debut) { l.debut = t; l.fin = l.mois ? plusMois(t, l.mois) : null; } l.journal.push({t, m: 'Activée sur l’appareil ' + l.appareil.slice(0, 8)}); };
if (!Array.isArray(L)) {
  L = [['Société Exemple', 'pro', 0], ['Hôtel Exemple', 'pro', 350], ['Clinique Exemple', 'essentiel', 90], ['Chantier Exemple', 'entreprise', 380]].map(x => { const t = Date.now() - x[2] * J, l = {id: hexa(8), cle: CleDemo.creer(x[1], 12), client: x[0], tel: '', formule: x[1], mois: 12, montant: FORMULES[x[1]].prix, ref: 'Exemple', cree: t, debut: null, fin: null, appareil: null, suspendue: 0, journal: [{t, m: 'Licence créée'}]}; if (x[2]) activer(l, t); return l; }); garder();
}
let Q = null; try { Q = JSON.parse(localStorage.getItem(K + '-demandes')); } catch (e) {}
if (!Array.isArray(Q)) Q = [{id: hexa(8), entreprise: 'Boutique Exemple', contact: 'Client Exemple', tel: '+269 000 00 00', email: '', ville: 'Moroni', employes: 12, formule: 'essentiel', cree: Date.now() - 2 * 3600000}, {id: hexa(8), entreprise: 'École Exemple', contact: 'Directrice Exemple', tel: '+269 000 00 01', email: 'contact@ecole.example', ville: 'Mutsamudu', employes: 34, formule: 'pro', cree: Date.now() - 20 * 3600000}];
const oter = id => { Q = Q.filter(d => d.id !== id); try { localStorage.setItem(K + '-demandes', JSON.stringify(Q)); } catch (e) {} };
const api = {
  alerte: async () => ({email: {active: true, vers: 'v…@exemple.com', dernier: null}, whatsapp: {active: true, vers: '…0000', dernier: null}}), testerAlerte: async () => { throw new Error('Prototype : aucun message n’est envoyé. Avec votre serveur, vous recevrez ce test.'); },
  demandes: async () => copie(Q), refuser: async id => oter(id),
  liste: async () => copie(L.slice().sort((a, b) => b.cree - a.cree)),
  creer: async d => { const l = Object.assign({id: hexa(8), cle: CleDemo.creer(d.formule, d.mois), cree: Date.now(), debut: null, fin: null, appareil: null, suspendue: 0, journal: []}, d); L.push(l); if (d.demande) oter(d.demande); note(l, d.demande ? 'Licence créée après une demande du client' : 'Licence créée'); return {id: l.id}; },
  action: async (id, a) => {
    const l = L.find(x => x.id === id);
    if (a === 'prolonger') { if (l.debut) l.fin = plusMois(Math.max(l.fin, Date.now()), 12); else l.mois += 12; note(l, 'Prolongée d’un an'); }
    if (a === 'liberer') { note(l, 'Clé libérée de l’appareil ' + l.appareil.slice(0, 8)); l.appareil = null; }
    if (a === 'suspendre') { l.suspendue = 1; note(l, 'Suspendue'); } if (a === 'reactiver') { l.suspendue = 0; note(l, 'Réactivée'); } garder();
  }
};
const ouvrir = () => Backoffice(R, api, {signe: SIGNE});
document.getElementById('sim').onclick = () => { const l = L.filter(x => !x.appareil && !x.suspendue).sort((a, b) => b.cree - a.cree)[0], m = document.getElementById('simm'); if (!l) { m.textContent = 'Aucune licence à activer.'; return; } activer(l, Date.now()); garder(); m.textContent = l.client + ' vient d’activer sa licence.'; ouvrir(); };
ouvrir();
