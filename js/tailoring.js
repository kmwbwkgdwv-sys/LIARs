// Curved trim, sculpted hair and fitted suit panels. Dimensions are in metres.
import * as THREE from 'three';
import {facePoint} from './face.js';

const brass = new THREE.MeshStandardMaterial({color:0xe0aa53,metalness:.62,roughness:.28,emissive:0x301706});
const jewel = new THREE.MeshStandardMaterial({color:0xa41626,metalness:.22,roughness:.18});
const silk = color=>new THREE.MeshStandardMaterial({color,roughness:.54,side:THREE.DoubleSide});
const V = a=>new THREE.Vector3(...a);
function add(parent,geometry,material,position=[0,0,0]){
  const m=new THREE.Mesh(geometry,material);
  m.position.set(...position); parent.add(m);return m;
}
function oval(parent,mat,position,scale){
  const m=add(parent,new THREE.SphereGeometry(1,16,12),mat,position);
  m.scale.set(...scale); return m;
}
// A tapered sweep along a centreline. Each ring gets its own radius.
function strand(parent,mat,coords,radii,depth=1){
  const curve=new THREE.CatmullRomCurve3(coords.map(V));
  const n=(coords.length-1)*4, sides=8;
  const path=curve.getPoints(n),frames=curve.computeFrenetFrames(n,false);
  const vertices=[],uv=[],tri=[];
  for(let i=0;i<=n;i++){
    const a=Math.min(Math.floor(i/4),radii.length-2),k=i/4-a;
    const radius=radii[a]*(1-k)+radii[a+1]*k;
    for(let j=0;j<=sides;j++){
      const theta=2*Math.PI*j/sides;
      const v=frames.normals[i].clone().multiplyScalar(Math.cos(theta)*radius)
        .addScaledVector(frames.binormals[i],Math.sin(theta)*radius);
      v.z*=depth;
      vertices.push(...v.add(path[i]).toArray());uv.push(j/sides,i/n);
      if(i && j){
        const d=i*(sides+1)+j, b=d-1,c=d-sides-1,a=c-1;
        tri.push(a,c,b,b,c,d);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(tri);geo.computeVertexNormals();
  return add(parent,geo,mat);
}
export function tailor(av,profile){
  const torso=av.torso, id=av.ci, M=av.M;
  const lapel=silk([0x181e25,0x5f0917,0x392718,0x24182f][id]);
  const trim=silk([0x4d5862,0xbd3645,0x7c5b39,0x745077][id]);
  const accent=silk([0x771023,0xb91f3e,0x7a2314,0x5d0c21][id]);
  function surface(x,y,d=.007){
    let n=1;
    while(profile[n][1]<y && n<profile.length-1)n++;
    const [r0,y0]=profile[n-1],[r1,y1]=profile[n],r=r0+(r1-r0)*(y-y0)/(y1-y0);
    return [x,y,.66*Math.sqrt(Math.max(.0001,r*r-x*x))+d];
  }
  // Each row defines the two edges of a lapel at a given height.
  function panel(rows,s,mat,lift){
    const pos=[],idx=[];
    rows.forEach(([y,l,r],n)=>{
      for(let j=0;j<6;j++){
        pos.push(...surface(s*(l+(r-l)*j/5),y,lift+Math.sin(Math.PI*j/5)*.003));
        let v=6*n+j;
        if(j && n)idx.push(v-7,v-1,v,v-7,v,v-6);
      }
    });
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals();
    add(torso,geo,mat);
  }
  for(const s of [-1,1]){
    const rows=[[.626,.047,.071],[.608,.06,.102],[.577,.068,.134],[.556,.071,.109],[.546,.068,.142],[.514,.062,.13],[.46,.047,.105],[.392,.024,.063],[.327,.007,.026],[.294,.001,.003]];
    panel(rows,s,lapel,.008);
    strand(torso,trim,rows.map(([y,l])=>surface(s*l,y,.009)),rows.map(()=>.0018));
    if(id!==1)panel([[.628,.015,.055],[.615,.007,.059],[.588,.017,.053],[.558,.036,.039]],s,silk(id===2?0x692517:0xded3bc),.013);
    if(id===3)panel([[.605,.045,.05],[.594,.02,.05],[.58,.003,.048],[.565,.022,.047],[.554,.045,.046]],s,accent,.024);
  }
  if(id===3)oval(torso,accent,surface(0,.581,.025),[.013,.012,.009]);
  if(id===0)panel([[.607,-.016,.016],[.578,-.008,.008],[.5,-.014,.014],[.41,-.019,.019],[.373,0,.001]],1,accent,.015);
  if(id===1){
    strand(torso,brass,[[-.048,.632,.039],[-.042,.588,.111],[0,.533,.143],[.042,.588,.111],[.048,.632,.039]],[.0016,.0016,.0016,.0016,.0016]);
    oval(torso,brass,[0,.526,.144],[.012,.017,.004]); oval(torso,jewel,[0,.526,.147],[.009,.013,.004]);
  }
  if(id===0 || id===3){
    panel([[.501,.124,.126],[.493,.101,.144],[.484,.106,.151],[.478,.103,.15]],1,silk(0xe0c39c),.018);
    panel([[.482,.099,.158],[.469,.101,.156]],1,lapel,.021);
  }
  for(const y of [.26,.315,.37]) oval(torso,brass,surface(0,y,.01),[.007,.007,.004]);
  const pin=surface(-.101,.531,.019);
  oval(torso,brass,pin,[.009,.009,.004]);
  if(id===2){
    for(const s of [-1,1])for(const y of [.39,.434,.478])
      oval(torso,brass,surface(s*.078,y,.018),[.006,.006,.004]);
  }
}
export function groom(av){
  const {ci:id,headC:head,C,P,M}=av;
  const hair=silk(C.hair), brow=silk(C.brow);
  av.browMeshes=[];
  function face(x,y,z){return facePoint(P,x,y,z)}
  for(const s of [-1,1]){
    const lift = id===1 && s===1 ? .042 : 0;
    const pts=[[.115,.242],[.265,.272+lift],[.46,.319+lift],[.58,.307+lift],[.707,.238+lift]];
    const width=(C.browThick||1);
    const arch=strand(head,brow,pts.map(([x,y])=>face(x*s,y,.0026)),[.002,.0058,.005,.0036,.0004].map(v=>v*width),.72);
    av.browMeshes.push(arch);
    // Sideburns and hair volume under the brim
    if(id!==1){
      const lock=oval(head,hair,[s*P.w*.905,.031,.018],[.011,.042,.029]);lock.rotation.x=-.24;
    }
    if(C.mustache){
      const old=id===3;
      const line=[face(s*.012,-.417,.004),face(s*.14,-.432,.005),face(s*.28,-.46,.006),face(s*.39,-.50,.008),face(s*.5,old?-.39:-.55,.015)];
      if(old)line.push(face(s*.54,-.325,.019));
      strand(head,hair,line,old?[.003,.009,.01,.008,.004,.0004]:[.003,.007,.008,.005,.0004]);
    }
    if(C.longHair){
      for(let i=0;i<3;i++){
        const x=.069+.01*i, z=.044-.034*i;
        const pts=[[s*.046,.073,z],[s*x,.026,z+.011],[s*(x+.009),-.018,z],[s*x,-.062,z+.015],[s*(x+.019),-.113,z+.028],[s*(x+.008),-.151,z+.058],[s*(x+.029),-.191,z+.058]];
        strand(head,M.longHair,pts,[.013,.017,.014,.018,.016,.009,.0005],1.25);
      }
      oval(head,brass,[s*.081,-.026,.032],[.006,.007,.006]);
      oval(head,brass,[s*.081,-.05,.036],[.008,.015,.007]);
      oval(head,jewel,[s*.081,-.05,.04],[.006,.011,.006]);
    }
  }
  if(id===1){
    strand(head,hair,[[-.076,-.045,.046],[-.071,.018,.057],[-.041,.046,.076],[.014,.061,.077],[.046,.075,.054]],[.001,.016,.013,.011,.006]);
    const origin=av.hat;
    strand(origin,silk(0x951327),[[.092,.017,.065],[.133,.069,.056],[.14,.127,.035],[.12,.176,.005],[.087,.204,-.025]],[.003,.022,.027,.016,.0001],.4);
    oval(origin,brass,[.097,.021,.069],[.014,.014,.013]);
  }
  if(id===3){
    strand(head,brass,[[-.049,.008,.094],[-.064,-.038,.083],[-.079,-.068,.039],[-.082,-.02,.006]],[.001,.001,.001,.001]);
  }
  if(id===2){
    for(let i=-4;i<=4;i++){
      const x=i*.14;
      strand(head,hair,[face(x,-.46,.002),face(x,-.66,.007),face(x*.86,-.79,.012),[x*.052,-.124+x*x*.065,.039]],[.003,.013,.014,.001]);
    }
  }
  // Follow the lip contour. The lower lip moves with the expression.
  const lip=silk(id===1?0x861128:0x6a332a);
  const lipPoints=[-.32,-.175,-.078,0,.078,.175,.32];
  const curve=lipPoints.map(x=>face(x,-.54+.32*x*x+(id===1?.044*x:0),.005));
  strand(head,lip,curve,[.0003,.0027,.003,.0025,.003,.0027,.0003]);
  av.lowerLip=strand(head,lip,lipPoints.map(x=>face(x,-.59+.71*x*x,.004)),[.0001,.002,.0028,.003,.0028,.002,.0001]);
}

