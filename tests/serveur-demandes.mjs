import {spawn,spawnSync} from 'node:child_process';
const S=new URL('../serveur-licences/serveur.mjs',import.meta.url).pathname,B='http://127.0.0.1:8097',env={...process.env,DONNEES:'/tmp/don3',PORT:'8097',NODE_NO_WARNINGS:'1'};const ok=(n,c,x)=>console.log(c?'OK ':'KO ',n,c?'':JSON.stringify(x));
spawnSync('rm',['-rf','/tmp/don3']);spawnSync('node',[S,'motdepasse'],{input:'essai-serveur-01\n',env});const p=spawn('node',[S],{env,stdio:['ignore','pipe','inherit']});await new Promise(r=>p.stdout.once('data',r));
let ck='';const q=async(m,u,d,c=ck)=>{const r=await fetch(B+u,{method:m,headers:{'Content-Type':'application/json',cookie:c},body:d?JSON.stringify(d):undefined});const s=r.headers.get('set-cookie');if(s)ck=s.split(';')[0];return [r.status,await r.json()]};
const a='a'.repeat(32),D={entreprise:'<b>X</b>',contact:'C',tel:'+269 000 00 00',formule:'pro',employes:20,appareil:a};
ok('champ manquant',(await q('POST','/api/demandes',{...D,contact:''}))[0]===400);let j1=(await q('POST','/api/demandes',D))[1].jeton,j=(await q('POST','/api/demandes',D))[1].jeton;
ok('remplace',(await q('POST','/api/demandes/etat',{jeton:j1}))[0]===404);let r=await q('POST','/api/demandes/etat',{jeton:j});ok('attente sans cle',r[1].etat==='attente'&&r[1].cle===null,r);
ok('liste protegee',(await q('GET','/api/admin/demandes'))[0]===401);await q('POST','/api/admin/connexion',{mdp:'essai-serveur-01'});r=await q('GET','/api/admin/demandes');ok('liste',r[1].length===1&&!('jeton'in r[1][0]),r);
const id=r[1][0].id;await q('POST','/api/admin/licences',{client:'X',formule:'pro',mois:12,montant:150000,demande:id});r=await q('POST','/api/demandes/etat',{jeton:j},'');ok('acceptee',r[1].etat==='acceptee'&&r[1].cle.startsWith('TOK-'),r);
ok('active',(await q('POST','/api/activer',{cle:r[1].cle,appareil:a},''))[0]===200);ok('plus en liste',(await q('GET','/api/admin/demandes'))[1].length===0);
j=(await q('POST','/api/demandes',{...D,appareil:'b'.repeat(32)}))[1].jeton;const i2=(await q('GET','/api/admin/demandes'))[1][0].id;await q('POST',`/api/admin/demandes/${i2}/refuser`,{});ok('refus',(await q('POST','/api/demandes/etat',{jeton:j}))[1].etat==='refusee');
let n;for(let i=0;i<8;i++)n=(await q('POST','/api/demandes',D))[0];ok('limite',n===429,n);p.kill();process.exit(0)
