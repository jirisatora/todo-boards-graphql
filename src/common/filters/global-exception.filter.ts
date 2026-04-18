import {
    Catch,
    ArgumentsHost,
    HttpStatus,
    Inject,
} from '@nestjs/common';
import { GqlArgumentsHost, GqlExceptionFilter } from '@nestjs/graphql';
import { GraphQLError } from 'graphql';
import { I18nContext } from 'nestjs-i18n';
import { APP_LOGGER, type AppLogger, ContextLogger } from '../logger/app-logger.interface';

@Catch()
export class GlobalExceptionFilter implements GqlExceptionFilter {
    private readonly logger: ContextLogger;

    constructor(@Inject(APP_LOGGER) appLogger: AppLogger) {
        this.logger = appLogger.createContextLogger(GlobalExceptionFilter.name);
    }

    catch(exception: unknown, host: ArgumentsHost) {
        const gqlHost = GqlArgumentsHost.create(host);
        const request = gqlHost.getContext()?.req;
        const i18n = I18nContext.current(host);

        const method = request?.method ?? 'UNKNOWN_METHOD';
        const url = request?.originalUrl ?? request?.url ?? 'UNKNOWN_URL';

        if (exception instanceof Error) {
            this.logger.error(`Unhandled exception during ${method} ${url}:`, exception);
        } else {
            this.logger.error(`Unhandled non-error exception during ${method} ${url}: ${String(exception)}`);
        }

        const status = HttpStatus.INTERNAL_SERVER_ERROR;
        const errorMessage = i18n?.t('error.generalError') ?? 'An unexpected error occurred.';

        return new GraphQLError(errorMessage, {
            extensions: {
            statusCode: status,
            errorMessage: errorMessage
            }
        });
    }
}
