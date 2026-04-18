import { ConfigService } from "@nestjs/config";
import { Test, TestingModule } from "@nestjs/testing";
import { I18nService } from "nestjs-i18n";
import { APP_LOGGER } from "src/common/logger/app-logger.interface";
import { RedisService } from "src/db/redis/redis.service";
import { ResetPasswordAttemptService } from "src/modules/auth/services/reset-password-attempt.service";

describe("ResetPasswordAttemptService", () => {
    let resetPasswordAttemptService: ResetPasswordAttemptService;
    let redisService: jest.Mocked<RedisService>;
    let i18nService: jest.Mocked<I18nService>;
    let redisClientMock: {
        get: jest.Mock;
        ttl: jest.Mock;
        incr: jest.Mock;
        expire: jest.Mock;
        del: jest.Mock;
    };

    beforeEach(async () => {
        redisClientMock = {
            get: jest.fn().mockResolvedValue(null),
            ttl: jest.fn().mockResolvedValue(-1),
            incr: jest.fn().mockResolvedValue(1),
            expire: jest.fn().mockResolvedValue(1),
            del: jest.fn().mockResolvedValue(1)
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                ResetPasswordAttemptService,
                {
                    provide: RedisService,
                    useValue: {
                        getClient: jest.fn().mockReturnValue(redisClientMock)
                    }
                },
                {
                    provide: I18nService,
                    useValue: {
                        t: jest.fn((key: string) => key),
                    },
                },
                {
                    provide: ConfigService,
                    useValue: {
                        get: jest.fn((key: string) => {
                            if (key === "RESET_PASSWORD_MAX_ATTEMPTS") return "50";
                            if (key === "RESET_PASSWORD_BLOCK_DURATION_MINUTES") return "3600";
                            return undefined;
                        })
                    }
                },
                {
                    provide: APP_LOGGER,
                    useValue: {
                        createContextLogger: jest.fn(() => ({
                            log: jest.fn(),
                            error: jest.fn(),
                            warn: jest.fn(),
                            debug: jest.fn(),
                        })),
                    },
                }
            ]
        }).compile();

        resetPasswordAttemptService = module.get<ResetPasswordAttemptService>(ResetPasswordAttemptService);
        redisService = module.get<RedisService>(RedisService) as jest.Mocked<RedisService>;
        i18nService = module.get<I18nService>(I18nService) as jest.Mocked<I18nService>;
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe("isBlocked", () => {
        const ipAddress = "192.168.1.1";

        it("should return not blocked when attempts are below the limit", async () => {
            redisClientMock.get.mockResolvedValue("10");

            const result = await resetPasswordAttemptService.isBlocked(ipAddress);

            expect(result).toEqual({ isBlocked: false });
            expect(redisClientMock.get).toHaveBeenCalledWith("reset_password_attempts:192.168.1.1");
        });

        it("should return blocked when attempts exceed the limit", async () => {
            redisClientMock.get.mockResolvedValue("50");
            redisClientMock.ttl.mockResolvedValue(3600);

            const result = await resetPasswordAttemptService.isBlocked(ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.message).toBeDefined();
            expect(result.remainingTimeSeconds).toBe(3600);
            expect(redisClientMock.get).toHaveBeenCalledWith("reset_password_attempts:192.168.1.1");
            expect(redisClientMock.ttl).toHaveBeenCalledWith("reset_password_attempts:192.168.1.1");
        });

        it("should use TTL_SECONDS when ttl is negative", async () => {
            redisClientMock.get.mockResolvedValue("50");
            redisClientMock.ttl.mockResolvedValue(-1);

            const result = await resetPasswordAttemptService.isBlocked(ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.remainingTimeSeconds).toBe(216000);
            expect(redisClientMock.ttl).toHaveBeenCalledWith("reset_password_attempts:192.168.1.1");
        });

        it("should return not blocked when no attempts exist", async () => {
            redisClientMock.get.mockResolvedValue(null);

            const result = await resetPasswordAttemptService.isBlocked(ipAddress);

            expect(result).toEqual({ isBlocked: false });
            expect(redisClientMock.get).toHaveBeenCalledWith("reset_password_attempts:192.168.1.1");
        });

        it("should include remaining minutes in the message when blocked", async () => {
            redisClientMock.get.mockResolvedValue("50");
            redisClientMock.ttl.mockResolvedValue(1800);

            const result = await resetPasswordAttemptService.isBlocked(ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.message).toBeDefined();
            expect(result.remainingTimeSeconds).toBe(1800);
            expect(i18nService.t).toHaveBeenCalledWith(
                "auth.error.tooManyResetPasswordAttempts",
                { args: { count: 30 } }
            );
        });

        it("should return not blocked at exactly 1 attempt below the limit", async () => {
            redisClientMock.get.mockResolvedValue("49");

            const result = await resetPasswordAttemptService.isBlocked(ipAddress);

            expect(result).toEqual({ isBlocked: false });
            expect(redisClientMock.get).toHaveBeenCalledWith("reset_password_attempts:192.168.1.1");
        });
    });

    describe("recordFailedAttempt", () => {
        const ipAddress = "192.168.1.1";

        it("should record a failed attempt and set expiration", async () => {
            redisClientMock.incr.mockResolvedValue(1);
            redisClientMock.expire.mockResolvedValue(true);

            await resetPasswordAttemptService.recordFailedAttempt(ipAddress);

            expect(redisClientMock.incr).toHaveBeenCalledWith("reset_password_attempts:192.168.1.1");
            expect(redisClientMock.expire).toHaveBeenCalledWith("reset_password_attempts:192.168.1.1", 216000);
        });
    });

    describe("getAttempts", () => {
        const ipAddress = "192.168.1.1";
        
        it("should return the number of attempts", async () => {
            redisClientMock.get.mockResolvedValue("5");

            const result = await resetPasswordAttemptService.getAttempts(ipAddress);

            expect(result).toBe(5);
            expect(redisClientMock.get).toHaveBeenCalledWith("reset_password_attempts:192.168.1.1");
        });

        it("should return 0 when no attempts exist", async () => {
            redisClientMock.get.mockResolvedValue(null);

            const result = await resetPasswordAttemptService.getAttempts(ipAddress);

            expect(result).toBe(0);
            expect(redisClientMock.get).toHaveBeenCalledWith("reset_password_attempts:192.168.1.1");
        });
    });
});