import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';
import { I18nContext } from 'nestjs-i18n';

type ValidationErrorsMap = Record<string, string>;

export function createGlobalValidationPipe(): ValidationPipe {
    return new ValidationPipe({
        transform: true,
        whitelist: true,
        stopAtFirstError: true,
        exceptionFactory: (errors: ValidationError[]) => {
            return new BadRequestException({
                errors: mapValidationErrors(errors),
            });
        },
    });
}

function mapValidationErrors(errors: ValidationError[]): ValidationErrorsMap {
    const result: ValidationErrorsMap = {};

    for (const error of errors) {
        collectValidationErrors(error, result);
    }

    return result;
}

function collectValidationErrors(error: ValidationError, result: ValidationErrorsMap): void {
    const firstConstraint = getFirstConstraint(error);

    if (firstConstraint && !(error.property in result)) {
        result[error.property] = translateValidationMessage(firstConstraint);
    }

    for (const child of error.children ?? []) {
        collectValidationErrors(child, result);
    }
}

function getFirstConstraint(error: ValidationError): string | undefined {
    if (!error.constraints) {
        return undefined;
    }

    return Object.values(error.constraints).find(
        (constraint): constraint is string => typeof constraint === 'string',
    );
}

function translateValidationMessage(message: string): string {
    const separatorIndex = message.indexOf('|');
    const translationKey = separatorIndex >= 0 ? message.slice(0, separatorIndex) : message;
    const rawArgs = separatorIndex >= 0 ? message.slice(separatorIndex + 1) : undefined;
    const i18n = I18nContext.current();

    if (!i18n) {
        return translationKey;
    }

    if (!rawArgs) {
        const translated = i18n.t(translationKey);
        return typeof translated === 'string' ? translated : translationKey;
    }

    try {
        const parsedArgs = JSON.parse(rawArgs) as Record<string, unknown>;
        const translated = i18n.t(translationKey, { args: parsedArgs });

        return typeof translated === 'string' ? translated : translationKey;
    } catch {
        const translated = i18n.t(translationKey);
        return typeof translated === 'string' ? translated : translationKey;
    }
}