/**
 * THE FILM'S PAINT — the programs that run on the graphics card, and nothing
 * else. One sheet of paper, and ink that wets it. scripts/film.js lays the
 * points; this decides what the brush leaves behind. The numbers were approved by
 * eye (Danny, December 2026): they are drawn, not derived.
 */
const FilmPaint = (() => {
    'use strict';

    /* ---- what every program knows: the paper, and how far the wet paint has run ---- */
    const PAPER = `
uniform vec2 R;                 // the window, in points
uniform float T;                // seconds, for clouds, rain and swaying
uniform float front, camx;      // how far across the paint has run; where the walk has got to
uniform float night, ovv, hz;   // dark; how much of the whole line is in view; the height of the trail
uniform float pm, pf;           // a photograph: how far it has come in, how far it has fallen away
uniform vec2 lead;              // where the walkers are
uniform vec4 capR; uniform float capA;      // the words: their place, and how much paper to keep for them
float sq(float x){return x*x;}
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.5+vn(p*2.03+7.)*.27+vn(p*4.1+3.)*.15+vn(p*8.3+1.)*.08;}
const vec3 PAPER=vec3(.965,.932,.855);
float grain(vec2 q){return vn(q*.55)*.5+vn(q*1.7)*.32+vn(q*vec2(.09,2.2))*.18;}
/* how far the wet paint has run near this point; it is tied to the ground, so it blooms as you pass */
float wetv(vec2 q,float ax){float n=fbm(vec2((q.x+ax)*.0052,q.y*.0062));return (front-q.x)/R.x+(n-.5)*.42;}
/* bare paper is kept for the words */
float capm(vec2 q){if(capA<=0.)return 0.;
 vec2 d=abs(q-capR.xy)-capR.zw;return capA*(1.-smoothstep(-6.,46.,max(d.x,d.y)+(fbm(q*.011)-.5)*70.));}
/* the torn edge of the painting, softer along the foot */
float margin(vec2 q){float n=fbm(q*.012)*26.+vn(q*.07)*7.;
 float d=min(min(q.x,R.x-q.x)+4.,q.y-46.),b=hz+R.y*.135-q.y+(n-16.)*1.5+(fbm(q*vec2(.005,.011)+5.)-.5)*R.y*.10;
 return smoothstep(6.,10.,d-n+6.)*smoothstep(0.,R.y*.05,b)*(1.-capm(q));}
/* a photograph spreads through the paper from where the walkers are, and leaves as grains, from the top down */
float spread(vec2 q){vec2 d=(q-lead)/R.y;float n=fbm(q*.0046+3.)*.62+vn(q*.021)*.2;return pm*2.35-length(d*vec2(.70,.95))-n*.62+.02;}
float bloom(vec2 q){if(pm<=0.)return 0.;
 float k=smoothstep(0.,.13,spread(q));
 if(pf>0.){float g=h21(floor(q/2.2)+3.1),n=fbm(q*.006+9.);
  k*=step(pf*1.75,(1.-q.y/(hz*1.3))*-.55+.62+n*.45+g*.34);k*=1.-smoothstep(.86,1.,pf);}
 return k;}
float bloomEdge(vec2 q){return exp(-sq((spread(q)-.02)/.03))*step(.001,pm)*(1.-pf);}
`;

    const FULL_V = 'layout(location=0) in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

    /* =========================================================================
       THE SKY, and whatever photograph is up: one sheet the size of the window
       ========================================================================= */
    const SKY_F = PAPER + `
uniform vec3 top,low;uniform vec4 sun;uniform float stars,cov,warm,mx,D;
uniform sampler2D ph,ph2;uniform vec4 phR,phR2;out vec4 o;
void main(){
 vec2 q=vec2(gl_FragCoord.x,R.y*D-gl_FragCoord.y)/D;
 float g=grain(q);vec3 p=PAPER*(.955+.075*g);
 float m=margin(q),v=wetv(q,camx*.05),wet=smoothstep(-.03,.05,v)*m,y=clamp(q.y/hz,0.,1.3);
 vec3 c=mix(top,low,smoothstep(0.,1.,pow(min(y,1.),1.2)));
 float bl=fbm(vec2(q.x+camx*.05,q.y*1.5)*.0042);
 c=mix(c,mix(c,vec3(1.,.985,.95),.5),smoothstep(.42,.75,bl)*.45*(1.-night*.8));
 /* clouds are where the brush did not go */
 vec2 cq=vec2((q.x+camx*.08+T*5.)*.0034,q.y*.0105);
 float cl=fbm(cq+vec2(0.,fbm(cq*1.7)*.5)),ct=1.02-cov*.62,ca=smoothstep(ct-.13,ct,cl+.16)*smoothstep(1.05,.55,y);
 vec3 cc=mix(PAPER,mix(top,low,.6)*.92,.10+.5*cov+.35*night);
 float under=smoothstep(ct+.02,ct+.2,cl+.16);
 c=mix(c,mix(cc,cc*vec3(.86,.88,.92),under*.6),ca*(.55+.4*cov));
 /* the sun, where that day's sun stood */
 float r=length(q-sun.xy)+(vn(q*.09)-.5)*2.4;vec3 sc=mix(vec3(.98,.80,.42),vec3(.90,.32,.17),warm);
 c=mix(c,mix(sc,vec3(1.,.95,.8),.35),clamp(.55*exp(-r/(sun.z*2.2))+.25*exp(-r/(sun.z*6.)),0.,.8)*sun.w*(1.-ca*.7));
 c=mix(c,sc*(.95+.1*g),smoothstep(sun.z+1.2,sun.z-1.2,r)*sun.w*(1.-ca*.8));
 /* a moon, and stars */
 float mr=length(q-vec2(R.x*.71,hz*.34))+(vn(q*.12)-.5)*1.6,ms=R.y*.036;
 c=mix(c,PAPER*(.93+.07*vn(q*.13)),stars*(1.-ca*.7)*max(smoothstep(ms+1.,ms-1.,mr),.30*exp(-max(mr-ms,0.)/(ms*1.5))));
 vec2 sg=q/31.,si=floor(sg);float sh=h21(si+3.7);
 vec2 so=(vec2(h21(si+1.3),h21(si+9.1))*.7+.15-fract(sg))*31.;
 c+=vec3(1.,.95,.82)*step(.62,sh)*smoothstep(.5+1.3*fract(sh*7.),.0,length(so)-.4)*stars*(1.-smoothstep(.6,1.,y))*(1.-ca);
 c*=.95+.09*g;c*=1.-.10*exp(-sq((v-.03)/.022))*m;
 c=mix(p,c,wet*(.94+.06*g)*(1.-ovv));
 float k=bloom(q)*m;
 if(k>0.){
  vec3 f=texture(ph,(q-phR.xy)/phR.zw).rgb;
  /* the next day arrives from the side being walked toward, grain by grain */
  if(mx>0.){vec3 f2=texture(ph2,(q-phR2.xy)/phR2.zw).rgb;float s=h21(floor(q/1.6)+7.3);
   f=mix(f,f2,smoothstep(.0,.50,mx*1.42-(1.-q.x/R.x)*.50-fbm(q*.0042+vec2(4.,1.))*.34-s*.05));}
  c=mix(c,mix(f,f*f*(3.-2.*f),.12)*(.955+.075*g),k);}
 c=mix(c,c*.72,bloomEdge(q)*.30*m);
 o=vec4(c,1.);}`;

    /* =========================================================================
       THE INK: everything laid in ribbons, one after another. KIND says which.
       ========================================================================= */
    const KIND = { RANGE: 0, GROUND: 1, RIDGE: 2, PLANT: 3, GLOW: 4 };
    const INK_V = `layout(location=0) in vec4 a;   /* x, y, how far along, how far down */
layout(location=1) in vec4 c;                   /* its ink */
layout(location=2) in vec4 k;                   /* kind, which edge, a width, where it is seated */
uniform vec2 R;out vec4 A,C,K;out vec2 P;
void main(){A=a;C=c;K=k;P=a.xy;gl_Position=vec4(a.x/R.x*2.-1.,1.-a.y/R.y*2.,0.,1.);}`;
    const INK_F = PAPER + `
in vec4 A,C,K;in vec2 P;uniform sampler2D plants;uniform vec3 mist;out vec4 o;
void main(){
 vec2 q=P;float g=grain(q),kind=K.x,a=0.;vec3 c=C.rgb;
 if(kind<.5){            /* a far range: dense at the crest, dissolving into its own mist */
  float d=A.w+(vn(vec2(A.z*.05,q.y*.05))-.5)*3.,e=smoothstep(-.9,.9,d);
  float n=fbm(vec2(A.z*.012+d*.010,d*.022+A.z*.004)),n2=fbm(vec2(A.z*.034-d*.03,d*.05));
  float dens=(exp(-max(d,0.)/K.z)*.80+.20)*(.66+.62*n);
  dens+=.20*smoothstep(.55,.75,n2)*exp(-d/(K.z*1.3))+.22*exp(-sq((d-2.)/2.2));
  c=mix(mist,c,clamp(dens*C.a,0.,1.))*(.95+.09*g);
  float v=wetv(q,K.w),w=smoothstep(-.05,.03,v)*margin(q);
  c=mix(c,c*.86,exp(-sq((v-.01)/.018))*.7);
  /* ahead of the paint there is only a pencil line */
  float pen=exp(-sq(d-.6)/.9)*.42*margin(q);a=e*w;
  float al=max(a,pen*(1.-w));
  c=mix(vec3(.42,.38,.30),c,a/max(al,1e-3));a=al*(1.-bloom(q))*(1.-ovv);}
 else if(kind<1.5){      /* the ground: ink pooled under the line, running down into bare paper */
  float d=A.w,n=fbm(vec2(A.z*.010,d*.016+A.z*.002)),n2=vn(vec2(A.z*.05,d*.03));
  float w=smoothstep(-.04,.04,wetv(q,K.w)+.03);
  a=(exp(-d/K.z)*.62+.26*exp(-d/(K.z*2.6)))*(.60+.75*n)*C.a*smoothstep(1.,.30,K.y)*w;
  c=mix(c,c*.72,n2*.35);a=clamp(a*(.90+.2*g),0.,.97)*(1.-capm(q));}
 else if(kind<2.5){      /* pressed ink: the line itself, and the older ridges under it */
  float pr=.80+.28*vn(vec2(A.z*.02,3.))-.16*vn(vec2(A.z*.11,q.y*.1)),dry=vn(q*.42)*.6+vn(q*1.2)*.4;
  a=clamp(pr-smoothstep(.62,.95,dry)*.40*K.z,0.,1.)*C.a;
  a*=smoothstep(0.,.9,min(K.y,1.-K.y)*A.w)*(1.-K.w*capm(q));c*=.94+.12*g;}
 else if(kind<3.5){      /* a plant, cut from the sheet */
  float t=texture(plants,A.zw).a,w=smoothstep(-.03,.03,wetv(q,K.w)+.02);
  a=t*C.a*w*(1.-bloom(q))*(1.-capm(q));c*=.90+.18*vn(q*.12);
  c=mix(c,c*1.25+.03,smoothstep(.3,1.,K.y)*.35);}
 else{                   /* the light the line gives off: the same line as on the standing land */
  float v=K.y*2.-1.;a=exp(-v*v*4.4)*(1.-smoothstep(.70,1.,abs(v)))*C.a;}
 o=vec4(c*a,a);}`;

    /* =========================================================================
       THE PRINT, wound up. The same ink pressed on the same paper, with what the
       finished trailprint has: paper between the strands of a trail walked again,
       a hike's two ends rounded, and one pore a mile. All three close up as a
       ridge is laid out flat (`laid`), where it is a climb and not a ridge.
       ========================================================================= */
    const PRINT_V = `layout(location=0) in vec4 a;   /* x, y, how far across the ridge, how thick it is */
layout(location=1) in vec4 b;                   /* its ink, and how far it is laid out flat */
layout(location=2) in vec4 c;                   /* how far along, how long it is, its strands, how far along for the grain */
layout(location=3) in vec3 d;                   /* half the width of each opening between strands */
uniform vec2 R;out vec4 A,B,C;out vec3 H;out vec2 P;
void main(){A=a;B=b;C=c;H=d;P=a.xy;gl_Position=vec4(a.x/R.x*2.-1.,1.-a.y/R.y*2.,0.,1.);}`;
    const PRINT_F = PAPER + `
in vec4 A,B,C;in vec3 H;in vec2 P;uniform float mile,unit;out vec4 o;
void main(){
 vec2 q=P;float y=A.z,tt=A.w,laid=B.w,u=C.x,L=C.y,v=floor(C.z+.5),wound=1.-laid;
 float pr=.80+.28*vn(vec2(C.w*.02,3.))-.16*vn(vec2(C.w*.11,q.y*.1)),dry=vn(q*.42)*.6+vn(q*1.2)*.4;
 float a=clamp(pr-smoothstep(.62,.95,dry)*.40*mix(1.,.55,laid),0.,1.)*smoothstep(0.,.9,min(y,tt-y));
 float hole=0.;
 for(int k=0;k<3;k++){float n=float(k+1);if(n>=v)break;
  float hw=H[k];hole=max(hole,(1.-smoothstep(hw-.5,hw+.5,abs(y-tt*n/v)))*smoothstep(0.,.5,hw));}
 a*=1.-hole;
 float mi=u/mile,md=abs(fract(mi+.5)-.5)*mile,one=tt/v;
 if(mi>.5&&mi<L/mile-.12)a*=mix(1.,smoothstep(.10*unit-.5,.16*unit+.5,length(vec2(md,y-(tt-one*.38)))),wound);
 float rr=min(tt*.5,.8*unit),en=(rr-min(u,L-u))/max(rr,.01);
 if(en>0.){float d=length(vec2(en,abs(y/tt-.5)*2.)),da=1./max(tt,1.)+.02;a*=mix(1.-smoothstep(1.-da,1.+da,d),1.,laid);}
 o=vec4(B.rgb*(.94+.12*grain(q))*a,a);}`;

    /* =========================================================================
       THE SAND: the last photograph of a year comes down as grains, and they pile
       up into the number of the next. Without a photograph they rise out of the
       ground, in the year's own ink. Later the wind takes them.
       ========================================================================= */
    const SAND_V = `layout(location=0) in vec4 a;    /* where it lay in the photograph, and two chances of its own */
layout(location=1) in vec2 b;                    /* where it comes to rest in the number */
uniform vec2 R;uniform vec4 phR,box;             /* the photograph's place, and the number's: its middle and its size */
uniform float come,away,T,dot,fell,hz,lit;       /* gathering, 0 to 1; blowing away, 0 to 1; whether it fell from a photograph; how dark it is */
uniform vec3 ink;uniform sampler2D ph;out vec4 C;
void main(){
 float r=a.z,s=a.w;vec2 uv=a.xy,A=vec2(uv.x*R.x,mix(46.,hz,uv.y));
 vec3 col=texture(ph,(A-phR.xy)/phR.zw).rgb;
 if(fell<.5){A=vec2(uv.x*R.x,hz+6.+20.*r);col=ink;}
 vec2 B=box.xy+(b-.5)*box.zw+(vec2(r,s)-.5)*2.2;
 /* the foot of the picture goes first */
 float late=.18-.18*uv.y+.30*r+.12*uv.x,q=clamp(come*1.62-late,0.,1.),e=q*q*q*(q*(q*6.-15.)+10.),f=sin(3.14159*e);
 vec2 m=mix(A,B,e)+f*vec2(70.*sin(uv.y*9.+s*5.+T*.6)+46.*(s-.5),(fell>.5?120.:-40.)*(.35+r)*(1.-e)+34.*sin(uv.x*12.+r*6.));
 /* the wind takes the far side of the number first */
 float o=clamp(away*1.7-(1.-b.x)*.45-r*.25,0.,1.),o2=o*o;
 m+=o2*vec2(-R.x*(.16+.30*s),-R.y*(.05+.22*r)+40.*sin(T*1.3+r*20.))+o*(1.-o)*vec2(0.,50.*sin(r*30.+b.x*8.));
 vec3 gold=mix(mix(ink,vec3(1.,.93,.74),.62),vec3(1.,.96,.84),step(.80,s)*.8);float twinkle=.86+.14*sin(T*2.4+r*60.);
 C=vec4(mix(col,mix(ink*1.05,gold,lit)*twinkle,smoothstep(.35,1.,e)),smoothstep(0.,.05,come+(fell<.5?0.:.05))*(1.-o2)*(fell>.5?1.:smoothstep(.0,.2,q)));
 gl_Position=vec4(m.x/R.x*2.-1.,1.-m.y/R.y*2.,0.,1.);gl_PointSize=dot*mix(2.6,2.15+.7*s,e)*(1.+.5*o);}`;
    const SAND_F = `in vec4 C;out vec4 o;void main(){vec2 d=gl_PointCoord-.5;if(d.x*d.x+d.y*d.y>.26)discard;o=vec4(C.rgb*C.a,C.a);}`;

    /* =========================================================================
       THE WEATHER in front of it all: fog, rain, snow
       ========================================================================= */
    const WEATHER_F = PAPER + `
uniform float rain,snow,fog,D;uniform vec3 mist;out vec4 o;
void main(){
 vec2 q=vec2(gl_FragCoord.x,R.y*D-gl_FragCoord.y)/D;float a=0.;vec3 c=vec3(1.);
 float m=margin(q)*(1.-bloom(q)*.8)*smoothstep(-.02,.06,wetv(q,camx*.05));
 if(fog>.01){float f=fbm(vec2((q.x+camx*.4+T*9.)*.0022,q.y*.006))*smoothstep(hz*1.12,hz*.45,q.y)*smoothstep(0.,hz*.45,q.y);
  a=clamp(f*1.7*fog,0.,.86);c=mix(mist,PAPER,.45);}
 if(rain>.01){vec2 p=q+vec2(q.y*.16,0.);
  for(int i=0;i<3;i++){float s=float(i),w=mix(15.,34.,s*.5),L=mix(150.,320.,s*.5),x0=(p.x+camx*(.2+.35*s))/w,id=floor(x0);
   float y=q.y/L-T*(2.1+s*1.1)+h21(vec2(id,s))*9.,cell=h21(vec2(id,floor(y))),x=abs(fract(x0)-.2-.6*h21(vec2(id,floor(y)+4.)));
   float l=smoothstep(.055,.0,x)*smoothstep(0.,.35,fract(y))*smoothstep(1.,.75,fract(y))*step(cell,.20+.55*rain);
   a=max(a,l*(.40+.20*s)*min(1.,rain*2.4));}
  c=mix(c,vec3(.93,.96,1.),.7);}
 if(snow>.01)for(int i=0;i<3;i++){float s=float(i),z=mix(38.,86.,s*.5);
  vec2 p=(q+vec2(camx*(.2+.3*s)+sin(T*.7+q.y*.01+s)*16.,-T*(34.+34.*s)))/z,id=floor(p);
  float h=h21(id+s*7.);vec2 f=fract(p)-.5-.32*(vec2(h21(id+1.),h21(id+2.))*2.-1.);
  a=max(a,smoothstep(.07,.03,length(f))*step(h,.5*snow+.1)*.95);}
 a*=m*smoothstep(hz*1.30,hz*1.05,q.y);o=vec4(c*a,a);}`;

    return { KIND, sky: [FULL_V, SKY_F], ink: [INK_V, INK_F], print: [PRINT_V, PRINT_F], sand: [SAND_V, SAND_F], weather: [FULL_V, WEATHER_F] };
})();
