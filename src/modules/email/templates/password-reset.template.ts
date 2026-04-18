import { EmailTemplate } from "./email.template.interface";

export class PasswordResetTemplate implements EmailTemplate {
    constructor(
        private readonly subject: string,
        private readonly body: string,
        private readonly plainTextBody: string
    ) {}

    public getSubject(): string {
        return this.subject;
    }

    public getBody(): string {
        return this.body;
    }

    public getPlainTextBody(): string {
        return this.plainTextBody;
    }
}