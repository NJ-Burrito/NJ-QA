import json, sys
F=json.load(open('fitted.json'))
OX,OY=114,278; VW,VH=1354,543
def f(v): 
    s=('%.1f'%v).rstrip('0').rstrip('.'); return s if s!='-0' else '0'
def path(cs):
    d='M'+f(cs[0][0][0]-OX)+' '+f(cs[0][0][1]-OY)
    for c in cs:
        d+='C'+' '.join(f(p[0]-OX)+' '+f(p[1]-OY) for p in c[1:])
    return d
order=['N','ader','underline','A','l1','hyphen','Zg','hou','l2']
paths=[path(F[k]) for k in order]
json.dump(paths,open('paths.json','w'))
out=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" fill="none" stroke="currentColor" stroke-width="9.2" stroke-linecap="round" stroke-linejoin="round">'%(VW,VH),
 '<title>Nader Al-Zghoul signature / توقيع نادر الزغول</title>']
for i,(k,p) in enumerate(zip(order,paths),1):
    out.append(f'<path id="s{i}" data-part="{k}" d="{p}"/>')
out.append('</svg>')
open(sys.argv[1],'w',encoding='utf8').write('\n'.join(out)+'\n')
print(sum(len(p) for p in paths),'chars of path data')
