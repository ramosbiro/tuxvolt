// What lies on the ground under the machine. Each one is a few lines that say how bright a place of the picture is:
// `p` is the place (0 is under the middle of the machine, about 1 where it ends), `t` the time; vec2(which heat, how much light) comes back.
export const TOOLS = `
float hash(vec2 p){p=fract(p*vec2(234.34,435.345));p+=dot(p,p+34.23);return fract(p.x*p.y);}
vec2 hash2(vec2 p){float n=hash(p);return vec2(n,hash(p+n+3.1));}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}
float bump(float u,float c,float w){u=(u-c)/w;return exp(-u*u);}
float ecg(float u){return .10*bump(u,.22,.035)-.07*bump(u,.355,.012)+.50*bump(u,.40,.014)-.16*bump(u,.445,.014)+.13*bump(u,.64,.05);}
float line(float d,float w){return smoothstep(w+uPixel,w-uPixel,abs(d));}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,c=b-a;return length(q-c*clamp(dot(q,c)/dot(c,c),0.,1.));}
`;
export const KINDS = {
  circuit: `vec2 g=p*13.,c=floor(g),f=fract(g)-.5;float n=hash(c),d;vec2 a=abs(f);
    if(n<.30){d=min(seg(f,vec2(-.5,0),vec2(0,.5)),seg(f,vec2(.5,0),vec2(0,-.5)));}
    else if(n<.60){d=min(seg(f,vec2(.5,0),vec2(0,.5)),seg(f,vec2(-.5,0),vec2(0,-.5)));}
    else if(n<.82){d=min(a.x,a.y);}
    else{d=min(abs(length(f)-.2),max(min(a.x,a.y),.2-length(f)));if(n>.94)d=min(d,length(f)-.08);}
    float run=pow(.5+.5*sin(dot(c,vec2(.55,.31))+hash(floor(c/3.))*6.3-t*1.4),14.);float l=line(d,.035);
    return vec2(.35+run*.5,l*(.10+run*.75)+exp(-abs(d)*16.)*run*.16);`,
  network: `vec2 g=p*5.,c=floor(g),f=fract(g);float s=0.,k=0.;vec2 mid=vec2(0);
    for(int i=0;i<9;i++){vec2 o=vec2(float(i%3)-1.,float(i/3)-1.),h=hash2(c+o);vec2 q=o+.5+.38*sin(h*6.28+t*(.25+h*.35));if(i==4)mid=q;}
    for(int i=0;i<9;i++){vec2 o=vec2(float(i%3)-1.,float(i/3)-1.),h=hash2(c+o);vec2 q=o+.5+.38*sin(h*6.28+t*(.25+h*.35));float d=length(f-q);s+=.0035/(d*d+.0012)*(.5+.5*sin(t+h.x*20.));k+=line(seg(f,mid,q),.008)*smoothstep(1.5,.5,length(mid-q));}
    return vec2(.45+min(s,1.)*.3,k*.24+min(s,1.6)*.45);`,
  hexagons: `vec2 g=p*7.,r=vec2(1.,1.732),h=r*.5,a=mod(g,r)-h,b=mod(g-h,r)-h,q=dot(a,a)<dot(b,b)?a:b,c=g-q;q=abs(q);float e=.5-max(dot(q,normalize(r)),q.x),n=hash(floor(c*4.+.5));
    float on=pow(.5+.5*sin(t*(.5+n*.7)+n*40.),10.);return vec2(.28+on*.5,smoothstep(.05+uPixel*7.,.02,e)*(.14+on*.4)+on*.13*smoothstep(0.,.5,e)+on*.07);`,
  lightning: `float s=0.;for(int i=0;i<5;i++){float n=float(i),k=t*.42+n*.23,id=floor(k),at=fract(k),a0=hash(vec2(id,n))*6.2832;vec2 q=mat2(cos(a0),-sin(a0),sin(a0),cos(a0))*p;if(q.x<.02)continue;
    float y=q.x*7.,open=smoothstep(0.,.3,q.x),w=(fbm(vec2(y+id*7.,n*9.+floor(at*7.)*.13))-.47)*.42*open,fl=max(exp(-at*4.)*(.65+.35*sin(at*70.)),.2),d=abs(q.y-w);s+=.0064/(d+.0016)*fl;
    float x1=.22+hash(vec2(id,n+5.))*.2;if(q.x>x1){float side=hash(vec2(n,id))>.5?1.:-1.,b=w+side*(q.x-x1)*.6;s+=.0024/(abs(q.y-b)+.0014)*fl;}}
    return vec2(.4+min(s,1.)*.4,min(s,1.5)*.75);`,
  tornado: `float r=length(p)+.001,a=atan(p.y,p.x),l=log(r);vec2 d=p/r;float w=a+l*2.6+t*1.1;float n=fbm(vec2(cos(w),sin(w))*1.6+vec2(l*2.4-t*.3,0.));
    float arms=pow(.5+.5*sin(a*3.+l*10.+t*2.4+n*4.5),3.),thin=pow(.5+.5*sin(a*7.+l*21.+t*3.6+n*7.),7.);float s=(arms*.75+thin*.5)*(.25+n);return vec2(.30+arms*n*.75,s*.85);`,
  grid: `vec2 g=p*11.,w=fwidth(g)*.9+.012,f=abs(fract(g-.5)-.5);float l=max(smoothstep(w.x*1.6,0.,f.x),smoothstep(w.y*1.6,0.,f.y)),glow=exp(-min(f.x,f.y)*11.);vec2 c=floor(g);float box=max(abs(c.x+.5),abs(c.y+.5)),run=pow(.5+.5*sin(box*1.1-t*1.6),8.),n=hash(c),on=pow(.5+.5*sin(t*(.5+n)+n*40.),24.);
    return vec2(.36+run*.42+on*.2,l*(.24+run*.6)+glow*run*.13+on*.22);`,
  rain: `float r=length(p)+.001,a=atan(p.y,p.x)/6.2832+.5,m=84.;vec2 g=vec2(a*m,r*30.),c=floor(g),f=fract(g);float n=hash(vec2(c.x,7.)),at=fract(n*9.+t*(.10+n*.18)-c.y/26./(.7+n)),tr=pow(1.-at,0.)*pow(at,5.);vec2 b=floor(f*vec2(4.,6.));float bit=step(.48,hash(b+c*7.+floor(t*(1.+3.*hash(c)))*.37))*step(b.x,2.5)*step(b.y,4.5);
    return vec2(.35+tr*.5,bit*(tr*.95+.035)*step(.18,n));`,
  stars: `float s=0.;for(int i=0;i<5;i++){float n=float(i),z=fract(n/5.+t*.045);vec2 q=p*mix(16.,1.2,z)+n*17.3,c=floor(q),f=fract(q)-.5,h=(hash2(c+n)-.5)*.7;float d=length(f-h);vec2 dir=normalize(p+1e-4);float along=dot(f-h,dir),side=length(f-h-dir*along);float st=.0009/(side*side*3.+along*along*.35+.0007);s+=min(st,1.4)*step(.55,hash(c+n*3.))*smoothstep(0.,.35,z)*smoothstep(1.,.85,z);}
    return vec2(.62,s*.62+fbm(p*2.2+t*.01)*.045);`,
  tunnel: `float r=length(p)+.001,a=atan(p.y,p.x)/6.2832;vec2 g=vec2(a*30.+log(r)*1.6,log(r)*5.-t*.7),c=floor(g),f=abs(fract(g)-.5);vec2 w=vec2(30./6.2832/r,5./r)*uPixel*1.3+.02;float l=max(smoothstep(.5-w.x,.5,f.x),smoothstep(.5-w.y,.5,f.y)),n=hash(vec2(mod(c.x,30.),c.y)),on=step(.84,n)*(.5+.5*sin(t*2.+n*50.));return vec2(.34+on*.42,l*.34+on*.26);`,
  aurora: `float r=length(p)+.001,s=0.,h=0.;vec2 q=p/r;for(int i=0;i<3;i++){float n=float(i),y=.24+n*.09+(fbm(q*1.3+vec2(n*5.,t*.10+n))-.5)*.42,d=r-y;float ray=.4+.9*noise(q*11.+vec2(n*30.+t*.3,t*.2));float v=(d>0.?exp(-d*5.5):exp(d*42.))*ray;s+=v*.15;h+=v*d;}return vec2(.42+clamp(h*3.,0.,.42),s);`,
  nebula: `float r=length(p)+.001,z=1.1-r*.9+t*.03;p=mat2(cos(z),-sin(z),sin(z),cos(z))*p*1.25;vec2 q=vec2(fbm(p*2.+t*.03),fbm(p*2.+vec2(5.2,1.3)-t*.025)),k=vec2(fbm(p*2.+3.*q+vec2(1.7,9.2)+t*.04),fbm(p*2.+3.*q+vec2(8.3,2.8)));float f=fbm(p*2.+3.4*k);return vec2(.12+f*.75,pow(f,3.)*1.15+pow(max(k.x*q.y*2.-.35,0.),2.)*.45);`,
  waves: `float r=length(p)+.001,s=0.;vec2 q=p/r;for(int i=0;i<9;i++){float n=float(i),y=.17+n*.072+(fbm(q*2.6+vec2(n*.45,t*.35-n*.3))-.47)*.17;float d=r-y;s+=line(d,.0014)*.6+exp(-abs(d)*120.)*.13;}return vec2(.68-r*.5,s*.85);`,
  radar: `float r=length(p),a=atan(p.y,p.x),k=fract((a+t*.55)/6.2832),s=0.;s+=line(fract(r*9.)/9.-.0555,.0012)*.42+(line(p.x,.0010)+line(p.y,.0010))*.22;float tick=step(.84,fract(a*57.2958/5.))*step(.90,fract(r*9.));s+=tick*.2;float sweep=pow(k,7.);s+=sweep*.34;
    for(int i=0;i<7;i++){float n=float(i),b=n*.9+hash(vec2(n,1.)),e=.36+.3*hash(vec2(n,3.));vec2 q=vec2(cos(b),sin(b))*e;float g=fract((atan(q.y,q.x)+t*.55)/6.2832);s+=.0009/(dot(p-q,p-q)+.0006)*pow(g,3.)*.75;}return vec2(.38+sweep*.35,s);`,
  bars: `float r=length(p)+.001,a=atan(p.y,p.x)/6.2832+.5,m=80.,x=a*m,c=floor(x),f=fract(x),b=.27,y=r-b;vec2 q=vec2(cos((c+.5)/m*6.2832),sin((c+.5)/m*6.2832));float v=.03+.42*pow(noise(q*4.+vec2(t*.9,0.)),1.5)*(.5+.6*noise(q*17.+vec2(0.,t*2.3)));float slot=step(.18,f)*step(f,.82)*step(0.,y),on=step(y,v)*step(.25,fract(y*46.)),top=exp(-abs(y-v-.016)*230.);return vec2(.30+y*1.5,slot*(on*(.30+y*1.1)+top*.55)+line(y+.012,.0015)*.5);`,
  dna: `float r=length(p)+.001,a=atan(p.y,p.x),s=0.;for(int j=0;j<2;j++){float m=float(j),b=.34+m*.20,w=.055,k=8.+m*4.,o=a*k+t*(m<.5?.7:-.6),y=r-b,y1=sin(o)*w,c=cos(o);float g=abs(c)*w*k/r,e=1./sqrt(1.+g*g);s+=line((y-y1)*e,.004+.0018*c)*(.5+.3*c)+line((y+y1)*e,.004-.0018*c)*(.5-.3*c)+(exp(-abs(y-y1)*e*70.)+exp(-abs(y+y1)*e*70.))*.10;
    float z=k*7.,x=a*z/6.2832,x0=(floor(x)+.5)*6.2832/z,h=abs(sin(x0*k+t*(m<.5?.7:-.6))*w),d=(a-x0)*r;s+=line(d,.0016)*step(abs(y),h)*.34;s+=(smoothstep(.0085,.006,length(vec2(d,y-h)))+smoothstep(.0085,.006,length(vec2(d,y+h))))*.4;}return vec2(.42+s*.3,s*.85);`,
  fiber: `float r=length(p)+.001,s=0.;for(int i=0;i<2;i++){float m=30.+float(i)*17.,a=(atan(p.y,p.x)+(float(i)*2.-1.)*r*.9)/6.2832+.5,x=a*m,c=floor(x),h=hash(vec2(c,float(i)+2.)),d=abs(fract(x)-.25-h*.5)/m*6.2832*r,k=fract(-r*1.1+t*(.14+h*.26)+h*7.);k=1.-k;s+=exp(-d*380.)*.13+exp(-d*260.)*pow(1.-k,10.)*1.0+exp(-d*55.)*pow(1.-k,14.)*.16;}return vec2(.42+min(s,1.)*.35,s*.95);`,
  reactor: `float r=length(p)+.001,a=atan(p.y,p.x)/6.2832,s=0.,h=0.;for(int i=0;i<7;i++){float n=float(i),e=hash(vec2(n,3.)),R=.21+n*.062,k=a+t*(mod(n,2.)<.5?1.:-1.)*(.02+.035*e),seg1=2.+floor(e*5.),on=step(.25+.35*hash(vec2(n,8.)),fract(k*seg1)),wd=.0016+.0075*step(.55,hash(vec2(n,4.)));float v=on*(line(r-R,wd)*.5+exp(-abs(r-R)*80.)*.10)+line(r-R-.030,.0065)*step(.72,fract(k*96.))*.22;s+=v;h+=v*e;}
    float beat=exp(-fract(t*.45)*3.)*exp(-abs(r-.19)*26.);return vec2(.34+min(h,1.)*.6+beat*.2,s+beat*.3);`,
  pulse: `float r=length(p),s=0.,w=0.;for(int i=0;i<4;i++){float k=fract(t*.14+float(i)*.25),d=r-.12-k*.75,f=(1.-k)*smoothstep(0.,.1,k);w+=(d<0.?exp(d*13.):exp(-d*70.))*f;s+=exp(-abs(d)*190.)*f*.7;}vec2 g=p*30.;float o=length(fract(g)-.5),n=hash(floor(g));s+=smoothstep(.17,.07,o)*(w*.8*(.4+n*.6)+.05);return vec2(.30+w*.35,s+w*.07);`,
  orbits: `float s=0.,h=0.;for(int i=0;i<6;i++){float n=float(i),z=n*.5236+t*.025,c=cos(z),k=sin(z);vec2 q=mat2(c,-k,k,c)*p,ab=vec2(.56,.25),u=q/ab;float e=length(u)+1e-4,d=e*(e-1.)/(length(u/ab)+1e-4);s+=line(d,.0011)*.36+exp(-abs(d)*110.)*.07;for(int j=0;j<2;j++){float w=t*(.45+n*.07)+n*2.1+float(j)*3.1416;vec2 b=q-ab*vec2(cos(w),sin(w));float v=.00016/(dot(b,b)+.00012);s+=v*.75;h+=v;}}return vec2(.36+min(h,1.)*.4,min(s,1.6));`,
  galaxy: `float r=length(p)+.001,a=atan(p.y,p.x),l=log(r),z=t*.05;float w=a*2.-l*4.6-t*.22;vec2 q=mat2(cos(z),-sin(z),sin(z),cos(z))*p;float n=fbm(q*7.),arm=pow(.5+.5*cos(w+n*1.8),3.)*exp(-r*1.5),s=arm*(.15+n*n*1.7);
    for(int i=0;i<2;i++){float m=float(i);vec2 g=q*(34.+m*31.)+m*9.,c=floor(g);float e=hash(c+m*5.);if(e>.72){vec2 o=fract(g)-.5-(hash2(c)-.5)*.6;s+=.006/(dot(o,o)+.006)*(.12+arm*1.4)*(.6+.4*sin(t*2.+e*90.))*smoothstep(.5,.2,length(o));}}return vec2(.24+arm*.55+exp(-r*7.)*.3,s+exp(-r*10.)*.35);`,
  fire: `float r=length(p)+.001,y=(r-.17)/.40;vec2 q=p/r;float n=fbm(q*2.7+vec2(q.y*r,-q.x*r)*3.+vec2(0.,r*4.-t*1.1)),m=noise(q*9.+vec2(t*.7,r*9.-t*2.4));float v=clamp((n*1.6+m*.34-.52-y*.85)*1.6,0.,1.)*smoothstep(-.35,.05,y);return vec2(.14+v*.66,pow(v,1.6)*.40);`,
  crystals: `vec2 g=p*6.5,c=floor(g),f=fract(g);float a=9.,b=9.;vec2 id=c;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y),q=o+.5+.40*sin(t*.35+6.2832*hash2(c+o))-f;float d=dot(q,q);if(d<a){b=a;a=d;id=c+o;}else b=min(b,d);}a=sqrt(a);b=sqrt(b);float n=hash(id),on=pow(.5+.5*sin(t*(.4+n*.6)+n*50.),8.),e=b-a;return vec2(.28+on*.45+n*.12,smoothstep(.045,.0,e)*.42+exp(-e*9.)*.14+on*.20*(1.-a)+n*.03);`,
  triangles: `vec2 g=p*8.;vec3 k=vec3(g.y,.866*g.x+.5*g.y,.866*g.x-.5*g.y),f=abs(fract(k-.5)-.5),c=floor(k);float d=min(f.x,min(f.y,f.z))/8.,n=hash(vec2(c.x+c.y*7.,c.z*3.+c.x)),r=length(p),on=pow(.5+.5*sin(t*.8-r*9.+n*3.),6.)*step(.35,n);return vec2(.30+on*.5*n+.1*n,line(d,.0010)*(.26+on*.4)+on*.24*n+exp(-d*90.)*.07);`,
  gears: `float s=0.,h=0.;for(int i=0;i<7;i++){float n=float(i),R=i==0?.33:.11,b=n*1.0472,m=i==0?36.:12.;vec2 q=i==0?p:p-vec2(cos(b),sin(b))*.452;float r=length(q);if(r>R+.05)continue;float a=atan(q.y,q.x),z=i==0?m*(a-t*.05):m*(a+t*.15)+3.1416,e=r-R-.011*clamp(cos(z)*2.6,-1.,1.);s+=line(e,.0016)*.62+exp(-abs(e)*110.)*.12+line(r-R*.84,.0010)*.3;
    if(i==0)s+=line(r-.235,.0012)*.3+smoothstep(.0055,.004,abs(r-.256))*step(.6,fract((a-t*.05)*36./6.2832))*.2;else{s+=line(r-.028,.0014)*.5;float u=abs(fract((a+t*.15)*6./6.2832)-.5)*r;s+=smoothstep(.004,.002,u)*step(.028,r)*step(r,.092)*.28;h+=.25;}}return vec2(.38+h,s);`,
  heartbeat: `float r=length(p)+.001,a=atan(p.y,p.x)/6.2832+.5,s=0.,x=a*8.+.4,y=r-.33,v=ecg(fract(x))*.24,g=(ecg(fract(x+.004))*.24-v)/(.004*.7854*r),d=(y-v)/sqrt(1.+g*g);float k=pow(fract(a-t*.16),4.);s=line(d,.0022)*(.34+k*.9)+exp(-abs(d)*90.)*(.05+k*.30);float o=fract(t*.64);s+=exp(-abs(r-.33-o*.35)*60.)*(1.-o)*.12;return vec2(.36+k*.45,s);`,
  particles: `float s=0.,h=0.;for(int i=0;i<4;i++){float m=float(i),z=5.+m*4.5;vec2 g=p*z+vec2(sin(t*.11+m*2.),-t*.16-m*3.)+m*17.,c=floor(g);vec2 e=hash2(c+m*3.),o=fract(g)-.5-(e-.5)*.55+.10*vec2(sin(t*.7+e.x*30.),cos(t*.6+e.y*30.));float d=length(o),w=.05+.09*e.x,on=step(.38,e.y)*(.45+.55*sin(t*(.5+e.x)+e.y*40.));float v=(smoothstep(w,w*.55,d)*.40+exp(-d*13.)*smoothstep(.5,.2,d)*.45)*max(on,0.)*(1.-m*.12);s+=v;h+=v*e.x;}return vec2(.34+min(h,1.)*.7,s);`,
};
export const BACKDROPS = ['contours', ...Object.keys(KINDS), 'none'];
/** `paint` is the palette of the scene; with a color of its own, the picture goes from its shadow to its light. */
export const TINT = `uniform vec4 uTint; vec3 tone(float h){vec3 own=uTint.rgb*(.25+h*1.25)+vec3(.5)*pow(max(h-.35,0.),2.);return mix(paint(h),own,uTint.a);}`;
/** It comes out from under the machine and is gone before the edge of the window. */
const FLAT = ['circuit', 'network', 'hexagons', 'grid', 'crystals', 'triangles', 'particles'];  // a floor of tiles: it lies as it is, the others bend around the machine
export const source = (kind, paint) => `${paint}${TINT} uniform float uTime,uIn,uLight,uReveal,uPulse; uniform vec2 uUnder,uShape; varying vec2 vAt; float uPixel=.002; ${TOOLS}
  vec2 look(vec2 p,float t){${KINDS[kind]}}
  void main(){vec2 at=vAt-uUnder,p=vec2(at.x,-at.y)/5.,p0=p,m=p/uShape;float r=length(vAt),round1=length(m)+1e-5;vec2 b=pow(abs(m)+1e-5,vec2(3.));float mold=pow(b.x+b.y,1./3.);m*=mold/round1;
    ${FLAT.includes(kind) ? '' : 'p=m;'}uPixel=clamp(length(fwidth(p))*.6,.0004,.02);vec2 v=look(p,uTime+37.);
    float fade=pow(smoothstep(.60,.23,mold),1.2)*pow(smoothstep(.60,.30,abs(p0.x)),1.3)*smoothstep(-1.,3.,uReveal*2.-r*.5),wave=exp(-pow((r-uPulse)*2.4,2.))*smoothstep(7.,.5,uPulse);
    gl_FragColor=vec4(tone(v.x)*max(v.y,0.)*(1.45+wave*2.)*fade*uLight*uIn,1.);}`;
