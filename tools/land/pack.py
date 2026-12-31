"""pack.py — one hike's ground in one small file, data/lands/NN.land. Heights are kept as a wavelet and the photo as AVIF.
The page unpacks it away from its own thread. What is inside is written down in README.md.
Run by tools/build-lands.py: pack.py <ids, with commas>"""
import sys,time,gzip,io,struct,math
from common import *
import rasterio
from PIL import Image
from scipy import ndimage as ndi
from numba import njit
from geo import rock
NX,NY,MX,MY=2048,1024,1024,512
@njit(cache=True)
def flood(z,sea):
    # fill every hollow just enough that water can always get out (a bucket queue from the edge inwards), and remember which way it leaves
    h,w=z.shape; N=h*w; f=z.copy().ravel(); to=np.full(N,-1,np.int32); seen=np.zeros(N,np.uint8); order=np.empty(N,np.int32); hp=np.empty(N,np.int32); key=np.empty(N,np.float64); n=0; m=0
    def_=0
    for y in range(h):
        for x in range(w):
            if y==0 or x==0 or y==h-1 or x==w-1 or sea[y,x]:
                i=y*w+x; seen[i]=1; j=n; n+=1; k=f[i]
                while j>0:
                    p=(j-1)>>1
                    if key[p]<=k: break
                    key[j]=key[p]; hp[j]=hp[p]; j=p
                key[j]=k; hp[j]=i
    while n>0:
        i=hp[0]; k0=key[0]; n-=1; kk=key[n]; ii=hp[n]; j=0
        while True:
            c=2*j+1
            if c>=n: break
            if c+1<n and key[c+1]<key[c]: c+=1
            if key[c]>=kk: break
            key[j]=key[c]; hp[j]=hp[c]; j=c
        key[j]=kk; hp[j]=ii; order[m]=i; m+=1; y,x=i//w,i%w
        for dy in(-1,0,1):
            for dx in(-1,0,1):
                a,b=y+dy,x+dx
                if 0<=a<h and 0<=b<w:
                    q=a*w+b
                    if not seen[q]:
                        seen[q]=1; to[q]=i; f[q]=max(f[q],f[i]+1e-4); k=f[q]; j=n; n+=1
                        while j>0:
                            p=(j-1)>>1
                            if key[p]<=k: break
                            key[j]=key[p]; hp[j]=hp[p]; j=p
                        key[j]=k; hp[j]=q
    acc=np.ones(N,np.float64)
    for q in range(m-1,-1,-1):
        i=order[q]
        if to[i]>=0: acc[to[i]]+=acc[i]
    return acc.reshape(h,w)
A_,B_,G_,D_,K_=-1.586134342,-0.05298011854,0.8829110762,0.4435068522,1.149604398
def fwd1(x):
    e=x[0::2].copy(); o=x[1::2].copy(); Rr=lambda e:np.concatenate([e[1:],e[-1:]]); L=lambda o:np.concatenate([o[:1],o[:-1]])
    o+=A_*(e+Rr(e)); e+=B_*(o+L(o)); o+=G_*(e+Rr(e)); e+=D_*(o+L(o)); return e/K_,o*K_
def dwt(a,n):
    out=[]
    for _ in range(n):
        l,h=fwd1(a); ll,lh=[q.T for q in fwd1(l.T)]; hl,hh=[q.T for q in fwd1(h.T)]; out.append((lh,hl,hh)); a=ll
    return a,out
STEP=[[1,1,1.6],[.7,.7,1.1],[.5,.5,.8],[.35,.35,.5],[.25,.25,.35],[.2,.2,.3]]
def squeeze(h,q,cut):
    """heights as a wavelet, coarse to fine, each number rounded to a step nobody can see. cut: leave out the finest level (a small walk has no finer survey than this)"""
    a,o=dwt(h,6); base=float(a.min()); lo=np.round((a-base)*4).astype(np.uint16); parts=[lo.tobytes()]; big=[]
    n=0
    for lv in range(5,-1,-1):
        if lv<cut: break
        for k,c in enumerate(o[lv]):
            st=q*STEP[lv][k]; v=(np.sign(c)*np.floor(np.abs(c)/st+.36)).astype(np.int32).ravel(); w=np.where(np.abs(v)>126,127,v).astype(np.int8); parts.append(w.tobytes()); big+=[[n+int(j),int(v[j])] for j in np.nonzero(np.abs(v)>126)[0]]; n+=v.size
    return gzip.compress(b''.join(parts),9,mtime=0),base,big
def img(a,q,fmt='AVIF',**k):
    b=io.BytesIO(); Image.fromarray(a).save(b,fmt,quality=q,**k); return b.getvalue()
def turn(F,box,a,nx,ny,order=1,cval=None):
    """a north-up picture, read again on the turned frame"""
    X0,Y0,X1,Y1=box; H,W=a.shape[:2]; u,v=np.meshgrid((np.arange(nx)+.5)/nx,(np.arange(ny)+.5)/ny); X,Y=F.merc(u,v); c=[(Y1-Y)/(Y1-Y0)*H-.5,(X-X0)/(X1-X0)*W-.5]
    kw=dict(order=order,mode='nearest' if cval is None else 'constant',cval=cval or 0)
    return np.dstack([ndi.map_coordinates(a[...,k],c,**kw) for k in range(a.shape[2])]) if a.ndim==3 else ndi.map_coordinates(a,c,**kw)
def walk(pieces,F,W):
    """the trail on the land, about a point every 7 m. Each piece is drawn on its own: brk says where, in the list of points, a new piece begins, and nothing may join it to the one before"""
    Q=[]
    for T in pieces: u,v=F.uv(T[:,0],T[:,1]); P=np.column_stack([u,v]); Q.append((P,np.r_[0,np.cumsum(np.hypot(np.diff(P[:,0])*2,np.diff(P[:,1])))]))
    Q=[q for q in Q if q[1][-1]>0]   # a piece that never left one spot is not a line
    tot=sum(d[-1] for _,d in Q); n=int(np.clip(tot*W/2/7,120,700)); out=[]
    for P,d in Q: s=np.linspace(0,d[-1],n if len(Q)==1 else max(2,round(n*d[-1]/tot))); out.append(np.column_stack([np.interp(s,d,P[:,0]),np.interp(s,d,P[:,1])]))
    return np.vstack(out),[int(k) for k in np.cumsum([len(p) for p in out])[:-1]]
def main(i,verbose=1):
    t=time.time(); F=Frame(read_json(f'{RAW}{i}_frame.json')); box=F.box(); hk=HK[i]; W=F.W; px=W/NX
    H=rasterio.open(f'{RAW}{i}_h.tif').read(1).astype(np.float64); H=np.where((H<-60)|~np.isfinite(H),0,H); H=ndi.gaussian_filter(H,.45); h=turn(F,box,H,NX,NY,3 if W>1500 else 1)
    cls=turn(F,box,np.load(f'{RAW}{i}_w.npy').astype(np.float32),MX,MY,0); can=np.clip(turn(F,box,np.load(f'{RAW}{i}_c.npy'),MX,MY,1),0,80)
    # water: where the land cover map says so, or the street map has a pond, and the ground really is flat
    U,V=np.meshgrid((np.arange(MX)+.5)/MX,(np.arange(MY)+.5)/MY); h2=h.reshape(MY,2,MX,2).mean((1,3)); p2=W/MX; gy,gx=np.gradient(h2,p2); sl=np.hypot(gx,gy); flat=ndi.uniform_filter(sl,7)<.045
    from PIL import ImageDraw
    pond=Image.new('L',(MX*2,MY*2)); line=Image.new('L',(MX,MY)); D1,D2=ImageDraw.Draw(pond),ImageDraw.Draw(line); names,roads,creeks={},[],{}
    O=read_json(f'{RAW}{i}_o.json')['elements']
    ex=lambda g:[tuple(q) for q in np.column_stack(F.uv([p['lon'] for p in g if p],[p['lat'] for p in g if p]))]
    RK={'motorway':3,'trunk':3,'primary':3,'secondary':2,'tertiary':2,'unclassified':1,'residential':1,'service':0,'track':0,'living_street':1}
    for e in O:
        T=e.get('tags',{}); 
        if T.get('natural')=='water':
            rings=[e['geometry']] if e.get('geometry') else [q['geometry'] for q in e.get('members',[]) if q.get('role')=='outer' and q.get('geometry')]
            for g in rings:
                P=ex(g)
                if len(P)>3 and e['type']=='way': D1.polygon([(x*MX*2,y*MY*2) for x,y in P],fill=255)
        if T.get('waterway') in('river','stream','canal','wash','drain') and e.get('geometry'):
            P=ex(e['geometry']); 
            if len(P)>1: D2.line([(x*MX,y*MY) for x,y in P],fill=255,width=max(3,round(44/p2)))
            if T.get('name') and len(P)>3: creeks.setdefault(T['name'],[]).append(P)
        if T.get('highway') in RK and e.get('geometry'):
            P=ex(e['geometry']); roads.append((RK[T['highway']],P))
        if T.get('name') and e['type']=='node' and 'lat' in e:
            k=T.get('natural') or T.get('tourism') or T.get('place'); u,v=F.uv(e['lon'],e['lat'])
            if .03<u<.97 and .05<v<.96: names[T['name']]=[T['name'],k,round(float(u),4),round(float(v),4)]
        elif T.get('name') and T.get('natural') and e.get('geometry') and T['natural'] in('water','bay','valley','ridge','cliff','beach','arch','glacier'):
            P=np.array(ex(e['geometry'])); P=P[(P[:,0]>.03)&(P[:,0]<.97)&(P[:,1]>.05)&(P[:,1]<.96)] if len(P) else P
            if len(P): c=P.mean(0) if T['natural']=='water' else P[len(P)//2]; names[T['name']]=[T['name'],T['natural'],round(float(c[0]),4),round(float(c[1]),4)]
    sea=(h2<1.2)&(cls==80); wat=((cls==80)|(np.asarray(pond.resize((MX,MY),Image.BOX))>110))&(flat|sea); wat=ndi.binary_opening(wat,iterations=1); lb,nw=ndi.label(wat); sz=ndi.sum(wat,lb,range(1,nw+1)) if nw else []
    for k,s in enumerate(sz):
        if s*p2*p2<250 or s<14: wat[lb==k+1]=False
    if sea.any(): h2=np.where(sea,0,h2); s4=ndi.zoom(sea.astype(np.float32),2,order=1)>.5; h=np.where(s4,0,np.maximum(h,0))
    # still water is level: each lake lies at its own height
    lb,nw=ndi.label(wat&~sea)
    if nw:
        for k in range(1,min(nw,60)+1):
            q=lb==k; a=h2[q]
            if a.size*p2*p2>1500 and np.percentile(a,95)-np.percentile(a,5)<2.5: L=float(np.median(a)); s=ndi.zoom(q.astype(np.float32),2,order=1); s=np.clip((s-.2)*2,0,1); h=h*(1-s)+L*s
    acc=flood(ndi.gaussian_filter(h2,1.0),np.asarray(sea))*p2*p2/1e6
    # a creek is drawn only where somebody has mapped one; the shape of the ground says exactly where it runs
    near=np.asarray(line)>0; cr=np.where(near,np.clip((np.log10(np.maximum(acc,1e-3))+1.6)/2.2,0,1),0); cr=np.where(cr>.12,.5+.5*cr,0); cr=ndi.grey_dilation(cr,size=2)
    f8=np.where(wat,255,np.clip(cr*200,0,200)).astype(np.uint8); grey=np.vstack([np.clip(can*4,0,255).astype(np.uint8),f8]).astype(np.uint8)
    # the air photo, its own shadows lifted so that our sun can do the lighting
    a=np.asarray(Image.open(f'{RAW}{i}_n.png').convert('RGB')).astype(np.float32)/255; a=np.clip(turn(F,box,a,NX,NY,1),0,1); ak=AK(i)
    if ak: a=np.clip(a*np.array([1.62,1.10,.80]),0,1); L=a.mean(2,keepdims=True); a=np.clip(L+(a-L)*.85,0,1); a=np.clip((a-.05)*1.12,0,1)
    if CA(i): L=a.mean(2,keepdims=True); a=np.clip((L+(a-L)*1.05)*1.75,0,1)
    L=a@np.array([.3,.59,.11],np.float32); b=ndi.gaussian_filter(L,10); md=np.median(b); gain=np.clip((md/np.maximum(b,.04))**.62,.75,3.0); s=ndi.gaussian_filter(gain,2.5)[...,None]; dark=np.clip((.30-b)/.22,0,1)[...,None]; a=a*s; a=a*(1-dark)+a*np.array([1.10,1.0,.84])*dark
    # every place at the same middling brightness, so one recipe of light fits them all
    w3=ndi.zoom(wat.astype(np.float32),2,order=1)<.5; L=a@np.array([.3,.59,.11],np.float32); md=float(np.median(L[w3])); a=np.clip(a*np.clip((.42/max(md,.05))**.6,.7,1.7),0,1); a=a*(1-.0); a8=(a*255).astype(np.uint8)
    # the trail
    P,brk=walk(track(i),F,W); tr=np.round(P*16384).astype(int); tr=[int(q) for q in np.r_[tr[:1],np.diff(tr,axis=0)].ravel()]
    # names worth printing
    order={'peak':0,'volcano':0,'arch':1,'saddle':3,'glacier':1,'water':1,'bay':2,'beach':2,'valley':2,'ridge':2,'cliff':2,'viewpoint':3,'spring':4,'attraction':4,'locality':5}
    N=sorted([q for q in names.values() if q[1] in order and len(q[0])<30 and not re.search(r'\d{3}|trailhead|parking|site \d',q[0],re.I)],key=lambda q:order[q[1]]+1.2*math.hypot(q[2]-.5,q[3]-.5))[:9]
    for nm,L_ in creeks.items():
        P=max(L_,key=len); Q=[p for p in P if .05<p[0]<.95 and .06<p[1]<.95]
        if len(Q)>3 and len(nm)<28 and sum(q[1]=='creek' for q in N)<4: q=Q[len(Q)//2]; N.append([nm,'creek',round(q[0],4),round(q[1],4)])
    RD=[]
    for k,P in sorted(roads,key=lambda q:-q[0])[:140]:
        P=np.array(P); 
        if len(P)<2: continue
        L_=np.hypot(np.diff(P[:,0])*2,np.diff(P[:,1])).sum()
        if L_<.035: continue
        j=[0]
        for q in range(1,len(P)):
            if np.hypot((P[q,0]-P[j[-1],0])*2,P[q,1]-P[j[-1],1])>.006 or q==len(P)-1: j.append(q)
        P=np.round(P[j]*4096).astype(int); RD.append([k,[int(x) for x in np.r_[P[:1],np.diff(P,axis=0)].ravel()]])
    # colours of bare rock, from bare steep ground in the air photo (or simply bare ground where nothing is steep)
    a2=a8.reshape(MY,2,MX,2,3).mean((1,3)); op=(can<1.5)&~wat; st=op&(sl>.62); 
    if st.sum()<3000: st=op&(sl>np.percentile(sl[op],80)) if op.sum()>3000 else np.ones_like(op)
    L2=a2@np.array([.3,.59,.11]); q15,q85=np.percentile(L2[st],[18,84]); rk=[[int(x) for x in a2[st&f].mean(0)] for f in(L2<=q15,L2>=q85)]
    tall=float(np.percentile(can[can>2],95)) if (can>2).sum()>500 else 0; con=int((F.lat>46) or tall>24 or (h2.mean()>1350 and tall>7))
    # one trail stands on one rock: a hike walked before, or since, takes the rock its other walk already has
    kin=next((j for j in IDS if j!=i and HK[j]['trail_name']==hk['trail_name'] and os.path.exists(f'{LANDS}{j[4:]}.land')),None); geo=head(f'{LANDS}{kin[4:]}.land')['g'] if kin else rock(read_json(f'{RAW}{i}_g.json'))
    q=float(np.clip(.25*px,.10,.62)); cut=1 if W<1150 else 0; hb,base,big=squeeze(h,q,cut); ab=img(a8,46,speed=3,subsampling='4:2:0'); gb=img(grey,64,speed=3); cb=img(np.asarray(cls[::4,::4]).astype(np.uint8),100,'WEBP',lossless=True)
    top=dict(v=1,i=i,W=round(W,1),a=F.a,lat=round(F.lat,5),lon=round(F.lon,5),lo=round(float(h.min()),1),hi=round(float(h.max()),1),q=round(q,4),cut=cut,base=round(base,3),big=big,wat=round(float(wat.mean()),3),sea=int(sea.any()),t=tr,**({'b':brk} if brk else {}),p=N,r=RD,g=geo,k=rk,con=con,n=[len(hb),len(ab),len(gb),len(cb)]); hj=json.dumps(top,separators=(',',':'),ensure_ascii=False).encode()
    gz=gzip.compress(hj,9,mtime=0); note(i,F.gpx,UNSEEN); write_bytes(LANDS+i[4:]+'.land',b'LAND'+struct.pack('<I',len(gz))+gz+hb+ab+gb+cb); tot=8+len(gz)+len(hb)+len(ab)+len(gb)+len(cb)
    if verbose: print(i,hk['trail_name'][:26],'W',round(W),'relief',round(h.max()-h.min()),'KB head',len(gz)//1024,'height',len(hb)//1024,'air',len(ab)//1024,'trees',len(gb)//1024,'=',tot//1024,'names',[q[0] for q in N][:4],round(time.time()-t,1),'s',flush=True)
    return h,a8,grey,top
NEEDED=('h.tif','n.png','c.npy','w.npy','o.json','g.json')
if __name__=='__main__':
    bad=0
    for i in sys.argv[1].split(','):
        try: main(i)
        except Exception as e: import traceback; bad=1; print(i,'FAILED',repr(e)); traceback.print_exc()
    sys.exit(bad)
