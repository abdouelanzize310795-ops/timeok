# Fait tourner les fichiers de l'APK d'essai (déjà extraits dans le dossier donné) avec un faux pont Android.
# Le faux pont n'offre que les méthodes @JavascriptInterface présentes dans MainActivity.java.
import re,sys,pathlib,base64
from playwright.sync_api import sync_playwright
R=pathlib.Path(__file__).resolve().parent.parent; A=pathlib.Path(sys.argv[1])
J=(R/'application/src/km/pointage/rh/MainActivity.java').read_text()
M=re.findall(r'@JavascriptInterface\s+public \S+ (\w+)\(([^)]*)\)',J); print('ponts',[m[0] for m in M])
MOCK="""(()=>{let D=JSON.parse(window.name||'[]');const g=()=>{window.name=JSON.stringify(D)},i=(c,x)=>D.findIndex(r=>r[0]===c&&r[1]===x),set=(c,x,j)=>{const n=i(c,x);if(n<0)D.push([c,x,j]);else D[n][2]=j};
window.__f=[];const F={loadAll:()=>JSON.stringify(D),put:(c,x,j)=>{set(c,x,j);g();return true},putAll:s=>{JSON.parse(s).forEach(r=>set(...r));g();return true},del:(c,x)=>{const n=i(c,x);if(n>=0)D.splice(n,1);g();return true},
replaceAll:s=>{D=D.filter(r=>['secret','licence'].includes(r[0]));JSON.parse(s).forEach(r=>set(...r));g();return true},hashPin:(p,s)=>'h'+s+p,saveFile:(n,m,t)=>{if(typeof t!=='string')throw Error('texte attendu');__f.push([n,m,t]);setTimeout(()=>onNative('saved','OK'))},
saveBase64:(n,m,b)=>{__f.push([n,m,atob(b).slice(0,5),b.length]);setTimeout(()=>onNative('saved','OK'))},openFile:()=>setTimeout(()=>onNative('opened',window.__open)),pickImage:()=>setTimeout(()=>onNative('image',window.__img)),takePhoto:()=>setTimeout(()=>onNative('photo',window.__img)),
fullscreen:()=>{},appareil:()=>'a'.repeat(32),verifier:()=>true,appeler:()=>{throw Error('la version d essai ne doit pas appeler Internet')}};
const ok=%s;window.Native={};ok.forEach(k=>{if(!F[k])throw Error('pont non teste '+k);window.Native[k]=F[k]})})()"""%([m[0] for m in M])
def chk(n,c,x=''): print('OK ' if c else 'KO ',n,'' if c else x)
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome')
    for w,h in ((1280,800),(390,800)):
        g=b.new_page(viewport={'width':w,'height':h},locale='fr-FR'); er=[]; rq=[]; g.on('pageerror',lambda e:er.append(str(e))); g.on('request',lambda r:rq.append(r.url) if r.url.startswith('http') else None)
        g.add_init_script(MOCK); g.goto((A/'assets/index.html').as_uri()); g.wait_for_timeout(1200)
        c=lambda s:g.locator(s).first.click(); pil=lambda:(c('#demo .pil'),g.wait_for_timeout(250))
        t=lambda:g.inner_text('body')
        chk(f'{w} ecran licence','Activez TimeOK' in t() or 'licence' in t().lower(),t()[:200]); g.screenshot(path=f'/tmp/apk1-{w}.png')
        if g.locator('#l_cle').count(): pil(); c('[data-a=licOk]'); g.wait_for_timeout(1200)
        chk('pointage ouvert',g.locator('.kiosk').count()==1,t()[:300]); g.screenshot(path=f'/tmp/apk2-{w}.png')
        pil(); c('#demo .feuille button'); g.wait_for_timeout(400); chk('doigt simule',bool(re.search('Entrée|Sortie|Déjà|déjà|Repos',t())),t()[:300]); g.screenshot(path=f'/tmp/apk3-{w}.png')
        c('[data-a=quit]'); g.wait_for_timeout(200); pil(); c('[data-a=mdpOk]'); g.wait_for_timeout(500); chk('acces RH','Aujourd' in t(),t()[:300]); g.screenshot(path=f'/tmp/apk4-{w}.png')
        g.evaluate("month=addDay(dayOf(Date.now()).slice(0,7)+'-01',-1).slice(0,7)"); g.evaluate("ACT.tab('salaires')"); g.evaluate("ACT.csvS()"); g.wait_for_timeout(200)
        g.evaluate("ACT.pdf('salaires')"); g.wait_for_timeout(1500); f=g.evaluate('__f'); chk('Excel et PDF',f[0][0].endswith('.csv') and f[-1][2]=='%PDF-' and len(f)==2,[x[:2] for x in f])
        g.evaluate("ACT.backup()"); g.wait_for_timeout(200); n=g.evaluate("Object.keys(S.pt).length"); g.evaluate("window.__open=__f.at(-1)[2];ACT.restore()"); g.wait_for_timeout(300); c('[data-a=doRestore]'); g.wait_for_timeout(300); chk('sauvegarde et restauration',n>50 and g.evaluate("Object.keys(S.pt).length")==n,n)
        g.evaluate("window.__img=LOGO_EX.src;ACT.tab('reglages');ACT.logoChoix()"); g.wait_for_timeout(900); chk('logo',g.evaluate("!!S.conf.logo"))
        g.wait_for_timeout(1500); g.reload(); g.wait_for_timeout(2500); chk('donnees gardees',g.locator('.kiosk').count()==1 and g.evaluate("Object.keys(S.pt).length")==n,(g.locator('.kiosk').count(),g.evaluate("Object.keys(S.pt).length"),n,g.inner_text('body')[:300]))
        g.evaluate("ACT.demoNeufOk()"); g.wait_for_timeout(1500); g.reload(); g.wait_for_timeout(2500); chk('nouveau client',g.evaluate("Object.keys(S.emp).length")==0 and 'Activez' in t(),t()[:200])
        chk('erreurs js',not er,er); chk('aucun Internet',not rq,rq); chk('pas de debordement',g.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    b.close()
