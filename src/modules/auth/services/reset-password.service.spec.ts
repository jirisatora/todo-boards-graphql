import { Test, TestingModule } from "@nestjs/testing";
import { ResetPasswordService } from "./reset-password.service";
import { PasswordResetToken } from "../../user/entities/password-reset-token.entity";
import { EntityRepository } from "@mikro-orm/core";
import { AuthValidator } from "../validation/auth.validator";
import { HashIdUtil } from "../../../common/utils/hash-id.util";
import { APP_LOGGER, type AppLogger, ContextLogger } from "../../../common/logger/app-logger.interface";
import { I18nService } from "nestjs-i18n";
import { EmailService } from "../../email/services/email.service";
import { AuthUtil } from "../utils/auth.util";
import { User } from "../../user/entities/user.entity";
import { EntityManager } from "@mikro-orm/postgresql";
import { getRepositoryToken } from "@mikro-orm/nestjs";
import { GeneratorUtil } from "../../../common/utils/generator.util";
import { InternalServerErrorException } from "@nestjs/common";

describe("ResetPasswordService", () => {
    let service: ResetPasswordService;
    let contextLogger: jest.Mocked<ContextLogger>;
    let authValidator: jest.Mocked<AuthValidator>;
    let i18nService: jest.Mocked<I18nService>;
    let emailService: jest.Mocked<EmailService>;
    let em: jest.Mocked<EntityManager>;
    let userRepository: jest.Mocked<EntityRepository<User>>;
    let passwordResetTokenRepository: jest.Mocked<EntityRepository<PasswordResetToken>>;

    beforeEach(async () => {
        userRepository = {
            findOne: jest.fn(),
            create: jest.fn(),
        } as unknown as jest.Mocked<EntityRepository<User>>;
        
        passwordResetTokenRepository = {
            findOne: jest.fn(),
            create: jest.fn(),
        } as unknown as jest.Mocked<EntityRepository<PasswordResetToken>>;

        i18nService = {
            t: jest.fn((key: string) => key),
        } as unknown as jest.Mocked<I18nService>;

        emailService = {
            sendEmailVerification: jest.fn(),
            sendPasswordResetEmail: jest.fn(),
        } as unknown as jest.Mocked<EmailService>;

        authValidator = {
            validateUserName: jest.fn(),
            validateEmail: jest.fn(),
            validatePassword: jest.fn(),
        } as unknown as jest.Mocked<AuthValidator>;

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
                ResetPasswordService,
                { provide: AuthValidator, useValue: authValidator },
                { provide: I18nService, useValue: i18nService },
                { provide: EmailService, useValue: emailService },
                // { provide: JwtService, useValue: jwtService },
                // { provide: ConfigService, useValue: configService },
                { provide: EntityManager, useValue: em },
                { provide: getRepositoryToken(User), useValue: userRepository },
                // { provide: getRepositoryToken(EmailVerificationToken), useValue: emailVerificationTokenRepository },
                { provide: getRepositoryToken(PasswordResetToken), useValue: passwordResetTokenRepository },
                // { provide: getRepositoryToken(RefreshToken), useValue: refreshTokenRepository },
                { provide: APP_LOGGER, useValue: appLogger },
            ],
        }).compile();

        service = module.get<ResetPasswordService>(ResetPasswordService);
    });

    describe("resetPassword", () => {
		it("should return validation errors when input is incomplete", async () => {
			authValidator.validatePassword.mockReturnValue(undefined);

			const result = await service.resetPassword({} as never);

			expect(result).toEqual({
				success: false,
				generalError: "auth.error.noInformationsToResetPassword",
				emailError: "auth.error.emailRequiredForResetPassword",
				newPasswordError: undefined,
			});
			expect(passwordResetTokenRepository.findOne).not.toHaveBeenCalled();
		});

		it("should return incorrectUserId when decoded user id is invalid", async () => {
			authValidator.validatePassword.mockReturnValue(undefined);
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(null);

			const result = await service.resetPassword({
				userId: "invalid-hash",
				token: "token",
				email: "john@example.com",
				newPassword: "Password123!",
			});

			expect(result).toEqual({
				success: false,
				recordFailedAttempt: true,
				generalError: "auth.error.incorrectUserId",
			});
			expect(contextLogger.warn).toHaveBeenCalledWith("Invalid user ID during password reset: invalid-hash");
		});

		it("should return invalidResetPasswordLink when token entry is not found", async () => {
			authValidator.validatePassword.mockReturnValue(undefined);
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(60);
			passwordResetTokenRepository.findOne.mockResolvedValue(null);

			const result = await service.resetPassword({
				userId: "hashed-user-id",
				token: "token",
				email: "john@example.com",
				newPassword: "Password123!",
			});

			expect(result).toEqual({
				success: false,
				recordFailedAttempt: true,
				generalError: "auth.error.invalidResetPasswordLink",
			});
			expect(passwordResetTokenRepository.findOne).toHaveBeenCalledWith(
				{ token: "token", user: { id: 60 } },
				{ populate: ["user"] }
			);
		});

		it("should return resetPasswordLinkExpired when reset token is expired", async () => {
			authValidator.validatePassword.mockReturnValue(undefined);
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(61);

			const user = {
				id: 61,
				email: "john@example.com",
				passwordHash: "old-hash",
			} as User;

			passwordResetTokenRepository.findOne.mockResolvedValue({
				token: "token",
				expiresAt: new Date(Date.now() - 60_000),
				user,
			} as PasswordResetToken);

			const result = await service.resetPassword({
				userId: "hashed-user-id",
				token: "token",
				email: "john@example.com",
				newPassword: "Password123!",
			});

			expect(result).toEqual({
				success: false,
				generalError: "auth.error.resetPasswordLinkExpired",
			});
			expect(contextLogger.warn).toHaveBeenCalledWith("Expired reset password link for user ID: 61");
		});

		it("should reset password when reset link is valid", async () => {
			authValidator.validatePassword.mockReturnValue(undefined);
			jest.spyOn(HashIdUtil, "decode").mockReturnValue(62);
			jest.spyOn(AuthUtil, "hashPassword").mockResolvedValue("new-password-hash");

			const user = {
				id: 62,
				email: "john@example.com",
				passwordHash: "old-hash",
			} as User;

			const resetToken = {
				token: "token",
				expiresAt: new Date(Date.now() + 60_000),
				user,
			} as PasswordResetToken;

			passwordResetTokenRepository.findOne.mockResolvedValue(resetToken);

			const result = await service.resetPassword({
				userId: "hashed-user-id",
				token: "token",
				email: "john@example.com",
				newPassword: "Password123!",
			});

			expect(result.success).toBe(true);
			expect(user.passwordHash).toBe("new-password-hash");
			expect(em.persist).toHaveBeenCalledWith(user);
			expect(em.remove).toHaveBeenCalledWith(resetToken);
			expect(em.flush).toHaveBeenCalled();
			expect(contextLogger.log).toHaveBeenCalledWith("Password reset successfully for user ID: 62");
		});
	});

	describe("sendPasswordResetEmailIfUserExists", () => {
		it("should resolve when user does not exist", async () => {
			userRepository.findOne.mockResolvedValue(null);

			await expect(service.sendPasswordResetEmailIfUserExists("missing@example.com")).resolves.toBeUndefined();
			expect(contextLogger.log).toHaveBeenCalledWith("Password reset requested for non-existing email: missing@example.com");
			expect(passwordResetTokenRepository.findOne).not.toHaveBeenCalled();
			expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
		});

		it("should create token and send reset email when token does not exist", async () => {
			const user = {
				id: 70,
				email: "john@example.com",
				getHashedId: jest.fn().mockReturnValue("hashed-user-id"),
			} as unknown as User;
			userRepository.findOne.mockResolvedValue(user);
			passwordResetTokenRepository.findOne.mockResolvedValue(null);

			const createdToken = {
				token: "new-reset-token",
				expiresAt: new Date(Date.now() + 60_000),
				user,
			} as PasswordResetToken;
			passwordResetTokenRepository.create.mockReturnValue(createdToken);
			jest.spyOn(GeneratorUtil, "generateRandomToken").mockReturnValue("new-reset-token");
			emailService.sendPasswordResetEmail.mockResolvedValue(undefined);

			await expect(service.sendPasswordResetEmailIfUserExists("john@example.com")).resolves.toBeUndefined();
			expect(passwordResetTokenRepository.create).toHaveBeenCalledWith(expect.objectContaining({
				token: "new-reset-token",
				user,
			}));
			expect(em.persist).toHaveBeenCalledWith(createdToken);
			expect(emailService.sendPasswordResetEmail).toHaveBeenCalledWith("john@example.com", "hashed-user-id", "new-reset-token");
			expect(contextLogger.log).toHaveBeenCalledWith("Sent password reset email for user ID: 70");
		});

		it("should regenerate token when existing token is expired", async () => {
			const user = {
				id: 71,
				email: "john@example.com",
				getHashedId: jest.fn().mockReturnValue("hashed-user-id"),
			} as unknown as User;
			userRepository.findOne.mockResolvedValue(user);

			const existingToken = {
				token: "old-token",
				expiresAt: new Date(Date.now() - 60_000),
				user,
			} as PasswordResetToken;
			passwordResetTokenRepository.findOne.mockResolvedValue(existingToken);
			jest.spyOn(GeneratorUtil, "generateRandomToken").mockReturnValue("refreshed-reset-token");
			emailService.sendPasswordResetEmail.mockResolvedValue(undefined);

			await expect(service.sendPasswordResetEmailIfUserExists("john@example.com")).resolves.toBeUndefined();
			expect(existingToken.token).toBe("refreshed-reset-token");
			expect(existingToken.expiresAt.getTime()).toBeGreaterThan(Date.now());
			expect(em.persist).toHaveBeenCalledWith(existingToken);
			expect(emailService.sendPasswordResetEmail).toHaveBeenCalledWith("john@example.com", "hashed-user-id", "refreshed-reset-token");
		});

		it("should throw internal server error when sending reset email fails", async () => {
			const user = {
				id: 72,
				email: "john@example.com",
				getHashedId: jest.fn().mockReturnValue("hashed-user-id"),
			} as unknown as User;
			userRepository.findOne.mockResolvedValue(user);
			passwordResetTokenRepository.findOne.mockResolvedValue({
				token: "token",
				expiresAt: new Date(Date.now() + 60_000),
				user,
			} as PasswordResetToken);
			emailService.sendPasswordResetEmail.mockRejectedValue(new Error("mail failure"));

			const promise = service.sendPasswordResetEmailIfUserExists("john@example.com");

			await expect(promise).rejects.toThrow(InternalServerErrorException);
			expect(contextLogger.error).toHaveBeenCalled();
		});
	});
});