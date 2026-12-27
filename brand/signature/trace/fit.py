import json, math, numpy as np
from scipy.ndimage import gaussian_filter1d
ink=np.load('ink.npy'); dt=np.load('dt.npy')
T=json.load(open('traced.json'))
H,W=ink.shape
def inked(x,y):
    xi,yi=int(round(x)),int(round(y))
    return 0<=xi<W and 0<=yi<H and ink[yi,xi]
def march(p,d,limit=22):
    n=0.0
    while n<limit and inked(p[0]+d[0]*(n+0.5),p[1]+d[1]*(n+0.5)): n+=0.5
    return n
def resample(P,step=1.0):
    P=np.array(P); seg=np.hypot(*np.diff(P,axis=0).T); keep=np.r_[True,seg>1e-9]; P=P[keep]
    seg=np.hypot(*np.diff(P,axis=0).T); s=np.r_[0,np.cumsum(seg)]
    n=max(2,int(s[-1]/step)+1); t=np.linspace(0,s[-1],n)
    return np.stack([np.interp(t,s,P[:,0]),np.interp(t,s,P[:,1])],1)
def corners(P,k=7,thr=75):
    n=len(P); out=[]
    ang=np.zeros(n)
    for i in range(k,n-k):
        a=P[i]-P[i-k]; b=P[i+k]-P[i]
        ang[i]=math.degrees(math.acos(max(-1,min(1,a@b/(np.linalg.norm(a)*np.linalg.norm(b)+1e-9)))))
    i=k
    while i<n-k:
        if ang[i]>thr:
            j=i
            while j<n-k and ang[j]>thr: j+=1
            out.append(i+int(np.argmax(ang[i:j]))); i=j
        else: i+=1
    return out
HW=4.6
def extend_tip(P,idx,outward):
    n=march(P[idx],outward); e=n-HW
    return P[idx]+outward*e if e>0.6 else P[idx]
# --- Schneider
def bez(c,t):
    mt=1-t; return mt**3*c[0]+3*mt*mt*t*c[1]+3*mt*t*t*c[2]+t**3*c[3]
def bez1(c,t):
    mt=1-t; return 3*mt*mt*(c[1]-c[0])+6*mt*t*(c[2]-c[1])+3*t*t*(c[3]-c[2])
def bez2(c,t):
    mt=1-t; return 6*mt*(c[2]-2*c[1]+c[0])+6*t*(c[3]-2*c[2]+c[1])
def chord(P):
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; return d/d[-1]
def gen(P,u,t1,t2):
    A1=np.array([t1*3*(1-x)**2*x for x in u]); A2=np.array([t2*3*(1-x)*x*x for x in u])
    C=np.array([[np.sum(A1*A1),np.sum(A1*A2)],[0,np.sum(A2*A2)]]); C[1,0]=C[0,1]
    b0=P[0];b3=P[-1]
    tmp=np.array([P[i]-(b0*((1-x)**3+3*(1-x)**2*x)+b3*(3*(1-x)*x*x+x**3)) for i,x in enumerate(u)])
    X=np.array([np.sum(A1*tmp),np.sum(A2*tmp)])
    # A1 is vector-valued -> redo scalar form
    return None
def fit_cubic(P,t1,t2,err):
    n=len(P)
    if n==2:
        d=np.linalg.norm(P[1]-P[0])/3; return [[P[0],P[0]+t1*d,P[1]+t2*d,P[1]]]
    u=chord(P)
    for it in range(8):
        c=gen2(P,u,t1,t2)
        e,split=maxerr(P,c,u)
        if e<err: return [c]
        if e>err*err*4 and it>0 and False: break
        u=reparam(P,c,u)
    e,split=maxerr(P,c,u)
    if e<err: return [c]
    split=min(max(split,1),n-2)
    tc=P[split-1]-P[split+1]; tc/=np.linalg.norm(tc)+1e-12
    return fit_cubic(P[:split+1],t1,tc,err)+fit_cubic(P[split:],-tc,t2,err)
def gen2(P,u,t1,t2):
    b0=P[0];b3=P[-1]
    B0=(1-u)**3;B1=3*u*(1-u)**2;B2=3*u*u*(1-u);B3=u**3
    A1=B1[:,None]*t1; A2=B2[:,None]*t2
    C=np.array([[np.sum(A1*A1),np.sum(A1*A2)],[np.sum(A1*A2),np.sum(A2*A2)]])
    tmp=P-(B0[:,None]*b0+B1[:,None]*b0+B2[:,None]*b3+B3[:,None]*b3)
    X=np.array([np.sum(A1*tmp),np.sum(A2*tmp)])
    det=C[0,0]*C[1,1]-C[0,1]**2
    seg=np.linalg.norm(b3-b0)
    if abs(det)>1e-12:
        a1=(X[0]*C[1,1]-X[1]*C[0,1])/det; a2=(C[0,0]*X[1]-C[0,1]*X[0])/det
    else: a1=a2=0
    if a1<seg*1e-3 or a2<seg*1e-3: a1=a2=seg/3
    return [b0,b0+t1*a1,b3+t2*a2,b3]
def reparam(P,c,u):
    out=[]
    for p,t in zip(P,u):
        d=bez(c,t)-p; d1=bez1(c,t); d2=bez2(c,t)
        num=d@d1; den=d1@d1+d@d2
        out.append(t if abs(den)<1e-12 else min(1,max(0,t-num/den)))
    out=np.array(out); out[0]=0; out[-1]=1
    return np.maximum.accumulate(out)
def maxerr(P,c,u):
    m=0;idx=len(P)//2
    for i,(p,t) in enumerate(zip(P,u)):
        d=np.sum((bez(c,t)-p)**2)
        if d>=m: m=d;idx=i
    return math.sqrt(m),idx
def tangent(P,i,k=6,fwd=True):
    a,b=(P[i],P[min(i+k,len(P)-1)]) if fwd else (P[i],P[max(i-k,0)])
    v=b-a; return v/(np.linalg.norm(v)+1e-12)
def fit_stroke(raw,name):
    P=resample(raw,1.0)
    P=gaussian_filter1d(P,1.2,axis=0,mode='nearest')   # kill the 8-connected staircase before the corner scan; ends re-pinned below
    P[0]=raw[0]; P[-1]=raw[-1]
    cs=corners(P)
    # tip extension: ends and turnarounds
    ins=[]
    d0=P[0]-P[min(6,len(P)-1)]; d0/=np.linalg.norm(d0); ins.append(('start',0,d0))
    d1=P[-1]-P[max(-7,-len(P))]; d1/=np.linalg.norm(d1); ins.append(('end',len(P)-1,d1))
    for i in cs:
        a=P[max(i-8,0)]-P[i]; b=P[min(i+8,len(P)-1)]-P[i]
        a/=np.linalg.norm(a); b/=np.linalg.norm(b)
        o=-(a+b)
        if np.linalg.norm(o)<0.3: continue   # a straight-through kink, no tip
        o/=np.linalg.norm(o); ins.append(('turn',i,o))
    P=P.copy(); ext={}
    for kind,i,o in ins:
        q=extend_tip(P,i,o)
        if np.linalg.norm(q-P[i])>0: ext[i]=q
    Q=[];ci=[]
    for i in range(len(P)):
        if i in ext and i in cs: Q.append(P[i]); ci.append(len(Q)-1); Q.append(ext[i]); ci.append(len(Q)-1)  # corner pushed out to the tip
        elif i in ext and i not in cs: Q.append(ext[i])
        else:
            Q.append(P[i])
            if i in cs: ci.append(len(Q)-1)
    Q=np.array(Q)
    # at a turnaround keep only the tip as the corner (drop the inner skeleton vertex from the corner list)
    ci=sorted(set(ci))
    bounds=[0]+[c for c in ci if 0<c<len(Q)-1]+[len(Q)-1]
    segs=[]
    for a,b in zip(bounds,bounds[1:]):
        S=Q[a:b+1]
        if len(S)<2: continue
        S=resample(S,1.0) if len(S)>3 else S
        t1=tangent(S,0,6,True); t2=tangent(S,len(S)-1,6,False)
        segs+=fit_cubic(S,t1,t2,1.0)
    return segs
if __name__=='__main__':
    out={}
    for k,v in T.items():
        segs=fit_stroke(v,k)
        out[k]=[[ [round(float(x),1) for x in p] for p in c] for c in segs]
        print(k,len(segs),'cubics')
    json.dump(out,open('fitted.json','w'))
