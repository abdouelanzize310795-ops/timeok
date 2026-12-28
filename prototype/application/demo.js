'use strict';
/* PROTOTYPE SEULEMENT : un bouton « Démo » hors de l'application remplace le lecteur, Internet et la saisie d'essai. */
(() => {
  const D = document.createElement('div'); D.id = 'demo'; document.body.appendChild(D);
  const st = document.createElement('style'); st.textContent = '#demo{position:fixed;right:18px;bottom:18px;z-index:8;display:flex;flex-direction:column;align-items:flex-end;gap:10px;max-width:calc(100vw - 28px)}#demo .pil{border:1px dashed #6b7378;background:#fff;color:#33383b;border-radius:99px;padding:9px 16px;min-height:44px;font-size:14px;font-weight:600;box-shadow:0 6px 20px rgba(0,0,0,.16)}#demo .feuille{background:#fff;color:#1a1d1f;border:1px solid #dfe1e0;border-radius:14px;box-shadow:0 14px 44px rgba(0,0,0,.24);padding:16px;width:330px;max-width:100%;max-height:60vh;overflow:auto}#demo .feuille button{display:block;width:100%;text-align:left;border:0;border-top:1px solid #e6e8e7;background:none;padding:11px 2px;min-height:44px;font-weight:500}#demo p{margin:0 0 10px;font-size:14px;color:#5b6165}.lect .rond{cursor:pointer}#demo.l-doigt{bottom:68px}@media(max-width:640px){#demo,#demo.l-doigt{right:12px;bottom:calc(84px + env(safe-area-inset-bottom))}}';
  document.head.appendChild(st);
  let ouvert = false, sig = '';
  const lieu = () => document.getElementById('d_entreprise') ? 'dem' : document.getElementById('l_cle') ? (S.demande && LicDemo.attend() ? 'acc' : 'cle') : S.secret && S.secret.demo && document.getElementById('m_mdp') ? 'mdp' : view === 'kiosk' && !kioskMsg && !$('#modal').classList.contains('on') ? 'doigt' : ['licence', 'login', 'install', 'kiosk'].indexOf(view) < 0 && !$('#modal').classList.contains('on') ? 'menu' : '';
  const NOM = {dem: 'Démo : remplir la demande', acc: 'Démo : le vendeur accepte', cle: 'Démo : remplir la clé', mdp: 'Démo : remplir le mot de passe', doigt: 'Démo : simuler un doigt', menu: 'Démo'};
  const MENU = [['demoTab', 'Simuler une autre tablette'], ['demoExp', 'Simuler une licence expirée'], ['demoNeuf', 'Démarrer comme un nouveau client'], ['demoEx', 'Remettre les données d’exemple']];
  function dessiner() {
    const l = lieu(); if (l !== 'doigt' && l !== 'menu') ouvert = false;
    const s = l + ouvert + (ouvert ? Object.keys(S.emp).length : ''); if (s === sig) return; sig = s;
    D.className = 'l-' + l; D.innerHTML = !l ? '' : (ouvert ? '<div class="feuille"><p>' + (l === 'doigt' ? 'Choisissez qui pose son doigt :' : 'Entreprise et employés fictifs. Rien ne quitte ce navigateur.') + '</p>' + (l === 'doigt' ? actifs().filter(e => e.doigts.length).map(e => '<button data-a="scan:' + e.id + '">' + esc(nom(e)) + '</button>').join('') + '<button data-a="scan:">Doigt inconnu</button>' : MENU.map(m => '<button data-a="' + m[0] + '">' + m[1] + '</button>').join('')) + '</div>' : '') + '<button class="pil" aria-expanded="' + ouvert + '">' + (ouvert ? 'Fermer' : NOM[l]) + '</button>';
  }
  document.addEventListener('click', ev => {
    if (ev.target.closest('#demo .pil')) { const l = lieu(); if (l === 'cle') ACT.demoCle(); else if (l === 'acc') { ACT.demoAcc(); sig = ''; } else if (l === 'dem') { const x = {entreprise: 'Boutique Exemple', contact: 'Client Exemple', tel: '+269 000 00 00', ville: 'Moroni', employes: '12'}; Object.keys(x).forEach(k => { $('#d_' + k).value = x[k]; }); } else if (l === 'mdp') $('#m_mdp').value = S.secret.demo; else ouvert = !ouvert; } else if (ev.target.closest('.lect .rond')) ouvert = true; else if (!ev.target.closest('.feuille p')) ouvert = false;
    dessiner();
  }, true);
  new MutationObserver(dessiner).observe($('#app'), {childList: true, subtree: true}); new MutationObserver(dessiner).observe($('#modal'), {childList: true, attributes: true});
  dessiner();
})();
