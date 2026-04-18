export interface IEmailProvider {
    sendEmail(to: string, subject: string, htmlBody: string, plainText: string, from: string, fromName: string): Promise<void>;
}