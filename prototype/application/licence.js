'use strict';
/* ---------- Licence ----------
   Internet sert seulement à activer, vérifier ou renouveler. Ensuite l'application lit la licence enregistrée. */
const JOUR = 86400000, GRACE = 15 * JOUR, ALERTE = 30 * JOUR;
const LicApi = {
  appareil: () => N ? N.appareil() : window.LicDemo ? LicDemo.appareil() : 'navigateur',
  // Renvoie {donnees, signature} ou lève une erreur lisible. Sur Android, N.verifier contrôle la signature.
  activer(cle) { return this.appel('activer', {cle, appareil: this.appareil()}); },
  demander(d) { return this.appel('demandes', Object.assign({appareil: this.appareil()}, d)); },
  suivre(jeton) { return this.appel('demandes/etat', {jeton}); },
  // Sur Android, N.appeler envoie la demande au serveur en HTTPS et rend la réponse à window.onNative('licence', texte).
  appel(chemin, corps) {
    if (window.LicDemo) return LicDemo.appel(chemin, corps); if (!N) return Promise.reject(new Error('Serveur de licences non configuré.'));
    return new Promise((ok, non) => { waiting.licence = v => { let r; try { r = JSON.parse(v); } catch (e) {} if (!r) non(new Error('Pas de connexion Internet. Connectez la tablette et réessayez.')); else if (r.erreur) non(new Error(r.erreur)); else ok(r); }; N.appeler(chemin, JSON.stringify(corps)); });
  },
  valide(l) { return N ? N.verifier(l.donnees, l.signature) : true; }
};
let LIC = null, licErr = '', demOuvert = false;
function lireLic(brute) { if (!brute) return null; try { if (!LicApi.valide(brute)) return null; const d = JSON.parse(brute.donnees); return d.appareil === LicApi.appareil() ? d : null; } catch (e) { return null; } }
function licEtat() {
  LIC = lireLic(S.licence); if (!LIC) return 'absente'; if (!LIC.fin) return 'ok';
  const n = Math.max(Date.now(), S.last || 0); // reculer l'horloge ne prolonge pas la licence
  return n < LIC.fin - ALERTE ? 'ok' : n < LIC.fin ? 'bientot' : n < LIC.fin + GRACE ? 'grace' : 'expiree';
}
const pointageOuvert = () => ['absente', 'expiree'].indexOf(licEtat()) < 0;
const dateFr = t => new Date(t).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'});
const NOMS_F = {essentiel: 'Essentiel', pro: 'Pro', entreprise: 'Entreprise'}, MAX_F = {essentiel: 15, pro: 50, entreprise: 0};
async function activerLic(cle) {
  const r = await LicApi.activer(cle); if (!lireLic(r)) throw new Error('Licence non valide pour cet appareil.');
  if (!Store.put('licence', 'x', r)) throw new Error('Enregistrement impossible.'); S.licence = r; licEtat();
}
const cadre = h => '<div class="pin"><div class="cote"><div class="grand">' + produit + '</div><div><p style="font-size:26px;line-height:1.25;font-weight:600;margin:0">Présence, heures et salaires,<br>sans Internet au quotidien.</p></div><small>' + (nomEnt() === APP ? '' : esc(nomEnt())) + '</small></div><div class="saisie">' + h + '</div></div>';
function demHtml() {
  const d = S.demande || {}, f = d.formule || 'essentiel';
  return cadre('<div class="mdpbox large"><h1>Demander une clé</h1><p class="soft">Votre vendeur reçoit la demande et vous appelle pour le paiement. Ces informations lui sont envoyées par Internet.</p><div class="grid">' + inp('Entreprise', 'd_entreprise', d.entreprise, 'maxlength="80" autocomplete="organization"') + inp('Votre nom', 'd_contact', d.contact, 'maxlength="80" autocomplete="name"') + inp('Téléphone ou WhatsApp', 'd_tel', d.tel, 'type="tel" maxlength="30" autocomplete="tel"') + inp('E-mail (facultatif)', 'd_email', d.email, 'type="email" maxlength="100" autocomplete="email"') + inp('Ville (facultatif)', 'd_ville', d.ville, 'maxlength="60"') + inp('Nombre d’employés', 'd_employes', d.employes, 'type="number" min="1" inputmode="numeric"') +
    '<label>Formule<select id="d_formule">' + Object.keys(NOMS_F).map(k => '<option value="' + k + '"' + (k === f ? ' selected' : '') + '>' + NOMS_F[k] + ' (' + (MAX_F[k] ? 'jusqu’à ' + MAX_F[k] + ' employés' : 'illimité') + ')</option>').join('') + '</select></label></div><div class="err" id="lerr" role="alert"></div><button class="btn main large" data-a="demOk">Envoyer la demande</button><button class="btn large" data-a="demRetour">Retour</button></div>');
}
function licHtml() {
  if (demOuvert && licEtat() === 'absente') return demHtml();
  const exp = licEtat() === 'expiree', app = LicApi.appareil();
  return cadre('<div class="mdpbox"><h1>' + (exp ? 'Licence expirée' : 'Activez TimeOK') + '</h1><p class="soft">' + (exp ? 'Votre licence a pris fin le ' + dateFr(LIC.fin) + '. Le pointage est bloqué. Renouvelez-la auprès de votre vendeur, puis touchez « Vérifier ».' : 'Connectez cette tablette à Internet et saisissez la clé reçue à l’achat. Une clé active un seul appareil.') + '</p>' +
    (exp ? '' : '<label>Clé de licence<input id="l_cle" class="cle" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="24" placeholder="TOK-XXXX-XXXX-XXXX-XXXX"></label>') +
    '<div class="err" id="lerr" role="alert">' + esc(licErr) + '</div><button class="btn main large" data-a="' + (exp ? 'licVerif' : 'licOk') + '">' + (exp ? 'Vérifier le renouvellement' : 'Activer') + '</button>' + (exp ? '<button class="btn large" data-a="licNouvelle">Saisir une autre clé</button>' + (S.secret ? '<button class="btn large" data-a="quit">Consulter et sauvegarder mes données</button>' : '') : '') +
    (exp ? '' : S.demande ? '<div class="attente"><b>Demande envoyée le ' + dateFr(S.demande.t) + '</b><p>Votre vendeur vous contactera au ' + esc(S.demande.tel) + '. Quand il aura créé votre clé, TimeOK s’activera ici.</p><button class="btn large" data-a="demSuivre">Vérifier ma demande</button><button class="lien" data-a="demForm">Modifier la demande</button></div>' : '<div class="attente"><b>Pas encore de clé ?</b><p>Envoyez une demande à votre vendeur depuis cette tablette.</p><button class="btn large" data-a="demForm">Demander une clé</button></div>') +
    '<p class="soft" style="margin-top:18px;font-size:14px">Appareil : ' + esc(app.slice(0, 8).toUpperCase()) + '</p>' + '</div>');
}
const licBandeau = () => { const e = licEtat(); return e === 'bientot' ? '<div class="hint warn">Votre licence expire le <b>' + dateFr(LIC.fin) + '</b>. Contactez votre vendeur pour la renouveler.</div>' : e === 'grace' ? '<div class="hint warn"><b>Licence expirée.</b> Le pointage sera bloqué le ' + dateFr(LIC.fin + GRACE) + '. Contactez votre vendeur.</div>' : e === 'expiree' ? '<div class="hint warn"><b>Licence expirée : le pointage est bloqué.</b> Vos données restent consultables et vous pouvez les sauvegarder.</div>' : ''; };
const licPanneau = () => { licEtat(); return LIC ? '<div class="panel"><h2>Licence</h2><p>Formule <b>' + NOMS_F[LIC.formule] + '</b>, ' + (LIC.max ? 'jusqu’à ' + LIC.max + ' employés actifs' : 'employés illimités') + '.<br>' + (LIC.fin ? 'Valable jusqu’au <b>' + dateFr(LIC.fin) + '</b>.' : 'Sans date de fin.') + '<br><span class="soft">Clé ' + esc(LIC.cle.slice(0, 8)) + '…' + esc(LIC.cle.slice(-4)) + ', liée à cet appareil.</span></p><button class="btn" data-a="licVerif">Vérifier ou renouveler (Internet)</button></div>' : ''; };
const placeLibre = id => { licEtat(); return !LIC || !LIC.max || actifs().filter(e => e.id !== id).length < LIC.max; };
