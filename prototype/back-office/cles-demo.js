'use strict';
/* Clés du PROTOTYPE : la formule et la durée sont codées dans la clé, pour que l'application d'essai et le
   back-office d'essai se comprennent sans serveur commun. Les vraies clés sont tirées au hasard par serveur.mjs. */
const CleDemo = (() => {
  const AL = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', F = ['essentiel', 'pro', 'entreprise'], M = [12, 24, 1, 0], somme = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 961; return AL[Math.floor(h / 31)] + AL[h % 31]; };
  return {
    creer(formule, mois) { const s = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => AL[x % 31]).join('') + AL[F.indexOf(formule)] + AL[M.indexOf(mois)]; return 'TOK-' + (s + somme(s)).match(/.{4}/g).join('-'); },
    lire(cle) { const s = String(cle).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^TOK/, ''); if (s.length !== 16) return {erreur: 'Cette clé n’est pas complète.'}; const f = F[AL.indexOf(s[12])], m = M[AL.indexOf(s[13])]; return somme(s.slice(0, 14)) === s.slice(14) && f && m !== undefined ? {cle: 'TOK-' + s.match(/.{4}/g).join('-'), formule: f, mois: m} : {erreur: 'Cette clé n’existe pas. Vérifiez chaque caractère.'}; }
  };
})();
const plusMois = (t, n) => { const d = new Date(t), j = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(j, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return d.getTime(); };
const hexa = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => x.toString(16).padStart(2, '0')).join('');
