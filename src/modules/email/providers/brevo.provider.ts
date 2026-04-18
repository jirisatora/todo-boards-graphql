import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IEmailProvider } from './email.provider.interface';
import { TransactionalEmailsApi, SendSmtpEmail } from "@getbrevo/brevo";
import { APP_LOGGER, type AppLogger, ContextLogger } from"../../../common/logger/app-logger.interface";

@Injectable()
export class BrevoProvider implements IEmailProvider {
    private readonly emailApi: TransactionalEmailsApi;
    private readonly logger: ContextLogger;

    constructor(
        private readonly configService: ConfigService,
        @Inject(APP_LOGGER) appLogger: AppLogger
    ) {
        this.logger = appLogger.createContextLogger(BrevoProvider.name);

        const apiKey = this.configService.get<string>('EMAIL_SERVICE_API_KEY');
        
        if (!apiKey) {
            this.logger.error('EMAIL_SERVICE_API_KEY is not configured');
            throw new Error('EMAIL_SERVICE_API_KEY environment variable is required');
        }

        this.emailApi = new TransactionalEmailsApi();
        // @ts-ignore
        this.emailApi.authentications.apiKey.apiKey = apiKey;
    }

    async sendEmail(to: string, subject: string, htmlBody: string, plainText: string, from: string, fromName: string): Promise<void> {
        try {
            const sendSmtpEmail = new SendSmtpEmail();
            sendSmtpEmail.sender = { email: from, name: fromName };
            sendSmtpEmail.subject = subject;
            sendSmtpEmail.htmlContent = htmlBody;
            sendSmtpEmail.textContent = plainText;
            sendSmtpEmail.to = [{ email: to }];

            await this.emailApi.sendTransacEmail(sendSmtpEmail);

            this.logger.debug(`Email sent successfully to ${to}`);
        } catch (error) {
            this.logger.error(`Failed to send email to ${to}:`, error);
            throw error;
        }
    }
}