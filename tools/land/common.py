"""common.py — what every part of the land recipe shares: where things live, how a
trail is read, and the piece of country (Frame) that one land shows."""
import glob,gzip,io,json,math,os,re,struct,sys
import numpy as np
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(os.path.dirname(HERE))+'/'
sys.path.insert(0,ROOT+'tools')
from gpx_track import fingerprint,segments
from safe_files import read_json,write_bytes,write_json
RAW=HERE+'/.work/downloads/'; LANDS=ROOT+'data/lands/'   # git ignores .work/, and all of it can be fetched again
BOOK=ROOT+'data/lands.json'                              # which hikes may stand up; the hike page reads it, see book()
os.makedirs(RAW,exist_ok=True); os.makedirs(LANDS,exist_ok=True)
HK={h['trail_id']:h for h in read_json(ROOT+'data/hikes.json')}
# oldest walk first: a trail walked twice takes its rock from the first walk (see pack.py)
IDS=sorted((i for i in HK if HK[i].get('gpx_file')),key=lambda i:(HK[i]['date_completed'],int(i[4:])))
CA=lambda i:HK[i]['country']=='Canada'
AK=lambda i:HK[i]['region'].endswith('AK')
COVERED=('United States','Canada')   # nobody has found ground this sharp for anywhere else yet
R=6378137.0
mx=lambda lo:lo*math.pi/180*R
my=lambda la:math.log(math.tan((90+la)*math.pi/360))*R
def track(i):
    """the walk in pieces, each an array of (lon, lat). Always through gpx_track.py: read any other way, a pause becomes a ruler-straight trail and gpx_skip is ignored"""
    P=[np.array([(lo,la) for la,lo,_ in s]) for s in segments(ROOT+'data/trails/'+HK[i]['gpx_file'],HK[i])]
    if not P: sys.exit(f"STOPPED: no trail to read in {HK[i]['gpx_file']} ({i}).")
    return P
def head(path):
    """the facts at the front of a finished .land file"""
    b=open(path,'rb').read()
    if b[:4]!=b'LAND': sys.exit(f'STOPPED: {path} is not a land file, so it may be damaged. To put back the last saved copy: git restore {os.path.relpath(path)}')
    return json.loads(gzip.decompress(b[8:8+struct.unpack('<I',b[4:8])[0]]))
recording=lambda i:fingerprint(ROOT+'data/trails/'+HK[i]['gpx_file'],HK[i])   # a short name for exactly this GPX, so a replaced one is noticed
def book():
    """data/lands.json, the one place that says which hikes may stand up. The hike page shows its STANDING tab for a hike in "stands" and for no other.
    "stands": hike -> the recording its land was made from, once the checker has passed it. "flat": hike -> that recording, and why it may not stand."""
    return read_json(BOOK,missing={'stands':{},'flat':{}})
def note(i,gpx,why=None):
    """write one hike down in the book. Without a why it may stand. UNSEEN is the why of a land the checker has not looked at yet"""
    b=book(); before=b['stands'].get(i,b['flat'].get(i))
    if before==(gpx if why is None else dict(gpx=gpx,why=why)): return
    b['stands'].pop(i,None); b['flat'].pop(i,None)
    if why is None: b['stands'][i]=gpx
    else: b['flat'][i]=dict(gpx=gpx,why=why)
    write_json(BOOK,{k:{j:b[k][j] for j in sorted(b[k],key=lambda j:int(j[4:])) if j in IDS} for k in('stands','flat')},newline=True,indent=1,ensure_ascii=False)
UNSEEN='nobody has checked it yet'
def made_from(i,b):
    """the recording this hike's land was made from, or None when it has no land or nobody wrote it down"""
    return (b['stands'].get(i) or b['flat'].get(i,{}).get('gpx')) if os.path.exists(f'{LANDS}{i[4:]}.land') else None
def save_array(path,a): b=io.BytesIO(); np.save(b,a); write_bytes(path,b.getvalue())
def save_png(path,im): b=io.BytesIO(); im.save(b,'PNG'); write_bytes(path,b.getvalue())
class Frame:
    """a 2:1 piece of country, turned by a (degrees, the bearing of its far side); u runs along the front from left to right, v from the far side to the near one"""
    def __init__(s,d): s.__dict__.update(d); s.k=math.cos(math.radians(s.lat)); s.X0,s.Y0=mx(s.lon),my(s.lat); a=math.radians(s.a); s.f=np.array([math.sin(a),math.cos(a)]); s.r=np.array([math.cos(a),-math.sin(a)])
    def uv(s,lon,lat):
        lon,lat=np.asarray(lon,float),np.asarray(lat,float); E=(lon*math.pi/180*R-s.X0)*s.k; N=(np.log(np.tan((90+lat)*math.pi/360))*R-s.Y0)*s.k
        return (E*s.r[0]+N*s.r[1])/s.W+.5,.5-(E*s.f[0]+N*s.f[1])/(s.W/2)
    def merc(s,u,v): x=(u-.5)*s.W; y=(.5-v)*s.W/2; return s.X0+(x*s.r[0]+y*s.f[0])/s.k,s.Y0+(x*s.r[1]+y*s.f[1])/s.k
    def box(s,pad=0.02):
        P=[s.merc(u,v) for u in(-pad,1+pad) for v in(-pad,1+pad)]; return min(p[0] for p in P),min(p[1] for p in P),max(p[0] for p in P),max(p[1] for p in P)
    def ll(s,X,Y): return X/R*180/math.pi,math.atan(math.sinh(Y/R))*180/math.pi
