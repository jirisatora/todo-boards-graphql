import { Global, Module } from '@nestjs/common';
import { APP_LOGGER } from './app-logger.interface';
import { WinstonAppLogger } from './winston-app-logger.service';

@Global()
@Module({
    providers: [
        WinstonAppLogger,
        {
            provide: APP_LOGGER,
            useExisting: WinstonAppLogger,
        },
    ],
    exports: [APP_LOGGER],
})
export class AppLoggerModule {}
