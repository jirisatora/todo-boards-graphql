import { WinstonModuleOptions } from 'nest-winston';
import * as winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';

export const createLoggerConfig = (): WinstonModuleOptions => {
    const logDir = process.env.LOG_DIR;
    const isDevelopment = process.env.NODE_ENV === "development";
    const isTest = process.env.NODE_ENV === "test";

    const consoleFormat = winston.format.combine(
        winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
        winston.format.colorize({ all: true }),
        winston.format.printf(({ timestamp, level, message, context, trace, stack }) => {
            const contextStr = context ? `[${context}]` : "";
            const traceValue = trace ?? stack;
            const traceText = Array.isArray(traceValue) ? traceValue.join('\n') : traceValue;
            const traceStr = traceText ? `\n${traceText}` : "";
            return `${timestamp} ${level} ${contextStr} ${message}${traceStr}`;
        }),
    );
    const fileFormat = winston.format.combine(
        winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
        winston.format.errors({ stack: true }),
        winston.format.json(),
    );

    const transports: winston.transport[] = [
        new winston.transports.Console({
            format: (isDevelopment || isTest) ? consoleFormat : fileFormat,
            level: (isDevelopment || isTest) ? "debug" : "info",
        }),
    ];

    if ((!isDevelopment && !isTest) || process.env.LOG_TO_FILE === "true") {
        if (!logDir) {
            throw new Error("LOG_DIR environment variable must be set when LOG_TO_FILE is true or in production mode.");
        }

        transports.push(
            new DailyRotateFile({
                level: "info",
                dirname: logDir,
                filename: "todo-boards-%DATE%.log",
                datePattern: "YYYY-MM-DD",
                maxSize: "20m",
                maxFiles: "14d",
                format: fileFormat,
            }),
        );
    }

    return {
        transports,
        exitOnError: false
    };
};
