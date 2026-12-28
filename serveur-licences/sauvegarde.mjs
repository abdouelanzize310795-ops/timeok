// Copie la base et les clés chaque jour dans /sauvegardes, et garde les 14 dernières copies.
//   node sauvegarde.mjs        -> tourne en continu
//   node sauvegarde.mjs une    -> une copie, tout de suite
//   node sauvegarde.mjs restaurer -> remet la copie montée dans /source (serveur arrêté)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {setTimeout as attendre} from 'node:timers/promises';

const DEST = process.env.SAUVEGARDES || '/sauvegardes', DOS = process.env.DONNEES || '/donnees', GARDER = 14;
process.umask(0o077);
function copier() {
  const nom = 'timeok-' + new Date().toISOString().slice(0, 23).replace(/[T:.]/g, '-'), tmp = path.join(DEST, '.' + nom);
  fs.rmSync(tmp, {recursive: true, force: true}); fs.mkdirSync(tmp);
  const r = spawnSync(process.execPath, [path.join(import.meta.dirname, 'serveur.mjs'), 'sauvegarde', path.join(tmp, 'licences.db')], {encoding: 'utf8'});
  if (r.status !== 0) { fs.rmSync(tmp, {recursive: true, force: true}); throw new Error(r.stderr || 'copie de la base impossible'); }
  for (const f of ['cle-privee.pem', 'cle-publique.pem']) fs.copyFileSync(path.join(DOS, f), path.join(tmp, f));
  fs.renameSync(tmp, path.join(DEST, nom)); // le nom final n'apparaît que si la copie est complète
  const l = fs.readdirSync(DEST).filter(f => /^timeok-[\d-]+$/.test(f)).sort();
  for (const f of l.slice(0, -GARDER)) fs.rmSync(path.join(DEST, f), {recursive: true});
  console.log('Sauvegarde faite : ' + nom);
}
function restaurer() {
  const F = ['licences.db', 'cle-privee.pem', 'cle-publique.pem'], neuf = f => path.join(DOS, '.neuf-' + f);
  for (const f of F) { fs.copyFileSync(path.join('/source', f), neuf(f)); fs.chmodSync(neuf(f), 0o600); }
  try { // tout est vérifié avant de toucher aux données actuelles
    const b = new DatabaseSync(neuf(F[0])), ok = b.prepare('PRAGMA integrity_check').get().integrity_check === 'ok'; b.prepare('SELECT count(*) FROM licences').get(); b.close();
    const pub = crypto.createPublicKey(fs.readFileSync(neuf(F[1]))).export({type: 'spki', format: 'pem'}); if (!ok || pub !== fs.readFileSync(neuf(F[2]), 'utf8')) throw 0;
  } catch { for (const f of F) fs.rmSync(neuf(f), {force: true}); console.error('Cette sauvegarde est abîmée. Les données actuelles sont gardées.'); process.exit(1); }
  for (const x of ['-wal', '-shm']) { fs.rmSync(neuf(F[0]) + x, {force: true}); fs.rmSync(path.join(DOS, F[0]) + x, {force: true}); }
  for (const f of F) fs.renameSync(neuf(f), path.join(DOS, f));
}
if (process.argv[2] === 'une') copier(); else if (process.argv[2] === 'restaurer') restaurer();
else for (;;) { try { copier(); } catch (x) { console.error('Sauvegarde impossible :', x.message); } await attendre(86400000); }
