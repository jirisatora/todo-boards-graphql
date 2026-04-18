import { Inject, Injectable } from '@nestjs/common';
import { RedisService } from 'src/db/redis/redis.service';
import { I18nService } from 'nestjs-i18n';
import { ConfigService } from '@nestjs/config';
import { APP_LOGGER, type AppLogger, type ContextLogger } from 'src/common/logger/app-logger.interface';

export type LoginAttemptCheckResult = {
    isBlocked: boolean;
    reason?: 'email_ip_limit' | 'ip_limit';
    message?: string;
    remainingTimeSeconds?: number;
};

@Injectable()
export class LoginAttemptService {
    private readonly EMAIL_IP_ATTEMPT_LIMIT: number;
    private readonly EMAIL_IP_TTL_SECONDS: number;

    private readonly IP_ATTEMPT_LIMIT: number;
    private readonly IP_TTL_SECONDS: number;

    private readonly logger: ContextLogger;

    constructor(
        private readonly redisService: RedisService,
        private readonly i18n: I18nService,
        configService: ConfigService,
        @Inject(APP_LOGGER) appLogger: AppLogger
    ) {
        this.EMAIL_IP_ATTEMPT_LIMIT = parseInt(configService.get<string>("MAX_LOGIN_ATTEMPTS_BY_EMAIL_AND_IP") || "") || 10;
        const emailIpBlockDurationMinutes = parseInt(configService.get<string>("EMAIL_IP_LOGIN_BLOCK_DURATION_MINUTES") || "") || 720;
        this.EMAIL_IP_TTL_SECONDS = Math.ceil(emailIpBlockDurationMinutes * 60);

        this.IP_ATTEMPT_LIMIT = parseInt(configService.get<string>("MAX_LOGIN_ATTEMPTS_BY_IP") || "") || 100;
        const ipBlockDurationMinutes = parseInt(configService.get<string>("IP_LOGIN_BLOCK_DURATION_MINUTES") || "") || 720;
        this.IP_TTL_SECONDS = Math.ceil(ipBlockDurationMinutes * 60);

        this.logger = appLogger.createContextLogger(LoginAttemptService.name);
    }

    public async checkLoginAttempt(email: string, ipAddress: string): Promise<LoginAttemptCheckResult> {
        const client = this.redisService.getClient();
        const emailLower = email.trim().toLowerCase();

        const emailIpKey = `login_attempts:${emailLower}:${ipAddress}`;
        const emailIpAttempts = await client.get(emailIpKey);
        const emailIpCount = emailIpAttempts ? parseInt(emailIpAttempts, 10) : 0;

        if (emailIpCount >= this.EMAIL_IP_ATTEMPT_LIMIT) {
            const ttl = await client.ttl(emailIpKey);
            const remainingSeconds = ttl > 0 ? ttl : this.EMAIL_IP_TTL_SECONDS;
            const remainingMinutes = Math.ceil(remainingSeconds / 60);
            this.logger.warn(`Email/IP login attempt limit reached. Email: ${emailLower}, IP: ${ipAddress}, Remaining minutes: ${remainingMinutes}`);
            return {
                isBlocked: true,
                reason: 'email_ip_limit',
                message: this.i18n.t("auth.error.tooManyLoginAttempts", {
                    args: { count: remainingMinutes }
                }),
                remainingTimeSeconds: remainingSeconds
            };
        }

        const ipKey = `login_attempts:${ipAddress}`;
        const ipAttempts = await client.get(ipKey);
        const ipCount = ipAttempts ? parseInt(ipAttempts, 10) : 0;

        if (ipCount >= this.IP_ATTEMPT_LIMIT) {
            const ttl = await client.ttl(ipKey);
            const remainingSeconds = ttl > 0 ? ttl : this.IP_TTL_SECONDS;
            const remainingMinutes = Math.ceil(remainingSeconds / 60);
            this.logger.warn(`IP login attempt limit reached. IP: ${ipAddress}, Remaining minutes: ${remainingMinutes}`);
            
            return {
                isBlocked: true,
                reason: 'ip_limit',
                message: this.i18n.t("auth.error.tooManyLoginAttempts", {
                    args: { count: remainingMinutes }
                }),
                remainingTimeSeconds: remainingSeconds
            };
        }

        return { isBlocked: false };
    }

    public async recordFailedAttempt(email: string, ipAddress: string): Promise<void> {
        const client = this.redisService.getClient();
        const emailLower = email.trim().toLowerCase();

        const emailIpKey = `login_attempts:${emailLower}:${ipAddress}`;
        const ipKey = `login_attempts:${ipAddress}`;

        this.logger.debug(`Recording failed login attempt. Email: ${emailLower}, IP: ${ipAddress}`);

        await client.incr(emailIpKey);
        await client.expire(emailIpKey, this.EMAIL_IP_TTL_SECONDS);

        await client.incr(ipKey);
        await client.expire(ipKey, this.IP_TTL_SECONDS);
    }

    public async recordSuccessfulAttempt(email: string, ipAddress: string): Promise<void> {
        const client = this.redisService.getClient();
        const emailLower = email.trim().toLowerCase();

        const emailIpKey = `login_attempts:${emailLower}:${ipAddress}`;

        await client.del(emailIpKey);
        
        this.logger.debug(`Recording successful login attempt. Email: ${emailLower}, IP: ${ipAddress}`);
    }

    public async resetEmailIpCounters(email: string, ipAddress: string): Promise<void> {
        const client = this.redisService.getClient();
        const emailLower = email.trim().toLowerCase();
        const emailIpKey = `login_attempts:${emailLower}:${ipAddress}`;
        await client.del(emailIpKey);
        this.logger.debug(`Resetting email/IP login attempt counters. Email: ${emailLower}, IP: ${ipAddress}`);
    }

    public async getEmailIpAttempts(email: string, ipAddress: string): Promise<number> {
        const client = this.redisService.getClient();
        const emailLower = email.trim().toLowerCase();
        const emailIpKey = `login_attempts:${emailLower}:${ipAddress}`;
        const count = await client.get(emailIpKey);
        return count ? parseInt(count, 10) : 0;
    }

    public async getIpAttempts(ipAddress: string): Promise<number> {
        const client = this.redisService.getClient();
        const ipKey = `login_attempts:${ipAddress}`;
        const count = await client.get(ipKey);
        return count ? parseInt(count, 10) : 0;
    }
}
