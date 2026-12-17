import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
export function localDB(){
  const db=new DatabaseSync(':memory:');
  for(const path of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+path,'utf8'));
  return {db,prepare(sql){
    const q=db.prepare(sql);
    return {bind(...args){return {first:()=>q.get(...args),run:()=>q.run(...args),all:()=>({results:q.all(...args)})}}};
  },batch:list=>list.map(q=>q.all())};
}
