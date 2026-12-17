import {nearestPit} from './pit-lane.js';

export function buildCanalScenery(T, group, batch, course, map, lit, tint) {
  const pit=course.pitLane;
  const occupied=[];
  const byPit=(x,z,margin)=>pit&&nearestPit(pit,x,z).distance<pit.width/2+margin;
  const bankLeft=26,bankRight=44,waterLevel=-2.45;
  const northBridge=course.points.reduce((nearest,point)=>{
    if(point.z<100)return nearest;
    return !nearest||Math.abs(point.x-35)<Math.abs(nearest.x-35)?point:nearest;
  },null).z;
  const bridges=[0,northBridge];
  const repeats=(name,x,y)=>{
    const texture=map(name);
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.repeat.set(x,y);
    return texture;
  };
  const stone=new T.MeshStandardMaterial({map:repeats('canal-stone.webp',2,1),roughness:.95});
  const stucco=new T.MeshStandardMaterial({map:map('concrete.webp'),roughness:.93});
  const terraCotta=new T.MeshStandardMaterial({map:repeats('canal-roof.webp',1,1),roughness:.88});
  const paving=new T.MeshStandardMaterial({map:repeats('canal-stone.webp',13,3),color:0x8d8980,roughness:1});
  const water=new T.MeshStandardMaterial({map:repeats('canal-water.webp',3,55),roughness:.28,metalness:.12});
  const grass=new T.MeshStandardMaterial({map:repeats('verge.jpg',15,23),color:new T.Color(0xc2be9b).multiply(new T.Color(tint)),roughness:1});
  function ground(x,y,z,width,length,material){
    const mesh=new T.Mesh(new T.PlaneGeometry(width,length),material);
    mesh.rotation.x=-Math.PI/2;
    mesh.position.set(x,y,z);
    mesh.receiveShadow=true;
    group.add(mesh);
  }
  ground((-450+bankLeft)/2,-.055,175,450+bankLeft,1250,grass);
  ground((540+bankRight)/2,-.055,175,540-bankRight,1250,grass);
  ground((bankLeft+bankRight)/2,waterLevel,175,bankRight-bankLeft,1250,water);
  for(const side of [-1,1]){
    const bank=side<0?bankLeft:bankRight;
    for(let z=-445;z<=795;z+=12){
      batch.box(0xaf9e86,bank+side*.34,-1.42,z,.7,2.74,12,0,stone);
      batch.box(0xd6c4a9,bank+side*.37,-.17,z,.88,.22,12,0,stone);
    }
    for(const z of [-54,65,138,212,286,405])ground(bank+side*3,-.032,z,5.4,68,paving);
    for(let z=-109;z<=455;z+=12){
      if(bridges.some(at=>Math.abs(z-at)<13))continue;
      const x=bank+side*.88;
      batch.box(0xbeb09a,x,.26,z,.51,.63,.55,0,stone);
      batch.tube(0x3b4540,x,.57,z,x,.57,z+5,.024);
    }
  }

  // The arches hold the deck across the canal, with raised approach ramps.
  for(const z of bridges){
    const halfDeck=9.45;
    for(const side of [-1,1]){
      const arch=new T.Shape();
      arch.moveTo(0,-2.9);
      arch.lineTo(3,-2.9);
      arch.lineTo(3,-1.85);
      arch.absellipse(10,-1.85,7,1.65,Math.PI,0,true);
      arch.lineTo(17,-2.9);
      arch.lineTo(20,-2.9);
      for(let offset=20;offset>=0;offset--)arch.lineTo(offset,course.heightAt(bankLeft-1+offset)-.075);
      const material=stone.clone();
      material.side=T.DoubleSide;
      const wall=new T.Mesh(new T.ShapeGeometry(arch,24),material);
      const uv=wall.geometry.attributes.uv;
      for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/8,uv.getY(i)/3);
      wall.position.set(bankLeft-1,0,z+side*halfDeck);
      group.add(wall);
      const railZ=z+side*halfDeck;
      for(let x=18;x<=52;x+=2){
        const y=course.heightAt(x);
        batch.box(0xb6aa94,x,y+.29,railZ,2.02,.67,.46,0,stone);
        batch.box(0xe1cdb0,x,y+.66,railZ,2.04,.14,.62,0,stone);
      }
    }
    const deckGeometry=new T.PlaneGeometry(48,2*halfDeck,48,1);
    deckGeometry.rotateX(-Math.PI/2);
    const positions=deckGeometry.attributes.position;
    for(let i=0;i<positions.count;i++)positions.setY(i,course.heightAt(35+positions.getX(i))-.044);
    deckGeometry.computeVertexNormals();
    const deck=new T.Mesh(deckGeometry,paving);
    deck.position.set(35,0,z);
    deck.receiveShadow=true;
    group.add(deck);
  }

  // Shared roof mesh and facade details keep the street inexpensive to render.
  const gable=new T.Shape();
  gable.moveTo(-.5,0);gable.lineTo(.5,0);gable.lineTo(0,1);gable.closePath();
  const roof=new T.ExtrudeGeometry(gable,{depth:1,bevelEnabled:false});
  roof.translate(0,0,-.5);
  const shutters=[0x426656,0x42566a,0x785245,0x746349];
  const facades=[0xe4d0a8,0xc8836c,0xdfbb9a,0xc8b69d,0xebd9b2,0xd5a080];
  function house(x,z,w,d,h,seed){
    // Keep every wall and roof clear of the driving surface and shoulders.
    if(byPit(x,z,Math.hypot(w,d)/2+1)||course.points.some(p=>Math.abs(p.x-x)<w/2+8&&Math.abs(p.z-z)<d/2+8))return;
    occupied.push([x,z,w/2+1.5,d/2+1.5]);
    batch.box(facades[seed%facades.length],x,h/2-.05,z,w,h,d,0,stucco);
    batch.box(0xa69680,x,.28,z,w+.14,.62,d+.14,0,stone);
    batch.box(0xe4cda7,x,h-.09,z,w+.35,.17,d+.3,0,stucco);
    batch.unit(roof,0xffffff,x,h-.02,z,w+.68,w*.26,d+.66,0,terraCotta);
    batch.box(0x8b634f,x+w*.14,h+w*.21,z+d*.22,.57,1.35,.56,0,stone);
    for(const side of [-1,1]){
      for(const offset of [-.28,0,.28]){
        const windowZ=z+d*offset;
        const face=x+side*(w/2+.025);
        for(const y of [1.42,h*.67]){
          const isDoor=y<2&&offset===0;
          batch.box(0xe5d5b9,face,y,windowZ,.13,isDoor?2.32:1.30,1.14,0,stucco);
          batch.box(isDoor?0x54463f:0x344852,face+side*.07,y,windowZ,.045,isDoor?2.16:1.12,.90);
          if(isDoor)continue;
          if(lit&&(seed+y+offset*10)%4<2)
            batch.box(0xffd298,face+side*.10,y,windowZ,.029,.90,.78,0,lit);
          for(const shutterSide of [-1,1]){
            batch.box(shutters[seed%4],face+side*.08,y,windowZ+shutterSide*.68,.082,1.12,.32);
          }
          batch.box(0xdcc9aa,face,y-.65,windowZ,.25,.095,1.24,0,stone);
          batch.box(0xa9a998,face+side*.1,y,windowZ,.023,1.10,.038);
        }
      }
    }
  }
  const houseRows=[
    [13,[-86,-59,-35,36,56,79,103,125,156,193,231,268,290,314,386,419]],
    [57,[-85,-57,-36,39,59,82,110,136,160,194,219,251,279,311,380,401,422]],
    [-83,[-22,22,46,94,150,210,260,299,327,375,403]],
    [-205,[38,62,109,148,175,229,267,302]],
    [186,[44,71,122,174,218,278,314,366]],
    [307,[44,78,103,130,168,204,231,261,292,319]],
  ];
  let seed=0;
  for(const [x,row] of houseRows)for(const z of row){
    seed++;
    house(x+(seed%3-1)*1.2,z,8+seed%3,9+seed%4,6+seed%4*.58,seed);
  }
  for(const z of [-102,-49,53,113,171,239,301,410]){
    const x=35+Math.sin(z)*5;
    batch.box(0x4b3327,x,-2.23,z,1.72,.32,5.2,.12);
    batch.box(0xb78458,x,-2.036,z,1.48,.095,3.8,.12);
    batch.box(0x5e6f61,x,-1.78,z-.7,1.28,.45,1.5,.12);
    batch.box(0xdcd2bd,x,-1.53,z-.7,1.46,.11,1.72,.12);
  }
  for(const [x,z] of [[-15,12],[-43,12],[-64,12],[18,23],[54,24],[16,325],[54,327],[13,372],[54,376]]){
    if(byPit(x,z,.8)||course.points.some(p=>Math.hypot(p.x-x,p.z-z)<8))continue;
    occupied.push([x,z,1,1]);
    batch.tube(0x404b46,x,0,z,x,3.65,z,.06);
    batch.box(0x575b52,x,3.52,z,.31,.48,.31,0,batch.metal);
    batch.box(lit?0xffdda0:0xe4d4a6,x,3.56,z,.321,.28,.321,0,lit);
  }
  return occupied;
}
