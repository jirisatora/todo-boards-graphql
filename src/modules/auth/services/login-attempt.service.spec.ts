import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import { I18nService } from "nestjs-i18n";
import { APP_LOGGER } from "src/common/logger/app-logger.interface";
import { RedisService } from "src/db/redis/redis.service";
import { LoginAttemptService } from "src/modules/auth/services/login-attempt.service";

describe("LoginAttemptService", () => {
    let loginAttemptService: LoginAttemptService;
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
                LoginAttemptService,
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
                            if (key === "MAX_LOGIN_ATTEMPTS_BY_EMAIL_AND_IP") return "10";
                            if (key === "EMAIL_IP_LOGIN_BLOCK_DURATION_MINUTES") return "720";
                            if (key === "MAX_LOGIN_ATTEMPTS_BY_IP") return "100";
                            if (key === "IP_LOGIN_BLOCK_DURATION_MINUTES") return "720";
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

        loginAttemptService = module.get<LoginAttemptService>(LoginAttemptService);
        redisService = module.get<RedisService>(RedisService) as jest.Mocked<RedisService>;
        i18nService = module.get<I18nService>(I18nService) as jest.Mocked<I18nService>;
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe("checkLoginAttempt", () => {
        const email = "test@example.com";
        const ipAddress = "192.168.1.1";

        it("should return not blocked if there are no attempts", async () => {
            const result = await loginAttemptService.checkLoginAttempt(email, ipAddress);

            expect(result.isBlocked).toBe(false);
            expect(result.reason).toBeUndefined();
            expect(result.message).toBeUndefined();
            expect(result.remainingTimeSeconds).toBeUndefined();
            expect(redisClientMock.get).toHaveBeenCalledTimes(2);
            expect(redisClientMock.get).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
            expect(redisClientMock.get).toHaveBeenCalledWith("login_attempts:192.168.1.1");
        });

        it("should return blocked due to email/IP limit", async () => {
            redisClientMock.get.mockResolvedValueOnce("15");
            redisClientMock.ttl.mockResolvedValueOnce(3600);

            const result = await loginAttemptService.checkLoginAttempt(email, ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.reason).toBe("email_ip_limit");
            expect(result.message).toBe("auth.error.tooManyLoginAttempts");
            expect(result.remainingTimeSeconds).toBe(3600);
            expect(redisClientMock.get).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
            expect(redisClientMock.ttl).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
        });

        it("should return blocked due to IP limit", async () => {
            redisClientMock.get.mockResolvedValueOnce("5");
            redisClientMock.get.mockResolvedValueOnce("105");
            redisClientMock.ttl.mockResolvedValueOnce(7200);

            const result = await loginAttemptService.checkLoginAttempt(email, ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.reason).toBe("ip_limit");
            expect(result.message).toBe("auth.error.tooManyLoginAttempts");
            expect(result.remainingTimeSeconds).toBe(7200);
            expect(redisClientMock.get).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
            expect(redisClientMock.get).toHaveBeenCalledWith("login_attempts:192.168.1.1");
            expect(redisClientMock.ttl).toHaveBeenCalledWith("login_attempts:192.168.1.1");
        });

        it("should use EMAIL_IP_TTL when ttl returns -1 for email/IP limit", async () => {
            redisClientMock.get.mockResolvedValueOnce("15");
            redisClientMock.ttl.mockResolvedValueOnce(-1);

            const result = await loginAttemptService.checkLoginAttempt(email, ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.reason).toBe("email_ip_limit");
            expect(result.remainingTimeSeconds).toBe(43200);
            expect(redisClientMock.ttl).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
        });

        it("should use IP_TTL when ttl returns -1 for IP limit", async () => {
            redisClientMock.get.mockResolvedValueOnce("5");
            redisClientMock.get.mockResolvedValueOnce("105");
            redisClientMock.ttl.mockResolvedValueOnce(-1);

            const result = await loginAttemptService.checkLoginAttempt(email, ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.reason).toBe("ip_limit");
            expect(result.remainingTimeSeconds).toBe(43200);
            expect(redisClientMock.ttl).toHaveBeenCalledWith("login_attempts:192.168.1.1");
        });

        it("should normalize email (trim and lowercase)", async () => {
            const emailWithSpaces = "  TEST@EXAMPLE.COM  ";
            const normalizedEmail = "test@example.com";

            await loginAttemptService.checkLoginAttempt(emailWithSpaces, ipAddress);

            expect(redisClientMock.get).toHaveBeenCalledWith(`login_attempts:${normalizedEmail}:${ipAddress}`);
        });

        it("should return blocked when attempts equals EMAIL_IP_ATTEMPT_LIMIT", async () => {
            redisClientMock.get.mockResolvedValueOnce("10");
            redisClientMock.ttl.mockResolvedValueOnce(1800);

            const result = await loginAttemptService.checkLoginAttempt(email, ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.reason).toBe("email_ip_limit");
        });

        it("should return blocked when attempts equals IP_ATTEMPT_LIMIT", async () => {
            redisClientMock.get.mockResolvedValueOnce("5");
            redisClientMock.get.mockResolvedValueOnce("100");
            redisClientMock.ttl.mockResolvedValueOnce(1800);

            const result = await loginAttemptService.checkLoginAttempt(email, ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.reason).toBe("ip_limit");
        });
        it("should ceil remaining time in seconds for email/IP limit", async () => {
            redisClientMock.get.mockResolvedValueOnce("15");
            redisClientMock.ttl.mockResolvedValueOnce(65);

            const result = await loginAttemptService.checkLoginAttempt(email, ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.remainingTimeSeconds).toBe(65);
            expect(redisClientMock.ttl).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
        });

        it("should ceil remaining time in seconds for IP limit", async () => {
            redisClientMock.get.mockResolvedValueOnce("5");
            redisClientMock.get.mockResolvedValueOnce("105");
            redisClientMock.ttl.mockResolvedValueOnce(121);

            const result = await loginAttemptService.checkLoginAttempt(email, ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.remainingTimeSeconds).toBe(121);
            expect(redisClientMock.ttl).toHaveBeenCalledWith("login_attempts:192.168.1.1");
        });

        it("should check email/IP limit before IP limit", async () => {
            redisClientMock.get.mockResolvedValueOnce("15");
            redisClientMock.ttl.mockResolvedValueOnce(3600);

            const result = await loginAttemptService.checkLoginAttempt(email, ipAddress);

            expect(result.isBlocked).toBe(true);
            expect(result.reason).toBe("email_ip_limit");
            expect(redisClientMock.get).toHaveBeenCalledTimes(1);
            expect(redisClientMock.get).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
            expect(redisClientMock.ttl).toHaveBeenCalledTimes(1);
            expect(redisClientMock.ttl).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
        });
    });

    describe("recordFailedAttempt", () => {
        const email = "test@example.com";
        const ipAddress = "192.168.1.1";

        it("should record a failed attempt and set expiration", async () => {
            await loginAttemptService.recordFailedAttempt(email, ipAddress);

            expect(redisClientMock.incr).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
            expect(redisClientMock.expire).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1", 43200);

            expect(redisClientMock.incr).toHaveBeenCalledWith("login_attempts:192.168.1.1");
            expect(redisClientMock.expire).toHaveBeenCalledWith("login_attempts:192.168.1.1", 43200);

            expect(redisClientMock.incr).toHaveBeenCalledTimes(2);
            expect(redisClientMock.expire).toHaveBeenCalledTimes(2);
        });

        it("should normalize email and record failed attempt", async () => {
            const emailWithSpaces = "  TEST@EXAMPLE.COM  ";

            await loginAttemptService.recordFailedAttempt(emailWithSpaces, ipAddress);

            expect(redisClientMock.incr).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
            expect(redisClientMock.incr).not.toHaveBeenCalledWith(`login_attempts:${emailWithSpaces}:${ipAddress}`);
        });
    });

    describe("recordSuccessfulAttempt", () => {
        const email = "test@example.com";
        const ipAddress = "192.168.1.1";

        it("should reset email/IP counters on successful login", async () => {
            await loginAttemptService.recordSuccessfulAttempt(email, ipAddress);

            expect(redisClientMock.del).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
            expect(redisClientMock.del).toHaveBeenCalledTimes(1);
        });

        it("should normalize email on successful login", async () => {
            const emailWithSpaces = "  TEST@EXAMPLE.COM  ";

            await loginAttemptService.recordSuccessfulAttempt(emailWithSpaces, ipAddress);

            expect(redisClientMock.del).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
            expect(redisClientMock.del).not.toHaveBeenCalledWith(`login_attempts:${emailWithSpaces}:${ipAddress}`);
        });

        it("should not reset IP counter on successful login", async () => {
            await loginAttemptService.recordSuccessfulAttempt(email, ipAddress);

            expect(redisClientMock.del).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
            expect(redisClientMock.del).not.toHaveBeenCalledWith("login_attempts:192.168.1.1");
            expect(redisClientMock.del).toHaveBeenCalledTimes(1);
        });
    });

    describe("resetEmailIpCounters", () => {
        const email = "test@example.com";
        const ipAddress = "192.168.1.1";

        it("should delete email/IP counter", async () => {
            await loginAttemptService.resetEmailIpCounters(email, ipAddress);

            expect(redisClientMock.del).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
            expect(redisClientMock.del).toHaveBeenCalledTimes(1);
        });

        it("should normalize email when resetting counters", async () => {
            const emailWithSpaces = "  TEST@EXAMPLE.COM  ";

            await loginAttemptService.resetEmailIpCounters(emailWithSpaces, ipAddress);

            expect(redisClientMock.del).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
            expect(redisClientMock.del).not.toHaveBeenCalledWith(`login_attempts:${emailWithSpaces}:${ipAddress}`);
        });
    });

    describe("getEmailIpAttempts", () => {
        const email = "test@example.com";
        const ipAddress = "192.168.1.1";

        it("should return email/IP attempt count from Redis", async () => {
            redisClientMock.get.mockResolvedValueOnce("5");

            const result = await loginAttemptService.getEmailIpAttempts(email, ipAddress);

            expect(result).toBe(5);
            expect(redisClientMock.get).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
        });

        it("should return 0 when no attempts exist", async () => {
            redisClientMock.get.mockResolvedValueOnce(null);

            const result = await loginAttemptService.getEmailIpAttempts(email, ipAddress);

            expect(result).toBe(0);
            expect(redisClientMock.get).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
        });

        it("should normalize email and return attempts", async () => {
            const emailWithSpaces = "  TEST@EXAMPLE.COM  ";
            redisClientMock.get.mockResolvedValueOnce("8");

            const result = await loginAttemptService.getEmailIpAttempts(emailWithSpaces, ipAddress);

            expect(result).toBe(8);
            expect(redisClientMock.get).toHaveBeenCalledWith("login_attempts:test@example.com:192.168.1.1");
        });
    });

    describe("getIpAttempts", () => {
        const ipAddress = "192.168.1.1";

        it("should return IP attempt count from Redis", async () => {
            redisClientMock.get.mockResolvedValueOnce("25");

            const result = await loginAttemptService.getIpAttempts(ipAddress);

            expect(result).toBe(25);
            expect(redisClientMock.get).toHaveBeenCalledWith("login_attempts:192.168.1.1");
        });

        it("should return 0 when no IP attempts exist", async () => {
            redisClientMock.get.mockResolvedValueOnce(null);

            const result = await loginAttemptService.getIpAttempts(ipAddress);

            expect(result).toBe(0);
            expect(redisClientMock.get).toHaveBeenCalledWith("login_attempts:192.168.1.1");
        });
    });
});