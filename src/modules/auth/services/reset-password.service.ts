import { Inject, Injectable, InternalServerErrorException } from "@nestjs/common";
import { APP_LOGGER, type AppLogger, ContextLogger } from "../../../common/logger/app-logger.interface";
import { EmailService } from "../../email/services/email.service";
import { I18nService } from "nestjs-i18n";
import { ResetPasswordDto } from "../dtos/reset-password.dto";
import { ResetPasswordResultDto } from "../dtos/reset-password-result.dto";
import { HashIdUtil } from "../../../common/utils/hash-id.util";
import { PasswordResetToken } from "../../user/entities/password-reset-token.entity";
import { EntityRepository } from "@mikro-orm/core";
import { InjectRepository } from "@mikro-orm/nestjs";
import { AuthUtil } from "../utils/auth.util";
import { User } from "../../user/entities/user.entity";
import { GeneratorUtil } from "../../../common/utils/generator.util";
import { PASSWORD_RESET_TOKEN_EXPIRATION_TIME } from "../constants/auth.constrants";
import { ValidationUtil } from "../../../common/utils/validation.util";
import { AuthValidator } from "../validation/auth.validator";
import { EntityManager } from "@mikro-orm/postgresql";

@Injectable()
export class ResetPasswordService {
    private readonly logger: ContextLogger;

    constructor(
        private readonly authValidator: AuthValidator,
        private readonly i18n: I18nService,
        private readonly emailService: EmailService,
        private readonly em: EntityManager,
        @InjectRepository(User) private readonly userRepository: EntityRepository<User>,
        @InjectRepository(PasswordResetToken) private readonly passwordResetTokenRepository: EntityRepository<PasswordResetToken>,
        @Inject(APP_LOGGER) appLogger: AppLogger
    ) {
        this.logger = appLogger.createContextLogger(ResetPasswordService.name);
    }

    public async resetPassword(data: ResetPasswordDto): Promise<ResetPasswordResultDto> {
        const result = this.validateResetPasswordData(data);
        const email = data.email?.trim();

        if (!result.success) return result;

        const decodedUserId = HashIdUtil.decode(data.userId || "");
        if (decodedUserId === null) {
            this.logger.warn(`Invalid user ID during password reset: ${data.userId}`);
            result.success = false;
            result.recordFailedAttempt = true;
            result.generalError = this.i18n.t("auth.error.incorrectUserId");
            return result;
        }
        const passwordResetToken = await this.passwordResetTokenRepository.findOne(
            { token: data.token || "", user: { id: decodedUserId } },
            { populate: ["user"] }
        );
        const user = passwordResetToken?.user;
        if (
            !passwordResetToken
            || !user
            || passwordResetToken.token !== data.token
            || user.email !== email
            || user.id !== decodedUserId
        ) {
            this.logger.warn(`Invalid reset password link for user ID: ${decodedUserId}`);
            result.success = false;
            result.recordFailedAttempt = true;
            result.generalError = this.i18n.t("auth.error.invalidResetPasswordLink");
            return result;
        }

        if (passwordResetToken.expiresAt.getTime() < Date.now()) {
            this.logger.warn(`Expired reset password link for user ID: ${decodedUserId}`);
            result.success = false;
            result.generalError = this.i18n.t("auth.error.resetPasswordLinkExpired");
            return result;
        }

        const newPasswordHash = await AuthUtil.hashPassword(data.newPassword!);
        user.passwordHash = newPasswordHash;

        await this.em.persist(user).remove(passwordResetToken).flush();

        this.logger.log(`Password reset successfully for user ID: ${user.id}`);

        return result;
    }

    public async sendPasswordResetEmailIfUserExists(email: string): Promise<void> {
        const user = await this.userRepository.findOne({ email: email });
        if (!user) {
            this.logger.log(`Password reset requested for non-existing email: ${email}`);
            return;
        }

        let passwordResetToken = await this.passwordResetTokenRepository.findOne(
            { user: { id: user.id } }
        );
        if (!passwordResetToken) {
            const token = GeneratorUtil.generateRandomToken();
            passwordResetToken = this.passwordResetTokenRepository.create({
                token: token,
                user: user,
                expiresAt: new Date(Date.now() + PASSWORD_RESET_TOKEN_EXPIRATION_TIME)
            });
            await this.em.persist(passwordResetToken).flush();
        }

        let tokenToUse = passwordResetToken.token;
        if (passwordResetToken.expiresAt.getTime() < Date.now()) {
            tokenToUse = GeneratorUtil.generateRandomToken();
            passwordResetToken.token = tokenToUse;
            passwordResetToken.expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_EXPIRATION_TIME);
            await this.em.persist(passwordResetToken).flush();
        }

        try {
            await this.emailService.sendPasswordResetEmail(user.email, user.getHashedId(), tokenToUse);
            this.logger.log(`Sent password reset email for user ID: ${user.id}`);
        } catch(error) {
            this.logger.error(`Error during sending password reset email for user ID: ${user.id}`, error);
            throw new InternalServerErrorException();
        }
    }

    private validateResetPasswordData(data: ResetPasswordDto): ResetPasswordResultDto {
        const result: ResetPasswordResultDto = { success: false };

        const userId = data.userId;
        const token = data.token;
        if (!userId || !token) {
            result.generalError = this.i18n.t("auth.error.noInformationsToResetPassword");
        }

        const email = data.email?.trim();
        if (!email || email === "") {
            result.emailError = this.i18n.t("auth.error.emailRequiredForResetPassword");
        } else if (!ValidationUtil.isValidEmail(email)) {
            result.emailError = this.i18n.t("auth.error.emailInvalid");
        }

        result.newPasswordError = this.authValidator.validatePassword(data.newPassword);

        result.success = (
            !result.generalError
            && !result.emailError
            && !result.newPasswordError
        );

        return result;
    }
}