from playwright.sync_api import sync_playwright
from datetime import datetime
import pathlib
RACINE=pathlib.Path(__file__).resolve().parent.parent
OUT=str(RACINE/'documents/captures')+'/'
CSS='#demo,#toast{display:none!important}.rep{position:absolute;z-index:99;width:34px;height:34px;border-radius:50%;background:#c2410c;color:#fff;font:700 18px/34px Hanken,sans-serif;text-align:center;box-shadow:0 0 0 3px #fff,0 3px 10px rgba(0,0,0,.35)}'
def ouvrir(b,h=800,quand='2026-12-29T10:40:00'):
    g=b.new_context(viewport={'width':1280,'height':h},device_scale_factor=1.5,timezone_id='Indian/Comoro',locale='fr-FR',reduced_motion='reduce').new_page()
    g.clock.install(time=datetime.fromisoformat(quand+'+03:00'));g.goto((RACINE/'prototype/application/index.html').as_uri());g.wait_for_timeout(900);g.add_style_tag(content=CSS);return g
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--lang=fr'],env={**__import__('os').environ,'LANGUAGE':'fr','LANG':'fr_FR.UTF-8','LC_ALL':'fr_FR.UTF-8'})
    g=ouvrir(b);A=lambda a:g.locator(f'[data-a="{a}"]').last.click()
    def cap(nom,reps=(),clip=None):
        g.evaluate("l=>{document.querySelectorAll('.rep').forEach(x=>x.remove());l.forEach(([s,n,ax,ay,i])=>{const e=document.querySelectorAll(s)[i||0],r=e.getBoundingClientRect(),d=document.createElement('div');d.className='rep';d.textContent=n;d.style.left=(r.left+r.width*ax-17+scrollX)+'px';d.style.top=(r.top+r.height*ay-17+scrollY)+'px';document.body.appendChild(d)})}",[list(x)+[0]*(5-len(x)) for x in reps])
        g.screenshot(path=OUT+nom+'.png',**({'clip':dict(x=0,y=0,width=1280,height=clip)} if clip else {}));g.evaluate("document.querySelectorAll('.rep').forEach(x=>x.remove())")
    def cle():
        g.evaluate("ACT.demoCle()")
    def mdp(): g.evaluate("document.querySelector('#m_mdp').value=S.secret.demo");A('mdpOk');g.wait_for_timeout(300)
    cle();cap('01-licence',[('#l_cle',1,1.06,.5),('[data-a=licOk]',2,1.06,.5)],740)
    A('licOk');g.clock.run_for(900);g.wait_for_timeout(300)
    cap('04-pointage',[('.lect',1,1,0),('[data-a=quit]',2,-.12,.5)],740)
    g.evaluate("ACT.scan('ex6')");cap('05-entree',clip=740);g.clock.run_for(4500)
    g.evaluate("ACT.scan('ex4')");cap('06-sortie',clip=740);g.clock.run_for(4500)
    g.evaluate("ACT.scan('')");cap('07-refus',clip=740);g.clock.run_for(4500)
    A('quit');g.wait_for_timeout(100);cap('08-connexion',clip=740);mdp()
    cap('09-tableau',[('.figs',1,0,0),('.duo>.carte',2,0,.08),('aside .carte',3,0,.1),('aside .carte',4,0,.1,1),('nav [data-a="tab:jour"]',5,1,.5)])
    A('tab:employes');cap('10-employes',[('[data-a="emp:"]',1,0,0),('#empQ',2,1,.5),('td .tag.warn',3,1.12,.5)])
    g.set_viewport_size({'width':1280,'height':1330});g.locator('main tr[data-a]').nth(2).click()
    cap('11-fiche',[('[data-a=photo]',1,1.15,.5),('#f_horaire',2,1,0),('#f_taux',3,1,0),('#f_paie',4,1,0),('[data-a=enroll]',5,1.12,.5),('[data-a=saveEmp]',6,0,0)]);A('close');g.set_viewport_size({'width':1280,'height':800})
    A('tab:horaires');A('hor:std');cap('12-horaire',clip=600);A('close')
    A('tab:presences');g.locator('tr',has_text='Sortie manquante').first.click();g.fill('#p_out','17:00');g.fill('#p_motif','Oubli de pointage');cap('13-correction',clip=560);A('close')
    A('tab:salaires');A('mois:-1');cap('14-salaires')
    A('tab:rapports');cap('15-rapports',[('.navm',1,0,0),('.ordre .btn',2,0,0),('.ordre .btn',3,0,0,1),('.ordre .btn',4,0,0,2)],640)
    g.set_viewport_size({'width':1280,'height':1280});A('voirDoc:virement');cap('16-virement');A('close')
    A('tab:reglages');cap('17-reglages')
    g.set_viewport_size({'width':1280,'height':800});A('lock');g.evaluate("ACT.demoNeufOk();LicDemo.liberer()");cle();A('licOk');g.clock.run_for(900);g.wait_for_timeout(300);cap('02-motdepasse',clip=740)
    g.fill('#m_new','Exemple-2026');g.fill('#m_rep','Exemple-2026');A('mdpOk');g.wait_for_timeout(400);g.fill('#i_nom','Société Exemple');cap('03-entreprise')
    b.close()
