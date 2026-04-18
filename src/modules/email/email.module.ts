import { Module } from "@nestjs/common";
import { EmailService } from "./services/email.service";
import { BrevoProvider } from "./providers/brevo.provider";

@Module({
    providers: [
        EmailService,
        {
            provide: "IEmailProvider",
            useClass: BrevoProvider
        }
    ],
    exports: [EmailService]
})
export class EmailModule {}