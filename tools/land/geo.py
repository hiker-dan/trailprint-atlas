"""geo.py — what rock lies under the trail: its kind, name and age, from what Macrostrat answered. A rock with no age may only borrow one from an entry with the same name."""
import re
RULES=[('loose',r'alluvi|surficial|glacial|eolian|wash dep|landslide|terrace|residuum|unconsolid|colluv|fan dep|beach|artificial|^sand|dune|till|moraine|talus|saprolite|water|ice'),('granite',r'granit|granodior|monzo|tonalit|dior|pluton|intrusive|anorthos|syenit|gabbro|batholith'),('volcanic',r'volcan|basalt|andesit|tuff|rhyolit|pyroclast|dacit|lava|pendant'),('meta',r'gneiss|schist|slate|phyllit|meta|pelit|marble|hazens'),('layered',r'sandstone|shale|formation|limestone|conglom|siltstone|mudstone|group|dolomit|member|clastic')]
KIND={'loose':'Loose ground','granite':'Granite and its cousins','volcanic':'Old lava','meta':'Rock changed by heat and weight','layered':'Layered rock'}
def cls(d):
    n=(d['name'] or '').lower(); t=(n+' '+(d.get('lith') or '')+' '+(d.get('descrip') or '')[:120]).lower()
    for s in (n,t):
        for k,r in RULES:
            if re.search(r,s): return k
    return 'layered'
SC={'large':0,'medium':1,'small':2,'tiny':3}
def rock(g):
    """what lies under the trail: [class, name, youngest age, oldest age (millions of years), name of the loose cover or '']"""
    T,A=[],[]
    for w,d in g['map']:
        if not d: continue
        d=sorted(d,key=lambda q:SC.get(q['scale'],4)); L=[(cls(q),q) for q in d]; (T if w=='t' else A).append(L)
    if not T and not A: return None
    from collections import Counter
    c=Counter(L[0][0] for L in T) ; cover=''; loose=T and c.most_common(1)[0][0]=='loose'
    if loose: cover=next(L[0][1]['name'] for L in T if L[0][0]=='loose')
    P=[q for L in T for q in L if q[0]!='loose'] if not loose else []
    if not P: P=[L[0] for L in T+A if L[0][0]!='loose'] or [q for L in T+A for q in L if q[0]!='loose']
    if not P: q=T[0][0]; return [q[0],tidy(q[1]['name']),q[1]['t_age'],q[1]['b_age'],'']
    n=Counter(q[1]['name'] for q in P).most_common(1)[0][0]; k,q=next(q for q in P if q[1]['name']==n); a,b=q.get('t_age'),q.get('b_age')
    if a is None or b is None:
        z=[r for L in T+A for r in L if r[1]['name']==n and r[1].get('b_age') is not None]; a,b=(z[0][1]['t_age'],z[0][1]['b_age']) if z else (None,None)
    return [k,tidy(q['name']),a,b,tidy(cover)]
def tidy(s): s=re.sub(r'\s*\(.*?\)','',s or ''); s=re.sub(r',? (undivided|informal member.*|undifferentiated|unit \d+).*$','',s); s=s.split(';')[0].split(': ')[0].split(' - ')[0]; return s.strip()[:60]
