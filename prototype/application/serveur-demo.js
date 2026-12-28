'use strict';
/* PROTOTYPE SEULEMENT : imite la réponse du serveur de licences. Le back-office est une autre application. */
window.LicDemo = (() => {
  const K = 'timeok-activation', MAX = {essentiel: 15, pro: 50, entreprise: 0};
  let D = null; try { D = JSON.parse(localStorage.getItem(K)); } catch (e) {}
  const garder = () => { try { localStorage.setItem(K, JSON.stringify(D)); } catch (e) {} };
  if (!D || !D.L) { D = {app: hexa(16), L: {}, essai: CleDemo.creer('pro', 12)}; garder(); }
  return {
    appareil: () => D.app, autreAppareil() { D.app = hexa(16); garder(); }, liberer() { Object.values(D.L).forEach(l => { l.appareil = null; }); garder(); },
    async activer(cle, app) {
      await new Promise(r => setTimeout(r, 600));
      const c = CleDemo.lire(cle); if (c.erreur) throw new Error(c.erreur);
      const l = D.L[c.cle] || (D.L[c.cle] = {appareil: null, debut: null, fin: null});
      if (l.appareil && l.appareil !== app) throw new Error('Cette clé est déjà utilisée sur un autre appareil.');
      if (!l.debut) { l.debut = Date.now(); l.fin = c.mois ? plusMois(l.debut, c.mois) : null; }
      l.appareil = app; garder();
      return {donnees: JSON.stringify({v: 1, cle: c.cle, client: '', formule: c.formule, max: MAX[c.formule], appareil: app, debut: l.debut, fin: l.fin, emis: Date.now()}), signature: 'demo'};
    },
    async appel(chemin, c) {
      if (chemin === 'activer') return this.activer(c.cle, c.appareil);
      await new Promise(r => setTimeout(r, 500));
      if (chemin === 'demandes') { D.dem = {jeton: hexa(16), formule: c.formule, etat: 'attente', cle: null}; garder(); return {jeton: D.dem.jeton}; }
      if (!D.dem || D.dem.jeton !== c.jeton) throw new Error('Demande introuvable. Envoyez une nouvelle demande.');
      return {etat: D.dem.etat, cle: D.dem.cle};
    },
    accepter() { D.dem.etat = 'acceptee'; D.dem.cle = CleDemo.creer(D.dem.formule, 12); garder(); }, attend: () => !!(D.dem && D.dem.etat === 'attente'),
    essai: () => D.essai
  };
})();
Object.assign(ACT, {
  demoCle() { if (!$('#l_cle')) ACT.licNouvelle(); $('#l_cle').value = LicDemo.essai(); },
  demoAcc() { LicDemo.accepter(); toast('Le vendeur a créé la clé. Touchez « Vérifier ma demande ».'); },
  demoLib() { LicDemo.liberer(); render(); toast('Clé libérée. Elle peut être activée sur cette tablette.'); },
  demoTab() { LicDemo.autreAppareil(); accueil(); toast('Vous êtes maintenant sur une autre tablette. Essayez la même clé.'); },
  demoExp() { const d = JSON.parse(S.licence.donnees); d.fin = Date.now() - 16 * JOUR; S.licence = {donnees: JSON.stringify(d), signature: 'demo'}; Store.put('licence', 'x', S.licence); accueil(); }
});
