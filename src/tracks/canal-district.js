export const CANAL_DISTRICT = {
  trackId: 'track05-canal-loop',
  selectionName: 'VILLAGE CANAL',
  number: '05',
  name: 'CANAL DISTRICT',
  description: '운하 마을 · 돌다리 두 곳과 5개 코너',
  width: 11,
  widthProfile: [[0,11],[1600,11]],
  targetLength: 1600,
  speedKph: 120,
  difficulty: 3,
  available: true,
  sampleCount: 1440,
  // The lower straight runs west, then turns through an offset pentagonal loop.
  controlPoints: [
    [0,0],[-62,0],[-105,0],[-143,14],[-160,47],[-161,112],
    [-162,181],[-157,224],[-128,254],[-80,263],[0,264],[89,265],
    [151,267],[188,257],[207,226],[219,173],[226,146],[244,107],
    [248,69],[231,33],[195,10],[141,0],[81,0],[37,0],
  ],
  heightAt(x) {
    const u=Math.abs(x-35)/24;
    return u<1 ? .82*(1+Math.cos(Math.PI*u)) : 0;
  },
  elevation: true,
  startPosition: [0,.018,0],
  startHeading: null,
  checkpoints: [.25,.50,.75],
  strictTiming: true,
  environmentType: 'canal',
  environmentConfig: {
    gantry: [0,0,-Math.PI/2],
    rails: [],
    rubber: [[130,181,-.55],[437,485,.55],[823,865,-.55],[1098,1139,.55],[1260,1300,-.55]],
  },
};
