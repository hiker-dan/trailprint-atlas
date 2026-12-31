"""frame.py — chooses each hike's piece of country: which way to turn it, how wide, and which side is the front.
A 2:1 rectangle, scored on how much of the trail can be seen, how the ground tilts and how tightly it fits.
Run by tools/build-lands.py: frame.py <ids, with commas>"""
import sys,subprocess,time
from common import *
import rasterio
from scipy import ndimage as ndi
def low(i,X0,Y0,X1,Y1,N=384):
    o=f'{RAW}{i}_low.tif'
    if not os.path.exists(o) or os.path.getsize(o)<9e4:
        if CA(i):
            import io; from PIL import Image
            z=12; T=2**z; fx=lambda X:(X/(math.pi*R)+1)/2*T; fy=lambda Y:(1-Y/(math.pi*R))/2*T; ax,bx,ay,by=int(fx(X0)),int(fx(X1)),int(fy(Y1)),int(fy(Y0)); S=np.zeros(((by-ay+1)*256,(bx-ax+1)*256))
            for x in range(ax,bx+1):
                for y in range(ay,by+1):
                    b=subprocess.run(['curl','-sf','-m','30',f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],capture_output=True).stdout; a=np.asarray(Image.open(io.BytesIO(b)).convert('RGB')).astype(float); S[(y-ay)*256:(y-ay+1)*256,(x-ax)*256:(x-ax+1)*256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
            g=np.linspace(0,1,N); yy=(fy(Y1)-ay+(fy(Y0)-fy(Y1))*g)*256; xx=(fx(X0)-ax+(fx(X1)-fx(X0))*g)*256; return ndi.map_coordinates(S,np.meshgrid(yy,xx,indexing='ij'),order=1,mode='nearest')
        for q in range(8):
            subprocess.run(['curl','-sf','-m','60','-o',o+'.t',f'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox={X0},{Y0},{X1},{Y1}&bboxSR=3857&imageSR=3857&size={N},{N}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image'])
            if os.path.exists(o+'.t') and os.path.getsize(o+'.t')>9e4 and open(o+'.t','rb').read(2) in (b'II',b'MM'): os.replace(o+'.t',o); break
            time.sleep(2+2*q)
    if not os.path.exists(o): sys.exit(f'STOPPED: the height server did not answer for {i}. Nothing was written. Try again later.')
    return rasterio.open(o).read(1).astype(float)
for i in sys.argv[1].split(','):
    o=f'{RAW}{i}_frame.json'
    if os.path.exists(o): continue   # chosen for this very recording: build-lands.py clears away any other
    t=time.time(); P=np.vstack(track(i)); la0,lo0=P[:,1].mean(),P[:,0].mean(); c=math.cos(math.radians(la0)); E=(P[:,0]-lo0)*math.pi/180*R*c; N=(P[:,1]-la0)*math.pi/180*R
    C=[]
    for a in range(0,180,3):
        t_=math.radians(a); f=np.array([math.sin(t_),math.cos(t_)]); r=np.array([math.cos(t_),-math.sin(t_)]); u=E*r[0]+N*r[1]; v=E*f[0]+N*f[1]; w,h=np.ptp(u),np.ptp(v); W=max(1.34*w,2*1.62*h,520); C.append((W,a,(u.max()+u.min())/2,(v.max()+v.min())/2,w,h))
    m=min(q[0] for q in C); C=[q for q in C if q[0]<m*1.13]
    S=max(q[0] for q in C)*1.55; X0,Y0=mx(lo0),my(la0); hs=S/2/c+max(np.ptp(E),np.ptp(N))/2/c; NL=384; Z=low(i,X0-hs,Y0-hs,X0+hs,Y0+hs,NL); Z=np.where(Z<-50,0,Z); gz=lambda e,n_:ndi.map_coordinates(Z,[(hs-np.asarray(n_)/c)/(2*hs)*NL-.5,(np.asarray(e)/c+hs)/(2*hs)*NL-.5],order=1,mode='nearest')
    best=None
    for W,a,cu,cv,w,h in C:
        for A in (a,a+180):
            t_=math.radians(A); f=np.array([math.sin(t_),math.cos(t_)]); r=np.array([math.cos(t_),-math.sin(t_)]); s=1 if A==a else -1; ce=s*cu*r[0]+s*cv*f[0]; cn=s*cu*r[1]+s*cv*f[1]
            # can a person standing back and above on the near side see the trail?
            J=np.linspace(0,len(E)-1,90).astype(int); pe,pn=E[J],N[J]; ph=gz(pe,pn)+W*.0016; pit=math.radians(27); vis=np.ones(90)
            for d in np.linspace(.004,1.05,90)*W*.62: vis*=(gz(pe-f[0]*d,pn-f[1]*d)<ph+d*math.tan(pit))
            uu=np.linspace(-.5,.5,60)*W; vv=np.linspace(-.25,.25,30)*W; U,V=np.meshgrid(uu,vv); G=gz(ce+U*r[0]+V*f[0],cn+U*r[1]+V*f[1]); rel=max(np.ptp(G),W*.02); tilt=(G[15:].mean()-G[:15].mean())/rel
            sc=vis.mean()*1.6+tilt*.55-(W/m-1)*2.2+.10*math.cos(t_)
            if best is None or sc>best[0]: best=(sc,A%360,W,ce,cn,float(vis.mean()),float(tilt))
    sc,A,W,ce,cn,vis,tilt=best; lat=la0+cn/R*180/math.pi; lon=lo0+ce/R/c*180/math.pi; write_json(o,dict(gpx=recording(i),a=A,W=round(W,1),lat=lat,lon=lon,vis=round(vis,2),tilt=round(tilt,2))); print(i,HK[i]['trail_name'][:34],'turn',A,'W',round(W),'seen',round(vis,2),'tilt',round(tilt,2),round(time.time()-t,1),'s',flush=True)
