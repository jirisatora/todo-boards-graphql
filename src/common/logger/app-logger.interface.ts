export interface ContextLogger {
    log(message: string): void;
    error(message: string, error?: string | Error): void;
    warn(message: string): void;
    debug(message: string): void;
    verbose(message: string): void;
}

export interface AppLogger {
    log(message: string, context?: string): void;
    error(message: string, error?: string | Error, context?: string): void;
    warn(message: string, context?: string): void;
    debug(message: string, context?: string): void;
    verbose(message: string, context?: string): void;
    createContextLogger(context: string): ContextLogger;
}

export const APP_LOGGER = Symbol('APP_LOGGER');
