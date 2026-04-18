import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { I18nService } from "nestjs-i18n";
import { RedisService } from "src/db/redis/redis.service";
import { APP_LOGGER, type AppLogger, type ContextLogger } from 'src/common/logger/app-logger.interface';

export type ResetPasswordAttemptCheckResult = {
    isBlocked: boolean;
    message?: string;
    remainingTimeSeconds?: number;
}

@Injectable()
export class ResetPasswordAttemptService {
    private readonly ATTEMPT_LIMIT: number;
    private readonly TTL_SECONDS: number;
    private readonly logger: ContextLogger;

    constructor(
        private readonly redisService: RedisService,
        private readonly i18n: I18nService,
        configService: ConfigService,
        @Inject(APP_LOGGER) appLogger: AppLogger
    ) {
        this.ATTEMPT_LIMIT = parseInt(configService.get<string>("RESET_PASSWORD_MAX_ATTEMPTS") || "") || 50;
        const blockDurationMinutes = parseInt(configService.get<string>("RESET_PASSWORD_BLOCK_DURATION_MINUTES") || "") || 3600;
        this.TTL_SECONDS = Math.ceil(blockDurationMinutes * 60);

        this.logger = appLogger.createContextLogger(ResetPasswordAttemptService.name);
    }

    public async isBlocked(ipAddress: string): Promise<ResetPasswordAttemptCheckResult> {
        const client = this.redisService.getClient();
        const key = `reset_password_attempts:${ipAddress}`;

        const attempts = await client.get(key);
        const attemptCount = attempts ? parseInt(attempts, 10) : 0;

        if (attemptCount >= this.ATTEMPT_LIMIT) {
            const ttl = await client.ttl(key);
            const remainingSeconds = ttl > 0 ? ttl : this.TTL_SECONDS;
            const remainingMinutes = Math.ceil(remainingSeconds / 60);
            this.logger.warn(`Reset password attempt limit reached. IP: ${ipAddress}, Remaining minutes: ${remainingMinutes}`);

            return {
                isBlocked: true,
                message: this.i18n.t("auth.error.tooManyResetPasswordAttempts", {
                    args: { count: remainingMinutes }
                }),
                remainingTimeSeconds: remainingSeconds
            };
        }

        return { isBlocked: false };
    }

    public async recordFailedAttempt(ipAddress: string): Promise<void> {
        const client = this.redisService.getClient();
        const key = `reset_password_attempts:${ipAddress}`;

        this.logger.debug(`Recording failed reset password attempt. IP: ${ipAddress}`);

        await client.incr(key);
        await client.expire(key, this.TTL_SECONDS);
    }

    public async getAttempts(ipAddress: string): Promise<number> {
        const client = this.redisService.getClient();
        const key = `reset_password_attempts:${ipAddress}`;

        const count = await client.get(key);
        return count ? parseInt(count, 10) : 0;
    }
}