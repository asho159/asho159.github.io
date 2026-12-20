import * as T from './three.module.js';

// Original lightweight geometry; the asphalt photograph is CC0 (see PIT-ASSETS.md).
export function decoratePit(pit){
  const paint=new Map();
  function material(color){
    if(!paint.has(color))paint.set(color,new T.MeshStandardMaterial({color,roughness:.76}));
    return paint.get(color);
  }
  function mesh(geometry,color,x,y,z){
    const o=new T.Mesh(geometry,material(color));o.position.set(x,y,z);o.receiveShadow=true;pit.add(o);return o;
  }
  const box=(w,h,d,x,y,z,c)=>mesh(new T.BoxGeometry(w,h,d),c,x,y,z);
  const tube=(r,h,x,y,z,c)=>mesh(new T.CylinderGeometry(r,r,h,12),c,x,y,z);
  // A complete outdoor horizon in the departure direction, not an empty clear colour.
  const skyCanvas=document.createElement('canvas');skyCanvas.width=16;skyCanvas.height=256;
  const skyContext=skyCanvas.getContext('2d'),skyGradient=skyContext.createLinearGradient(0,0,0,256);
  skyGradient.addColorStop(0,'#32669c');skyGradient.addColorStop(.5,'#82b1d1');skyGradient.addColorStop(1,'#9db8c3');
  skyContext.fillStyle=skyGradient;skyContext.fillRect(0,0,16,256);
  const skyMap=new T.CanvasTexture(skyCanvas);skyMap.colorSpace=T.SRGBColorSpace;
  const sky=new T.Mesh(new T.SphereGeometry(100,24,12),new T.MeshBasicMaterial({map:skyMap,side:T.BackSide,depthWrite:false,toneMapped:false}));
  sky.renderOrder=-100;pit.add(sky);
  box(190,.05,190,0,-.09,-15,0x526b46);
  const asphalt=new T.TextureLoader().load('track-assets/pit-asphalt.jpg',loaded=>{
    const apronMap=loaded.clone();apronMap.repeat.set(2,2);apronMap.needsUpdate=true;
    apron.material.map=apronMap;apron.material.needsUpdate=true;
  });
  asphalt.colorSpace=T.SRGBColorSpace;asphalt.wrapS=asphalt.wrapT=T.RepeatWrapping;asphalt.repeat.set(12,16);asphalt.anisotropy=4;
  const ground=new T.Mesh(new T.PlaneGeometry(48,64),new T.MeshStandardMaterial({map:asphalt,roughness:.96}));
  ground.rotation.x=-Math.PI/2;ground.position.set(0,-.012,5);ground.receiveShadow=true;pit.add(ground);
  // Pit apron, driving lane and alternating kerbs extend beyond the garage.
  const apron=box(7,.016,7,0,-.004,-.5,0x8c9299);
  apron.material=apron.material.clone();
  for(const x of [-2.2,2.2])box(.07,.018,28,x,.009,8,0xe6e1cf);
  for(let z=-4;z<28;z+=2){
    box(.1,.018,.95,4.4,.01,z,0xf0e8cf);
    box(.55,.05,1,6,.018,z,z%4===0?0xe3e1d8:0xc62e3a);
    box(.55,.05,1,6,.018,z+1,z%4===0?0xc62e3a:0xe3e1d8);
  }
  // Rubber braking traces and a drainage grate, not a pristine checkerboard.
  for(const x of [-.56,.56])box(.12,.006,6,x,.014,4.8,0x26292c);
  box(6,.02,.22,0,.014,3.1,0x161c22);
  for(let x=-2.9;x<3;x+=.16)box(.035,.022,.22,x,.018,3.1,0x6f7881);
  // Open-sided steel canopy, beams and slatted rear wall.
  for(const x of [-3.65,3.65])for(const z of [-4,2.8])tube(.07,3.4,x,1.7,z,0x7c8794);
  for(const z of [-4,-.6,2.8])box(7.6,.15,.15,0,3.4,z,0x56616d);
  box(7.6,.09,7.2,0,3.53,-.6,0x303843);
  // Retracting slats: each section rolls into the housing instead of scaling a solid wall.
  const slats=[];
  for(let i=0;i<18;i++)slats.push(box(4.7,.153,.07,0,.08+i*.16,-4.4,0x77838e));
  for(const x of [-2.44,2.44])box(.12,3,.16,x,1.5,-4.4,0x29343f);
  box(5.1,.38,.4,0,3.07,-4.4,0x242f3a);
  const doorLamp=box(.22,.10,.10,2.62,2.65,-4.3,0x42c89b);
  doorLamp.material=new T.MeshBasicMaterial({color:0x42c89b});
  // Clear glazed side panels with slim metal frames.
  const glass=new T.MeshStandardMaterial({color:0xc9e6ee,roughness:.12,metalness:.08,
    transparent:true,opacity:.18,depthWrite:false,side:T.DoubleSide});
  for(const x of [-3.5,3.5]){
    const panel=new T.Mesh(new T.PlaneGeometry(3.7,2.7),glass);
    panel.name='Clear garage side glazing';
    panel.rotation.y=Math.PI/2;panel.position.set(x,1.35,-2.4);pit.add(panel);
    for(const z of [-4.25,-2.4,-.55])box(.065,2.7,.045,x,1.35,z,0x74838d);
    box(.075,.055,3.7,x,2.7,-2.4,0x74838d);
    box(.12,.12,3.7,x,.08,-2.4,0x343d47);
    box(.8,.018,2.5,x*.86,.02,-2.7,0x353c44);
  }
  box(1.25,1.6,.42,2.7,.8,-3.85,0x485662);
  for(const x of [2.4,3]){box(.018,1.35,.02,x,.83,-3.62,0x242d36);box(.025,.3,.04,x+.16,.9,-3.6,0xc6cdd4);}
  // Single-tier tyre rack in the open bay beside the tool cabinet, away from the TV.
  for(const z of [.35,1.95])for(const x of [2.5,3.3])tube(.025,.58,x,.29,z,0x9aa3ad);
  box(.85,.05,1.8,2.9,.18,1.15,0x76828c);
  for(const z of [.6,1.15,1.7]){
    const tyre=mesh(new T.TorusGeometry(.24,.095,8,20),0x14171c,2.9,.52,z);tyre.rotation.y=Math.PI/2;
    const rim=tube(.145,.10,2.9,.52,z,0x707985);rim.rotation.z=Math.PI/2;
  }
  // Rolling tool cabinet with drawers, handles and castors.
  box(.72,.75,1.1,2.95,.52,-2.9,0xa51f34);
  box(.82,.07,1.2,2.95,.94,-2.9,0xbfc5cc);
  for(let y=.3;y<.85;y+=.16){box(.015,.012,.92,2.58,y,-2.9,0x381822);box(.04,.035,.36,2.55,y+.06,-2.9,0xb5bec7);}
  for(const x of [2.7,3.2])for(const z of [-3.3,-2.5]){const wheel=tube(.085,.06,x,.11,z,0x161b23);wheel.rotation.z=Math.PI/2;}
  tube(.09,.5,3.2,.34,-1.8,0xcd263a);tube(.025,.13,3.2,.65,-1.8,0xc6ced4);
  // Pit wall, guardrail and safety fence visible through the open side.
  box(.3,.7,30,8,.35,6,0xaab1b4);
  for(let z=-8;z<22;z+=2.5){
    tube(.035,2.1,8,1.5,z,0x8c99a4);
    for(const y of [1,1.4,1.8,2.2])box(.02,.014,2.5,8,y,z+1.25,0x74848c);
  }
  for(const y of [.35,.63])box(.08,.15,36,-6,y,6,0x929ba4);
  for(let z=-10;z<24;z+=3)box(.1,.85,.1,-6,.42,z,0x63717a);
  // Grass embankment, distant hills and tree silhouettes provide depth.
  box(16,.08,58,17,-.04,5,0x586c47);
  for(let i=0;i<12;i++){
    const z=-23+i*4.8,x=13+(i%3)*2;
    tube(.13,1.9,x,.95,z,0x5b5043);
    const crown=mesh(new T.IcosahedronGeometry(1.2,1),i%2?0x385447:0x46634b,x,2.1,z);crown.scale.set(.85,1.4,.85);
  }
  for(let i=0;i<6;i++){
    const hill=mesh(new T.SphereGeometry(1,16,8),0x526a61,21,0,-26+i*12);hill.scale.set(7,3+(i%3),10);
  }
  // Original generic grandstand across the lane, without sponsor graphics.
  for(let tier=0;tier<4;tier++){
    box(2.8,.22,12,-11-tier*.55,.3+tier*.38,7,0x6b7681);
    for(let row=0;row<15;row++)box(.38,.15,.5,-10.4-tier*.55,.52+tier*.38,.5+row*.83,row%3?0xa32c3c:0xbec5cc);
  }
  // Covered main grandstand with layered seating and a truss roof.
  box(4.6,.35,28,-10.2,2.05,6.5,0x8d969d);
  for(let tier=0;tier<7;tier++){
    box(1.65,.18,27,-8.9-tier*.42,2.3+tier*.48,6.5,0x68747e);
    for(let seat=0;seat<32;seat++)box(.28,.12,.42,-8.02-tier*.42,2.54+tier*.48,-6.1+seat*.82,seat%7===0?0xcfd4d2:seat%3===0?0x9da7aa:0xa92e40);
  }
  for(const z of [-7,6.5,20]){tube(.11,7,-6.2,5.15,z,0x56646d);box(.16,.12,2,-6.2,8.6,z,0x4a5863);}
  box(5.5,.24,29,-9.0,8.72,6.5,0x273943);box(5.7,.10,29,-9.0,8.88,6.5,0x9ca6a8);
  // Pit-lane wall and pedestrian fence separate spectators from the car.
  box(.38,.85,31,-4.55,.48,7,0xb6bdc0);
  for(let z=-8;z<23;z+=2){tube(.035,1.55,-4.15,1.22,z,0x77858e);for(const y of [.9,1.35,1.8])box(.025,.025,2,-4.15,y,z+1,0x78868e);}
  for(let z=-7;z<22;z+=3){box(.11,.06,.9,-4.75,.94,z,0xde3447);box(.11,.06,.9,-4.75,.94,z+1,0xf1eee2);}
  // Pit exit joins a long straight ahead of the reversing car.
  const exitRoad=new T.Mesh(new T.PlaneGeometry(13,65),ground.material.clone());
  exitRoad.material.map=asphalt;
  exitRoad.rotation.x=-Math.PI/2;exitRoad.position.set(1,-.004,-42);exitRoad.receiveShadow=true;pit.add(exitRoad);
  for(const x of [-5.3,7.3]){
    box(.10,.018,64,x,.014,-42,0xe6e6d7);
    for(let z=-73;z<-10;z+=2){
      box(.6,.04,1,x+.45,.015,z,0xc43341);
      box(.6,.04,1,x+.45,.015,z+1,0xe1e1d6);
    }
    for(const y of [.38,.67])box(.08,.13,62,x+(x<0?-1.4:1.4),y,-42,0x83919b);
    for(let z=-70;z<-12;z+=5){
      tube(.045,2.5,x+(x<0?-1.4:1.4),1.25,z,0x657681);
      for(const y of [1.2,1.8,2.4])box(.025,.018,5,x+(x<0?-1.4:1.4),y,z+2.5,0x758990);
    }
  }
  for(let z=-68;z<-15;z+=5)box(.09,.02,2,1,.016,z,0xc9c7b6);
  // Distant bridge, spectator seating and hills anchor the view above the asphalt.
  for(const x of [-7,9])box(.35,5,.35,x,2.5,-54,0x576672);
  box(16.5,.7,.45,1,5,-54,0x253745);
  for(let i=0;i<9;i++){
    const hill=mesh(new T.SphereGeometry(1,12,8),i%2?0x4f6c61:0x607c6b,-52+i*13,-1,-78-(i%2)*5);
    hill.scale.set(12,5+i%3*2,12);
    for(const side of [-1,1]){
      const tree=mesh(new T.IcosahedronGeometry(1,1),0x3f5e4c,side*(14+i%3*3),2,-20-i*6);
      tree.scale.set(1.3,2.2,1.3);
    }
  }
  for(let tier=0;tier<4;tier++)box(3,.28,20,-12-tier*.7,.4+tier*.5,-35,tier%2?0x8d3443:0x6e7b88);
  return {setDoor(open){
    open=T.MathUtils.clamp(open,0,1);
    slats.forEach((slat,i)=>{slat.position.y=.08+i*.16+open*2.95;slat.visible=slat.position.y<2.88;});
    doorLamp.material.color.setHex(open>.98?0x42c89b:open<.02?0xe54b58:0xffba52);
    pit.userData.doorOpen=open;
  }};
}
