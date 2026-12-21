// What is behind the machine. Each one is a few lines that say how bright a place of the picture is:
// `p` is the place (the height of the window is 1, the middle is 0), `t` the time; vec2(which heat, how much light) comes back.
const TOOLS = `
float hash(vec2 p){p=fract(p*vec2(234.34,435.345));p+=dot(p,p+34.23);return fract(p.x*p.y);}
vec2 hash2(vec2 p){float n=hash(p);return vec2(n,hash(p+n+3.1));}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}
float line(float d,float w){return smoothstep(w+uPixel,w-uPixel,abs(d));}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,c=b-a;return length(q-c*clamp(dot(q,c)/dot(c,c),0.,1.));}
`;
const KINDS = {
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
  lightning: `float s=0.;for(int i=0;i<3;i++){float n=float(i),k=t*.42+n*.37,id=floor(k),at=fract(k),x0=(hash(vec2(id,n))-.5)*1.7;float y=p.y*3.;
    float x=x0+(fbm(vec2(y+id*7.,n*9.+floor(at*7.)*.13))-.47)*.75*(.6-p.y);float d=abs(p.x-x),fl=max(exp(-at*4.)*(.65+.35*sin(at*70.)),.13);s+=.0062/(d+.0016)*fl;
    float y1=(hash(vec2(id,n+5.))-.3)*.5;if(p.y<y1){float side=hash(vec2(n,id))>.5?1.:-1.;float b=x+side*(y1-p.y)*.55+(fbm(vec2(y*2.+id,n))-.47)*.3*(y1-p.y);s+=.0030/(abs(p.x-b)+.0014)*fl;}
    s+=fl*.05*smoothstep(-.1,.6,p.y)*fbm(p*3.+n+t*.05);}return vec2(.4+min(s,1.)*.4,min(s,1.5)*.75);`,
  tornado: `float y=p.y+.5,sway=sin(y*4.-t*.7)*.07*(1.2-y)+sin(t*.21)*.12,w=.045+.46*pow(clamp(y,0.,1.),1.6),u=(p.x-sway)/w;float s=0.;
    if(abs(u)<1.){float a=asin(u),v=y/(w+.15);float n=fbm(vec2(a*1.3-t*1.5,v*3.)),b=fbm(vec2(-a*1.3-t*1.5+3.,v*3.));float r1=pow(.5+.5*sin(a*2.+v*19.-t*2.6+n*5.),5.),r2=pow(.5+.5*sin(-a*2.+v*19.-t*2.6+b*5.),5.);s=(r1*1.15+r2*.4)*(.3+n)+pow(abs(u),6.)*.3+.05;s*=smoothstep(1.,.93,abs(u));}
    float dust=fbm(vec2(p.x*5.-t*.9,p.y*9.))*exp(-abs(p.y+.47)*11.)*exp(-abs(p.x-sway)*2.2);return vec2(.34+s*.4,s*.62+dust*.7);`,
  grid: `float z=.02,s=0.,h=.42;if(p.y<z){float q=.32/(z-p.y+.012);vec2 g=vec2(p.x*q*3.4,q*3.+t*.55);vec2 w=fwidth(g)*.8+.012,f=abs(fract(g-.5)-.5);float l=max(smoothstep(w.x*1.6,0.,f.x),smoothstep(w.y*1.6,0.,f.y));s=l*.46*exp(-q*.10)*smoothstep(0.,.05,z-p.y);}
    else{vec2 c=p-vec2(0.,.2);float d=length(c),cut=step(.35,fract((c.y+.2)*15.))+step(.03,c.y);s=smoothstep(.235,.23,d)*min(cut,1.)*(.32+c.y*.5);h=.6+c.y;s+=exp(-max(d-.23,0.)*9.)*.10;}s+=exp(-abs(p.y-z)*70.)*.4;return vec2(h,s);`,
  rain: `vec2 g=p*vec2(46.,26.),c=floor(g),f=fract(g);float n=hash(vec2(c.x,7.)),at=fract(n*9.+t*(.08+n*.16)+c.y/26./(.7+n)),tr=pow(at,5.)*1.;vec2 b=floor(f*vec2(4.,6.));float bit=step(.48,hash(b+c*7.+floor(t*(1.+3.*hash(c)))*.37))*step(b.x,2.5)*step(b.y,4.5);
    return vec2(.35+tr*.5,bit*(tr*.75+.02)*step(.25,n));`,
  stars: `float s=0.;for(int i=0;i<5;i++){float n=float(i),z=fract(n/5.+t*.045);vec2 q=p*mix(16.,1.2,z)+n*17.3,c=floor(q),f=fract(q)-.5,h=(hash2(c+n)-.5)*.7;float d=length(f-h);vec2 dir=normalize(p+1e-4);float along=dot(f-h,dir),side=length(f-h-dir*along);float st=.0009/(side*side*3.+along*along*.35+.0007);s+=min(st,1.4)*step(.55,hash(c+n*3.))*smoothstep(0.,.35,z)*smoothstep(1.,.85,z);}
    return vec2(.62,s*.62+fbm(p*2.2+t*.01)*.045);`,
  tunnel: `float r=length(p)+.001,a=atan(p.y,p.x)/6.2832,z=.35/r;vec2 g=vec2(a*24.+sin(z*.5+t*.2)*.8,z*4.+t*.8),c=floor(g),f=abs(fract(g)-.5);vec2 w=vec2(24./6.2832/r,1.4/(r*r))*uPixel*1.3+.02;float l=max(smoothstep(.5-w.x,.5,f.x),smoothstep(.5-w.y,.5,f.y)),n=hash(vec2(mod(c.x,24.),c.y)),on=step(.86,n)*(.5+.5*sin(t*2.+n*50.));
    return vec2(.3+on*.4+r*.15,(l*.24+on*.22)*smoothstep(.06,.55,r));`,
  aurora: `float s=0.,h=0.;for(int i=0;i<3;i++){float n=float(i),y=-.12+n*.13+(fbm(vec2(p.x*1.3+n*5.,t*.07+n))-.5)*.55,d=p.y-y;float ray=.45+.75*noise(vec2(p.x*22.+n*30.+sin(t*.2+n),t*.35));float v=(d>0.?exp(-d*4.2):exp(d*38.))*ray*(.5+.5*fbm(vec2(p.x*2.-t*.06,n)));s+=v*.24;h+=v*d;}return vec2(.42+clamp(h,0.,.4),s);`,
  nebula: `vec2 q=vec2(fbm(p*2.+t*.03),fbm(p*2.+vec2(5.2,1.3)-t*.025)),r=vec2(fbm(p*2.+3.*q+vec2(1.7,9.2)+t*.04),fbm(p*2.+3.*q+vec2(8.3,2.8)));float f=fbm(p*2.+3.4*r);return vec2(.12+f*.75,pow(f,3.)*.62+pow(max(r.x*q.y*2.-.35,0.),2.)*.3);`,
  waves: `float s=0.;for(int i=0;i<11;i++){float n=float(i),y=-.42+n*.082;float amp=.02+.10*exp(-p.x*p.x*2.2);float v=y+amp*(fbm(vec2(p.x*5.+n*3.1,t*.35+n*.4))*2.-.8);float d=p.y-v;s=max(s*(d<0.?smoothstep(-.002,-.03,d)*.9+.1:1.),line(d,.0012)*.7+exp(-abs(d)*150.)*.12);}return vec2(.5+p.y*.4,s*.75);`,
  radar: `float r=length(p),a=atan(p.y,p.x),k=fract((a+t*.55)/6.2832),s=0.;s+=line(fract(r*8.)/8.-.0625,.0010)*.30+(line(p.x,.0008)+line(p.y,.0008))*.18;float tick=step(.84,fract(a*57.2958/5.))*step(.90,fract(r*8.));s+=tick*.15;float sweep=pow(k,7.);s+=sweep*.30;
    for(int i=0;i<7;i++){float n=float(i);vec2 q=(hash2(vec2(n,3.))-.5)*vec2(1.5,.86);float g=fract((atan(q.y,q.x)+t*.55)/6.2832);s+=.0007/(dot(p-q,p-q)+.0006)*pow(g,3.)*.75;}return vec2(.38+sweep*.35,s*smoothstep(1.05,.75,r));`,
  bars: `float n=44.,x=p.x*n*.62,c=floor(x),f=fract(x),y=p.y+.5;float v=.10+.55*pow(noise(vec2(c*.33,t*.9)),1.6)*(.55+.45*noise(vec2(c*2.1,t*2.3)));float seg1=step(.16,f)*step(f,.84)*step(.22,fract(y*46.));float on=step(y,v),top=exp(-abs(y-v-.022)*170.)*step(.16,f)*step(f,.84);return vec2(.25+y*.9,seg1*(on*(.18+y*.5)+.012)+top*.5);`,
  dna: `float s=0.,h=.4;for(int j=0;j<2;j++){float m=float(j)*2.-1.;vec2 q=p-vec2(0.,m*.27);float a=q.x*6.5+t*.6*m+m,y1=sin(a)*.13,y2=-y1,c=cos(a);s+=line(q.y-y1,.004+.002*c)*(.45+.3*c)+line(q.y-y2,.004-.002*c)*(.45-.3*c);s+=(exp(-abs(q.y-y1)*70.)+exp(-abs(q.y-y2)*70.))*.10;float k=q.x*24.,x0=(floor(k)+.5)/24.,b=sin(x0*6.5+t*.6*m+m)*.13;s+=line(q.x-x0,.0016)*step(abs(q.y),abs(b))*.32;for(int e=0;e<2;e++){float yy=e==0?b:-b;s+=smoothstep(.0085,.006,length(q-vec2(x0,yy)))*.45;}}return vec2(h+s*.3,s*.8);`,
  fiber: `float s=0.;for(int i=0;i<18;i++){float n=float(i),h=hash(vec2(n,2.)),y=(h-.5)*1.1;float v=y*(.35+.65*smoothstep(-.9,.9,p.x*(h>.5?1.:-1.)))+sin(p.x*(1.5+h*2.)+n)*.06;float d=abs(p.y-v),k=fract(p.x*.45-t*(.10+h*.22)+h*7.);s+=exp(-d*420.)*.10+exp(-d*300.)*pow(k,12.)*.95+exp(-d*60.)*pow(k,16.)*.16;}return vec2(.42+min(s,1.)*.35,s*.85);`,
};
export const BACKDROPS = ['contours', ...Object.keys(KINDS), 'none'];
/** `paint` is the palette of the scene; with a color of its own, the picture goes from its shadow to its light. */
export const TINT = `uniform vec4 uTint; vec3 tone(float h){vec3 own=uTint.rgb*(.25+h*1.25)+vec3(.5)*pow(max(h-.35,0.),2.);return mix(paint(h),own,uTint.a);}`;
export const source = (kind, paint) => `${paint}${TINT} uniform float uTime,uIn,uPixel,uLight; uniform vec2 uWide; varying vec2 vAt; ${TOOLS}
  vec2 look(vec2 p,float t){${KINDS[kind]}}
  void main(){vec2 p=vAt*uWide;vec2 v=look(p,uTime+37.);float soft=mix(.62,1.,smoothstep(.05,.75,length(p*vec2(.8,1.))));gl_FragColor=vec4(tone(v.x)*max(v.y,0.)*soft*uLight*uIn,1.);}`;
export const OVER = 'varying vec2 vAt; void main(){vAt=position.xy*.5;gl_Position=vec4(position.xy,.99999,1.);}';
