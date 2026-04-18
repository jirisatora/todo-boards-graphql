import { EntityRepository } from "@mikro-orm/core";
import { getRepositoryToken } from "@mikro-orm/nestjs";
import { EntityManager } from "@mikro-orm/postgresql";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Test, TestingModule } from "@nestjs/testing";
import { I18nService } from "nestjs-i18n";
import { APP_LOGGER, AppLogger, ContextLogger } from "src/common/logger/app-logger.interface";
import { EmailService } from "src/modules/email/services/email.service";
import { EmailVerificationToken } from "src/modules/user/entities/email-verification-token.entity";
import { User } from "src/modules/user/entities/user.entity";
import { RefreshToken } from "../entities/refresh-token.entity";
import { AuthUtil } from "../utils/auth.util";
import { GeneratorUtil } from "src/common/utils/generator.util";
import { HashIdUtil } from "src/common/utils/hash-id.util";
import { AuthValidator } from "../validation/auth.validator";
import { AuthService } from "./auth.service";
import { BadRequestException, InternalServerErrorException } from "@nestjs/common";

describe("AuthService", () => {
	let service: AuthService;
	let userRepository: jest.Mocked<EntityRepository<User>>;
	let jwtService: jest.Mocked<JwtService>;
	let configService: jest.Mocked<ConfigService>;
	let contextLogger: jest.Mocked<ContextLogger>;
	let authValidator: jest.Mocked<AuthValidator>;
	let i18nService: jest.Mocked<I18nService>;
	let emailService: jest.Mocked<EmailService>;
	let em: jest.Mocked<EntityManager>;
	let emailVerificationTokenRepository: jest.Mocked<EntityRepository<EmailVerificationToken>>;
	let refreshTokenRepository: jest.Mocked<EntityRepository<RefreshToken>>;

	beforeEach(async () => {
		userRepository = {
			findOne: jest.fn(),
			create: jest.fn(),
		} as unknown as jest.Mocked<EntityRepository<User>>;

		emailVerificationTokenRepository = {
			findOne: jest.fn(),
			create: jest.fn(),
		} as unknown as jest.Mocked<EntityRepository<EmailVerificationToken>>;

		refreshTokenRepository = {
			findOne: jest.fn(),
			create: jest.fn(),
		} as unknown as jest.Mocked<EntityRepository<RefreshToken>>;

		authValidator = {
			validateUserName: jest.fn(),
			validateEmail: jest.fn(),
			validatePassword: jest.fn(),
		} as unknown as jest.Mocked<AuthValidator>;

		i18nService = {
			t: jest.fn((key: string) => key),
		} as unknown as jest.Mocked<I18nService>;

		emailService = {
			sendEmailVerification: jest.fn(),
			sendPasswordResetEmail: jest.fn(),
		} as unknown as jest.Mocked<EmailService>;

		jwtService = {
			sign: jest.fn(),
			verify: jest.fn(),
		} as unknown as jest.Mocked<JwtService>;

		configService = {
			get: jest.fn((key: string) => {
				if (key === "JWT_REFRESH_SECRET") return "refresh-secret";
				if (key === "JWT_REFRESH_EXPIRES_IN") return "60";
				return undefined;
			}),
		} as unknown as jest.Mocked<ConfigService>;

		em = {
			transactional: jest.fn(),
			persist: jest.fn().mockReturnThis(),
			remove: jest.fn().mockReturnThis(),
			flush: jest.fn(),
		} as unknown as jest.Mocked<EntityManager>;

		contextLogger = {
			log: jest.fn(),
			error: jest.fn(),
			warn: jest.fn(),
			debug: jest.fn(),
			verbose: jest.fn(),
		};

		const appLogger = {
			log: jest.fn(),
			error: jest.fn(),
			warn: jest.fn(),
			debug: jest.fn(),
			verbose: jest.fn(),
			createContextLogger: jest.fn().mockReturnValue(contextLogger),
		} as unknown as jest.Mocked<AppLogger>;

		const module: TestingModule = await Test.createTestingModule({
			providers: [
				AuthService,
				{ provide: AuthValidator, useValue: authValidator },
				{ provide: I18nService, useValue: i18nService },
				{ provide: EmailService, useValue: emailService },
				{ provide: JwtService, useValue: jwtService },
				{ provide: ConfigService, useValue: configService },
				{ provide: EntityManager, useValue: em },
				{ provide: getRepositoryToken(User), useValue: userRepository },
				{ provide: getRepositoryToken(EmailVerificationToken), useValue: emailVerificationTokenRepository },
				{ provide: getRepositoryToken(RefreshToken), useValue: refreshTokenRepository },
				{ provide: APP_LOGGER, useValue: appLogger },
			],
		}).compile();

		service = module.get<AuthService>(AuthService);
	});

	afterEach(() => {
		jest.restoreAllMocks();
		jest.clearAllMocks();
	});

	describe("registerUser", () => {
		it("should return validation errors and skip persistence when input is invalid", async () => {
			authValidator.validateUserName.mockResolvedValue("auth.error.userNameEmpty");
			authValidator.validateEmail.mockResolvedValue(undefined);
			authValidator.validatePassword.mockReturnValue(undefined);

			const promise = service.registerUser({
				userName: "",
				email: "test@example.com",
				password: "Password123!",
			});

			await expect(promise).rejects.toBeInstanceOf(BadRequestException);
			await expect(promise).rejects.toMatchObject({
				response: {
					errors: {
						userName: "auth.error.userNameEmpty",
						email: undefined,
						password: undefined
					}
				}
			})
			expect(em.transactional).not.toHaveBeenCalled();
			expect(emailService.sendEmailVerification).not.toHaveBeenCalled();
		});

		it("should create user and verification token when input is valid", async () => {
			authValidator.validateUserName.mockResolvedValue(undefined);
			authValidator.validateEmail.mockResolvedValue(undefined);
			authValidator.validatePassword.mockReturnValue(undefined);
			jest.spyOn(AuthUtil, "hashPassword").mockResolvedValue("hashed-password");
			jest.spyOn(GeneratorUtil, "generateRandomToken").mockReturnValue("verification-token");

			const createdUser = {
				email: "john@example.com",
				getHashedId: jest.fn().mockReturnValue("hashed-user-id"),
			} as unknown as User;

			const txUserRepository = {
				create: jest.fn().mockReturnValue(createdUser),
			};
			const txEmailVerificationRepository = {
				create: jest.fn().mockReturnValue({}),
			};

			const txEm = {
				getRepository: jest.fn((entity: unknown) => {
					if (entity === User) return txUserRepository;
					return txEmailVerificationRepository;
				}),
				persist: jest.fn().mockReturnValue({
					flush: jest.fn().mockResolvedValue(undefined),
				}),
			} as unknown as EntityManager;

			em.transactional.mockImplementation(async (callback: (innerEm: EntityManager) => Promise<User>) => callback(txEm));
			emailService.sendEmailVerification.mockResolvedValue(undefined);

			const result = await service.registerUser({
				userName: "john",
				email: "john@example.com",
				password: "Password123!",
			});

			expect(result).toEqual({
				userId: "hashed-user-id",
			});
			expect(txUserRepository.create).toHaveBeenCalledWith({
				userName: "john",
				email: "john@example.com",
				passwordHash: "hashed-password",
				emailVerified: false,
			});
			expect(txEmailVerificationRepository.create).toHaveBeenCalledWith(expect.objectContaining({
				user: createdUser,
				token: "verification-token",
			}));
			expect(emailService.sendEmailVerification).toHaveBeenCalledWith(
				"john@example.com",
				"hashed-user-id",
				"verification-token"
			);
			expect(contextLogger.log).toHaveBeenCalledWith("User registered successfully with email: john@example.com");
		});

		it("should throw internal server error exception when transaction fails", async () => {
			authValidator.validateUserName.mockResolvedValue(undefined);
			authValidator.validateEmail.mockResolvedValue(undefined);
			authValidator.validatePassword.mockReturnValue(undefined);
			jest.spyOn(AuthUtil, "hashPassword").mockResolvedValue("hashed-password");
			jest.spyOn(GeneratorUtil, "generateRandomToken").mockReturnValue("verification-token");
			em.transactional.mockRejectedValue(new Error("db failure"));

			const promise = service.registerUser({
				userName: "john",
				email: "john@example.com",
				password: "Password123!",
			});

			expect(promise).rejects.toBeInstanceOf(InternalServerErrorException);
		});
	});

	describe("validateLocalUser", () => {
		it("should return null when user does not exist", async () => {
			userRepository.findOne.mockResolvedValue(null);

			const result = await service.validateLocalUser("missing@example.com", "Password123!");

			expect(result).toBeNull();
			expect(userRepository.findOne).toHaveBeenCalledWith({ email: "missing@example.com" });
		});

		it("should return null when password is invalid", async () => {
			const user = {
				passwordHash: "hash",
				getHashedId: jest.fn().mockReturnValue("hashed-id"),
				userName: "john",
				emailVerified: true,
			} as unknown as User;

			userRepository.findOne.mockResolvedValue(user);
			jest.spyOn(AuthUtil, "verifyPassword").mockResolvedValue(false);

			const result = await service.validateLocalUser("john@example.com", "wrong-password");

			expect(result).toBeNull();
		});

		it("should return authenticated user when credentials are valid", async () => {
			const user = {
				passwordHash: "hash",
				getHashedId: jest.fn().mockReturnValue("hashed-id"),
				userName: "john",
				emailVerified: true,
			} as unknown as User;

			userRepository.findOne.mockResolvedValue(user);
			jest.spyOn(AuthUtil, "verifyPassword").mockResolvedValue(true);

			const result = await service.validateLocalUser("john@example.com", "Password123!");

			expect(result).toEqual({
				id: "hashed-id",
				userName: "john",
				emailVerified: true,
			});
		});
	});

	describe("login", () => {
		it("should return access and refresh tokens", async () => {
			jwtService.sign
				.mockReturnValueOnce("access-token")
				.mockReturnValueOnce("refresh-token");

			const storeRefreshTokenSpy = jest
				.spyOn(service as unknown as { storeRefreshToken: (userId: string, refreshToken: string) => Promise<void> }, "storeRefreshToken")
				.mockResolvedValue();

			const result = await service.login({
				id: "user-id",
				userName: "john",
				emailVerified: true,
			});

			expect(result).toEqual({
				accessToken: "access-token",
				refreshToken: "refresh-token",
			});
			expect(storeRefreshTokenSpy).toHaveBeenCalledWith("user-id", "refresh-token");
			expect(configService.get).toHaveBeenCalledWith("JWT_REFRESH_SECRET");
			expect(configService.get).toHaveBeenCalledWith("JWT_REFRESH_EXPIRES_IN");
		});
	});

	describe("refreshTokens", () => {
		it("should throw invalidRefreshToken when token verification fails", async () => {
			jwtService.verify.mockImplementation(() => {
				throw new Error("invalid token");
			});

			const promise = service.refreshTokens("invalid-refresh-token");

			await expect(promise).rejects.toThrow(BadRequestException);
			await expect(promise).rejects.toMatchObject({
				response: {
					message: "auth.error.invalidRefreshToken",
				},
			});
		});

		it("should throw invalidRefreshToken when user id cannot be decoded", async () => {
			jwtService.verify.mockReturnValue({ sub: "invalid-hash" });
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(null);

			const promise = service.refreshTokens("refresh-token");

			await expect(promise).rejects.toThrow(BadRequestException);
			await expect(promise).rejects.toMatchObject({
				response: {
					message: "auth.error.invalidRefreshToken",
				},
			});
		});

		it("should throw invalidRefreshToken when stored token does not exist", async () => {
			jwtService.verify.mockReturnValue({ sub: "hashed-user-id" });
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(10);
			refreshTokenRepository.findOne.mockResolvedValue(null);

			const promise = service.refreshTokens("refresh-token");

			await expect(promise).rejects.toThrow(BadRequestException);
			await expect(promise).rejects.toMatchObject({
				response: {
					message: "auth.error.invalidRefreshToken",
				},
			});
			expect(refreshTokenRepository.findOne).toHaveBeenCalledWith(
				{ user: { id: 10 } },
				{ populate: ["user"] }
			);
		});

		it("should remove expired stored token and throw invalidRefreshToken", async () => {
			jwtService.verify.mockReturnValue({ sub: "hashed-user-id" });
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(11);
			const expiredToken = {
				tokenHash: "stored-hash",
				expiresAt: new Date(Date.now() - 60_000),
				user: {} as User,
			} as RefreshToken;
			refreshTokenRepository.findOne.mockResolvedValue(expiredToken);

			const promise = service.refreshTokens("refresh-token");

			await expect(promise).rejects.toThrow(BadRequestException);
			await expect(promise).rejects.toMatchObject({
				response: {
					message: "auth.error.invalidRefreshToken",
				},
			});
			expect(em.remove).toHaveBeenCalledWith(expiredToken);
			expect(em.flush).toHaveBeenCalled();
		});

		it("should throw invalidRefreshToken when hash check fails", async () => {
			jwtService.verify.mockReturnValue({ sub: "hashed-user-id" });
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(12);
			const storedToken = {
				tokenHash: "stored-hash",
				expiresAt: new Date(Date.now() + 60_000),
				user: {
					getHashedId: jest.fn().mockReturnValue("hashed-user-id"),
					userName: "john",
					emailVerified: true,
				} as unknown as User,
			} as RefreshToken;
			refreshTokenRepository.findOne.mockResolvedValue(storedToken);
			jest.spyOn(AuthUtil, "verifyPassword").mockResolvedValue(false);

			const promise = service.refreshTokens("refresh-token");

			await expect(promise).rejects.toThrow(BadRequestException);
			await expect(promise).rejects.toMatchObject({
				response: {
					message: "auth.error.invalidRefreshToken",
				},
			});
		});

		it("should return new tokens and update stored refresh token when valid", async () => {
			jwtService.verify.mockReturnValue({ sub: "hashed-user-id" });
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(13);

			const storedUser = {
				getHashedId: jest.fn().mockReturnValue("hashed-user-id"),
				userName: "john",
				emailVerified: true,
			} as unknown as User;

			const storedToken = {
				tokenHash: "old-token-hash",
				expiresAt: new Date(Date.now() + 60_000),
				user: storedUser,
			} as RefreshToken;
			refreshTokenRepository.findOne.mockResolvedValue(storedToken);
			jest.spyOn(AuthUtil, "verifyPassword").mockResolvedValue(true);
			jest.spyOn(AuthUtil, "hashPassword").mockResolvedValue("new-token-hash");

			jwtService.sign
				.mockReturnValueOnce("new-access-token")
				.mockReturnValueOnce("new-refresh-token");

			const result = await service.refreshTokens("refresh-token");

			expect(result).toEqual({
				accessToken: "new-access-token",
				refreshToken: "new-refresh-token",
			});
			expect(storedToken.tokenHash).toBe("new-token-hash");
			expect(storedToken.expiresAt.getTime()).toBeGreaterThan(Date.now());
			expect(em.persist).toHaveBeenCalledWith(storedToken);
			expect(em.flush).toHaveBeenCalled();
		});
	});

	describe("revokeRefreshToken", () => {
		it("should throw invalidRefreshToken when token verification fails", async () => {
			jwtService.verify.mockImplementation(() => {
				throw new Error("invalid token");
			});

			const promise = service.revokeRefreshToken("invalid-refresh-token");

			await expect(promise).rejects.toThrow(BadRequestException);
			await expect(promise).rejects.toMatchObject({
				response: {
					message: "auth.error.invalidRefreshToken",
				},
			});
		});

		it("should throw invalidRefreshToken when user id cannot be decoded", async () => {
			jwtService.verify.mockReturnValue({ sub: "invalid-hash" });
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(null);

			const promise = service.revokeRefreshToken("refresh-token");

			await expect(promise).rejects.toThrow(BadRequestException);
			await expect(promise).rejects.toMatchObject({
				response: {
					message: "auth.error.invalidRefreshToken",
				},
			});
		});

		it("should resolve when stored token does not exist", async () => {
			jwtService.verify.mockReturnValue({ sub: "hashed-user-id" });
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(21);
			refreshTokenRepository.findOne.mockResolvedValue(null);

			await expect(service.revokeRefreshToken("refresh-token")).resolves.toBeUndefined();
			expect(refreshTokenRepository.findOne).toHaveBeenCalledWith({ user: { id: 21 } });
		});

		it("should throw invalidRefreshToken when provided token does not match stored hash", async () => {
			jwtService.verify.mockReturnValue({ sub: "hashed-user-id" });
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(22);
			const storedToken = {
				tokenHash: "stored-hash",
				expiresAt: new Date(Date.now() + 60_000),
				user: {} as User,
			} as RefreshToken;
			refreshTokenRepository.findOne.mockResolvedValue(storedToken);
			jest.spyOn(AuthUtil, "verifyPassword").mockResolvedValue(false);

			const promise = service.revokeRefreshToken("refresh-token");

			await expect(promise).rejects.toThrow(BadRequestException);
			await expect(promise).rejects.toMatchObject({
				response: {
					message: "auth.error.invalidRefreshToken",
				},
			});
			expect(em.remove).not.toHaveBeenCalled();
		});

		it("should remove token when token is valid", async () => {
			jwtService.verify.mockReturnValue({ sub: "hashed-user-id" });
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(23);
			const storedToken = {
				tokenHash: "stored-hash",
				expiresAt: new Date(Date.now() + 60_000),
				user: {} as User,
			} as RefreshToken;
			refreshTokenRepository.findOne.mockResolvedValue(storedToken);
			jest.spyOn(AuthUtil, "verifyPassword").mockResolvedValue(true);

			await expect(service.revokeRefreshToken("refresh-token")).resolves.toBeUndefined();
			expect(em.remove).toHaveBeenCalledWith(storedToken);
			expect(em.flush).toHaveBeenCalled();
		});
	});
});
