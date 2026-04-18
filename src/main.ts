import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { createGlobalValidationPipe } from './common/utils/validation-pipe.util';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(createGlobalValidationPipe());
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
