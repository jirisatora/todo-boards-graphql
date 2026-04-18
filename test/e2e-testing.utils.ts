import { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { EntityManager } from "@mikro-orm/postgresql";
import { AppModule } from "../src/app.module";
import { createGlobalValidationPipe } from '../src/common/utils/validation-pipe.util';

export async function createTestApp(): Promise<NestExpressApplication> {
    let app: NestExpressApplication | undefined;

    try {
        const moduleFixture = await Test.createTestingModule({
            imports: [AppModule]
        }).compile();

        app = moduleFixture.createNestApplication<NestExpressApplication>();
        app.useGlobalPipes(createGlobalValidationPipe());
        await app.init();

        return app;
    } catch (error) {
        if (app) {
            await app.close();
        }

        const message = error instanceof Error ? error.message : String(error);
        throw new Error(
            `Failed to bootstrap e2e application. Ensure test infrastructure is running and reachable (Postgres on 127.0.0.1:5432, Redis on 127.0.0.1:6379) and that database todo_boards_test exists. Original error: ${message}`
        );
    }
}

export async function cleanupDatabase(app: NestExpressApplication): Promise<void> {
    const em = app.get(EntityManager);

    const tables = await em.getConnection().execute<{ tablename: string }[]>(
        `
            SELECT tablename
            FROM pg_tables
            WHERE schemaname = 'public'
              AND tablename <> 'mikro_orm_migrations'
        `
    );

    if (tables.length === 0) {
        return;
    }

    const tableNames = tables
        .map(({ tablename }) => `"public"."${tablename}"`)
        .join(", ");

    await em.getConnection().execute(
        `TRUNCATE TABLE ${tableNames} RESTART IDENTITY CASCADE;`
    );
}