import { Migration } from '@mikro-orm/migrations';

export class Migration20260418080823 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table "tags" ("id" serial primary key, "name" varchar(64) not null, "board_id" int not null);`);

    this.addSql(`create table "todos_tags" ("todo_id" int not null, "tag_id" int not null, constraint "todos_tags_pkey" primary key ("todo_id", "tag_id"));`);

    this.addSql(`alter table "tags" add constraint "tags_board_id_foreign" foreign key ("board_id") references "boards" ("id") on update cascade on delete cascade;`);

    this.addSql(`alter table "todos_tags" add constraint "todos_tags_todo_id_foreign" foreign key ("todo_id") references "todos" ("id") on update cascade on delete cascade;`);
    this.addSql(`alter table "todos_tags" add constraint "todos_tags_tag_id_foreign" foreign key ("tag_id") references "tags" ("id") on update cascade on delete cascade;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table "todos_tags" drop constraint "todos_tags_tag_id_foreign";`);

    this.addSql(`drop table if exists "tags" cascade;`);

    this.addSql(`drop table if exists "todos_tags" cascade;`);
  }

}
