import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import path, { join } from 'path';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Joi from 'joi';
import { AcceptLanguageResolver, I18nModule } from 'nestjs-i18n';
import { WinstonModule } from 'nest-winston';
import { createLoggerConfig } from './common/logger/logger.config';
import { AppLoggerModule } from './common/logger/app-logger.module';
import { DatabaseModule } from './db/database.module';
import { RedisModule } from './db/redis/redis.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { AuthModule } from './modules/auth/auth.module';
import { BoardsModule } from './modules/boards/boards.module';
import { UserModule } from './modules/user/user.module';

@Module({
  imports: [
    ConfigModule.forRoot({
        isGlobal: true,
        envFilePath: process.env.NODE_ENV === 'test' ? '.env.test' : '.env',
        validationSchema: Joi.object({
            NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
            PORT: Joi.number().default(3000),
            APP_URL: Joi.string().default('http://localhost:3000'),
            DATABASE_URL: Joi.string().required(),
            REDIS_URL: Joi.string().required(),
            JWT_ACCESS_SECRET: Joi.string().required(),
            JWT_ACCESS_EXPIRES_IN: Joi.string().required(),
            JWT_REFRESH_SECRET: Joi.string().required(),
            JWT_REFRESH_EXPIRES_IN: Joi.string().required(),
            LOG_DIR: Joi.string().optional(),
            LOG_TO_FILE: Joi.boolean().default(false),
            EMAIL_SERVICE_API_KEY: Joi.string().required(),
            ACCOUNT_VERIFICATION_EMAIL_FROM: Joi.string().required(),
            PASSWORD_RESET_EMAIL_FROM: Joi.string().required(),
            MAX_LOGIN_ATTEMPTS_BY_EMAIL_AND_IP: Joi.number().default(10),
            LOGIN_ATTEMPT_BLOCK_DURATION: Joi.number().default(100),
            EMAIL_IP_LOGIN_BLOCK_DURATION_MINUTES: Joi.number().default(720),
            IP_LOGIN_BLOCK_DURATION_MINUTES: Joi.number().default(50),
            RESET_PASSWORD_BLOCK_DURATION_MINUTES: Joi.number().default(720)
        })
    }),
    I18nModule.forRoot({
        fallbackLanguage: 'cs',
        loaderOptions: {
            path: process.env.NODE_ENV !== 'production'
                ? path.resolve(process.cwd(), 'src', 'i18n')
                : path.resolve(process.cwd(), 'dist', 'i18n'),
            watch: process.env.NODE_ENV !== 'production'
        },
        resolvers: [
            AcceptLanguageResolver
        ]
    }),
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const nodeEnv = configService.get<string>('NODE_ENV') ?? 'development';
        const isProduction = nodeEnv === 'production';

        return {
          autoSchemaFile: join(process.cwd(), 'src/schema.gql'),
          graphiql: !isProduction,
          introspection: !isProduction,
          context: ({ req, res }) => ({ req, res })
        };
      }
    }),
    WinstonModule.forRoot(createLoggerConfig()),
    AppLoggerModule,
    DatabaseModule,
    RedisModule,
    AuthModule,
    UserModule,
    BoardsModule
  ],
  providers: [
    {
        provide: 'APP_FILTER',
        useClass: GlobalExceptionFilter
    },
    {
        provide: 'APP_FILTER',
        useClass: HttpExceptionFilter
    }
  ]
})
export class AppModule {}
