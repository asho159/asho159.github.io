import {sqliteTable,text,integer,primaryKey,index} from 'drizzle-orm/sqlite-core';
export const members=sqliteTable('members',{
 id:text().primaryKey(), nickname:text().notNull(), normalized:text().unique().notNull(),
 token:text().notNull().unique(), created:integer().notNull()
});
export const leaders=sqliteTable('leaders',{
 board:text().notNull(),member:text().notNull().references(()=>members.id),
 ms:integer().notNull(),penalty:integer().notNull(),stamp:integer().notNull()
},t=>[primaryKey({columns:[t.board,t.member]}),index('leader_order').on(t.board,t.ms,t.stamp,t.member)]);
export const attempts=sqliteTable('attempts',{key:text().primaryKey(),count:integer().notNull(),expires:integer().notNull()});
export const runs=sqliteTable('runs',{id:text().primaryKey(),member:text().notNull(),board:text().notNull(),started:integer().notNull()});
export const credentials=sqliteTable('credentials',{
 member:text().primaryKey().references(()=>members.id),
 login:text().notNull().unique(), salt:text().notNull(), passwordHash:text('password_hash').notNull()
});
export const sessions=sqliteTable('sessions',{
 token:text().primaryKey(),member:text().notNull().references(()=>members.id),expires:integer().notNull()
},t=>[index('session_member').on(t.member)]);
