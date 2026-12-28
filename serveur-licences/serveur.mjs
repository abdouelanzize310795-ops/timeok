// Serveur de licences TimeOK. Node 22 ou plus, aucune dépendance.
//   node serveur.mjs motdepasse     -> choisir ou changer le mot de passe du back-office
//   node serveur.mjs sauvegarde F   -> copier la base dans le fichier F
//   node serveur.mjs whatsapp       -> régler l'alerte WhatsApp (lancé par ./timeok.sh whatsapp)
//   node serveur.mjs email          -> régler l'alerte par e-mail (lancé par ./timeok.sh email)
//   node serveur.mjs                -> démarrer (PORT=8080, DONNEES=./donnees)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {envoyerCourriel} from './courriel.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url)), DOS = process.env.DONNEES || path.join(ICI, 'donnees'), PORT = Number(process.env.PORT || 8080);
const FORMULES = {essentiel: 15, pro: 50, entreprise: 0};
fs.mkdirSync(DOS, {recursive: true, mode: 0o700});
const db = new DatabaseSync(path.join(DOS, 'licences.db'));
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS conf(k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS licences(id TEXT PRIMARY KEY, cle TEXT UNIQUE NOT NULL, client TEXT NOT NULL, tel TEXT, formule TEXT NOT NULL, mois INTEGER NOT NULL, montant INTEGER, ref TEXT,
  cree INTEGER NOT NULL, debut INTEGER, fin INTEGER, appareil TEXT, suspendue INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS demandes(id TEXT PRIMARY KEY, jeton TEXT UNIQUE NOT NULL, entreprise TEXT NOT NULL, contact TEXT NOT NULL, tel TEXT NOT NULL, email TEXT, ville TEXT, employes INTEGER, formule TEXT NOT NULL,
  appareil TEXT NOT NULL, cree INTEGER NOT NULL, etat TEXT NOT NULL DEFAULT 'attente', licence TEXT);
CREATE TABLE IF NOT EXISTS journal(licence TEXT NOT NULL, t INTEGER NOT NULL, m TEXT NOT NULL);`);
const conf = k => db.prepare('SELECT v FROM conf WHERE k=?').get(k)?.v;
const mettre = (k, v) => db.prepare('INSERT INTO conf VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, v);
const noter = (id, m) => db.prepare('INSERT INTO journal VALUES(?,?,?)').run(id, Date.now(), m);

/* Clé privée : signe les licences. Elle ne quitte jamais ce serveur. La clé publique va dans l'application. */
const PRIV = path.join(DOS, 'cle-privee.pem'), PUB = path.join(DOS, 'cle-publique.pem');
if (!fs.existsSync(PRIV)) {
  const k = crypto.generateKeyPairSync('rsa', {modulusLength: 2048, publicKeyEncoding: {type: 'spki', format: 'pem'}, privateKeyEncoding: {type: 'pkcs8', format: 'pem'}});
  fs.writeFileSync(PRIV, k.privateKey, {mode: 0o600}); fs.writeFileSync(PUB, k.publicKey);
}
const privee = crypto.createPrivateKey(fs.readFileSync(PRIV));

const derive = (m, s) => crypto.scryptSync(m.normalize('NFC'), s, 32).toString('hex');
if (process.argv[2] === 'motdepasse') {
  const rl = (await import('node:readline/promises')).createInterface({input: process.stdin, output: process.stdout});
  const m = await rl.question('Nouveau mot de passe (12 caractères minimum) : '); rl.close();
  if (m.length < 12) { console.error('Trop court.'); process.exit(1); }
  const s = crypto.randomBytes(16).toString('hex'); mettre('mdp', s + ':' + derive(m, s)); console.log('Mot de passe enregistré.'); process.exit(0);
}

if (process.argv[2] === 'sauvegarde') { // copie cohérente, même pendant que le serveur tourne
  const c = process.argv[3]; if (!c || fs.existsSync(c)) { console.error('Indiquez un nouveau fichier.'); process.exit(1); }
  db.prepare('VACUUM INTO ?').run(c); fs.chmodSync(c, 0o600); process.exit(0);
}
/* Alerte WhatsApp au vendeur, par l'API officielle de Meta. Le réglage est lu à chaque envoi : pas besoin de redémarrer.
   Le message ne contient ni le téléphone ni le nom du contact : ils restent dans le back-office. */
const WA = path.join(DOS, 'whatsapp.json'), WA_URL = process.env.WA_URL || 'https://graph.facebook.com/v26.0';
const lireWa = () => { try { return JSON.parse(fs.readFileSync(WA, 'utf8')); } catch { return null; } };
let waEtat = null; // {ok, t, m} : résultat du dernier envoi
async function envoyerWa(valeurs) {
  const c = lireWa(); if (!c) throw new Error('Alerte non configurée.');
  try {
    const r = await fetch(`${WA_URL}/${c.id}/messages`, {method: 'POST', signal: AbortSignal.timeout(15000), headers: {Authorization: 'Bearer ' + c.jeton, 'Content-Type': 'application/json'},
      body: JSON.stringify({messaging_product: 'whatsapp', to: c.vers, type: 'template', template: {name: c.modele, language: {code: c.langue}, components: [{type: 'body', parameters: valeurs.map(v => ({type: 'text', text: String(v).replace(/\s+/g, ' ').trim() || '-'}))}]}})});
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('Meta a refusé le message : ' + String(j.error?.message || 'code ' + r.status).slice(0, 200));
    waEtat = {ok: true, t: Date.now(), m: ''};
  } catch (x) { const m = x.name === 'TimeoutError' || x.cause ? 'WhatsApp est injoignable depuis le serveur.' : x.message; waEtat = {ok: false, t: Date.now(), m}; throw new Error(m); }
}
/* Alerte par e-mail, envoyée depuis une boîte du vendeur. Même règle : ni téléphone ni nom du contact. */
const EM = path.join(DOS, 'courriel.json'), SITE = process.env.DOMAINE ? 'https://' + process.env.DOMAINE : '';
const lireEm = () => { try { return JSON.parse(fs.readFileSync(EM, 'utf8')); } catch { return null; } };
let emEtat = null;
async function envoyerEm([entreprise, employes, formule]) {
  const c = lireEm(); if (!c) throw new Error('Alerte non configurée.');
  try {
    await envoyerCourriel(c, 'TimeOK : demande de clé de ' + entreprise, `Nouvelle demande de clé TimeOK\n\nEntreprise : ${entreprise}\nEmployés : ${employes}\nFormule : ${formule}\n\nOuvrez votre back-office pour voir le contact et répondre.${SITE ? '\n' + SITE : ''}\n`);
    emEtat = {ok: true, t: Date.now(), m: ''};
  } catch (x) { emEtat = {ok: false, t: Date.now(), m: x.message}; throw x; }
}
const masquer = a => a.replace(/^(.).*(@.*)$/, '$1…$2');
const CANAUX = {
  email: {nom: 'e-mail', lire: lireEm, envoyer: envoyerEm, etat: () => emEtat, vers: c => masquer(c.vers)},
  whatsapp: {nom: 'WhatsApp', lire: lireWa, envoyer: envoyerWa, etat: () => waEtat, vers: c => '…' + c.vers.slice(-4)}
};
const recentes = [];
function alerter(d) { // n'attend pas la réponse : la demande du client est déjà enregistrée
  const actifs = Object.values(CANAUX).filter(k => k.lire()); if (!actifs.length) return; const n = Date.now(); while (recentes.length && n - recentes[0] > 3600000) recentes.shift(); if (recentes.length >= 30) return; recentes.push(n);
  for (const k of actifs) { // chaque canal a ses propres essais : une panne de l'un ne bloque pas l'autre
    const essai = i => k.envoyer([d.entreprise, d.employes, d.formule]).catch(x => { console.error('Alerte ' + k.nom + ' :', x.message); if (i < 3) setTimeout(essai, [60000, 600000, 3600000][i], i + 1).unref(); });
    essai(0);
  }
}
if (process.argv[2] === 'whatsapp') { // reçoit 5 lignes : identifiant, jeton, destinataire, modèle, langue
  const [id, jeton, vers, modele, langue] = fs.readFileSync(0, 'utf8').split('\n').map(s => s.trim()), num = (vers || '').replace(/\D/g, '');
  const faux = !/^\d{5,25}$/.test(id || '') ? 'Identifiant du numéro non valide : ce sont seulement des chiffres.' : !/^\S{20,}$/.test(jeton || '') ? 'Jeton non valide.' : !/^\d{8,15}$/.test(num) ? 'Numéro non valide. Exemple : +2693000000' : !/^[a-z0-9_]+$/.test(modele || '') ? 'Nom de modèle non valide.' : !/^[a-z]{2}(_[A-Z]{2})?$/.test(langue || '') ? 'Langue non valide.' : '';
  if (faux) { console.error(faux); process.exit(1); }
  fs.writeFileSync(WA, JSON.stringify({id, jeton, vers: num, modele, langue}), {mode: 0o600}); fs.chmodSync(WA, 0o600);
  try { await envoyerWa(['Test TimeOK', 1, 'Essentiel']); console.log('Message de test envoyé. Vérifiez votre WhatsApp.'); process.exit(0); } catch (x) { console.error(x.message + '\nLe réglage est enregistré : corrigez, puis relancez la commande.'); process.exit(1); }
}
if (process.argv[2] === 'email') { // reçoit 5 lignes : adresse d'envoi, mot de passe d'application, destinataire, serveur, port
  const [compte, brut, vers, hote, p] = fs.readFileSync(0, 'utf8').split('\n').map(s => s.trim()), port = Number(p), mail = a => /^[^\s<>@"]+@[^\s<>@"]+\.[^\s<>@".]+$/.test(a || '');
  const mdp = /(^|\.)gmail\.com$/.test(hote || '') ? (brut || '').replace(/\s/g, '') : brut; // Google affiche ce mot de passe avec des espaces
  const faux = !mail(compte) ? 'Adresse d’envoi non valide.' : !mdp ? 'Mot de passe d’application manquant.' : !mail(vers) ? 'Adresse de réception non valide.' : !/^[a-z0-9.-]+$/i.test(hote || '') ? 'Serveur SMTP non valide.' : !Number.isInteger(port) || port < 1 || port > 65535 ? 'Port non valide.' : '';
  if (faux) { console.error(faux); process.exit(1); }
  fs.writeFileSync(EM, JSON.stringify({hote, port, compte, mdp, vers}), {mode: 0o600}); fs.chmodSync(EM, 0o600);
  try { await envoyerEm(['Test TimeOK', 1, 'Essentiel']); console.log('E-mail de test envoyé à ' + vers + '. Regardez aussi dans les indésirables.'); process.exit(0); } catch (x) { console.error(x.message + '\nLe réglage est enregistré : corrigez, puis relancez la commande.'); process.exit(1); }
}
if (process.argv[2] === 'mdp-present') process.exit(conf('mdp') ? 0 : 1);

class Refus extends Error { constructor(code, m) { super(m); this.code = code; } }
const ALPHA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // sans 0 O 1 I L
const nouvelleCle = () => 'TOK-' + Array.from({length: 4}, () => Array.from({length: 4}, () => ALPHA[crypto.randomInt(ALPHA.length)]).join('')).join('-');
const normCle = c => { const s = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^TOK/, ''); return s.length === 16 ? 'TOK-' + s.match(/.{4}/g).join('-') : ''; };
const plusMois = (t, n) => { const d = new Date(t), j = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(j, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.getTime(); };
const lire = id => { const l = db.prepare('SELECT * FROM licences WHERE id=?').get(id); if (!l) throw new Refus(404, 'Licence introuvable.'); return l; };

function signer(l) {
  const donnees = JSON.stringify({v: 1, cle: l.cle, client: l.client, formule: l.formule, max: FORMULES[l.formule], appareil: l.appareil, debut: l.debut, fin: l.fin, emis: Date.now()});
  return {donnees, signature: crypto.sign('sha256', Buffer.from(donnees), privee).toString('base64')};
}
function activer({cle, appareil}) {
  cle = normCle(cle); appareil = String(appareil || '');
  if (!cle) throw new Refus(400, 'Cette clé n’est pas complète.');
  if (!/^[a-f0-9]{16,64}$/.test(appareil)) throw new Refus(400, 'Appareil non reconnu.');
  let l = db.prepare('SELECT * FROM licences WHERE cle=?').get(cle);
  if (!l) throw new Refus(404, 'Cette clé n’existe pas. Vérifiez chaque caractère.');
  if (l.suspendue) throw new Refus(403, 'Cette licence est suspendue. Contactez votre vendeur.');
  if (l.appareil !== appareil) {
    if (l.appareil) { noter(l.id, 'Activation refusée sur un autre appareil : ' + appareil.slice(0, 8)); throw new Refus(409, 'Cette clé est déjà utilisée sur un autre appareil.'); }
    const debut = l.debut || Date.now(), fin = l.debut ? l.fin : l.mois ? plusMois(debut, l.mois) : null;
    // La condition « appareil IS NULL » empêche deux tablettes d'activer la même clé au même instant.
    const r = db.prepare('UPDATE licences SET appareil=?, debut=?, fin=? WHERE id=? AND appareil IS NULL').run(appareil, debut, fin, l.id);
    if (!r.changes) throw new Refus(409, 'Cette clé est déjà utilisée sur un autre appareil.');
    noter(l.id, 'Activée sur l’appareil ' + appareil.slice(0, 8)); l = lire(l.id);
  }
  return signer(l);
}
/* Demandes de clé envoyées par l'application. Le jeton, connu de la tablette seule, permet de suivre la demande. */
const court = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n), hache = s => crypto.createHash('sha256').update(String(s)).digest('hex');
function demander(d) {
  const entreprise = court(d.entreprise, 80), contact = court(d.contact, 80), tel = court(d.tel, 30), email = court(d.email, 100), employes = Number(d.employes), appareil = String(d.appareil || '');
  if (!entreprise) throw new Refus(400, 'Indiquez le nom de l’entreprise.'); if (!contact) throw new Refus(400, 'Indiquez votre nom.');
  if (tel.replace(/\D/g, '').length < 6) throw new Refus(400, 'Indiquez un numéro de téléphone valide.');
  if (!Object.hasOwn(FORMULES, d.formule)) throw new Refus(400, 'Formule inconnue.');
  if (!Number.isInteger(employes) || employes < 1 || employes > 100000) throw new Refus(400, 'Indiquez le nombre d’employés.');
  if (!/^[a-f0-9]{16,64}$/.test(appareil)) throw new Refus(400, 'Appareil non reconnu.');
  if (db.prepare("SELECT count(*) n FROM demandes WHERE etat='attente'").get().n >= 1000) throw new Refus(503, 'Trop de demandes en cours. Appelez votre vendeur.');
  const jeton = crypto.randomBytes(32).toString('hex');
  db.prepare("DELETE FROM demandes WHERE appareil=? AND etat='attente'").run(appareil); // une seule demande en cours par tablette
  db.prepare('INSERT INTO demandes(id,jeton,entreprise,contact,tel,email,ville,employes,formule,appareil,cree) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(crypto.randomUUID(), hache(jeton), entreprise, contact, tel, email, court(d.ville, 60), employes, d.formule, appareil, Date.now());
  alerter({entreprise, employes, formule: {essentiel: 'Essentiel', pro: 'Pro', entreprise: 'Entreprise'}[d.formule]});
  return {jeton};
}
function suivre(d) {
  const x = db.prepare('SELECT * FROM demandes WHERE jeton=?').get(hache(d.jeton)); if (!x) throw new Refus(404, 'Demande introuvable. Envoyez une nouvelle demande.');
  return {etat: x.etat, cle: x.etat === 'acceptee' && x.licence ? lire(x.licence).cle : null};
}
const demandes = () => db.prepare("SELECT id,entreprise,contact,tel,email,ville,employes,formule,cree FROM demandes WHERE etat='attente' ORDER BY cree").all();
function creer(d) {
  const client = String(d.client || '').trim().slice(0, 80), mois = Number(d.mois), montant = Number(d.montant);
  if (!client) throw new Refus(400, 'Indiquez le nom de l’entreprise.');
  if (!Object.hasOwn(FORMULES, d.formule)) throw new Refus(400, 'Formule inconnue.');
  if (!Number.isInteger(mois) || mois < 0 || mois > 120) throw new Refus(400, 'Durée non valide.');
  if (!Number.isInteger(montant) || montant < 0) throw new Refus(400, 'Montant non valide.');
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO licences(id,cle,client,tel,formule,mois,montant,ref,cree) VALUES(?,?,?,?,?,?,?,?,?)').run(id, nouvelleCle(), client, String(d.tel || '').slice(0, 30), d.formule, mois, montant, String(d.ref || '').slice(0, 60), Date.now());
  if (d.demande) db.prepare("UPDATE demandes SET etat='acceptee', licence=? WHERE id=? AND etat='attente'").run(id, String(d.demande));
  noter(id, d.demande ? 'Licence créée après une demande du client' : 'Licence créée'); return {id};
}
const ACTIONS = {
  prolonger(l) { if (!l.mois) throw new Refus(400, 'Cette licence est sans limite.'); if (l.debut) db.prepare('UPDATE licences SET fin=? WHERE id=?').run(plusMois(Math.max(l.fin, Date.now()), 12), l.id); else db.prepare('UPDATE licences SET mois=mois+12 WHERE id=?').run(l.id); noter(l.id, 'Prolongée d’un an'); },
  liberer(l) { db.prepare('UPDATE licences SET appareil=NULL WHERE id=?').run(l.id); noter(l.id, 'Clé libérée de l’appareil ' + String(l.appareil).slice(0, 8)); },
  suspendre(l) { db.prepare('UPDATE licences SET suspendue=1 WHERE id=?').run(l.id); noter(l.id, 'Suspendue'); },
  reactiver(l) { db.prepare('UPDATE licences SET suspendue=0 WHERE id=?').run(l.id); noter(l.id, 'Réactivée'); }
};
const liste = () => { const J = db.prepare('SELECT t,m FROM journal WHERE licence=? ORDER BY t'); return db.prepare('SELECT * FROM licences ORDER BY cree DESC').all().map(l => ({...l, journal: J.all(l.id)})); };

/* Limite d'essais par adresse et sessions du back-office */
const essais = new Map(), sessions = new Map();
function limiter(cle, max, ms) { const n = Date.now(), a = (essais.get(cle) || []).filter(t => n - t < ms); if (a.length >= max) throw new Refus(429, 'Trop d’essais. Attendez quelques minutes.'); a.push(n); essais.set(cle, a); }
setInterval(() => { const n = Date.now(); for (const [k, a] of essais) if (n - a.at(-1) > 3600000) essais.delete(k); for (const [k, t] of sessions) if (t < n) sessions.delete(k); }, 600000).unref();
const PROXY = process.env.PROXY === '1'; // mettre PROXY=1 seulement derrière Caddy ou Nginx
const adresse = q => PROXY && q.headers['x-forwarded-for'] ? String(q.headers['x-forwarded-for']).split(',').at(-1).trim() : q.socket.remoteAddress;
const jeton = q => /(?:^|;\s*)s=([a-f0-9]{64})/.exec(q.headers.cookie || '')?.[1];
const admin = q => { const t = sessions.get(jeton(q)); if (!t || t < Date.now()) throw new Refus(401, 'Connectez-vous.'); };
const corps = q => new Promise((ok, non) => { let s = '', n = 0; q.on('data', c => { n += c.length; if (n > 20000) { non(new Refus(413, 'Demande trop longue.')); q.destroy(); } else s += c; }); q.on('end', () => { try { const j = s ? JSON.parse(s) : {}; if (!j || typeof j !== 'object') throw 0; ok(j); } catch { non(new Refus(400, 'Demande non valide.')); } }); q.on('error', non); });

async function api(q, r, u) {
  const m = q.method + ' ' + u;
  if (m === 'POST /api/activer') { limiter('a' + adresse(q), 20, 600000); return activer(await corps(q)); }
  if (m === 'POST /api/demandes') { limiter('d' + adresse(q), 6, 3600000); return demander(await corps(q)); }
  if (m === 'POST /api/demandes/etat') { limiter('e' + adresse(q), 60, 600000); return suivre(await corps(q)); }
  if (m === 'GET /api/etat') return {ok: true};
  // Les demandes du back-office doivent être en JSON : un autre site ne peut pas les envoyer à votre place.
  if (q.method === 'POST' && !/^application\/json/.test(q.headers['content-type'] || '')) throw new Refus(415, 'Format refusé.');
  if (m === 'POST /api/admin/connexion') {
    limiter('c' + adresse(q), 8, 900000); const p = conf('mdp'); if (!p) throw new Refus(503, 'Choisissez d’abord un mot de passe : node serveur.mjs motdepasse');
    const [s, h] = p.split(':'), d = await corps(q);
    if (!crypto.timingSafeEqual(Buffer.from(derive(String(d.mdp || ''), s), 'hex'), Buffer.from(h, 'hex'))) throw new Refus(403, 'Mot de passe incorrect.');
    const t = crypto.randomBytes(32).toString('hex'); sessions.set(t, Date.now() + 8 * 3600000);
    r.setHeader('Set-Cookie', `s=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${PROXY ? '; Secure' : ''}`); return {ok: true};
  }
  admin(q);
  if (m === 'GET /api/admin/session') return {ok: true};
  if (m === 'POST /api/admin/deconnexion') { sessions.delete(jeton(q)); return {ok: true}; }
  if (m === 'GET /api/admin/licences') return liste();
  if (m === 'POST /api/admin/licences') return creer(await corps(q));
  if (m === 'GET /api/admin/alerte') return Object.fromEntries(Object.entries(CANAUX).map(([n, k]) => { const c = k.lire(); return [n, {active: !!c, vers: c ? k.vers(c) : '', dernier: k.etat()}]; }));
  if (m === 'POST /api/admin/alerte/test') { const {canal} = await corps(q); if (!Object.hasOwn(CANAUX, canal)) throw new Refus(400, 'Alerte inconnue.'); limiter('w' + canal, 5, 600000); try { await CANAUX[canal].envoyer(['Test TimeOK', 1, 'Essentiel']); } catch (x) { throw new Refus(502, x.message); } return {ok: true}; }
  if (m === 'GET /api/admin/demandes') return demandes();
  const r2 = /^\/api\/admin\/demandes\/([a-f0-9-]{36})\/refuser$/.exec(u);
  if (q.method === 'POST' && r2) { db.prepare("UPDATE demandes SET etat='refusee' WHERE id=? AND etat='attente'").run(r2[1]); return {ok: true}; }
  const a = /^\/api\/admin\/licences\/([a-f0-9-]{36})\/([a-z]+)$/.exec(u);
  if (q.method === 'POST' && a && Object.hasOwn(ACTIONS, a[2])) { ACTIONS[a[2]](lire(a[1])); return {ok: true}; }
  throw new Refus(404, 'Adresse inconnue.');
}
const FICH = {'/': ['index.html', 'text/html; charset=utf-8'], '/backoffice.js': ['backoffice.js', 'text/javascript; charset=utf-8'], '/connexion.js': ['connexion.js', 'text/javascript; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'], '/police.woff2': ['police.woff2', 'font/woff2']};
http.createServer(async (q, r) => {
  const u = q.url.split('?')[0];
  r.setHeader('X-Content-Type-Options', 'nosniff'); r.setHeader('X-Frame-Options', 'DENY'); r.setHeader('Referrer-Policy', 'no-referrer');
  r.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
  try {
    if (u.startsWith('/api/')) { const o = await api(q, r, u); r.setHeader('Content-Type', 'application/json'); r.setHeader('Cache-Control', 'no-store'); r.end(JSON.stringify(o)); return; }
    if (q.method !== 'GET' || !Object.hasOwn(FICH, u)) throw new Refus(404, 'Page inconnue.');
    r.setHeader('Content-Type', FICH[u][1]); r.end(fs.readFileSync(path.join(ICI, 'public', FICH[u][0])));
  } catch (x) { if (!(x instanceof Refus)) console.error(x); if (!r.headersSent) { r.statusCode = x instanceof Refus ? x.code : 500; r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({erreur: x instanceof Refus ? x.message : 'Erreur du serveur.'})); } }
}).listen(PORT, process.env.HOTE || '127.0.0.1', () => console.log('Licences TimeOK sur le port ' + PORT));
