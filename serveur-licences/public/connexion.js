'use strict';
const R = document.getElementById('bo');
const SIGNE = '<svg class="signe" viewBox="8 9 50 50" aria-hidden="true"><path d="M39 16.8A19 19 0 1 0 49.6 30" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/><path d="M22.5 33 30.5 41 50 17" fill="none" stroke="#1fa37c" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
async function rq(m, u, d) {
  const r = await fetch(u, {method: m, headers: {'Content-Type': 'application/json'}, body: d ? JSON.stringify(d) : undefined}).catch(() => { throw new Error('Serveur injoignable. Vérifiez votre connexion.'); });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && u !== '/api/admin/connexion') { login(); throw new Error('Session terminée.'); }
  if (!r.ok) throw new Error(j.erreur || 'Erreur du serveur.'); return j;
}
const api = {alerte: () => rq('GET', '/api/admin/alerte'), testerAlerte: canal => rq('POST', '/api/admin/alerte/test', {canal}), demandes: () => rq('GET', '/api/admin/demandes'), refuser: id => rq('POST', '/api/admin/demandes/' + id + '/refuser'), liste: () => rq('GET', '/api/admin/licences'), creer: d => rq('POST', '/api/admin/licences', d), action: (id, a) => rq('POST', '/api/admin/licences/' + id + '/' + a)};
const ouvrir = () => Backoffice(R, api, {signe: SIGNE, quitter: ['Se déconnecter', () => rq('POST', '/api/admin/deconnexion').then(login)]});
function login() {
  R.onclick = R.oninput = R.onchange = R.onkeydown = null;
  R.innerHTML = '<div class="pin"><div class="saisie"><form class="mdpbox"><h1>Licences TimeOK</h1><p class="soft">Réservé au vendeur.</p><label>Mot de passe<input type="password" id="mdp" autocomplete="current-password"></label><div class="err" role="alert"></div><button class="btn main large">Se connecter</button></form></div></div>';
  R.querySelector('form').onsubmit = ev => { ev.preventDefault(); rq('POST', '/api/admin/connexion', {mdp: R.querySelector('#mdp').value}).then(ouvrir).catch(x => { R.querySelector('.err').textContent = x.message; }); };
}
rq('GET', '/api/admin/session').then(ouvrir, login);
