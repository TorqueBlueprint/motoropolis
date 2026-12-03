#!/usr/bin/env python3
"""Build online/index.html: Motoropolis Online (Season 1) - the same city as the live page, plus Google sign-in + YouTube channel link,
a wallet, junior jobs and a daily salary (Supabase). Made from the root index.html like the other pages; the
account code lives in src/online/ (online.css, online.html, online.js) and is added as a second <script>.
No subscriber totals are shown on this page. ?mock=1 shows the account panel with fake local data."""
import json
import os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "src", "online")


def rd(name):
    return open(os.path.join(SRC, name), encoding="utf-8").read()


def sub(s, old, new):
    # first occurrence, like the other page builders (the city script holds a few of these strings as text too)
    assert old in s, old[:60]
    return s.replace(old, new, 1)


s = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
i = s.index("<html")  # the page's own <html> tag (the first one; the city script holds "<html>" as text further down)
assert i < 40, i
s = s[:i] + '<html data-online="1"' + s[i + 5:]
s = s.replace("'state.json?v='", "'../state.json?v='")
s = sub(s, "<title>Motoropolis by TorqueBlueprint</title>", "<title>Motoropolis Online · Season 1</title>")
# models and textures live in ../assets/ from this folder
s = sub(s, "const ASSET_BASE=/\\/(world|remake|xmas|perf)\\//.test(location.pathname)?'../':'';",
        "const ASSET_BASE=/\\/(world|remake|xmas|perf|online)\\//.test(location.pathname)?'../':'';")
# the 3D HUD canvas (counters over the city) is not drawn on this page
s = sub(s, "function drawHUD(){", "function drawHUD(){if(document.documentElement.dataset.online)return;")
# hero: name, tagline and the account button (top right)
s = sub(s, "<h1>Motor<span>o</span>polis</h1>", '<h1>Motor<span>o</span>polis<span class="on-h1">Online</span></h1>')
s = sub(s, '<p class="tag">A city that runs on cars and grows with the channel.',
        '<p class="tag">Season 1. Sign in with Google, link your YouTube channel, take a junior job and earn your way up. '
        'Everyone starts equal: 0 TC, no house, no job.</p><p hidden>')
s = sub(s, '<header class="hero">', '<header class="hero"><div class="on-top" id="onTop"></div>')
# welcome screen text
s = sub(s, "Welcome to<br><span>Motoropolis</span>", "Welcome to<br><span>Motoropolis Online</span>")
s = sub(s, "A 3D city that grows with the TorqueBlueprint channel. Every car, every worker, every name here is a real subscriber.",
        "Season 1 is open. Sign in with Google, link your YouTube channel, start at 0 TC, get a junior job and collect your salary every day.")
s = sub(s, "Tip: comment <b>WORKSHOP</b> on any video to move in and get a job.", "Tip: the <b>Sign in with Google</b> button is at the top right.")
banner = ('<div class="on-banner" role="note">Season 1 — everyone starts at 0 TC'
          '<small>Motoropolis Online · early test</small></div>')
# no subscriber thresholds on the map or the 3D boards: a canvas text filter that runs before the city script
nosubs = rd("nosubs.js")
assert "</script" not in nosubs.lower()
s = sub(s, "<body>", "<body>" + banner + "<script>" + nosubs + "</script>")
# ... and none in the Go to panel ("Blueprint · N more subscribers to open") or the news ticker
s = sub(s, "const more=n=>{const l=Math.max(0,n-(subs||0));return `${l.toLocaleString('en-US')} more subscriber${l===1?'':'s'} to open`};",
        "const more=n=>'Coming soon';")
s = sub(s, "news(`Coming soon: the ${nm.label} opens at ${nm.n.toLocaleString('en-US')} subscribers`,'city',",
        "news(`Coming soon: the ${nm.label}`,'city',")
s = sub(s, '<style id="css">', '<style id="online-css">' + rd("online.css") + rd("econ.css") + '</style><style id="css">')
# on-foot play mode (src/online/walk.js): three hooks into the city script, made on this page only (the shared
# src/js code is untouched, so every other page builds byte-identical):
#  1. window.__ONR3 = the 3D view object once it exists
#  2. placeCam() hands the camera to walk.js while first person is on (window.__ONFP.on)
#  3. R3.__on: what walk.js needs from inside make3D (three, CITY, the interior in use, door tests like clickAt's)
s = sub(s, "R3=make3D(T,X);", "R3=make3D(T,X);window.__ONR3=R3;")
# items.js (car numbers for the drag strip): the drag physics and the model list, read-only, on this page only
s = sub(s, "forced:()=>force,h32,rng}})();", "forced:()=>force,h32,rng}})();window.__ONCAR={DRAG,MODELS};")
s = sub(s, "function placeCam(){", "function placeCam(){if(window.__ONFP&&window.__ONFP.on&&window.__ONFP.place(camera,mode,cam))return;")
# (and no floating city labels / "click to step inside" pills over the first-person view; walk.js has its own prompt)
s = sub(s, "clearRect(0,0,HUDW,HUDH);drawLabels();if(XMAS)XMS.labels();", "clearRect(0,0,HUDW,HUDH);if(!(window.__ONFP&&window.__ONFP.on)){drawLabels();if(XMAS)XMS.labels()}")
s = sub(s, "return{scene,frame,reset,resize,cam,renderer,camera,enterIn,exitIn,",
        "return{__on:{T,CITY,WORLD,cur:()=>cur,bld:()=>({B,list:buildings}),ms:k=>!!MS[k],isOpen:k=>!!MS[k]&&isOpen(k),"
        "built:()=>({apart:Math.min(CITY.slots.apart.length,3+Math.floor((subs||0)/12)),suburb:Math.min(CITY.slots.suburb.length,20+Math.floor((subs||0)*1.2))}),"
        "curKey:()=>{if(mode!=='in')return null;for(const k in INTS)if(INTS[k]===cur)return k;return null},open:k=>!!MS[k]&&isOpen(k),has:k=>!!INTS[k],"
        "doorAt:(px,py,m)=>{if(XMAS&&typeof XMS!=='undefined'&&XMS.santaRect){const sr=XMS.santaRect;if(px>=sr[0]-m&&px<=sr[1]+m&&py>=sr[2]-m&&py<=sr[3]+m)return'santa'}"
        "if(inKiosk(px,py,4+m))return'news';if(inLotB(B.oficina,px,py,m))return'oficina';if(isOpen('lavagem')&&inLotB(B.lavagem,px,py,m))return'lavagem';"
        "if(isOpen('reboques')&&inLotB(B.reboques,px,py,m))return'reboques';const bb=buildings.find(b=>inLotB(b,px,py,m));return bb&&INTS[bb.type]?bb.type:null},"
        "rayDoor:r=>{if(WORLD&&W3.hallHit&&INTS.mayor&&W3.hallHit(r))return'mayor';if(WORLD&&W3.hospHit&&W3.hospHit(r))return'hosp';"
        "if(WORLD&&FIRE.hit&&isOpen('w_fire')&&FIRE.hit(r))return'fire';if(WORLD&&W3.homeHit&&INTS.home&&isOpen('w_res')&&W3.homeHit(r))return'home';return null}},"
        "scene,frame,reset,resize,cam,renderer,camera,enterIn,exitIn,")
# Season 1 economy (src/online/econ.js): the home garage shows the player's own car (newest owned car, once they
# rent or own a home) instead of the resident's; the room is rebuilt when that car changes
s = sub(s, "const cm=P.model,car=carMesh({kind:'car',len:cm?cm.len:32,wid:cm?cm.wid:15,color:P.car,m:cm||{}},{hd:1});",
        "const og=window.MTPEcon&&MTPEcon.homeCar(),om=og&&MODELS.find(q=>q.glb===og.glb&&CAR_GLB[q.glb]),cm=om||P.model,"
        "car=carMesh({kind:'car',len:cm?cm.len:32,wid:cm?cm.wid:15,color:om&&og.colour||P.car,m:cm||{}},{hd:1});HM.og=om?og.key:'';")
s = sub(s, "isBuilt:()=>HM.built&&HM.who===wantName()",
        "isBuilt:()=>HM.built&&HM.who===wantName()&&(HM.og||'')===((window.MTPEcon&&(MTPEcon.homeCar()||{}).key)||'')")
# the player's own home (src/online/gps.js, wip-online-fix1): home.js builds it when HM.want is '@me' (window.__ONME() gives
# the name, the address label and a seed for the look), the resident's model is hidden there, and window.__ONHM lets
# walk.js / gps.js pick which home the interior shows. Residents' homes are unchanged.
s = sub(s, "const wantName=()=>{const A=homeAssign();", "const wantName=()=>{if(HM.want==='@me'&&window.__ONME)return'@me';const A=homeAssign();")
s = sub(s, "const n=wantName(),a=n?homeAssign().by[n]:null,P=homeParams(n||''),hh=hhash(n||'');HM.who=n;HM.n=n;HM.a=a;",
        "const n0=wantName(),ME=n0==='@me'?window.__ONME():null,n=ME?ME.name:n0,a=ME?ME.a:n?homeAssign().by[n]:null,P=homeParams(ME?ME.seed:n||''),"
        "hh=hhash(ME?ME.seed:n||'');HM.who=n0;HM.n=n;HM.a=a;HM.me=ME;")
s = sub(s, "const homeAddr=a=>a.kind==='house'", "const homeAddr=a=>a.lbl?a.lbl:a.kind==='house'")
s = sub(s, "function paintPerson(n,a,P){const j=n?jobOf(n):null,", "function paintPerson(n,a,P){const j=HM.me?HM.me.job:n?jobOf(n):null,")
s = sub(s, "HM.p.userData.share=1;HM.p.userData.animRole='home';", "HM.p.userData.share=1;HM.p.visible=!HM.me;HM.p.userData.animRole='home';")
s = sub(s, "function labelsHome(){const m=HM.p,n=HM.n;if(m){", "function labelsHome(){const m=HM.p,n=HM.n;if(m&&m.visible){")
s = sub(s, "`INSIDE RIVERSIDE HEIGHTS · HOME OF ${hshort(n,18).toUpperCase()}`", "`INSIDE ${a&&a.lbl?a.lbl:'RIVERSIDE HEIGHTS'} · HOME OF ${hshort(n,18).toUpperCase()}`")
s = sub(s, "UIX.homeOf=n=>{", "window.__ONHM={want:n=>{HM.want=n},getWant:()=>HM.want,who:()=>HM.who};UIX.homeOf=n=>{")
# the Go to menu: "My home" at the top of the Places and People tabs (gps.js window.__ONGOTO)
s = sub(s, "if(tab==='jobs')jobs();else if(tab==='people')return people();else places()}",
        "if(tab==='jobs')jobs();else if(tab==='people'){const i=people();if(window.__ONGOTO)window.__ONGOTO(body,tab);return i}else{places();if(window.__ONGOTO)window.__ONGOTO(body,tab)}}")
# drag-strip specs for the dealership cards: {glb: [hp, kg, drive, aspiration, top km/h]}
spec = json.load(open(os.path.join(ROOT, "src", "data", "cars", "drag_specs.json"), encoding="utf-8"))
spec = {k: [v["hp"], v["kg"], v["drive"], v.get("asp", "NA"), v["vtop"]] for k, v in spec.items() if isinstance(v, dict) and "hp" in v}
econ = rd("econ.js")
assert "</script" not in econ.lower() and econ.count("/*@@SPECS@@*/null") == 1
econ = econ.replace("/*@@SPECS@@*/null", json.dumps(spec, separators=(",", ":")), 1)
# multiplayer (src/online/players.js): the MID people loader and builder from inside make3D (other players' avatars
# are made exactly like the city's people, so people_anim.js animates them and swaps the nearest to HD)
s = sub(s, "return{__on:{", "return{__pl:{job:typeof jobScene==='function'?jobScene:null,person:typeof personJob==='function'?personJob:null,"
        "ok:()=>!!(X&&X.ld&&X.SUc),car:(g,col)=>{const cm=MODELS.find(q=>q.glb===g);return carMesh({kind:'car',len:cm?cm.len:32,wid:cm?cm.wid:15,color:col||'#c81d25',m:cm||{}},{hd:1})}},__on:{")
js = rd("online.js")
assert "</script" not in js.lower()
assert s.endswith("</script></body></html>")  # the city script text also contains "</body></html>": append at the very end
walk = rd("walk.js")
assert "</script" not in walk.lower()
# items, inventory, shops, car parts (src/online/items.js, with the catalogue src/data/online/items.json inlined) and the
# Food / Drink bars (src/online/needs.js): docs/ONLINE_ITEMS.md phase 1
items_json = json.dumps(json.load(open(os.path.join(ROOT, "src", "data", "online", "items.json"), encoding="utf-8")),
                        separators=(",", ":"), ensure_ascii=False)
items = rd("items.js")
assert items.count("/*@@ITEMS@@*/null") == 1
items = items.replace("/*@@ITEMS@@*/null", items_json)
rims_json = json.dumps(json.load(open(os.path.join(ROOT, "src", "data", "online", "rims.json"), encoding="utf-8")),
                       separators=(",", ":"))
assert items.count("/*@@RIMS@@*/null") == 1
items = items.replace("/*@@RIMS@@*/null", rims_json)
needs = rd("needs.js")
gps = rd("gps.js")
for t in (items, needs, gps):
    assert "</script" not in t.lower()
s = (s[:-len("</body></html>")] + rd("online.html") + "<script>" + js + "</script><script>" + econ + "</script><script>" + walk + "</script><script>" + items
     + "</script><script>" + needs + "</script><script>" + gps + "</script></body></html>")
os.makedirs(os.path.join(ROOT, "online"), exist_ok=True)
players = rd("players.js")  # other players in the city (Supabase Realtime), after walk.js
assert "</script" not in players.lower()
s = s[:-len("</body></html>")] + "<script>" + players + "</script></body></html>"
open(os.path.join(ROOT, "online", "index.html"), "w", encoding="utf-8").write(s)
print("online/index.html built", len(s))
