export const TEST_CIRCUIT = {
  trackId: 'track01',
  selectionName: 'TEST TRACK',
  number: '01',
  name: 'TEST CIRCUIT',
  description: '기본 주행 테스트',
  width: 8.5,
  difficulty: 3,
  available: true,
  sampleCount: 440,
  controlPoints: [
    [0, 0], [0, 48], [8, 76], [31, 92], [61, 90], [78, 68],
    [75, 44], [55, 27], [40, 12], [47, -10], [68, -34],
    [68, -56], [48, -72], [22, -72], [4, -55], [0, -29]
  ],
  startPosition: [0, 0.018, 0],
  startHeading: null,
  checkpoints: [0.25, 0.5, 0.75],
  environmentType: 'proving_ground',
  environmentConfig: {
    curbs: [[35,122],[153,225],[263,332],[351,394]],
    rubber: [[33,106,-1.1],[106,163,.85],[163,218,1.05],[248,293,-1.2],[324,388,.95]],
    rails: [[35,143,-1,7.85],[151,250,-1,7.85],[270,360,-1,7.85],[6,51,1,8]],
    paddock: [-16, 17.5],
    gantry: [0, 0, 0],
  },
};
