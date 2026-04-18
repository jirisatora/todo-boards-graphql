export interface EmailTemplate {
    getSubject(): string;
    getBody(): string;
    getPlainTextBody(): string;
}