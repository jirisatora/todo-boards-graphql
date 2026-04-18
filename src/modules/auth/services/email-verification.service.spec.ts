import { Test, TestingModule } from "@nestjs/testing";
import { EmailVerificationService } from "./email-verification.service";
import { HashIdUtil } from "../../../common/utils/hash-id.util";
import { BadRequestException } from "@nestjs/common";
import { APP_LOGGER, type AppLogger, ContextLogger } from "../../../common/logger/app-logger.interface";
import { EmailVerificationToken } from "../../user/entities/email-verification-token.entity";
import { EntityRepository } from "@mikro-orm/core";
import { User } from "../../user/entities/user.entity";
import { EntityManager } from "@mikro-orm/postgresql";
import { GeneratorUtil } from "../../../common/utils/generator.util";
import { I18nService } from "nestjs-i18n";
import { EmailService } from "../../email/services/email.service";
import { getRepositoryToken } from "@mikro-orm/nestjs";

describe("EmailVerificationService", () => {
    let service: EmailVerificationService;
    let userRepository: jest.Mocked<EntityRepository<User>>;
    let emailVerificationTokenRepository: jest.Mocked<EntityRepository<EmailVerificationToken>>;
    let i18nService: jest.Mocked<I18nService>;
    let emailService: jest.Mocked<EmailService>;
    let contextLogger: jest.Mocked<ContextLogger>;
    let em: jest.Mocked<EntityManager>;

    beforeEach(async () => {
        userRepository = {
            findOne: jest.fn(),
            create: jest.fn(),
        } as unknown as jest.Mocked<EntityRepository<User>>;
        
        emailVerificationTokenRepository = {
            findOne: jest.fn(),
            create: jest.fn(),
        } as unknown as jest.Mocked<EntityRepository<EmailVerificationToken>>;

        i18nService = {
            t: jest.fn((key: string) => key),
        } as unknown as jest.Mocked<I18nService>;

        emailService = {
            sendEmailVerification: jest.fn(),
            sendPasswordResetEmail: jest.fn(),
        } as unknown as jest.Mocked<EmailService>;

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
                EmailVerificationService,
                { provide: I18nService, useValue: i18nService },
                { provide: EmailService, useValue: emailService },
                { provide: EntityManager, useValue: em },
                { provide: getRepositoryToken(User), useValue: userRepository },
                { provide: getRepositoryToken(EmailVerificationToken), useValue: emailVerificationTokenRepository },
                { provide: APP_LOGGER, useValue: appLogger },
            ],
        }).compile();

        service = module.get<EmailVerificationService>(EmailVerificationService);
    });

    describe("verifyEmail", () => {
        it("should throw emailConfirmation error when user id is invalid", async () => {
            jest.spyOn(HashIdUtil, "decode").mockReturnValue(null);

            const promise = service.verifyEmail("invalid-user-id", "token");

            await expect(promise).rejects.toThrow(BadRequestException);
            await expect(promise).rejects.toMatchObject({
                response: {
                    message: "auth.error.emailConfirmation",
                },
            });
            expect(contextLogger.warn).toHaveBeenCalledWith("Invalid user ID during email verification: invalid-user-id");
        });

        it("should throw emailConfirmation error when verification token is not found", async () => {
            jest.spyOn(HashIdUtil, "decode").mockReturnValue(30);
            emailVerificationTokenRepository.findOne.mockResolvedValue(null);

            const promise = service.verifyEmail("hashed-user-id", "token");

            await expect(promise).rejects.toThrow(BadRequestException);
            await expect(promise).rejects.toMatchObject({
                response: {
                    message: "auth.error.emailConfirmation",
                },
            });
            expect(emailVerificationTokenRepository.findOne).toHaveBeenCalledWith(
                { token: "token", user: { id: 30 } },
                { populate: ["user"] }
            );
        });

        it("should resolve when user email is already verified", async () => {
            jest.spyOn(HashIdUtil, "decode").mockReturnValue(31);
            emailVerificationTokenRepository.findOne.mockResolvedValue({
                token: "token",
                expiresAt: new Date(Date.now() + 60_000),
                user: {
                    emailVerified: true,
                } as User,
            } as EmailVerificationToken);

            await expect(service.verifyEmail("hashed-user-id", "token")).resolves.toBeUndefined();
            expect(em.persist).not.toHaveBeenCalled();
            expect(em.remove).not.toHaveBeenCalled();
        });

        it("should throw emailConfirmationLinkExpired when token is expired", async () => {
            jest.spyOn(HashIdUtil, "decode").mockReturnValue(32);
            emailVerificationTokenRepository.findOne.mockResolvedValue({
                token: "token",
                expiresAt: new Date(Date.now() - 60_000),
                user: {
                    emailVerified: false,
                } as User,
            } as EmailVerificationToken);

            const promise = service.verifyEmail("hashed-user-id", "token");

            await expect(promise).rejects.toThrow(BadRequestException);
            await expect(promise).rejects.toMatchObject({
                response: {
                    message: "auth.error.emailConfirmationLinkExpired",
                },
            });
            expect(contextLogger.warn).toHaveBeenCalledWith("Expired token during email verification for user ID: 32");
        });

        it("should verify email and remove token when input is valid", async () => {
            jest.spyOn(HashIdUtil, "decode").mockReturnValue(33);

            const user = {
                id: 33,
                emailVerified: false,
            } as User;

            const tokenEntity = {
                token: "token",
                expiresAt: new Date(Date.now() + 60_000),
                user,
            } as EmailVerificationToken;

            emailVerificationTokenRepository.findOne.mockResolvedValue(tokenEntity);

            await expect(service.verifyEmail("hashed-user-id", "token")).resolves.toBeUndefined();
            expect(user.emailVerified).toBe(true);
            expect(em.persist).toHaveBeenCalledWith(user);
            expect(em.remove).toHaveBeenCalledWith(tokenEntity);
            expect(em.flush).toHaveBeenCalled();
            expect(contextLogger.log).toHaveBeenCalledWith("Email verified successfully for user ID: 33");
        });
    });

    describe("removeUnverifiedAccount", () => {
        it("should throw couldNotRemoveUnverifiedAccount when user id is invalid", async () => {
            jest.spyOn(HashIdUtil, "decode").mockReturnValue(null);

            const promise = service.removeUnverifiedAccount("invalid-user-id", "token");

            await expect(promise).rejects.toThrow(BadRequestException);
            await expect(promise).rejects.toMatchObject({
                response: {
                    message: "auth.error.couldNotRemoveUnverifiedAccount",
                },
            });
            expect(contextLogger.warn).toHaveBeenCalledWith("Invalid user ID during unverified account removal: invalid-user-id");
        });

        it("should throw couldNotRemoveUnverifiedAccount when token is not found", async () => {
            jest.spyOn(HashIdUtil, "decode").mockReturnValue(40);
            emailVerificationTokenRepository.findOne.mockResolvedValue(null);

            const promise = service.removeUnverifiedAccount("hashed-user-id", "token");

            await expect(promise).rejects.toThrow(BadRequestException);
            await expect(promise).rejects.toMatchObject({
                response: {
                    message: "auth.error.couldNotRemoveUnverifiedAccount",
                },
            });
            expect(emailVerificationTokenRepository.findOne).toHaveBeenCalledWith(
                { token: "token", user: { id: 40 } },
                { populate: ["user"] }
            );
        });

        it("should throw couldNotRemoveVerifiedAccount when user is already verified", async () => {
            jest.spyOn(HashIdUtil, "decode").mockReturnValue(41);
            emailVerificationTokenRepository.findOne.mockResolvedValue({
                token: "token",
                expiresAt: new Date(Date.now() - 60_000),
                user: {
                    emailVerified: true,
                } as User,
            } as EmailVerificationToken);

            const promise = service.removeUnverifiedAccount("hashed-user-id", "token");

            await expect(promise).rejects.toThrow(BadRequestException);
            await expect(promise).rejects.toMatchObject({
                response: {
                    message: "auth.error.couldNotRemoveVerifiedAccount",
                },
            });
            expect(contextLogger.warn).toHaveBeenCalledWith("Attempt to remove verified account using unverified account removal endpoint for user ID: 41");
        });

        it("should throw removeUnverifiedAccountLinkExpired when token is not expired yet", async () => {
            jest.spyOn(HashIdUtil, "decode").mockReturnValue(42);
            emailVerificationTokenRepository.findOne.mockResolvedValue({
                token: "token",
                expiresAt: new Date(Date.now() + 60_000),
                user: {
                    emailVerified: false,
                } as User,
            } as EmailVerificationToken);

            const promise = service.removeUnverifiedAccount("hashed-user-id", "token");

            await expect(promise).rejects.toThrow(BadRequestException);
            await expect(promise).rejects.toMatchObject({
                response: {
                    message: "auth.error.removeUnverifiedAccountLinkExpired",
                },
            });
            expect(contextLogger.warn).toHaveBeenCalledWith("Attempt to remove unverified account before token expiration for user ID: 42");
        });

        it("should remove unverified account when token is valid and expired", async () => {
            jest.spyOn(HashIdUtil, "decode").mockReturnValue(43);
            const user = {
                id: 43,
                emailVerified: false,
            } as User;
            emailVerificationTokenRepository.findOne.mockResolvedValue({
                token: "token",
                expiresAt: new Date(Date.now() - 60_000),
                user,
            } as EmailVerificationToken);

            await expect(service.removeUnverifiedAccount("hashed-user-id", "token")).resolves.toBeUndefined();
            expect(em.remove).toHaveBeenCalledWith(user);
            expect(em.flush).toHaveBeenCalled();
            expect(contextLogger.log).toHaveBeenCalledWith("Unverified account removed successfully for user ID: 43");
        });
    });

    describe("resendVerificationEmail", () => {
		it("should return false when user id is invalid", async () => {
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(null);

			const result = await service.resendVerificationEmail("invalid-user-id");

			expect(result).toBe(false);
			expect(emailVerificationTokenRepository.findOne).not.toHaveBeenCalled();
		});

		it("should return false when no token exists and user is not found", async () => {
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(50);
			emailVerificationTokenRepository.findOne.mockResolvedValue(null);
			userRepository.findOne.mockResolvedValue(null);

			const result = await service.resendVerificationEmail("hashed-user-id");

			expect(result).toBe(false);
			expect(contextLogger.debug).toHaveBeenCalledWith("No existing email verification token found for user ID: 50. Generating new token.");
			expect(userRepository.findOne).toHaveBeenCalledWith({ id: 50 });
			expect(emailService.sendEmailVerification).not.toHaveBeenCalled();
		});

		it("should create a new token and resend email when token does not exist", async () => {
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(51);
			emailVerificationTokenRepository.findOne.mockResolvedValue(null);

			const user = {
				email: "john@example.com",
				getHashedId: jest.fn().mockReturnValue("hashed-user-id"),
			} as unknown as User;

			userRepository.findOne.mockResolvedValue(user);

			const createdToken = {
				token: "new-token",
				expiresAt: new Date(Date.now() + 60_000),
				user,
			} as EmailVerificationToken;

			emailVerificationTokenRepository.create.mockReturnValue(createdToken);
			jest.spyOn(GeneratorUtil, "generateRandomToken").mockReturnValue("new-token");
			emailService.sendEmailVerification.mockResolvedValue(undefined);

			const result = await service.resendVerificationEmail("hashed-user-id");

			expect(result).toBe(true);
			expect(emailVerificationTokenRepository.create).toHaveBeenCalledWith(expect.objectContaining({
				token: "new-token",
				user,
			}));
			expect(em.persist).toHaveBeenCalledWith(createdToken);
			expect(emailService.sendEmailVerification).toHaveBeenCalledWith("john@example.com", "hashed-user-id", "new-token");
			expect(contextLogger.log).toHaveBeenCalledWith("Resent verification email for user ID: 51");
		});

		it("should regenerate expired token and resend email", async () => {
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(52);

			const user = {
				email: "john@example.com",
				getHashedId: jest.fn().mockReturnValue("hashed-user-id"),
			} as unknown as User;

			const existingToken = {
				token: "old-token",
				expiresAt: new Date(Date.now() - 60_000),
				user,
			} as EmailVerificationToken;

			emailVerificationTokenRepository.findOne.mockResolvedValue(existingToken);
			jest.spyOn(GeneratorUtil, "generateRandomToken").mockReturnValue("refreshed-token");
			emailService.sendEmailVerification.mockResolvedValue(undefined);

			const result = await service.resendVerificationEmail("hashed-user-id");

			expect(result).toBe(true);
			expect(existingToken.token).toBe("refreshed-token");
			expect(existingToken.expiresAt.getTime()).toBeGreaterThan(Date.now());
			expect(em.persist).toHaveBeenCalledWith(existingToken);
			expect(emailService.sendEmailVerification).toHaveBeenCalledWith("john@example.com", "hashed-user-id", "refreshed-token");
			expect(contextLogger.debug).toHaveBeenCalledWith("Existing email verification token expired for user ID: 52. Generating new token.");
		});

		it("should return false when sending email fails", async () => {
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(53);

			const user = {
				email: "john@example.com",
				getHashedId: jest.fn().mockReturnValue("hashed-user-id"),
			} as unknown as User;

			emailVerificationTokenRepository.findOne.mockResolvedValue({
				token: "token",
				expiresAt: new Date(Date.now() + 60_000),
				user,
			} as EmailVerificationToken);

			emailService.sendEmailVerification.mockRejectedValue(new Error("mail failure"));

			const result = await service.resendVerificationEmail("hashed-user-id");

			expect(result).toBe(false);
			expect(contextLogger.error).toHaveBeenCalled();
		});
	});
});