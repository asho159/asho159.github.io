import {WORLD_CIRCUITS,worldCircuitEnvironment} from './world-circuits.js?v=27';
import {circuitCategory,F1_METADATA} from './circuit-catalog.js?v=93';
import {createPitLane} from '../pit-lane.js?v=25';
import {CANAL_DISTRICT} from './canal-district.js';
import {TEST_CIRCUIT} from './test-circuit.js?v=25';
import {SCUD_FLOW} from './scud-flow.js';
import {MONZA} from './monza.js';
import {SPA_FRANCORCHAMPS} from './spa-francorchamps.js';
import {YEONGGWANG} from './yeonggwang.js?v=47';
import {RED_BULL_RING} from './red-bull-ring.js';
import {HARBOR_SPRINT,RIDGE_FLOW} from './scud-originals.js';

export function createCourses(T, selectedIds = null) {
  const tracks=typeof __YG_BUILD__!=='undefined'?[YEONGGWANG,HARBOR_SPRINT,RIDGE_FLOW]:[YEONGGWANG,HARBOR_SPRINT,RIDGE_FLOW,TEST_CIRCUIT,SCUD_FLOW,MONZA,SPA_FRANCORCHAMPS,RED_BULL_RING,CANAL_DISTRICT,...WORLD_CIRCUITS];
  return tracks.filter(track => track.available && (!selectedIds || selectedIds.includes(track.trackId))).map(track => {
    const controls = track.controlPoints.map(([x, z, y=0]) => new T.Vector3(x, track.stationHeight?0:y, z));
    const curve = new T.CatmullRomCurve3(controls, true);
    // Keep track 01's original arc-length lookup and sample positions.
    if (track.strictTiming) curve.arcLengthDivisions = track.sampleCount * 5;
    if (track.heightAt) {
      const scale = track.targetLength / curve.getLength();
      for (const point of controls) point.multiplyScalar(scale);
      curve.updateArcLengths();
    }
    const length = track.reportedLength ?? curve.getLength();
    const widthProfile = track.widthProfile;
    let widthSegment = 0;
    const points = Array.from({length: track.sampleCount}, (_, i) => {
      const fraction = i / track.sampleCount;
      const sampled=track.controlShift?(fraction+track.controlShift/length)%1:fraction;
      const {x, y, z} = curve.getPointAt(sampled);
      const tangent = curve.getTangentAt(sampled);
      const {x:dx, z:dz} = tangent.setY(0).normalize();
      if (!widthProfile) return {x, z, dx, dz};
      const distance = fraction * length;
      while (widthSegment < widthProfile.length - 2 && distance > widthProfile[widthSegment + 1][0]) widthSegment++;
      const [from, fromWidth] = widthProfile[widthSegment];
      const [to, toWidth] = widthProfile[widthSegment + 1];
      const width = fromWidth + (toWidth - fromWidth) * (distance - from) / (to - from);
      return track.elevation ? {x, y:track.stationHeight?.(sampled*length)??track.heightAt?.(x,z)??y, z, dx, dz, halfWidth:width / 2} : {x, z, dx, dz, halfWidth:width / 2};
    });
    const course={...track,category:circuitCategory(track),circuitInfo:track.circuitInfo??F1_METADATA[track.trackId],length,points};
    if(typeof __YG_BUILD__==='undefined'&&track.worldScenery){
      const start=points[0];
      course.startPosition=[start.x,.018,start.z];
      course.environmentConfig=worldCircuitEnvironment(track,points,length);
    }
    if(track.startingGrid){
      const {firstRow,spacing,rows}=track.startingGrid;
      const laneCenter=track.width/4;
      course.gridSlots=Array.from({length:rows},(_,row)=>{
        const distance=length-firstRow-row*spacing;
        const q=curve.getPointAt(distance/length),t=curve.getTangentAt(distance/length);
        const heading=Math.atan2(t.x,t.z),dx=Math.sin(heading),dz=Math.cos(heading);
        return [-laneCenter,laneCenter].map(offset=>({
          x:q.x+offset*dz,z:q.z-offset*dx,y:q.y,heading,
        }));
      }).flat();
      const [first]=course.gridSlots;
      course.startPosition=[first.x,track.startPosition[1],first.z];
      course.startHeading=first.heading;
    }
    if(track.noOvertaking)course.noOvertaking=track.noOvertaking.map(([x,z])=>points.reduce(
      (best,p,i)=>(p.x-x)**2+(p.z-z)**2<(points[best].x-x)**2+(points[best].z-z)**2?i:best,0));
    return {...course,pitLane:createPitLane(T,course)};
  });
}
