// Share the seated driver's buffers and materials. Only the transforms are independent.
export function createStandby(T,scene,car){
  const seated=car.getObjectByName('SCUD articulated driver GLB');
  if(!seated)return {update(){}};
  const root=new T.Group(),chest=new T.Group();
  root.name='SCUD paddock driver';root.visible=false;
  root.position.set(1.02,0,-.34);root.rotation.y=.015;root.scale.setScalar(1.13);
  scene.add(root);root.add(chest);chest.position.y=.829;
  function part(name,parent=root){
    const source=seated.children.find(o=>(o.userData.name||o.name)===name);
    const o=source.clone();
    o.visible=true;o.position.set(0,0,0);o.rotation.set(0,0,0);o.scale.setScalar(1);
    parent.add(o);return o;
  }
  part('Paddock',chest);
  const head=part('Helmet',chest);
  head.position.set(0,.571,.018);
  const V=T.Vector3,up=new V(0,1,0);
  function link(name,a,b,parent){
    const o=part(name,parent),axis=b.clone().sub(a);
    o.position.lerpVectors(a,b,.5);o.scale.y=axis.length();
    if(/Thigh|Shin/.test(name))o.scale.x=o.scale.z =name.startsWith("Thigh")?1.31:1.31;
    o.quaternion.setFromUnitVectors(up,axis.normalize());
    return o;
  }
  const arms=[];
  for(const s of [-1,1]){
    const id=s<0?'.L':'.R';
    const hip=new V(s*.069,.798,.01),knee=new V(s*.080,.44,.018),foot=new V(s*.087,.056,0);
    link('Thigh'+id,hip,knee);link('Shin'+id,knee,foot);
    const joint=part('Knee'+id);joint.position.copy(knee);joint.scale.set(1.27,1.25,1.14);
    const shoe=part('Shoe'+id);
    shoe.scale.set(1.27,1.17,1.54);shoe.position.set(foot.x,.0385,foot.z+.034);shoe.rotation.y=s*.16;
    const shadow=new T.Mesh(new T.CircleGeometry(.1,18),new T.MeshBasicMaterial({color:0x131722,transparent:true,opacity:.24,depthWrite:false}));
    shadow.rotation.x=-Math.PI/2;shadow.scale.set(.65,1.19,1);
    shadow.position.set(foot.x,.002,foot.z+.054);root.add(shadow);
    const arm=new T.Group();chest.add(arm);arms.push(arm);
    arm.position.set(s*.16,.338,0);
    const elbow=new V(s*.042,-.27,-.018),wrist=new V(s*.034,-.498,.025);
    const upper=link('Upper'+id,new V(),elbow,arm);
    upper.quaternion.setFromUnitVectors(new V(0,-1,0),elbow.clone().normalize());
    upper.rotateZ(Math.PI);
    upper.scale.x=upper.scale.z=1.30;
    const forearm=link('Forearm'+id,elbow,wrist,arm);
    forearm.scale.x=forearm.scale.z=1.22;
    const jointArm=part('Elbow'+id,arm);jointArm.position.copy(elbow);jointArm.scale.setScalar(1.29);
    const hand=part('Glove'+id,arm);
    hand.rotation.set(2.54,-s*.42,-s*.11);
    hand.position.copy(wrist).sub(new V(0,-.036,-.054).applyQuaternion(hand.quaternion));
  }
  return {root,update(visible,t){
    root.visible=visible;
    if(!visible)return;
    chest.position.y=.829+.003*Math.sin(t*2.3);
    chest.rotation.z=.019+.012*Math.sin(t*.86);
    head.rotation.set(.025+.025*Math.sin(t*1.25),.02+.08*Math.sin(t*.75),-.025);
    arms.forEach((o,i)=>o.rotation.x=.014*Math.sin(t*1.17+i*.35));
  }};
}
