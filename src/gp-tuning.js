export const DEFAULT_LINE={apexDelay:0,widthScale:1,brakeScale:1,preview:.34};
export const DEFAULT_TRAFFIC={follow:1,commit:1,cornerReserve:0};
// Selected by model/tune-grand-prix.mjs using separate flying-lap and grid runs.
export const GP_TUNING={
  track03:{
    line:{apexDelay:2,widthScale:.64,brakeScale:.90,preview:.42},
    traffic:{follow:1.28,commit:.93,cornerReserve:.045},
  },
  track04:{
    line:DEFAULT_LINE,
    traffic:{follow:1.10,commit:.93},
  },
};
