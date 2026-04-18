import { Inject, Injectable } from '@nestjs/common';
import type { LoggerService } from '@nestjs/common';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { AppLogger, ContextLogger } from './app-logger.interface';

const toTraceString = (error?: string | Error): string | undefined => {
    if (!error) {
        return undefined;
    }

    if (typeof error === 'string') {
        return error;
    }

    return error.stack ?? error.message;
};

class WinstonContextLogger implements ContextLogger {
    constructor(private readonly logger: LoggerService, private readonly context: string) {}

    log(message: string): void {
        this.logger.log(message, this.context);
    }

    error(message: string, error?: string | Error): void {
        const traceString = toTraceString(error);
        this.logger.error(message, traceString, this.context);
    }

    warn(message: string): void {
        this.logger.warn(message, this.context);
    }

    debug(message: string): void {
        this.logger.debug?.(message, this.context);
    }

    verbose(message: string): void {
        this.logger.verbose?.(message, this.context);
    }
}

@Injectable()
export class WinstonAppLogger implements AppLogger {
    constructor(
        @Inject(WINSTON_MODULE_NEST_PROVIDER)
        private readonly logger: LoggerService,
    ) {}

    log(message: string, context?: string): void {
        this.logger.log(message, context);
    }

    error(message: string, error?: string | Error, context?: string): void {
        const traceString = toTraceString(error);
        this.logger.error(message, traceString, context);
    }

    warn(message: string, context?: string): void {
        this.logger.warn(message, context);
    }

    debug(message: string, context?: string): void {
        this.logger.debug?.(message, context);
    }

    verbose(message: string, context?: string): void {
        this.logger.verbose?.(message, context);
    }

    createContextLogger(context: string): ContextLogger {
        return new WinstonContextLogger(this.logger, context);
    }
}
