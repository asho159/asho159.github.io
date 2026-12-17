import * as T from './three.module.js';
import { addCockpitHardware, addRearHardware } from './car-details.js';
import { WHEELBASE } from './vehicle.js';
import { addCowl } from './cowl.js';

export function buildCar(textures) {
  const car = new T.Group();
  car.name = 'GCS-30';
  const parts = {};
  function group(name, parent = car) {
    const g = new T.Group();
    g.name = name;
    parent.add(g);
    return g;
  }
  function part(name) {
    return parts[name] = group(name);
  }
  const body = part('body'), wheels = part('wheels'), frame = part('frame'), cockpit = part('cockpit'), powertrain = part('powertrain');
  const suspension=part('Suspension');
  const rollHoop=part('RollHoop');
  const seat=part('SeatAndHarness');
  const enclosures=part('ElectronicsEnclosure');
  const material = (color, metalness = 0, roughness = .5) => new T.MeshStandardMaterial({color, metalness, roughness});
  const red = material(0xac0b26,.3,.27);
  const black = material(0x272a2e,.36,.36), silver = material(0xbec3c4,.6,.31), alloy = material(0x90999d,.5,.42);
  const rubber = material(0x202123,.035,.8), matte = material(0x171a1d,.12,.7);
  const orange = material(0xff750c,.1,.4), gold = material(0xbb9859,.45,.35);
  const loader = new T.TextureLoader();
  function imageMaterial(file) {
    const type=file.endsWith('.png')?'image/png':'image/jpeg';
    const url=URL.createObjectURL(new Blob([textures[file]],{type}));
    const release=()=>URL.revokeObjectURL(url);
    const tex=loader.load(url,release,undefined,release);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy=4;
    const m = material(0xffffff,.14,.46);
    m.map=tex; m.side=T.DoubleSide;
    return m;
  }
  function mesh(geo, mat, parent, x=0,y=0,z=0) {
    const m=new T.Mesh(geo,mat);
    m.position.set(x,y,z);parent.add(m);return m;
  }
  function box(parent,mat,x,y,z,w,h,l) {
    return mesh(new T.BoxGeometry(w,h,l),mat,parent,x,y,z);
  }
  const vec=a=>new T.Vector3(...a);
  function rod(parent,mat,a,b,r,segments=10) {
    const v=vec(a), d=vec(b).sub(v);
    const m=mesh(new T.CylinderGeometry(r,r,d.length(),segments),mat,parent);
    m.position.copy(v).addScaledVector(d,.5);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());
    return m;
  }
  function tube(parent,mat,points,r,segments=Math.max(points.length*3,16),sides=8) {
    return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(vec)),segments,r,sides,false),mat,parent);
  }
  const carbon = group('Carbon cowl', body);
  const panels = group('Aluminum side panels', body);
  addCowl(carbon, {mesh, material, imageMaterial, rod, black, silver});
  box(frame,matte,0,.091,-.155,.52,.036,1.60);
  // Folded aluminum side enclosure, cap seam, isolated access cover and flush hardware.
  function sidePanel(parent,mat,side,x,outline,thickness) {
    const profile=new T.Shape();
    outline.forEach(([z,y],i)=>i?profile.lineTo(z,y):profile.moveTo(z,y));profile.closePath();
    const geo=new T.ExtrudeGeometry(profile,{depth:thickness,bevelEnabled:true,bevelSegments:1,bevelSize:.002,bevelThickness:.0018});
    const offset=x+(side>0?thickness:0);
    const o=mesh(geo,mat,parent,side*offset,0,0);o.rotation.y=-Math.PI/2;
    return o;
  }
  const cloth=material(0xa61124,.04,.72),foil=material(0xc2c5c6,.66,.34);
  const seal=material(0x323337,.12,.70),brushed=material(0xa9afb0,.49,.37);
  function rollSleeve(a,b,radius) {
    const from=vec(a),to=vec(b),length=from.distanceTo(to);
    const points=[];
    // Stacked foil valleys vary slightly like the foil tape winding on the reference car.
    for(let i=0;i<=64;i++){
      const f=i/64,fold=(i%2?.0004:-.0007)+.0004*Math.sin(i*.83);
      points.push(new T.Vector2(radius+fold,(f-.5)*length));
    }
    const sleeve=mesh(new T.LatheGeometry(points,10),foil,frame);
    sleeve.position.copy(from).lerp(to,.5);sleeve.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),to.sub(from).normalize());
    for(const t of [.025,.975]){
      const v=vec(a).lerp(vec(b),t).toArray(),end=vec(a).lerp(vec(b),t+.018).toArray();
      rod(frame,silver,v,end,radius+.0015,14);
    }
  }
  const entryNumber=imageMaterial('detail-entry.jpg');
  for (const s of [-1,1]){
    sidePanel(panels,brushed,s,.258,[[-.464,.102],[-.462,.345],[-.400,.347],[.300,.347],[.369,.318],[.369,.098]],.008);
    sidePanel(panels,seal,s,.269,[[-.438,.111],[-.437,.294],[-.284,.295],[-.257,.268],[-.266,.110]],.003);
    sidePanel(panels,alloy,s,.274,[[-.431,.117],[-.429,.286],[-.287,.286],[-.266,.267],[-.274,.117]],.002);
    for(const [z,y] of [[-.42,.128],[-.417,.274],[-.283,.262],[-.283,.126],[-.445,.324],[-.352,.336],[-.18,.336],[.304,.335],[.35,.115],[-.13,.110],[.12,.11]]){
      rod(panels,silver,[s*.275,y,z],[s*.281,y,z],.0043,8);
    }
    const entry=mesh(new T.PlaneGeometry(.199,.213),entryNumber,panels,s*.269,.232,.208);
    entry.rotation.y=s*Math.PI/2;
    rod(frame,alloy,[s*.254,.372,-.42],[s*.254,.381,.342],.014);
    rod(frame,black,[s*.23,.124,-.91],[s*.23,.124,.66],.015);
    rod(frame,black,[s*.16,.48,-.53],[s*.22,.135,-.88],.013);
    rod(frame,black,[s*.146,.854,-.45],[s*.214,.16,-.91],.0115);
    rod(frame,alloy,[s*.254,.364,.22],[s*.18,.146,.56],.012);
    rod(frame,black,[s*.218,.14,-.90],[s*.238,.365,-.398],.0135);
    rollSleeve([s*.249,.378,-.368],[s*.153,.798,-.445],.0215);
    rod(frame,alloy,[s*.252,.381,-.373],[s*.250,.384,.203],.0168);
    // Horizontal insulated side lip, deliberately broken into bands at the clamp.
    for(let i=0;i<9;i++)rod(frame,foil,[s*.251,.382,-.345+i*.055],[s*.251,.382,-.340+i*.055],.0177);
  }
  const hoop=[[-.246,.382,-.372],[-.149,.821,-.449],[-.124,.922,-.468],[-.081,.99,-.472],[0,1.016,-.473],[.081,.99,-.472],[.124,.922,-.468],[.149,.821,-.449],[.246,.382,-.372]];
  tube(rollHoop,black,hoop,.0141,58,12);
  rod(rollHoop,black,[0,1.027,-.473],[0,1.052,-.473],.011);
  box(rollHoop,black,0,1.064,-.473,.056,.036,.034);
  rod(rollHoop,matte,[.014,1.067,-.455],[.014,1.067,-.447],.011);
  rod(rollHoop,silver,[-.14,.743,-.444],[.14,.743,-.444],.010);
  for(const s of [-1,1]){
    const panel=mesh(new T.CylinderGeometry(.018,.018,.022,18),red,rollHoop,s*.144,.831,-.448);
    panel.rotation.z=Math.PI/2;
  }
  // Bucket seat shell, padded bolsters, and dark harness with red pull tabs.
  function sheet(parent,mat,rows) {
    const p=[],indices=[],stride=rows[0].length;
    rows.forEach((r,i)=>r.forEach((v,j)=>{
      p.push(...v);
      if(i&&j){const b=i*stride+j;indices.push(b-stride-1,b,b-stride,b-stride-1,b-1,b);}
    }));
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(indices);g.computeVertexNormals();
    mat.side=T.DoubleSide;return mesh(g,mat,parent);
  }
  const seatRows=[[.185,.147,.144], [.103,.142,.156],[-.06,.144,.164],[-.152,.154,.163],[-.216,.199,.154],[-.265,.304,.160],[-.304,.417,.175],[-.346,.550,.173],[-.359,.591,.152],[-.370,.625,.135],[-.381,.650,.111],[-.388,.664,.080],[-.391,.670,.040]];
  const seatShell=material(0x28282b,.03,.71);
  const cushion=material(0x19191c,.02,.76);
  sheet(seat,seatShell,seatRows.map(([z,y,w],i)=>Array.from({length:13},(_,j)=>{
    const a=(j-6)/6,b=Math.abs(a)**2.8;
    const rim=i<5?.066:.016-.039*T.MathUtils.smoothstep(i,7,12);
    return [w*a,y+rim*b,z+(i<4?.006:.059)*b];
  })));
  for(const s of [-1,1]){
    tube(seat,cushion,seatRows.slice(1,9).map(([z,y,w],i)=>[s*(w-.024),y+(i<4?.056:.024),z+(i<3?.011:.049)]),.021);
    const runs=[[.086,.213,.068],[.084,.210,-.105],[.071,.216,-.155],[.071,.296,-.224],[.083,.415,-.242],[.096,.527,-.287],[.090,.589,-.319]];
    sheet(seat,cloth,runs.map(([x,y,z],i)=>[[(x-.019)*s,y,z],[(x+.019)*s,y,z+.002]]));
    const beltLoop=box(seat,silver,s*.08,.345,-.254,.046,.018,.009);beltLoop.rotation.x=-.30;
    const loopInner=box(seat,black,s*.08,.345,-.247,.030,.005,.006);loopInner.rotation.x=-.3;
    const pull=box(seat,red,s*.079,.286,-.215,.034,.042,.012);
    pull.rotation.x=-.40;
    box(seat,red,s*.083,.212,-.108,.031,.012,.039);
  }
  const headrest=mesh(new T.SphereGeometry(1,24,16),cushion,seat,0,.588,-.347);
  headrest.scale.set(.115,.102,.035);headrest.rotation.x=-.16;
  const lowerPad=mesh(new T.SphereGeometry(1,20,12),cushion,seat,0,.173,-.013);
  lowerPad.scale.set(.131,.039,.175);
  const backPad=mesh(new T.SphereGeometry(1,24,14),seatShell,seat,0,.384,-.266);
  backPad.scale.set(.111,.203,.031);backPad.rotation.x=-.34;
  rod(seat,silver,[0,.189,-.125],[0,.199,-.125],.023,14);
  rod(seat,black,[0,.199,-.125],[0,.201,-.125],.015,12);
  const hardware={group,mesh,box,rod,tube,material,black,silver,red,matte};
  addCockpitHardware(cockpit,hardware);
  // Rear electronics enclosure with pressed perimeter, quarter-turn fasteners and hinges.
  const caseGroup=group('SCUD box',enclosures);
  caseGroup.position.set(0,.525,-.626);caseGroup.rotation.x=.48;
  box(caseGroup,alloy,0,0,0,.342,.318,.098);
  box(caseGroup,seal,0,0,-.050,.337,.312,.008);
  const enclosure=mesh(new T.PlaneGeometry(.327,.301),imageMaterial('detail-rear.jpg'),caseGroup,0,0,-.062);
  enclosure.rotation.y=Math.PI;
  for(const s of [-1,1]){
    for(const y of [-.140,.140])rod(caseGroup,silver,[s*.151,y,-.056],[s*.151,y,-.06],.004,6);
    for(const y of [-.080,.078]){
      box(caseGroup,alloy,s*.173,y,-.025,.009,.037,.052);
      rod(caseGroup,silver,[s*.177,y-.021,-.042],[s*.177,y+.022,-.042],.004);
    }
    // Short oval-section radiator and closely spaced fins on silver tub rear.
    box(powertrain,black,s*.229,.235,-.499,.053,.196,.139);
    for(let k=0;k<16;k++)box(powertrain,brushed,s*.255,.147+k*.0116,-.499,.010,.003,.133);
    rod(powertrain,alloy,[s*.241,.133,-.571],[s*.241,.338,-.571],.008);
    rod(powertrain,black,[s*.203,.14,-.925],[s*.229,.353,-.563],.011);
    const feed=[[s*.147,.58,-.57],[s*.181,.505,-.544],[s*.173,.414,-.567],[s*.156,.361,-.603],[s*.125,.287,-.708]];
    tube(powertrain,orange,feed,.0062);
    tube(powertrain,orange,feed.map(([x,y,z],i)=>[x+s*.012,y+(i===1?.015:0),z-.010]),.0045);
    tube(powertrain,matte,[[s*.145,.601,-.599],[s*.190,.53,-.615],[s*.186,.445,-.684],[s*.207,.361,-.706],[s*.172,.297,-.784]],.004);
    for(const [x,y,z] of [feed[0],feed[2],feed[4]])box(powertrain,black,x,y,z,.019,.014,.011);
    rod(powertrain,black,[s*.18,.106,-.982],[s*.18,.344,-.949],.010);
    rod(powertrain,black,[s*.18,.106,-.976],[s*.208,.150,-.702],.0095);
    rod(powertrain,alloy,[s*.092,.203,-.765],[s*.473,.203,-.765],.0128);
    rod(powertrain,matte,[s*.026,.203,-.765],[s*.126,.203,-.765],.070,20);
    for(let k=0;k<6;k++)rod(powertrain,alloy,[s*(.045+.011*k),.203,-.765],[s*(.047+.011*k),.203,-.765],.071,20);
    for(const center of [.150,.425]) {
      const bootProfile=[];
      for(let j=0;j<=14;j++){
        const t=j/14;
        bootProfile.push(new T.Vector2(.020+.010*Math.sin(t*Math.PI)+.004*(j%2),-.035+t*.070));
      }
      const boot=mesh(new T.LatheGeometry(bootProfile,14),matte,powertrain,s*center,.203,-.765);
      boot.rotation.z=Math.PI/2;
    }
    rod(powertrain,silver,[s*.020,.368,-.798],[s*.152,.386,-.824],.006,8);
    const spring=[];
    for(let n=0;n<=59;n++){
      const f=n/59,ang=f*Math.PI*14;
      spring.push([s*(.032+f*.142),.370+f*.019+.0137*Math.sin(ang),-.799-.023*f+.0137*Math.cos(ang)]);
    }
    const springGeom=new T.TubeGeometry(new T.CatmullRomCurve3(spring.map(vec)),72,.0037,6,false);
    mesh(springGeom,black,powertrain);
    rod(powertrain,alloy,[s*.177,.381,-.827],[s*.177,.401,-.827],.012,8);
  }
  for(const y of [.106,.335])rod(powertrain,black,[-.18,y,-.979],[.18,y,-.979],.0105);
  // Recess the inverter under the tilted SCUD enclosure so the rear frame,
  // lateral drive shafts and the curved driveline guard read separately.
  const inverter=box(enclosures,matte,0,.295,-.778,.257,.118,.145);
  inverter.rotation.x=.10;
  for(const s of [-1,1]){
    rod(powertrain,black,[s*.182,.106,-.976],[s*.151,.348,-.782],.010);
    rod(powertrain,alloy,[s*.186,.283,-.953],[s*.199,.277,-.801],.008);
  }
  const guard=material(0xb18a49,.45,.48);
  const radius=.098,halfWidth=.042;
  sheet(powertrain,guard,Array.from({length:23},(_,i)=>{
    const angle=.44 + i * Math.PI * 1.26/22;
    const y=.214 + radius*Math.cos(angle),z=-.815-radius*Math.sin(angle);
    return [[-halfWidth,y,z],[halfWidth,y,z]];
  }));
  for (const s of [-1,1]) rod(powertrain,matte,[s*.049,.119,-.934],[s*.049,.322,-.845],.0056);
  addRearHardware(powertrain,hardware);
  function sidewallDecal(wheel,mat,side){
    const rings=[[.126,.080],[.151,.084],[.169,.084],[.184,.081],[.194,.074],[.201,.064],[.203,.056]];
    const pos=[],norm=[],uv=[],indices=[],segments=64;
    for(let row=0;row<rings.length;row++){
      const [radius,offset]=rings[row];
      for(let i=0;i<=segments;i++){
        const angle=i*Math.PI*2/segments,y=radius*Math.sin(angle),z=radius*Math.cos(angle);
        const slope=Math.max(0,(radius-.16)*20);
        const n=new T.Vector3(side,Math.sin(angle)*slope,Math.cos(angle)*slope).normalize();
        pos.push(side*(offset*.985+.00126),y,z);norm.push(n.x,n.y,n.z);
        uv.push(.5-side*z/.410,.5+y/.410);
        if(row&&i){
          const d=row*(segments+1)+i,a=d-segments-2;
          if(side>0)indices.push(a,a+1,d,a,d,d-1);
          else indices.push(a,d,a+1,a,d-1,d);
        }
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geometry.setIndex(indices);mesh(geometry,mat,wheel);
  }
  const wheelLetters=[imageMaterial('rear-wheel.png'),imageMaterial('front-wheel.png')];
  wheelLetters.forEach(m=>{m.transparent=true;m.alphaTest=.025;m.depthWrite=false;m.roughness=.84;m.metalness=0;});
  const rimPaint=material(0x21252b,.60,.29);
  const rotorSteel=material(0x889197,.76,.33);
  const bead=material(0x2c2b2e,.01,.77),machinedLip=material(0x6c7177,.68,.33);
  function ring(parent,mat,s,offset,r,tubeRadius,segments=36) {
    const ringMesh=mesh(new T.TorusGeometry(r,tubeRadius,5,segments),mat,parent,s*offset,0,0);
    ringMesh.rotation.y=Math.PI/2;
    return ringMesh;
  }
  function machinedPlate(parent,mat,s,x,inner,outer,width) {
    const shape=[[inner,x],[outer,x],[outer,x+width],[inner,x+width],[inner,x]];
    const rim=mesh(new T.LatheGeometry(shape.map(([r,sx])=>new T.Vector2(r,sx)),48),mat,parent);
    rim.rotation.z=-s*Math.PI/2;return rim;
  }
  function spoke(wheel,s,yaw,front) {
    const shape=new T.Shape();
    // Local X points radially outward; the curved cast spokes deepen toward the hub.
    shape.moveTo(.031,-.009);
    shape.bezierCurveTo(.060,-.014,.084,-.007,.118,-.015);
    shape.lineTo(.120,.004);
    shape.bezierCurveTo(.092,.009,.059,.002,.031,.012);shape.closePath();
    const geo=new T.ExtrudeGeometry(shape,{depth:front?.007:.011,bevelEnabled:true,bevelSize:.0015,bevelThickness:.0015,bevelSegments:1,curveSegments:4});
    const spin=group('cast spoke',wheel);spin.rotation.x=yaw;
    const blade=mesh(geo,rimPaint,spin,s*(front?.041:.038),0,0);
    blade.rotation.y=s*Math.PI/2;
  }
  const spins=[],frontPivots=[];
  for(const z of [-WHEELBASE/2,WHEELBASE/2])for(const s of [-1,1]){
    const front=z>0,radius=.205,half=.084,x=s*(.625-half);
    const corner=(front?'Front':'Rear')+(s<0?'Left':'Right');
    const pivot=group(`Steer${corner}`,wheels);pivot.position.set(x,radius,z);
    if(front)frontPivots.push(pivot);
    const wheel=group(`Spin${corner}`,pivot);spins.push(wheel);
    const profile=[[.115,-.068],[.119,-.076],[.135,-.081],[.151,-.084],[.169,-.084],[.184,-.081],[.194,-.074],[.201,-.064],[.204,-.050],[.205,-.027],[.205,0],[.205,.027],[.204,.050],[.201,.064],[.194,.074],[.184,.081],[.169,.084],[.151,.084],[.135,.081],[.119,.076],[.115,.068],[.115,-.068]];
    const tire=mesh(new T.LatheGeometry(profile.map(([r,w])=>new T.Vector2(r,w*.985)),48),rubber,wheel);
    tire.rotation.z=Math.PI/2;
    // Hollow tapered rim barrel exposes the offset hub and brake through the spokes.
    const barrel=[[.117,-.067],[.122,-.069],[.123,-.060],[.119,-.057],[.116,-.018],[.108,.0],[.109,.025],[.116,.057],[.122,.070],[.123,.075],[.118,.077],[.114,.071],[.110,.056],[.103,.022],[.103,-.013],[.111,-.029],[.113,-.060],[.117,-.067]];
    const rim=mesh(new T.LatheGeometry(barrel.map(v=>new T.Vector2(...v)),38),rimPaint,wheel);
    rim.rotation.z=-s*Math.PI/2;
    ring(wheel,rimPaint,s,.076,.119,.0023);
    ring(wheel,bead,s,.079,.132,.0009);
    machinedPlate(wheel,rotorSteel,s,-.039,.031,.089,.003);
    for(let i=0;i<13;i++){
      const a=i*2*Math.PI/13,y=Math.sin(a)*.076,dz=Math.cos(a)*.076;
      rod(wheel,matte,[s*(-.036),y,dz],[s*(-.0345),y,dz],.0037,6);
    }
    const spokeCount=front?10:5;
    for(let k=0;k<spokeCount;k++)spoke(wheel,s,k*Math.PI*2/spokeCount,front);
    ring(wheel,machinedLip,s,.071,.117,.0017);
    machinedPlate(wheel,alloy,s,.043,.019,.042,.004);
    ring(wheel,rotorSteel,s,.056,.032,.0017,28);
    rod(wheel,rimPaint,[s*.030,0,0],[s*.054,0,0],.026,24);
    rod(wheel,silver,[s*.054,0,0],[s*.060,0,0],.015,16);
    for(let k=0;k<4;k++){
      const a=k*Math.PI*.5+.32,dy=Math.sin(a)*.031,dz=Math.cos(a)*.031;
      rod(wheel,rotorSteel,[s*.047,dy,dz],[s*.056,dy,dz],.0044,6);
    }
    if(front)for(let i=0;i<12;i++){
      const a=i*Math.PI/6,y=.066*Math.sin(a),z=.066*Math.cos(a);
      rod(wheel,gold,[s*.047,y,z],[s*.054,y,z],.0032,6);
    }
    sidewallDecal(wheel,wheelLetters[front?1:0],s);
    for(const y of [.138,.259]){
      const rise=y>.20?-.015:.006;
      for(const step of [-.157,.144]){
        const outer=[s*.470,y+rise,z],inner=[s*.22,y,z+step];
        rod(suspension,black,inner,outer,.0084,10);
        rod(suspension,alloy,[s*.221,y,z+step-.012],[s*.221,y,z+step+.012],.012,8);
      }
    }
    rod(suspension,rimPaint,[s*.465,.132,z],[s*.469,.264,z],.016,8);
    rod(suspension,silver,[s*.258,.339,z-.095],[s*.46,.168,z+.017],.0058);
    rod(suspension,black,[s*.258,.337,z-.094],[s*.327,.285,z-.055],.011);
    // Inboard rocker, slender toe link and brake line cross behind the upright.
    rod(suspension,black,[s*.249,.194,z-.095],[s*.47,.196,z-.032],.0059);
    tube(suspension,matte,[[s*.23,.210,z-.11],[s*.34,.204,z-.096],[s*.432,.240,z-.065],[s*.466,.226,z-.047]],.003);
    box(suspension,alloy,s*.455,.188,z-.062,.026,.065,.025);
    // Red coils remain visible between the bare wheels and the aluminum tub.
    const mount=vec([s*.284,front?.395:.365,z+.017]);
    const bottom=vec([s*.414,.173,z-.042]);
    const axis=bottom.clone().sub(mount);
    const across=new T.Vector3().crossVectors(axis,new T.Vector3(0,0,1)).normalize();
    const radial=new T.Vector3().crossVectors(axis,across).normalize();
    rod(suspension,silver,mount.toArray(),bottom.toArray(),.008,12);
    const turns=Array.from({length:66},(_,i)=>{
      const f=i/65,a=f*Math.PI*16;
      return mount.clone().addScaledVector(axis,.18+f*.64)
        .addScaledVector(across,.016*Math.cos(a)).addScaledVector(radial,.016*Math.sin(a)).toArray();
    });
    mesh(new T.TubeGeometry(new T.CatmullRomCurve3(turns.map(vec)),58,.0035,6,false),red,suspension);
  }
  car.userData={frontPivots,wheelSpins:spins,parts};
  // Batch fixed components by material per independently moving assembly.
  function batch(root) {
    root.updateWorldMatrix(true,true);
    const inverse=root.matrixWorld.clone().invert(), buckets=new Map();
    root.traverse(obj=>{
      if(!obj.isMesh)return;
      const list=buckets.get(obj.material)||[];
      list.push(obj);buckets.set(obj.material,list);
    });
    for(const [mat,list] of buckets){
      const pos=[],norm=[],uv=[],indices=[];
      for(const obj of list){
        const geo=obj.geometry;
        geo.applyMatrix4(inverse.clone().multiply(obj.matrixWorld));
        const offset=pos.length/3;
        for(const [arr,name,size] of [[pos,'position',3],[norm,'normal',3],[uv,'uv',2]]){
          const attr=geo.getAttribute(name);
          if(attr)for(const f of attr.array)arr.push(f);
          else for(let i=0;i<geo.attributes.position.count*size;i++)arr.push(0);
        }
        if(geo.index)for(const id of geo.index.array)indices.push(offset+id);
        else for(let i=0;i<geo.attributes.position.count;i++)indices.push(offset+i);
        geo.dispose();obj.removeFromParent();
      }
      const combined=new T.BufferGeometry();
      for(const [name,values,width] of [['position',pos,3],['normal',norm,3],['uv',uv,2]]){
        combined.setAttribute(name,new T.Float32BufferAttribute(values,width));
      }
      combined.setIndex(indices);
      combined.computeBoundingSphere();
      mesh(combined,mat,root);
    }
  }
  const steering=cockpit.getObjectByName('butterfly steering wheel');
  steering.removeFromParent();
  [frame,rollHoop,suspension,powertrain,enclosures,seat,cockpit,carbon,panels,...spins].forEach(g=>batch(g));
  cockpit.add(steering);
  batch(steering);
  return car;
}
