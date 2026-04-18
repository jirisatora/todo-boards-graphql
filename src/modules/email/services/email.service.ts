import { Injectable, Inject } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { IEmailProvider } from "../providers/email.provider.interface";
import { I18nService } from "nestjs-i18n";
import { APP_LOGGER, type AppLogger, ContextLogger } from"../../../common/logger/app-logger.interface";
import { EmailTemplate } from "../templates/email.template.interface";
import { EmailVerificationTemplate } from "../templates/email-verification.template";
import { PasswordResetTemplate } from "../templates/password-reset.template";

@Injectable()
export class EmailService {
    private readonly logger: ContextLogger;

    constructor(
        @Inject("IEmailProvider") private readonly emailProvider: IEmailProvider,
        private readonly configService: ConfigService,
        private readonly i18n: I18nService,
        @Inject(APP_LOGGER) appLogger: AppLogger
    ) {
        this.logger = appLogger.createContextLogger(EmailService.name);
    }

    public async sendEmailVerification(email: string, userId: string, token: string): Promise<void> {
        if (process.env.NODE_ENV === 'test') {
            this.logger.debug(`[TEST MODE] Skipping email verification email to ${email}`);
            return;
        }

        const verificationUrl = `${this.configService.get<string>('APP_URL')}/auth/verify-email?userId=${encodeURIComponent(userId)}&token=${encodeURIComponent(token)}`;
        const deleteUnverifiedAccountUrl = `${this.configService.get<string>('APP_URL')}/auth/delete-unverified-account?userId=${encodeURIComponent(userId)}&token=${encodeURIComponent(token)}`;
        const fromEmail = this.configService.get<string>('ACCOUNT_VERIFICATION_EMAIL_FROM');

        if (!fromEmail) {
            throw new Error("ACCOUNT_VERIFICATION_EMAIL_FROM environment variable is required.");
        }

        this.logger.debug(`Sending email verification email to ${email}.`);

        await this.sendEmail(
            email,
            fromEmail,
            new EmailVerificationTemplate(
                this.i18n.t("email.emailVerification.subject"),
                this.i18n.t("email.emailVerification.body", { args: { verificationUrl, deleteUnverifiedAccountUrl } }),
                this.i18n.t("email.emailVerification.plainTextBody", { args: { verificationUrl, deleteUnverifiedAccountUrl } })
            )
        );
    }

    public async sendPasswordResetEmail(email: string, userId: string, token: string): Promise<void> {
        if (process.env.NODE_ENV === 'test') {
            this.logger.debug(`[TEST MODE] Skipping password reset email to ${email}`);
            return;
        }

        const resetPasswordUrl = `${this.configService.get<string>('APP_URL')}/auth/reset-password?userId=${encodeURIComponent(userId)}&token=${encodeURIComponent(token)}`;
        const fromEmail = this.configService.get<string>('PASSWORD_RESET_EMAIL_FROM');

        if (!fromEmail) {
            throw new Error("PASSWORD_RESET_EMAIL_FROM environment variable is required.");
        }

        this.logger.debug(`Sending password reset email to ${email}.`);

        await this.sendEmail(
            email,
            fromEmail,
            new PasswordResetTemplate(
                this.i18n.t("email.passwordReset.subject"),
                this.i18n.t("email.passwordReset.body", { args: { resetUrl: resetPasswordUrl } }),
                this.i18n.t("email.passwordReset.plainTextBody", { args: { resetUrl: resetPasswordUrl } })
            )
        );
    }

    private async sendEmail(to: string, from: string, template: EmailTemplate): Promise<void> {
        const fromName = this.i18n.t("email.senderName");

        await this.emailProvider.sendEmail(
            to,
            template.getSubject(),
            template.getBody(),
            template.getPlainTextBody(),
            from,
            fromName
        );
    }
}