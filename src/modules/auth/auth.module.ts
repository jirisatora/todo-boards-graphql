import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { EmailModule } from "../email/email.module";
import { User } from "../user/entities/user.entity";
import { EmailVerificationToken } from "../user/entities/email-verification-token.entity";
import { PasswordResetToken } from "../user/entities/password-reset-token.entity";
import { RefreshToken } from "./entities/refresh-token.entity";
import { AuthService } from "./services/auth.service";
import { EmailVerificationService } from "./services/email-verification.service";
import { LoginAttemptService } from "./services/login-attempt.service";
import { ResetPasswordAttemptService } from "./services/reset-password-attempt.service";
import { ResetPasswordService } from "./services/reset-password.service";
import { AuthValidator } from "./validation/auth.validator";
import { AuthResolver } from "./resolvers/auth.resolver";
import { RedisModule } from "../../db/redis/redis.module";
import { JwtResendVerificationStrategy } from "./strategies/jwt-resend-verification.strategy";
import { JwtStrategy } from "./strategies/jwt.strategy";

@Module({
    imports: [
        MikroOrmModule.forFeature([User, RefreshToken, EmailVerificationToken, PasswordResetToken]),
        PassportModule,
        JwtModule.registerAsync({
            inject: [ConfigService],
            useFactory: (configService: ConfigService) => ({
                secret: configService.get<string>("JWT_ACCESS_SECRET"),
                expiresIn: configService.get<string>("JWT_ACCESS_EXPIRES_IN")
            })
        }),
        EmailModule,
        RedisModule
    ],
    providers: [
        AuthResolver,
        AuthService,
        EmailVerificationService,
        LoginAttemptService,
        ResetPasswordAttemptService,
        ResetPasswordService,
        AuthValidator,
        JwtStrategy,
        JwtResendVerificationStrategy
    ],
    exports: [AuthService]
})
export class AuthModule {}
