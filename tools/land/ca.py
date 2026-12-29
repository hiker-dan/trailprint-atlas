"""ca.py — heights and colour for a hike in Canada, where the USGS has neither: NRCan's heights, and the clearest summer
day Sentinel-2 has seen. Run by tools/build-lands.py: ca.py <ids, with commas>"""
import subprocess,sys; from common import *
import rasterio,certifi; from rasterio.windows import from_bounds; from rasterio.vrt import WarpedVRT; from PIL import Image
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CURL_CA_BUNDLE=certifi.where(),GDAL_HTTP_MAX_RETRY='4')
J=lambda *a:json.loads(subprocess.run(['curl','-sf','-m','60',*a],capture_output=True).stdout)
for i in sys.argv[1].split(','):
    if os.path.exists(f'{RAW}{i}_h.tif') and os.path.exists(f'{RAW}{i}_n.png'): continue
    F=Frame(read_json(f'{RAW}{i}_frame.json')); X0,Y0,X1,Y1=F.box(); lo0,la0=F.ll(X0,Y0); lo1,la1=F.ll(X1,Y1); res=max(1.0,F.W/2048); px,py=round((X1-X0)*F.k/res),round((Y1-Y0)*F.k/res)
    def rd(u,b=1,m='bilinear',nd=None):
        T=rasterio.transform.from_bounds(X0,Y0,X1,Y1,px,py)
        with rasterio.open('/vsicurl/'+u) as d, WarpedVRT(d,crs='EPSG:3857',transform=T,width=px,height=py,resampling=getattr(rasterio.enums.Resampling,m),nodata=nd if nd is not None else -32767) as v: return v.read(b)
    H=np.full((py,px),-32767.,np.float32)
    for col in ['hrdem-mosaic-1m','hrdem-mosaic-2m','mrdem-30']:
        try: S=J(f'https://datacube.services.geo.ca/stac/api/search?collections={col}&bbox={lo0},{la0},{lo1},{la1}&limit=20')
        except Exception as e: print(col,e); continue
        for f in S['features']:
            A=f['assets']; k=[q for q in A if q=='dtm']; 
            if not k: print(col,list(A)); continue
            try: h=rd(A['dtm']['href']); H=np.where((H<-500)&(h>-500)&(h<9000),h,H); print(i,col,A['dtm']['href'][-60:],'left',round(float((H<-500).mean()),3),flush=True)
            except Exception as e: print(i,col,str(e)[:120])
        if (H<-500).mean()<.001: break
    if (H<-500).mean()>.5: print(i,'heights missing, will ask again',flush=True); continue   # a server that is down must not become a flat land
    H=np.where(H<-500,0,H)
    with rasterio.MemoryFile() as mem:
        with mem.open(driver='GTiff',width=px,height=py,count=1,dtype='float32',crs='EPSG:3857',transform=rasterio.transform.from_bounds(X0,Y0,X1,Y1,px,py)) as d: d.write(H,1)
        write_bytes(f'{RAW}{i}_h.tif',mem.read())
    S=J('https://earth-search.aws.element84.com/v1/search','-H','Content-Type: application/json','-d',json.dumps(dict(collections=['sentinel-2-l2a'],bbox=[lo0,la0,lo1,la1],datetime='2022-06-15T00:00:00Z/2025-09-20T00:00:00Z',query={'eo:cloud_cover':{'lt':4}},sortby=[dict(field='properties.eo:cloud_cover',direction='asc')],limit=60)))
    C=[f for f in S['features'] if f['properties']['datetime'][5:7] in('07','08','09')]; print(i,'clear days',len(C)); got=None
    for f in C[:6]:
        a=rd(f['assets']['visual']['href'],[1,2,3],'cubic',0); bad=(a.sum(0)==0).mean(); print('  ',f['id'],round(float(bad),3),a.mean((1,2)).round())
        if bad<.002: got=a; break
    if got is None: print(i,'no clear day found, will ask again',flush=True); continue
    save_png(f'{RAW}{i}_n.png',Image.fromarray(np.moveaxis(got,0,2).astype(np.uint8))); print(i,'done',H.min(),H.max(),got.shape,flush=True)
