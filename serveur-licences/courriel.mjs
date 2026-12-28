// Envoi d'un e-mail par SMTP chiffré, sans dépendance. Port 465 : TLS direct. Autre port : STARTTLS obligatoire.
import net from 'node:net';
import tls from 'node:tls';
import crypto from 'node:crypto';

const b64 = s => Buffer.from(s, 'utf8').toString('base64');
function entete(s) { // titre accentué, coupé en morceaux de 45 octets au plus (RFC 2047)
  const M = ['']; for (const c of s.replace(/[\r\n]+/g, ' ')) { if (Buffer.byteLength(M.at(-1) + c) > 45) M.push(''); M[M.length - 1] += c; }
  return M.map(m => '=?UTF-8?B?' + b64(m) + '?=').join('\r\n ');
}
export async function envoyerCourriel({hote, port, compte, mdp, vers}, sujet, texte, delai = 20000) {
  let s, tampon = '', attente = null, panne = null;
  const rater = x => { panne ||= x; attente?.non(panne); attente = null; };
  const lire = () => { const m = /^(?:\d{3}-.*\r?\n)*(\d{3})(?: .*)?\r?\n/.exec(tampon); if (!m || !attente) return; tampon = tampon.slice(m[0].length); const a = attente; attente = null; a.ok({code: Number(m[1]), texte: m[0].trim()}); };
  const brancher = x => { s = x; x.setEncoding('utf8'); x.on('data', d => { tampon += d; if (tampon.length > 100000) rater(new Error('Réponse trop longue.')); lire(); }); x.on('error', rater); x.on('close', () => rater(new Error('Connexion fermée.'))); };
  const reponse = () => new Promise((ok, non) => { if (panne) return non(panne); attente = {ok, non}; lire(); });
  const dire = async (ligne, attendu, etape) => {
    if (ligne !== null) s.write(ligne + '\r\n'); const r = await reponse();
    if (!attendu.includes(r.code)) throw Object.assign(new Error(etape === 'auth' ? 'La boîte e-mail refuse la connexion. Vérifiez l’adresse et le mot de passe d’application.' : 'Le serveur e-mail a refusé : ' + r.texte.replace(/\s+/g, ' ').slice(0, 160)), {clair: true});
    return r.texte;
  };
  const montre = setTimeout(() => { rater(new Error('Délai dépassé.')); s?.destroy(); }, delai);
  try {
    const nom = '[127.0.0.1]', o = {servername: net.isIP(hote) ? undefined : hote, minVersion: 'TLSv1.2'};
    brancher(port === 465 ? tls.connect({host: hote, port, ...o}) : net.connect({host: hote, port}));
    await dire(null, [220]); let cap = await dire('EHLO ' + nom, [250]);
    if (port !== 465) {
      if (!/STARTTLS/i.test(cap)) throw Object.assign(new Error('Ce serveur e-mail ne propose pas de connexion chiffrée.'), {clair: true});
      await dire('STARTTLS', [220]); const brut = s; brut.removeAllListeners('data'); brut.removeAllListeners('close'); tampon = '';
      brancher(tls.connect({socket: brut, ...o})); cap = await dire('EHLO ' + nom, [250]); // rien n'est envoyé avant le chiffrement
    }
    if (/AUTH[ =][^\r\n]*\bPLAIN\b/i.test(cap)) await dire('AUTH PLAIN ' + b64('\0' + compte + '\0' + mdp), [235], 'auth');
    else { await dire('AUTH LOGIN', [334], 'auth'); await dire(b64(compte), [334], 'auth'); await dire(b64(mdp), [235], 'auth'); }
    await dire(`MAIL FROM:<${compte}>`, [250]); await dire(`RCPT TO:<${vers}>`, [250, 251]); await dire('DATA', [354]);
    await dire([`From: TimeOK <${compte}>`, `To: <${vers}>`, 'Subject: ' + entete(sujet), 'Date: ' + new Date().toUTCString().replace('GMT', '+0000'), `Message-ID: <${crypto.randomUUID()}@${compte.split('@')[1]}>`,
      'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(texte).replace(/.{76}/g, '$&\r\n'), '.'].join('\r\n'), [250]);
    s.write('QUIT\r\n');
  } catch (x) { throw x.clair ? x : new Error('Le serveur e-mail est injoignable (' + (x.code || x.message) + ').'); }
  finally { clearTimeout(montre); panne ||= new Error('Fini.'); s?.end(); setTimeout(() => s?.destroy(), 2000).unref(); }
}
