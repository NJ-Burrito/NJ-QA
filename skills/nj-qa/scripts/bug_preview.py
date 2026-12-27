"""HTML preview of unfiled Bug drafts, from each service's review.json, with a decision per draft.
usage: uv run --with pillow python bug_preview.py RUN_DIR OUT.html KEY [KEY ...]"""
import sys,re,json,base64,io,html,pathlib
from PIL import Image
# The page's own script, a raw string outside the f-string: a "\n" written inside it became a real line break in a JS string, which stopped the whole
# script, so no button worked. Every choice and keystroke is saved in the browser at once and comes back when the page is reopened.
JS=r"""
const $=s=>[...document.querySelectorAll(s)],D=document.querySelector('dialog'),KEY=__RUN__,box=document.getElementById('tx'),st=document.getElementById('st');
function z(i){D.firstChild.src=i.src;D.showModal()}
let S={};try{S=JSON.parse(localStorage.getItem(KEY))||{}}catch{st.textContent='⚠️ تعذّرت قراءة الاختيارات المحفوظة'}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S));st.textContent='💾 حُفظ'}catch{st.textContent='⚠️ المتصفح لا يحفظ: انسخ القرارات قبل الإغلاق'}};
const paint=a=>{const v=(S[a.dataset.id]||{}).d;a.querySelectorAll('[data-v]').forEach(x=>{const on=x.dataset.v===v;x.classList.toggle('on',on);x.setAttribute('aria-pressed',on)})};
$('article').forEach(a=>{const id=a.dataset.id,i=a.querySelector('input');S[id]=S[id]||{};i.value=S[id].t||'';paint(a);
 a.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>{S[id].d=S[id].d===b.dataset.v?'':b.dataset.v;paint(a);save()});
 i.oninput=()=>{S[id].t=i.value;save()}});
$('[data-t]').forEach(b=>b.onclick=()=>{$('section').forEach(s=>s.hidden=!!b.dataset.t&&s.id!==b.dataset.t);$('[data-t]').forEach(x=>x.classList.toggle('on',x===b))});
document.getElementById('cp').onclick=async()=>{
 const bad=$('article').find(a=>['رفض','تعديل'].includes(S[a.dataset.id].d)&&!(S[a.dataset.id].t||'').trim());
 if(bad){$('[data-t=""]')[0].click();bad.scrollIntoView();bad.querySelector('input').focus();st.textContent='✏️ اكتب السبب أولاً';return}
 const t=$('article').map(a=>{const x=S[a.dataset.id];return a.dataset.id+': '+(x.d||'بلا قرار')+(x.t?' · '+x.t:'')}).join('\n');
 box.value=t;box.hidden=false;box.focus();box.select();
 let ok=false;try{await navigator.clipboard.writeText(t);ok=true}catch{ok=document.execCommand('copy')}
 st.textContent=ok?'✅ نُسخت':'👉 النص محدد في المربع: اضغط Ctrl+C'};
"""
run,out,keys=pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]),sys.argv[3:]
e=lambda s:html.escape(str(s),quote=True)
# isolate Latin/number runs so RTL text cannot reorder them
t_=lambda s:''.join(f'<bdi dir=ltr>{e(x)}</bdi>' if i%2 else e(x) for i,x in enumerate(re.split(r'([A-Za-z0-9](?:[A-Za-z0-9.:/+\-]*[A-Za-z0-9+\-])?)',str(s))))
PR={'High':('مرتفعة','r'),'Highest':('حرجة','r'),'Critical':('حرجة','r'),'Medium':('متوسطة','a'),'Low':('منخفضة','g')}
def img(p):
  i=Image.open(p).convert('RGB'); i.thumbnail((1500,1500)); b=io.BytesIO(); i.save(b,'JPEG',quality=82)
  return 'data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
def media(p,cap):
  if p.suffix=='.pdf': return f'<a href="{p.as_uri()}">📎 {e(p.name)}</a>'
  if p.suffix in ('.webm','.mp4'): return f'<video controls preload=metadata src="data:video/{p.suffix[1:]};base64,{base64.b64encode(p.read_bytes()).decode()}"></video>'
  return f'<img loading=lazy src="{img(p)}" alt="{e(cap)}" onclick="z(this)">'
tabs=[];secs=[];n=0;build=""
for k in keys:
  r=json.loads((run/k/'review.json').read_text(encoding='utf-8')); ts=[t for t in r['tickets'] if not t.get('key')]
  build=build or r.get('build','')
  if not ts: continue
  name=re.split('»?: ',ts[0]['summary'],maxsplit=1)[0].lstrip('«'); cards=[]
  for t in sorted(ts,key=lambda t:['r','a','g'].index(PR[t['priority']][1])):
    n+=1; pr,c=PR[t['priority']]; tid=f"{k} {t['id']}"
    li=lambda xs,tag='ul':f'<{tag}>'+''.join(f'<li>{t_(x)}</li>' for x in xs)+f'</{tag}>'
    pics=''.join(f'<figure>{media(run/k/i["path"],i["caption"])}<figcaption>{t_(i["caption"])}</figcaption></figure>' for i in ({'path':x,'caption':pathlib.Path(x).stem.replace('-',' ')} if isinstance(x,str) else x for x in t['images']))  # leaders may list images as bare paths
    ref=''.join(f'<p class=ref>📄 {e(x) if isinstance(x,str) else e(x["label"])+": "+e(x.get("quote") or x["text"])}</p>' for x in t.get('refs',[])) or '<p class=ref>📄 اكتُشف أثناء الاختبار، خارج الملاحظات</p>'
    cards.append(f'''<article data-id="{e(tid)}"><p><b>{e(t["id"])}</b> <span class="b {c}">الأولوية: {pr}</span></p><h3>🐞 {e(re.split("»?: ",t["summary"],maxsplit=1)[-1])}</h3>{li(t["problem"])}
<div class=two><div class="box g"><b>✅ المطلوب</b>{li(t["expected"])}</div><div class="box r"><b>❌ الموجود</b>{li(t["actual"])}</div></div>
<b>🪜 الخطوات</b>{li(t["steps"],"ol")}<div class=pics>{pics}</div>{ref}
<details><summary>النص كما سيُكتب في Jira</summary><p><b>العنوان:</b> {e(t["summary"])}</p><pre dir=auto>{e(t["raw"])}</pre></details>
<div class=dec><button data-v="اعتماد">✅ اعتماد</button><button data-v="رفض">❌ رفض</button><button data-v="تعديل">✏️ تعديل</button><input placeholder="السبب أو التعديل (مطلوب للرفض والتعديل)" aria-label="ملاحظة"></div></article>''')
  tabs.append(f'<button data-t="{k}">{e(name)} ({len(ts)})</button>'); secs.append(f'<section id="{k}"><h2>{e(name)}</h2>{"".join(cards)}</section>')
envs=' · '.join(sorted({((json.loads((run/k/'env.json').read_text(encoding='utf-8-sig')).get('env') if (run/k/'env.json').is_file() else None) or 'staging').upper() for k in keys}))
page=f'''<!DOCTYPE html><html lang=ar dir=rtl><meta charset=utf-8><meta name=viewport content="width=device-width"><title>معاينة البلاغات قبل الرفع</title><style>:root{{color-scheme:dark}}
body{{margin:0 auto;max-width:1200px;padding:24px;background:#12161c;color:#f4f6f8;font:18px/1.7 "NJ Serif Text","NJ Serif Text Regular",serif}}
h1{{font-size:26px}}h2,h3{{font-size:20px}}article{{background:#1b212a;border-radius:12px;padding:20px;margin:20px 0}}
.b,.box{{border-radius:8px;padding:4px 12px}}.r{{background:#431a15;color:#ffb0a6}}.g{{background:#12331f;color:#9de8ba}}.a{{background:#3d2c09;color:#ffd98a}}
.two{{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0}}.pics{{display:grid;grid-template-columns:1fr 1fr;gap:12px}}figure{{margin:0}}img,video{{width:100%;border-radius:8px;cursor:zoom-in}}figcaption,.ref{{font-size:16px;color:#ccd3dc}}
button,input{{font:inherit;color:#f4f6f8;background:#2a323e;border:2px solid #4a5566;border-radius:8px;padding:8px 14px}}button{{cursor:pointer}}button.on{{background:#f4f6f8;color:#12161c}}.dec{{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}}.dec input{{flex:1;min-width:260px}}
textarea{{width:100%;font:inherit;color:#f4f6f8;background:#12161c;border:2px solid #4a5566;border-radius:8px;padding:12px;box-sizing:border-box}}[hidden]{{display:none!important}}
pre{{white-space:pre-wrap;font:16px/1.6 inherit;font-family:inherit;background:#12161c;padding:12px;border-radius:8px}}dialog{{max-width:98vw;max-height:98vh;padding:0;border:0;background:#000}}dialog img{{max-width:97vw;max-height:95vh;width:auto;cursor:zoom-out}}
@media(max-width:700px){{.two,.pics{{grid-template-columns:1fr}}}}</style>
<h1>📝 مسودة: {n} بلاغات جديدة، لم يُرفع شيء بعد</h1><p>{e(envs)} · الإصدار {e(build)}</p><p>👉 اختر قراراً لكل بلاغ، وتُحفظ اختياراتك وما تكتبه فوراً في هذا المتصفح. في النهاية اضغط «نسخ القرارات» وألصقها في المحادثة.</p>
<nav class=dec><button data-t="" class=on>الكل ({n})</button>{"".join(tabs)}<button id=cp>📋 نسخ القرارات</button><span id=st role=status></span></nav><textarea id=tx dir=auto hidden readonly rows=8 aria-label="القرارات"></textarea>{"".join(secs)}<dialog onclick="this.close()"><img alt=""></dialog><script>{JS.replace('__RUN__',json.dumps('njqa-preview:'+str(run.resolve())))}</script></html>'''
out.write_text(page,encoding='utf-8'); print(out,n,round(out.stat().st_size/1e6,1),'MB')
