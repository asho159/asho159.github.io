// Circuit names and reference lengths from bacinger/f1-circuits, MIT.
// Names and lengths were checked against the existing Monza and Spa definitions.
export const F1_METADATA={
  "track03": {
    "name": "Autodromo Nazionale Monza",
    "sourceId": "it-1922",
    "referenceLength": 5793,
    "source": "https://github.com/bacinger/f1-circuits/blob/master/circuits/it-1922.geojson",
    "sha": "648f8dd7b8ff686d686301036b1daa7f3b1c36c1"
  },
  "track06-red-bull-ring": {
    name: "Red Bull Ring · Spielberg",
    referenceLength: 4318,
    source: "https://www.openstreetmap.org/relation/5309181",
  },
  "track04": {
    "name": "Circuit de Spa-Francorchamps",
    "sourceId": "be-1925",
    "referenceLength": 7004,
    "source": "https://github.com/bacinger/f1-circuits/blob/master/circuits/be-1925.geojson",
    "sha": "f063a30add10634b6138126def498484237e53c3"
  }
};

export const CIRCUIT_CATEGORIES={f1:'F1 CIRCUITS',scud:'SCUD CIRCUITS'};

export function circuitCategory(course){
  return course.category??(course.grandPrixPerformance?'f1':'scud');
}

export function circuitName(course){
  return course.selectionName??course.name;
}

export function circuitsInCategory(courses,category){
  return courses.filter(course=>circuitCategory(course)===category);
}
