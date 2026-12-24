// Spruce silhouettes for the instanced forest. Orthographic splats from
// a branching 3-D crown, with a Z buffer for overlapping snow pillows.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <random>
#include <cstdio>
#include <vector>
using namespace std;
constexpr int W=1024,H=2048;
const double pi=acos(-1.);
struct V{
 double x,y,z;
 V operator+(V b)const{return {x+b.x,y+b.y,z+b.z};}
 V operator-(V b)const{return {x-b.x,y-b.y,z-b.z};}
 V operator*(double k)const{return {x*k,y*k,z*k};}
};
struct Pixel{unsigned char r,g,b,a;};
Pixel pix[H*W];float depth[H*W];
mt19937 gen(18241);
double r(){return gen()/(double)gen.max();}
double rn(){return r()*2-1;}
double sat(double x){return clamp(x,0.,1.);}
const V snow{213,224,237},blue{63,77,94},fir{27,45,45},pine{18,24,28};
void dot(V p,double w,double h,double dz,V color,int type=0){
 double x=W*.5+p.x*H,y=(1-p.y*.977)*H;w=max(.72,w*H);h=max(.72,h*H);
 int ya=max(0,int(y-h)),yb=min(H-1,int(y+h));
 for(int i=ya;i<=yb;i++){
  const double dy=(y-i)/h;
  if(abs(dy)>=1)continue;
  const double rx=sqrt(1-dy*dy)*w;
  for(int j=max(0,int(x-rx));j<=min(W-1,int(x+rx));j++){
   const double dx=(j-x)/w,d=sqrt(max(0.,1-dx*dx-dy*dy)),z=p.z+d*dz;
   const int k=i*W+j;if(z<depth[k])continue;
   depth[k]=z;
   double g=type==2?.92+.148*dy+.051*d-.036*dx+.055*rn():.91+.10*dy+.19*rn();
   if(color.x>color.y&&type==0){
    // Rough bark furrows, a cool edge and an uneven lit side.
    double ridge=sin(j*1.34+sin(i*.077)+.7*cos(.013*i+j));
    g*=.81+.37*d-.22*dx+.14*ridge+.064*sin(2.7*j+i*.015);
   }
   V c=color*g;
   pix[k]={uint8_t(clamp(c.x,0.,255.)),uint8_t(clamp(c.y,0.,255.)),uint8_t(clamp(c.z,0.,255.)),255};
  }
 }
}
const V up{0,1,0};
void stick(V a,V b,double wa,double wb,V c){
 V d=b-a;const int n=max(2,int(H*1.38*sqrt(d.x*d.x+d.y*d.y)));
 for(int i=0;i<=n;i++){
  double t=double(i)/n,w=wa+(wb-wa)*t;
  dot(a+d*t,w,w,w,c);
 }
}
void crown(int variety){
 fill(depth,depth+W*H,-9999.f);fill(pix,pix+W*H,Pixel{});
 // Open, wind-pruned trees alternate with older, snow-loaded crowns.
 const double snowLoad[]={.78,.29,.49,.93,.53,.89,.24,.68};
 const double width[]={.193,.167,.18,.154,.172,.199,.159,.176};
 const double start[]={.125,.213,.192,.122,.29,.181,.26,.118};
 const double shape[]={.66,.59,.81,.78,.62,.85,.68,.79};
 const double drop[]={.62,.31,.57,.82,.38,.44,.32,.52};
 const double form=shape[variety],loadFactor=snowLoad[variety];
 V lean{rn()*.032,0,rn()*.025};
 auto trunk=[&](double t){return V{0,t,0}+lean*(t*t);};
 stick(trunk(0),trunk(.5),.0096,.0058,{74,58,51});
 stick(trunk(.5),trunk(.994),.0058,.0009,{49,40,41});
 for(int i=0;i<65;i++){
  double t=.02+r()*.87;
  stick(trunk(t),trunk(t-.02-r()*.035)+V{rn()*.024,0,rn()*.022},.002,.0006,{44,38,45});
 }
 for(double h=start[variety];h<.988;h+=.016+r()*.026){
  const double f=sat((.995-h)/(1-start[variety]));
  const double len=width[variety]*pow(f,form)*(.66+.33*r());
  const int n=3+int(f*4+r()*4);
  const double phi=6.28*r(),bend=r()*.32;
  for(int i=0;i<n;i++){
   double a=phi+(i+rn()*.36)*2*pi/n;
   V u{cos(a),0,sin(a)},v{-sin(a),0,cos(a)};
   if(r()<.055)continue;
   double l=len*(.59+r()*.55),sag=(.03+drop[variety]*f+rn()*.32)*l;
   double lift=(.05+.135*r())*l+.0042;
   double level=h+rn()*.013;
   double twist=rn()*.15;
   double load=loadFactor*(.72+r()*.61);
   auto branch=[&](double t){
    return trunk(level+rn()*.0014)+u*(l*t)+v*(l*t*twist+l*bend*sin(pi*t)*.21)
      +up*(-sag*t*(1.36-.44*t)+lift*pow(t,4));
   };
   V old=branch(0);
   for(int j=1;j<=10;j++){
    V b=branch(.1*j);stick(old,b,.0022,.0016,pine);old=b;
   }
   int twigs=int(l*195)+9;
   for(int j=0;j<twigs;j++){
    const double t=(j+r())/twigs;
    V orig=branch(t);double side=j%2?1:-1;
    double size=(.31*pow(1-t,.65)+.068)*l*(.52+.72*r())+.003;
    V end=orig+(v*side+u*(.45+r()*.77)+up*(-.29-r()*.93+.28*rn()))*size;
    double curl=rn()*.23*size;
    double ice=r()<load?(.5+.57*r())*load:0.;
    double localLight=sat(.23+orig.z*1.34+.4*h+.39*t-.53*orig.x+.09*rn());
    stick(orig,end,.0016,.0006,fir);
    V g=(fir*(.73+.56*localLight)+blue*.09)*(.84+r()*.39);
    double amount=sat(.54+localLight*.44+r()*.135);
    for(int k=0;k<11;k++){
     double d=k*.095;
     V loc=orig+(end-orig)*d+up*(.002*sin(pi*d)+curl*d*d);
     const double thickness=(.00149+.0028*f)*(1-.61*d);
     V leaf=loc+(V{rn(),rn()*.86-.76,rn()})*thickness;
     dot(leaf,thickness,thickness*1.13,thickness,g);
     // Comb-like sprays hang below the main bough. Keep the outer
     // needles thin, and let a few of them carry isolated snow tufts.
     if(k%2==1){
      V spray=leaf+(v*side*(.31+.97*r())+u*(r()-.24)-up*(1.14+2.8*r()))*thickness;
      stick(leaf,spray,.00095,.00031,g);
      for(int j=0;j<5;j++){
       V root=leaf+(spray-leaf)*(.19*j);
       V tip=root+V{rn(),rn()-.41,rn()}*thickness;
       stick(root,tip,.00049,.00011,g*(.81+r()*.51));
      }
      if(ice>.49&&r()<.28)dot(spray,.0012,.0019,.0011,snow*amount,2);
     }
     for(int q=0;q<5;q++){
      V tip=leaf+V{rn()*1.05,-1.34+rn(),rn()*.81}*thickness;
      stick(leaf,tip,.0009,.00027,g*(.82+r()*.42));
     }
     if(ice>.073&&d<.97&&r()<.84+ice*.15){
      double r1=thickness*(1.02+r()*.76)*(.46+ice*.7);
      V pos=loc+up*(thickness*(.35+ice*.95)+.00092*rn())+v*(thickness*.48*rn());
      V c=snow*amount+V{10,5,4}*sat(-orig.x*4);
      dot(pos,r1*1.22,r1*(.54+r()*.43),r1*.98,c,2);
      if(r()<.43)dot(pos+v*(side*r1*1.14),r1*.92,r1*.44,r1*.86,c*.81,2);
     }
    }
   }
  }
 }
 // A handful of flakes stick to the thin terminal leader.
 for(int i=0;i<24;i++){
  double t=.951+.043*r();V p=trunk(t);
  V end=p+V{rn()*.014,-.014*r(),rn()*.012};
  stick(p,end,.0016,.0008,fir);
  dot(end,.002,.002,.002,snow*.7,2);
 }
 // Estimate occlusion from nearby branches above and to the side.
 // Sample the 3-D crown before reducing it to a flat, filtered texture.
 for(int i=0;i<H;i++)for(int j=0;j<W;j++){
  int k=i*W+j;
  if(!pix[k].a)continue;
  double occlusion=0.;
  for(int radius:{6,17,38,79})for(int sign:{-1,0,1}){
   int x=j+radius*sign,y=i-radius;
   if(x<0||x>=W||y<0)continue;
   occlusion+=sat(.34+(depth[y*W+x]-depth[k])*H/(radius*1.3));
  }
  double shade=1.-.028*occlusion;
  pix[k].r*=shade*shade;
  pix[k].g*=shade*(.5+.5*shade);
  pix[k].b*=shade;
 }
 fwrite(pix,sizeof(Pixel),W*H,stdout);
}
// A single spray seen from above. The two sides of the spray are folded
// down over the spine by the near-tree mesh in the game. Fir twigs remain
// visible below the snow, particularly on the windward varieties.
void spray(int variety){
 fill(depth,depth+W*H,-9999.f);fill(pix,pix+W*H,Pixel{});
 const double load=(variety<4?.015:.39)+.089*(variety%4);
 const double curve=.014*rn(),phase=r()*pi;
 auto stem=[&](double t){
  return V{curve*sin(4.6*t)+.005*sin(13*t+phase),.015+t*.899,.001};
 };
 for(int i=0;i<36;i++){
  double t=i/36.;
  stick(stem(t),stem((i+1)/36.),.017-.014*t,.0164-.014*t,{78,56,43});
 }
 for(int j=0;j<47;j++){
  const double f=(j+r())/47.,side=j%2?1:-1;
  double l=(.013+.168*pow(1.-f,.51))*(.57+.52*r());
  V a=stem(f),b=a+V{side*l,l*(.46+r()*.52)+.017,-r()*.041};
  double frost=load*(.65+.59*r());
  stick(a,b,.005,.0016,pine);
  for(int k=0;k<19;k++){
   const double t=(k+r())/19.;
   V base=a+(b-a)*t+V{side*.009*sin(7.*t),0,.01*sin(4*t)};
   V tip=base+V{side*(rn()*.032+.009),.014+.041*r(),.034*r()}*(1.1-.44*t);
   if(abs(tip.x)>.221)tip.x=.221*side;
   double thick=.009-.005*t;
   V leaf=(fir*.85+blue*.17)*(.67+.56*r()+.32*f);
   stick(base,tip,thick,.0017,leaf);
   for(int m=0;m<22;m++){
    V begin=base+(tip-base)*r();
    V end=begin+V{rn()*.012,.019*r()-.004,rn()*.008};
    stick(begin,end,.0011,.00037,leaf*(.68+.49*r()));
   }
   if(r()<frost){
    double q=.0045+thick*(.55+frost)*(.48+r());
    V centre=base+(tip-base)*(.06+.56*r())+V{0,0,.036};
    V coat=snow*(.61+.15*f+.18*t+.12*r());
    dot(centre,q*.95,q*1.51,q,coat,2);
    for(int m=0;m<4;m++){
     V clump=centre+V{rn(),rn()*1.37,.16}*q;
     dot(clump,q*.57,q*.63,q*.7,coat*(.78+.26*r()),2);
    }
   }
  }
 }
 fwrite(pix,sizeof(Pixel),W*H,stdout);
}
int main(){
 for(int k=0;k<8;k++)crown(k);
 for(int k=0;k<8;k++)spray(k);
}
