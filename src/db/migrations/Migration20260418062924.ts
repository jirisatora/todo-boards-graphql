import { Migration } from '@mikro-orm/migrations';

export class Migration20260418062924 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table "users" ("id" serial primary key, "user_name" varchar(30) not null, "email" varchar(255) not null, "email_verified" boolean not null default false, "password_hash" varchar(255) not null);`);
    this.addSql(`alter table "users" add constraint "users_user_name_unique" unique ("user_name");`);
    this.addSql(`alter table "users" add constraint "users_email_unique" unique ("email");`);

    this.addSql(`create table "refresh_tokens" ("id" serial primary key, "token_hash" varchar(255) not null, "expires_at" timestamptz not null, "user_id" int not null);`);
    this.addSql(`alter table "refresh_tokens" add constraint "refresh_tokens_user_id_unique" unique ("user_id");`);

    this.addSql(`create table "password_reset_tokens" ("id" serial primary key, "token" varchar(255) not null, "expires_at" timestamptz not null, "user_id" int not null);`);
    this.addSql(`alter table "password_reset_tokens" add constraint "password_reset_tokens_user_id_unique" unique ("user_id");`);

    this.addSql(`create table "email_verification_tokens" ("id" serial primary key, "token" varchar(255) not null, "expires_at" timestamptz not null, "user_id" int not null);`);
    this.addSql(`alter table "email_verification_tokens" add constraint "email_verification_tokens_user_id_unique" unique ("user_id");`);

    this.addSql(`create table "boards" ("id" serial primary key, "name" varchar(255) not null, "owner_id" int not null);`);

    this.addSql(`create table "todos" ("id" serial primary key, "name" varchar(255) not null, "description" text not null, "done" boolean not null default false, "board_id" int not null);`);

    this.addSql(`alter table "refresh_tokens" add constraint "refresh_tokens_user_id_foreign" foreign key ("user_id") references "users" ("id") on update cascade on delete cascade;`);

    this.addSql(`alter table "password_reset_tokens" add constraint "password_reset_tokens_user_id_foreign" foreign key ("user_id") references "users" ("id") on update cascade on delete cascade;`);

    this.addSql(`alter table "email_verification_tokens" add constraint "email_verification_tokens_user_id_foreign" foreign key ("user_id") references "users" ("id") on update cascade on delete cascade;`);

    this.addSql(`alter table "boards" add constraint "boards_owner_id_foreign" foreign key ("owner_id") references "users" ("id") on update cascade;`);

    this.addSql(`alter table "todos" add constraint "todos_board_id_foreign" foreign key ("board_id") references "boards" ("id") on update cascade;`);
  }

}
