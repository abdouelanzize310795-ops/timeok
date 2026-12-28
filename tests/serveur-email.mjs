// Faux serveur de messagerie local, en TLS direct (465, demande root) et en STARTTLS (2587).
import net from 'node:net';import tls from 'node:tls';import fs from 'node:fs';import {spawn,spawnSync,execFileSync} from 'node:child_process';
const S=new URL('../serveur-licences/serveur.mjs',import.meta.url).pathname,D='/tmp/don5',B='http://127.0.0.1:8095',ok=(n,c,x)=>console.log(c?'OK ':'KO ',n,c?'':x),dormir=t=>new Promise(r=>setTimeout(r,t));
spawnSync('rm',['-rf',D,'/tmp/cert5']);fs.mkdirSync('/tmp/cert5');
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','2','-keyout','/tmp/cert5/k','-out','/tmp/cert5/c','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost'],{stdio:'ignore'});
const cert={key:fs.readFileSync('/tmp/cert5/k'),cert:fs.readFileSync('/tmp/cert5/c')},env={...process.env,DONNEES:D,PORT:'8095',DOMAINE:'licences.exemple.com',NODE_NO_WARNINGS:'1',NODE_EXTRA_CA_CERTS:'/tmp/cert5/c'};
const recus=[],clair=[];let mode='ok';const M='abcd efgh ijkl mnop';
function parler(s,chiffre,salut){let t='',data=false,m={};if(salut)s.write('220 local ESMTP\r\n');s.on('error',()=>{});s.on('data',c=>{t+=c;for(let i;(i=t.indexOf('\r\n'))>=0;){const l=t.slice(0,i);t=t.slice(i+2);if(!chiffre)clair.push(l);
 if(data){if(l==='.'){data=false;recus.push(m);s.write('250 ok\r\n')}else m.corps+=l+'\n';continue}
 if(/^EHLO/.test(l))s.write('250-local\r\n'+(chiffre?(mode==='login'?'250-AUTH LOGIN\r\n':'250-AUTH LOGIN PLAIN\r\n'):mode==='nu'?'':'250-STARTTLS\r\n')+'250 SIZE 1000\r\n');
 else if(l==='STARTTLS'){s.write('220 go\r\n');s.removeAllListeners('data');const x=new tls.TLSSocket(s,{isServer:true,...cert});parler(x,true,false);return}
 else if(/^AUTH PLAIN/.test(l)){m.auth=Buffer.from(l.slice(11),'base64').toString();s.write(mode==='refus'?'535-5.7.8 no\r\n535 5.7.8 no\r\n':'235 ok\r\n')}
 else if(l==='AUTH LOGIN'){m.pas=1;s.write('334 VXNlcm5hbWU6\r\n')}else if(m.pas===1){m.u=l;m.pas=2;s.write('334 UGFzc3dvcmQ6\r\n')}else if(m.pas===2){m.auth='\0'+Buffer.from(m.u,'base64')+'\0'+Buffer.from(l,'base64');m.pas=0;s.write('235 ok\r\n')}
 else if(/^MAIL|^RCPT/.test(l)){m[l.slice(0,4)]=l;s.write('250 ok\r\n')}else if(l==='DATA'){data=true;m.corps='';s.write('354 go\r\n')}else if(l==='QUIT')s.end('221 bye\r\n');else s.write('500 ?\r\n')}})}
tls.createServer(cert,s=>parler(s,true,true)).listen(465,'127.0.0.1');net.createServer(s=>parler(s,false,true)).listen(2587,'127.0.0.1');
const muet=net.createServer(()=>{}).listen(2588,'127.0.0.1');
const run=(a,i)=>new Promise(r=>{const p=spawn('node',[S,...a],{env});let o='';p.stdout.on('data',c=>o+=c);p.stderr.on('data',c=>o+=c);p.on('close',c=>r([c,o]));p.stdin.end(i)});
const texte=m=>Buffer.from(m.corps.split('\n\n')[1].replace(/\n/g,''),'base64').toString(),sujet=m=>/Subject: ((?:.*\n )*.*)\n/.exec(m.corps)[1].split('\n ').map(x=>Buffer.from(x.slice(10,-2),'base64').toString()).join('');
const reg=(port,h='localhost')=>run(['email'],`v@exemple.com\n${M}\nmoi@exemple.com\n${h}\n${port}\n`);
await run(['motdepasse'],'essai-serveur-01\n');
let r=await run(['email'],`pasmail\n${M}\nmoi@exemple.com\nlocalhost\n465\n`);ok('adresse refusee',r[0]===1&&/non valide/.test(r[1]),r);
r=await run(['email'],`v@exemple.com\n${M}\nx>\nlocalhost\n465\n`);ok('destinataire refuse',r[0]===1,r);
r=await reg(465);ok('TLS direct',r[0]===0&&recus.length===1&&recus[0].auth==='\0v@exemple.com\0'+M&&/<moi@exemple.com>/.test(recus[0].RCPT),r);ok('fichier prive',(fs.statSync(D+'/courriel.json').mode&0o777)===0o600);
r=await reg(2587);ok('STARTTLS',r[0]===0&&recus.length===2,r);ok('rien en clair avant TLS',!clair.some(l=>/AUTH|MAIL|RCPT/.test(l)),clair);
mode='nu';r=await reg(2587);ok('sans chiffrement refuse',r[0]===1&&/chiffrée/.test(r[1])&&recus.length===2,r);
mode='refus';r=await reg(465);ok('mauvais mot de passe clair',r[0]===1&&/mot de passe d’application/.test(r[1])&&!r[1].includes(M),r);
mode='login';r=await reg(465);ok('AUTH LOGIN',r[0]===0&&recus.at(-1).auth==='\0v@exemple.com\0'+M,r);mode='ok';
r=await reg(465,'127.0.0.1');ok('certificat au mauvais nom refuse',r[0]===1&&/injoignable/.test(r[1]),r);await reg(465);
const p=spawn('node',[S],{env,stdio:['ignore','pipe','pipe']});let err='';p.stderr.on('data',c=>err+=c);await new Promise(r=>p.stdout.once('data',r));let ck='';const q=async(m,u,d)=>{const r=await fetch(B+u,{method:m,headers:{'Content-Type':'application/json',cookie:ck},body:d?JSON.stringify(d):undefined});const s=r.headers.get('set-cookie');if(s)ck=s.split(';')[0];return [r.status,await r.json()]};
const nom='Hôtel Étoile de la Grande Comore & Fils\r\nBcc: a@b.c',X={entreprise:nom,contact:'Secret',tel:'+269 111 22 33',formule:'pro',employes:20,appareil:'a'.repeat(32)},n=recus.length;
ok('demande',(await q('POST','/api/demandes',X))[0]===200);await dormir(400);const m=recus.at(-1);ok('alerte recue',recus.length===n+1&&/Grande Comore & Fils/.test(texte(m))&&/Employés : 20/.test(texte(m))&&/https:\/\/licences\.exemple\.com/.test(texte(m)),texte(m));
ok('titre accentue',sujet(m).startsWith('TimeOK : demande de clé de Hôtel Étoile'),sujet(m));ok('pas d en-tete injecte',!/^Bcc:/m.test(m.corps),m.corps);ok('sans contact ni tel',!/Secret|111/.test(texte(m)));
ok('alerte protegee',(await q('GET','/api/admin/alerte'))[0]===401);await q('POST','/api/admin/connexion',{mdp:'essai-serveur-01'});r=await q('GET','/api/admin/alerte');ok('etat masque',r[1].email.active&&r[1].email.vers==='m…@exemple.com'&&!r[1].whatsapp.active&&!JSON.stringify(r).includes('abcd'),r);
ok('test depuis back-office',(await q('POST','/api/admin/alerte/test',{canal:'email'}))[0]===200);ok('canal inconnu',(await q('POST','/api/admin/alerte/test',{canal:'constructor'}))[0]===400);
mode='refus';ok('demande malgre panne',(await q('POST','/api/demandes',{...X,appareil:'b'.repeat(32)}))[0]===200);await dormir(400);r=await q('GET','/api/admin/alerte');ok('erreur visible',!r[1].email.dernier.ok,r);ok('mot de passe absent du journal',err.includes('Alerte e-mail')&&!err.includes('abcd'),err);
p.kill();
const {envoyerCourriel}=await import('../serveur-licences/courriel.mjs');const t0=Date.now();const x=await envoyerCourriel({hote:'127.0.0.1',port:2588,compte:'a@b.c',mdp:'x',vers:'a@b.c'},'s','t',800).catch(e=>e);ok('delai depasse',/injoignable/.test(x.message)&&Date.now()-t0<3000,x);
process.exit(0)
