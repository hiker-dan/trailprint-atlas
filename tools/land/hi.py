"""hi.py — downloads the raw ground of a hike at full sharpness, one kind of thing at a time and one request at a time.
  h heights (USGS 3DEP)          n aerial photo (USGS NAIP, or USGS picture tiles)   c tree heights (Meta/WRI)
  w land cover (ESA WorldCover)  o roads, water and names (OpenStreetMap)            g rock kind, name and age (Macrostrat)
What is already here is never asked for again, and nothing is saved unless all of it arrived.
Run by tools/build-lands.py: hi.py <what> <ids, with commas>"""
import sys,subprocess,time,io,urllib.parse
from common import *
what=sys.argv[1]
def curl(u,o,ok,tmax=120,extra=[],tries=7):
    for q in range(tries):
        subprocess.run(['curl','-sf','-m',str(tmax),'-A','terrain-model/1.0','-o',o+'.t',*extra,u])
        if os.path.exists(o+'.t') and ok(o+'.t'): os.replace(o+'.t',o); return True
        time.sleep(3+3*q)
    return False
tif=lambda s:(lambda p:os.path.getsize(p)>s and open(p,'rb').read(2) in(b'II',b'MM'))
png=lambda s:(lambda p:os.path.getsize(p)>s and open(p,'rb').read(4)==b'\x89PNG')
for i in sys.argv[2].split(','):
    t=time.time(); f=f'{RAW}{i}_frame.json'
    if not os.path.exists(f): print(i,'no frame yet'); continue
    F=Frame(read_json(f)); X0,Y0,X1,Y1=F.box(); ca=CA(i); ak=AK(i); res=max(1.0,F.W/2048)
    if what=='h' and not os.path.exists(f'{RAW}{i}_h.tif'):
        px=min(3600,round((X1-X0)*F.k/res)); py=min(3600,round((Y1-Y0)*F.k/res))
        if ca: print(i,'canada, see ca.py'); continue
        ok=curl(f'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox={X0},{Y0},{X1},{Y1}&bboxSR=3857&imageSR=3857&size={px},{py}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image',f'{RAW}{i}_h.tif',tif(1e6 if px*py>5e5 else 2e5)); print(i,'h',ok,px,py,round(time.time()-t),'s',flush=True)
    if what=='n' and not os.path.exists(f'{RAW}{i}_n.png'):
        s=min(1,2200/max((X1-X0)*F.k/res,(Y1-Y0)*F.k/res)); px,py=round((X1-X0)*F.k/res*s),round((Y1-Y0)*F.k/res*s)
        if ca: continue
        if ak or F.W>1500:
            from PIL import Image
            z=min(16,max(12,round(math.log2(2*math.pi*R/256/((X1-X0)/px))))); T=2**z; fx=lambda X:(X/(math.pi*R)+1)/2*T; fy=lambda Y:(1-Y/(math.pi*R))/2*T; ax,bx,ay,by=int(fx(X0)),int(fx(X1)),int(fy(Y1)),int(fy(Y0)); S=Image.new('RGB',((bx-ax+1)*256,(by-ay+1)*256)); g=0
            for x in range(ax,bx+1):
                for y in range(ay,by+1):
                    o=f'{RAW}t{z}_{x}_{y}.jpg'
                    if curl(f'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}',o,lambda p:os.path.getsize(p)>300,30,tries=3): S.paste(Image.open(o).convert('RGB'),((x-ax)*256,(y-ay)*256)); g+=1
            S=S.crop(tuple(round(q) for q in((fx(X0)-ax)*256,(fy(Y1)-ay)*256,(fx(X1)-ax)*256,(fy(Y0)-ay)*256))); whole=g==(bx-ax+1)*(by-ay+1); print(i,'tiles',z,g,S.size,'' if whole else 'some missing, will ask again',round(time.time()-t),'s',flush=True)
            if whole: save_png(f'{RAW}{i}_n.png',S)   # a missing tile would be a black hole in the photo
        else: ok=curl(f'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?bbox={X0},{Y0},{X1},{Y1}&bboxSR=3857&imageSR=3857&size={px},{py}&format=png&interpolation=RSP_BilinearInterpolation&bandIds=0,1,2&f=image',f'{RAW}{i}_n.png',png(3e5)); print(i,'n',ok,px,py,round(time.time()-t),'s',flush=True)
    if what in 'cw' and not os.path.exists(f'{RAW}{i}_{what}.npy'):
        import rasterio,certifi; lost=False; from rasterio.windows import from_bounds; from rasterio.warp import transform_bounds
        os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CURL_CA_BUNDLE=certifi.where(),GDAL_HTTP_MAX_RETRY='4',GDAL_HTTP_RETRY_DELAY='2')
        if what=='c':
            z=9; N=2**z; fx=lambda X:int((X/(math.pi*R)+1)/2*N); fy=lambda Y:int((1-Y/(math.pi*R))/2*N); px=min(1700,round((X1-X0)*F.k/max(1,F.W/1024))); py=min(1700,round((Y1-Y0)*F.k/max(1,F.W/1024))); out=np.zeros((py,px),np.float32); mode='max' if F.W>1500 else 'bilinear'
            for x in range(fx(X0),fx(X1)+1):
                for y in range(fy(Y1),fy(Y0)+1):
                    q=''.join(str(((x>>b)&1)+2*((y>>b)&1)) for b in range(z-1,-1,-1))
                    try:
                        with rasterio.open(f'/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/{q}.tif') as d: a=d.read(1,window=from_bounds(X0,Y0,X1,Y1,d.transform),out_shape=(py,px),boundless=True,fill_value=0,resampling=getattr(rasterio.enums.Resampling,mode)).astype(np.float32); out=np.maximum(out,np.where(a>200,0,a))
                    except Exception as e:
                        if '404' not in str(e): lost=True; print(i,'trees',q,str(e)[:80],flush=True)   # 404 is open water, with no file. Anything else is a fault, and must not become a land with no trees
        else:
            lo0,la0=F.ll(X0,Y0); lo1,la1=F.ll(X1,Y1); px,py=[max(64,min(1400,round(q))) for q in((X1-X0)*F.k/5,(Y1-Y0)*F.k/5)]; out=np.zeros((py,px),np.uint8)
            for la in range(math.floor(la0/3)*3,math.floor(la1/3)*3+1,3):
                for lo in range(math.floor(lo0/3)*3,math.floor(lo1/3)*3+1,3):
                    nm=f"{'N' if la>=0 else 'S'}{abs(la):02d}{'E' if lo>=0 else 'W'}{abs(lo):03d}"
                    with rasterio.open(f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{nm}_Map.tif') as d: a=d.read(1,window=from_bounds(lo0,la0,lo1,la1,d.transform),out_shape=(py,px),boundless=True,fill_value=0,resampling=rasterio.enums.Resampling.nearest); out=np.where(a>0,a,out)
        if lost: continue
        save_array(f'{RAW}{i}_{what}.npy',out); print(i,what,out.shape,round(float(out.max()),1),round(time.time()-t),'s',flush=True)
    if what=='o' and not os.path.exists(f'{RAW}{i}_o.json'):
        lo0,la0=F.ll(X0,Y0); lo1,la1=F.ll(X1,Y1); bb=f'{la0:.6f},{lo0:.6f},{la1:.6f},{lo1:.6f}'
        q=f'[out:json][timeout:60];(way["waterway"]({bb});way["natural"="water"]({bb});relation["natural"="water"]({bb});way["highway"]({bb});node["natural"]["name"]({bb});way["natural"]["name"]({bb});node["tourism"]["name"]({bb});node["place"]["name"]({bb}););out geom({bb}) qt;'
        ok=False
        for a_ in range(6):
            for u in ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter']:
                r=subprocess.run(['curl','-sf','-m','90','-A','terrain-model/1.0','--data-urlencode','data='+q,u],capture_output=True).stdout
                try: j=json.loads(r); ok='elements' in j and not j.get('remark'); 
                except Exception: ok=False
                if ok: break
            if ok: break
            time.sleep(8+8*a_)
        if ok: write_json(f'{RAW}{i}_o.json',j)
        print(i,'osm',ok,len(j['elements']) if ok else '',round(time.time()-t),'s',flush=True); time.sleep(1)
    if what=='g' and not os.path.exists(f'{RAW}{i}_g.json'):
        T=np.vstack(track(i)); J=[0,len(T)//4,len(T)//2,3*len(T)//4]; Q=[('t',*T[j]) for j in J]+[('c',*F.ll(*F.merc(u,v))) for u in(.04,.35,.65,.96) for v in(.96,)]+[('c',*F.ll(*F.merc(u,v))) for u in(.04,.96) for v in(.05,.5)]+[('c',*F.ll(*F.merc(.5,.3)))]
        from concurrent.futures import ThreadPoolExecutor
        def one(p):
            for a_ in range(4):
                r=subprocess.run(['curl','-sf','-m','30',f'https://macrostrat.org/api/v2/geologic_units/map?lat={p[2]:.5f}&lng={p[1]:.5f}'],capture_output=True).stdout
                try: return [p[0],[{k_:d.get(k_) for k_ in('name','strat_name','lith','descrip','t_age','b_age','best_int_name','color','scale','source_id','macro_units')} for d in json.loads(r)['success']['data']]]
                except Exception: time.sleep(2+a_)
            return [p[0],None]
        M=list(ThreadPoolExecutor(3).map(one,Q))
        if any(m[1] is None for m in M): print(i,'rocks missing, will ask again',flush=True); continue
        r=subprocess.run(['curl','-sf','-m','40',f'https://macrostrat.org/api/v2/units?lat={F.lat:.4f}&lng={F.lon:.4f}&response=long'],capture_output=True).stdout
        try: C=[{k_:d.get(k_) for k_ in('unit_name','strat_name_long','t_age','b_age','min_thick','max_thick','color','lith','environ')} for d in json.loads(r)['success']['data']]
        except Exception: C=[]
        write_json(f'{RAW}{i}_g.json',dict(map=M,col=C)); print(i,'rocks',sum(m[1] is not None for m in M),len(C),round(time.time()-t),'s',flush=True)
