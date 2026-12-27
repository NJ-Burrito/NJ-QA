import json, heapq, numpy as np
from PIL import Image, ImageDraw
sk=np.load('sk.npy'); ink=np.load('ink.npy')
H,W=sk.shape
ys,xs=np.where(sk); pts=np.stack([xs,ys],1)
from scipy.spatial import cKDTree
tree=cKDTree(pts)
idx={(int(x),int(y)):i for i,(x,y) in enumerate(pts)}
NB=[(-1,-1),(0,-1),(1,-1),(-1,0),(1,0),(-1,1),(0,1),(1,1)]
def snap(p):
    d,i=tree.query(p); return int(i),float(d)
def dijkstra(a,b):
    dist={a:0.0}; prev={}; pq=[(0.0,a)]
    while pq:
        d,u=heapq.heappop(pq)
        if u==b: break
        if d>dist.get(u,1e18): continue
        ux,uy=pts[u]
        for dx,dy in NB:
            v=idx.get((ux+dx,uy+dy))
            if v is None: continue
            nd=d+(1.4142 if dx and dy else 1.0)
            if nd<dist.get(v,1e18): dist[v]=nd; prev[v]=u; heapq.heappush(pq,(nd,v))
    path=[b]
    while path[-1]!=a: path.append(prev[path[-1]])
    return path[::-1]
def trace(wps,name):
    ids=[]
    for p in wps:
        i,d=snap(p); 
        if d>5: print(f'  {name}: waypoint {p} snapped {d:.1f}px to {tuple(pts[i])}')
        ids.append(i)
    out=[ids[0]]
    for a,b in zip(ids,ids[1:]):
        if a==b: continue
        out+=dijkstra(a,b)[1:]
    return [tuple(map(float,pts[i])) for i in out]
if __name__=='__main__':
    S=json.load(open('strokes.json'))
    T={k:trace(v,k) for k,v in S.items()}
    json.dump(T,open('traced.json','w'))
    for k,v in T.items(): print(k,len(v))
    # overlay
    cols=[(230,0,0),(0,140,0),(0,0,230),(200,120,0),(160,0,160),(0,150,150),(120,120,0),(230,0,120),(0,100,200)]
    s=1
    im=Image.new('RGB',(W,H),(255,255,255)); a=np.array(im); a[ink]=(190,190,190); im=Image.fromarray(a)
    d=ImageDraw.Draw(im)
    for c,(k,v) in zip(cols,T.items()):
        d.line(v,fill=c,width=2); d.text((v[0][0]+4,v[0][1]-10),k,fill=c)
    im.crop((100,270,1480,830)).save('trace_overlay.png')
    covered=np.zeros_like(ink)
    m=Image.new('L',(W,H),0); dm=ImageDraw.Draw(m)
    for v in T.values(): dm.line(v,fill=255,width=11)
    cov=np.array(m)>0
    print('ink uncovered px:',int((ink&~cov).sum()),'of',int(ink.sum()))
