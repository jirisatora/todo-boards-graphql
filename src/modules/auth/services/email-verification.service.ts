import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { HashIdUtil } from "../../../common/utils/hash-id.util";
import { APP_LOGGER, type AppLogger, ContextLogger } from "../../../common/logger/app-logger.interface";
import { I18nService } from "nestjs-i18n";
import { EmailVerificationToken } from "../../user/entities/email-verification-token.entity";
import { EntityRepository } from "@mikro-orm/core";
import { InjectRepository } from "@mikro-orm/nestjs";
import { EntityManager } from "@mikro-orm/postgresql";
import { GeneratorUtil } from "../../../common/utils/generator.util";
import { User } from "../../user/entities/user.entity";
import { EMAIL_VERIFICATION_TOKEN_EXPIRATION_TIME } from "../constants/auth.constrants";
import { EmailService } from "../../email/services/email.service";

@Injectable()
export class EmailVerificationService {
    private readonly logger: ContextLogger;

    constructor(
        private readonly i18n: I18nService,
        private readonly emailService: EmailService,
        private readonly em: EntityManager,
        @InjectRepository(User) private readonly userRepository: EntityRepository<User>,
        @InjectRepository(EmailVerificationToken) private readonly emailVerificationTokenRepository: EntityRepository<EmailVerificationToken>,
        @Inject(APP_LOGGER) appLogger: AppLogger
    ) {
        this.logger = appLogger.createContextLogger(EmailVerificationService.name);
    }

    public async verifyEmail(userId: string, token: string): Promise<void> {
        const decodedUserId = HashIdUtil.decode(userId);
        if (decodedUserId === null) {
            this.logger.warn(`Invalid user ID during email verification: ${userId}`);
            throw new BadRequestException(this.i18n.t("auth.error.emailConfirmation"));
        }

        const verificationToken = await this.emailVerificationTokenRepository.findOne(
            { token: token, user: { id: decodedUserId } },
            { populate: ["user"] }
        );
        if (!verificationToken || verificationToken.token !== token) {
            this.logger.warn(`Invalid token during email verification for user ID: ${decodedUserId}`);
            throw new BadRequestException(this.i18n.t("auth.error.emailConfirmation"));
        }
        const user = verificationToken.user;
        if (user.emailVerified) {
            return;
        }
        if (verificationToken.expiresAt.getTime() < Date.now()) {
            this.logger.warn(`Expired token during email verification for user ID: ${decodedUserId}`);
            throw new BadRequestException(this.i18n.t("auth.error.emailConfirmationLinkExpired"));
        }

        user.emailVerified = true;
        this.em.persist(user);
        this.em.remove(verificationToken);
        await this.em.flush();

        this.logger.log(`Email verified successfully for user ID: ${decodedUserId}`);
    }

    public async removeUnverifiedAccount(userId: string, token: string): Promise<void> {
        const decodedUserId = HashIdUtil.decode(userId);
        if (decodedUserId === null) {
            this.logger.warn(`Invalid user ID during unverified account removal: ${userId}`);
            throw new BadRequestException(this.i18n.t("auth.error.couldNotRemoveUnverifiedAccount"));
        }

        const verificationToken = await this.emailVerificationTokenRepository.findOne(
            { token: token, user: { id: decodedUserId } },
            { populate: ["user"] }
        );
        if (!verificationToken || verificationToken.token !== token) {
            this.logger.warn(`Invalid token during unverified account removal for user ID: ${decodedUserId}`);
            throw new BadRequestException(this.i18n.t("auth.error.couldNotRemoveUnverifiedAccount"));
        }
        const user = verificationToken.user;
        if (user.emailVerified) {
            this.logger.warn(`Attempt to remove verified account using unverified account removal endpoint for user ID: ${decodedUserId}`);
            throw new BadRequestException(this.i18n.t("auth.error.couldNotRemoveVerifiedAccount"));
        }
        if (verificationToken.expiresAt.getTime() >= Date.now()) {
            this.logger.warn(`Attempt to remove unverified account before token expiration for user ID: ${decodedUserId}`);
            throw new BadRequestException(this.i18n.t("auth.error.removeUnverifiedAccountLinkExpired"));
        }

        await this.em.remove(user).flush();

        this.logger.log(`Unverified account removed successfully for user ID: ${user.id}`);
    }

    public async resendVerificationEmail(userId: string): Promise<boolean> {
        const decodedUserId = HashIdUtil.decode(userId);
        if (decodedUserId === null) return false;

        let verificationToken = await this.emailVerificationTokenRepository.findOne(
            { user: { id: decodedUserId } },
            { populate: ["user"] }
        );

        if (!verificationToken) {
            this.logger.debug(`No existing email verification token found for user ID: ${decodedUserId}. Generating new token.`);
            const user = await this.userRepository.findOne({ id: decodedUserId });
            if (!user) return false;

            const token = GeneratorUtil.generateRandomToken();
            verificationToken = this.emailVerificationTokenRepository.create({
                token: token,
                user: user,
                expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TOKEN_EXPIRATION_TIME),
            });
            await this.em.persist(verificationToken).flush();
        }

        let tokenToUse = verificationToken.token;
        if (verificationToken.expiresAt.getTime() < Date.now()) {
            this.logger.debug(`Existing email verification token expired for user ID: ${decodedUserId}. Generating new token.`);
            tokenToUse = GeneratorUtil.generateRandomToken();
            verificationToken.token = tokenToUse;
            verificationToken.expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TOKEN_EXPIRATION_TIME);
            await this.em.persist(verificationToken).flush();
        }

        try {
            await this.emailService.sendEmailVerification(
                verificationToken.user.email,
                verificationToken.user.getHashedId(),
                tokenToUse
            );
            this.logger.log(`Resent verification email for user ID: ${decodedUserId}`);
            return true;
        } catch(error) {
            this.logger.error(`Error during resending verification email for user ID: ${decodedUserId}`, error);
            return false;
        }
    }
}