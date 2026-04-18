import { ArgumentsHost, BadRequestException, Catch, HttpException, HttpStatus, Inject } from "@nestjs/common";
import { I18nService } from "nestjs-i18n";
import { HttpError } from "http-errors";
import { APP_LOGGER, type AppLogger, ContextLogger } from '../logger/app-logger.interface';
import { GqlArgumentsHost, GqlExceptionFilter } from "@nestjs/graphql";
import { GraphQLError } from "graphql";

@Catch(HttpException, HttpError)
export class HttpExceptionFilter implements GqlExceptionFilter {
    private readonly logger: ContextLogger;

    constructor(
        private readonly i18n: I18nService,
        @Inject(APP_LOGGER) appLogger: AppLogger
    ) {
        this.logger = appLogger.createContextLogger(HttpExceptionFilter.name);
    }

    catch(exception: HttpException | HttpError, host: ArgumentsHost) {
        const gqlHost = GqlArgumentsHost.create(host);
        const request = gqlHost.getContext()?.req;

        const isHttpError = this.isHttpError(exception);
        const status = isHttpError ? exception.statusCode : exception.getStatus();
        const errorMessage = this.getErrorMessage(status, isHttpError ? "" : exception.getResponse());

        if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
            const method = request?.method ?? 'UNKNOWN_METHOD';
            const url = request?.originalUrl ?? request?.url ?? 'UNKNOWN_URL';

            if (exception instanceof Error) {
                this.logger.error(`Internal server error during ${method} ${url}`, exception);
            } else {
                this.logger.error(`Internal server error during ${method} ${url}: ${String(exception)}`);
            }
        }

        const responseData: Record<string, unknown> = {
            statusCode: status,
            errorMessage: errorMessage
        };

        if (exception instanceof BadRequestException) {
            const response = exception.getResponse();
            if (typeof response === 'object' && response["errors"]) {
                responseData["validationErrors"] = response["errors"];
            }
        }

        return new GraphQLError(errorMessage, {
            extensions: responseData
        });
    }

    private getErrorMessage(status: number, response: string | object): string {
        if (typeof response === 'object' && response !== null) {
            if (typeof response["errorMessage"] === 'string') {
                return response["errorMessage"];
            }

            if (typeof response["message"] === 'string') {
                return response["message"];
            }

            return this.getDefaultErrorMessage(status);
        } else {
            return this.getDefaultErrorMessage(status);
        }
    }

    private getDefaultErrorMessage(status: number): string {
        switch (status) {
            case HttpStatus.FORBIDDEN:
                return this.i18n.t("error.accessDenied");
            case HttpStatus.UNAUTHORIZED:
                return this.i18n.t("error.accessDenied");
            case HttpStatus.NOT_FOUND:
                return this.i18n.t("error.notFound");
            case HttpStatus.BAD_REQUEST:
                return this.i18n.t("error.validationFailed");
            default:
                return this.i18n.t("error.generalError");
        }
    }

    private isHttpError(exception: any): exception is HttpError {
        return exception && typeof exception.statusCode === 'number' && !(exception instanceof HttpException);
    }
}