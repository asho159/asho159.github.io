import * as T from './three.module.js';

export function addCockpitHardware(cockpit, {group, mesh, box, rod, tube, material, black, silver, red, matte}){
  const plate=material(0x34363a,.32,.36);
  const glass=material(0x274452,.22,.23);
  const anodized=material(0x226b92,.53,.31);
  const brass=material(0xc18b3a,.55,.34);
  const yellow=material(0xecbd28,.03,.52);
  const panel=group('instrument panel',cockpit);
  panel.position.set(0,.420,.342);
  panel.rotation.x=-.18;
  box(panel,matte,0,0,0,.395,.131,.025);
  box(panel,anodized,0,.011,-.016,.144,.084,.008);
  box(panel,silver,0,.011,-.022,.132,.074,.004);
  box(panel,glass,0,.011,-.026,.124,.066,.004);
  rod(panel,black,[-.155,.004,-.013],[-.155,.004,-.032],.022,20);
  rod(panel,red,[-.155,.004,-.031],[-.155,.004,-.048],.017,24);
  for(const x of [.090,.120,.151,.179]){
    rod(panel,silver,[x,-.010,-.011],[x,-.010,-.022],.007,10);
    rod(panel,x===.090?red:brass,[x,-.012,-.022],[x,-.003,-.032],.0032,9);
  }
  for(const s of [-1,1]){
    const mirror=group('inboard mirror',cockpit);
    mirror.position.set(s*.189,.447,.307);mirror.rotation.set(-.1,-s*.25,-s*.16);
    box(mirror,black,0,0,0,.103,.038,.017);
    box(mirror,silver,0,0,-.010,.096,.033,.004);
    rod(cockpit,black,[s*.200,.428,.31],[s*.230,.354,.284],.007);
    tube(cockpit,black,[[s*.21,.171,-.30],[s*.217,.153,-.12],[s*.220,.163,.09],[s*.212,.256,.182],[s*.185,.416,.321]],.006);
    tube(cockpit,yellow,[[s*.202,.172,-.25],[s*.208,.154,-.096],[s*.209,.177,.123],[s*.193,.336,.306]],.002);
    for(const z of [-.22,-.07,.06])box(cockpit,plate,s*.207,.157,z,.022,.010,.009);
    rod(cockpit,silver,[s*.019,.410,.140],[s*.104,.441,.329],.006);
    const rackProfile=Array.from({length:23},(_,i)=>new T.Vector2(
      .014+.004*(i%2)*Math.sin(Math.PI*i/22), .089*i/22-.0445
    ));
    const boot=mesh(new T.LatheGeometry(rackProfile,12),black,cockpit,s*.090,.239,.242);
    boot.rotation.z=Math.PI/2;
    rod(cockpit,silver,[s*.124,.239,.242],[s*.226,.239,.232],.0055);
    rod(cockpit,plate,[s*.166,.236,.236],[s*.166,.251,.236],.0095,8);
  }
  const outline=new T.Shape();
  outline.moveTo(-.048,.042);
  outline.bezierCurveTo(-.066,.047,-.077,.069,-.104,.062);
  outline.bezierCurveTo(-.141,.055,-.139,-.043,-.101,-.061);
  outline.bezierCurveTo(-.080,-.068,-.058,-.047,-.030,-.048);
  outline.lineTo(.030,-.048);
  outline.bezierCurveTo(.058,-.047,.080,-.068,.101,-.061);
  outline.bezierCurveTo(.139,-.043,.141,.055,.104,.062);
  outline.bezierCurveTo(.077,.069,.066,.047,.048,.042);
  outline.closePath();
  for(const s of [-1,1])for(const [y,rx,ry] of [[.038,.016,.009],[-.024,.015,.028]]){
    const hole=new T.Path();
    hole.absellipse(s*.080,y,rx,ry,0,Math.PI*2,false,s*.17);
    outline.holes.push(hole);
  }
  const steering=group('butterfly steering wheel',cockpit);
  steering.position.set(0,.415,.074);steering.rotation.x=-.28;
  mesh(new T.ExtrudeGeometry(outline,{depth:.011,bevelEnabled:true,bevelSegments:3,bevelSize:.003,bevelThickness:.003,curveSegments:10}),plate,steering);
  for(const x of [-.026,.026])for(const y of [-.025,.021])rod(steering,silver,[x,y,-.003],[x,y,-.006],.0034,8);
  box(cockpit,anodized,0,.227,.240,.076,.035,.058);
  rod(cockpit,silver,[-.142,.239,.242],[.142,.239,.242],.0075);
  rod(cockpit,brass,[0,.415,.093],[0,.426,.149],.017,16);
  rod(cockpit,silver,[0,.426,.148],[0,.329,.247],.009);
}

export function addRearHardware(powertrain,{box,rod,tube,material, silver, black, red}){
  const steelBlue=material(0x657a89,.47,.41);
  const green=material(0x2e7851,.07,.56);
  const ivory=material(0xc9c6b7,.04,.44);
  const lens=material(0xac2d25,.17,.29);
  const lensRib=material(0xdb5449,.17,.33);
  box(powertrain,steelBlue,0,.286,-.981,.216,.061,.029);
  box(powertrain,lens,0,.287,-.997,.180,.036,.006);
  for(let i=0;i<13;i++)box(powertrain,lensRib,-.083+i*.0138,.287,-1.001,.0016,.030,.0015);
  tube(powertrain,ivory,[[.028,.530,-.704],[.021,.437,-.744],[.022,.378,-.869],[-.031,.310,-.990]],.0028);
  for(const s of [-1,1]){
    tube(powertrain,green,[[s*.152,.688,-.55],[s*.171,.613,-.604],[s*.185,.495,-.636],[s*.200,.389,-.676]],.0028);
    rod(powertrain,silver,[s*.184,.252,-.917],[s*.443,.271,-.774],.0045);
    box(powertrain,silver,s*.445,.235,-.766,.045,.048,.045);
    for(const y of [.215,.253])rod(powertrain,black,[s*.42,y,-.749],[s*.47,y,-.749],.005,8);
  }
  rod(powertrain,black,[-.183,.500,-.620],[-.199,.500,-.620],.017,16);
  box(powertrain,red,-.210,.506,-.620,.017,.044,.015);
}
