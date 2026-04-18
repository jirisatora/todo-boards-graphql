import { BadRequestException, Inject, InternalServerErrorException, UnauthorizedException, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { Args, Context, Mutation, Query, Resolver } from "@nestjs/graphql";
import { LoginResultDto } from "../dtos/login-result.dto";
import { RegisterDto } from "../dtos/register.dto";
import { RegisterResultDto } from "../dtos/register-result.dto";
import { AuthService } from "../services/auth.service";
import { I18nService } from "nestjs-i18n";
import { RefreshTokenDto } from "../dtos/refresh-token.dto";
import { RefreshTokenResultDto } from "../dtos/refresh-token-result.dto";
import { ForgottenPasswordDto } from "../dtos/forgotten-password.dto";
import { ResetPasswordDto } from "../dtos/reset-password.dto";
import { Utils } from "src/common/utils/utils";
import { ResetPasswordAttemptService } from "../services/reset-password-attempt.service";
import { LoginAttemptService } from "../services/login-attempt.service";
import { APP_LOGGER, type AppLogger, ContextLogger } from "src/common/logger/app-logger.interface";
import { LoginDto } from "../dtos/login.dto";
import { JwtResendVerificationAuthGuard } from "../guards/jwt-resend-verification-auth.guard";
import { EmailVerificationService } from "../services/email-verification.service";
import { ResetPasswordService } from "../services/reset-password.service";
import { AuthenticatedUser } from "../types/authenticated-user.type";

@Resolver()
export class AuthResolver {
    private readonly logger: ContextLogger;

    constructor(
        private readonly authService: AuthService,
        private readonly emailVerificationService: EmailVerificationService,
        private readonly resetPasswordService: ResetPasswordService,
        private readonly resetPasswordAttemptService: ResetPasswordAttemptService,
        private readonly loginAttemptService: LoginAttemptService,
        private readonly i18n: I18nService,
        @Inject(APP_LOGGER) private readonly appLogger: AppLogger
    ) {
        this.logger = this.appLogger.createContextLogger(AuthResolver.name);
    }

    private getContextRequest(context: { req?: Request }): Request {
        if (!context.req) {
            throw new UnauthorizedException({ errorMessage: this.i18n.t("error.accessDenied") });
        }

        return context.req;
    }

    @Mutation(() => RegisterResultDto)
    public async register(
        @Args("data", { type: () => RegisterDto }) data: RegisterDto
    ): Promise<RegisterResultDto> {
        return await this.authService.registerUser(data);
    }

    @Mutation(() => LoginResultDto)
    public async login(
        @Args("data", { type: () => LoginDto }) data: LoginDto,
        @Context() context: { req?: Request }
    ): Promise<LoginResultDto> {
        const req = this.getContextRequest(context);
        const ipAddress = Utils.getClientIp(req);
        const email = data.email.trim().toLowerCase();

        const loginAttemptCheck = await this.loginAttemptService.checkLoginAttempt(email, ipAddress);
        if (loginAttemptCheck.isBlocked) {
            throw new BadRequestException(loginAttemptCheck.message || this.i18n.t("auth.error.unexpected"));
        }

        const user = await this.authService.validateLocalUser(email, data.password);
        if (!user) {
            await this.loginAttemptService.recordFailedAttempt(email, ipAddress);
            throw new UnauthorizedException({ errorMessage: this.i18n.t("error.accessDenied") });
        }

        await this.loginAttemptService.recordSuccessfulAttempt(email, ipAddress);

        return this.authService.login(user);
    }

    @Mutation(() => RefreshTokenResultDto)
    public async refreshToken(
        @Args("data", { type: () => RefreshTokenDto }) data: RefreshTokenDto
    ): Promise<RefreshTokenResultDto> {
        return await this.authService.refreshTokens(data.refreshToken);
    }

    @Mutation(() => Boolean)
    public async logout(
        @Args("data", { type: () => RefreshTokenDto }) data: RefreshTokenDto
    ): Promise<boolean> {
        await this.authService.revokeRefreshToken(data.refreshToken);
        return true;
    }

    @Mutation(() => Boolean)
    @UseGuards(JwtResendVerificationAuthGuard)
    public async resendVerificationEmail(
        @Context() context: { req?: Request }
    ): Promise<boolean> {
        const req = this.getContextRequest(context);
        const user = (req as Request & { user?: AuthenticatedUser }).user;
        if (!user) {
            throw new UnauthorizedException({ errorMessage: this.i18n.t("error.accessDenied") });
        }

        if (user.emailVerified) {
            throw new BadRequestException(this.i18n.t("auth.error.emailAlreadyConfirmed"));
        }

        const success = await this.emailVerificationService.resendVerificationEmail(user.id);
        if (!success) {
            throw new InternalServerErrorException(this.i18n.t("auth.error.couldNotSendVerificationEmail"));
        }

        return true;
    }

    @Mutation(() => Boolean)
    public async verifyEmail(
        @Args("userId", { type: () => String, nullable: true }) userId?: string,
        @Args("token", { type: () => String, nullable: true }) token?: string
    ): Promise<boolean> {
        if (!userId || !token) {
            throw new BadRequestException(this.i18n.t("auth.error.noInformationsToConfirmEmail"));
        }

        await this.emailVerificationService.verifyEmail(userId, token);
        return true;
    }

    @Mutation(() => Boolean)
    public async deleteUnverifiedAccount(
        @Args("userId", { type: () => String, nullable: true }) userId?: string,
        @Args("token", { type: () => String, nullable: true }) token?: string
    ): Promise<boolean> {
        if (!userId || !token) {
            throw new BadRequestException(this.i18n.t("auth.error.noInformationsToRemoveUnverifiedAccount"));
        }

        await this.emailVerificationService.removeUnverifiedAccount(userId, token);
        return true;
    }

    @Mutation(() => Boolean)
    public async forgottenPassword(
        @Args("data", { type: () => ForgottenPasswordDto }) data: ForgottenPasswordDto
    ): Promise<boolean> {
        await this.resetPasswordService.sendPasswordResetEmailIfUserExists(data.email);
        return true;
    }

    @Mutation(() => Boolean)
    public async resetPassword(
        @Args("data", { type: () => ResetPasswordDto }) data: ResetPasswordDto,
        @Context() context: { req?: Request }
    ): Promise<boolean> {
        const req = this.getContextRequest(context);
        const ipAddress = Utils.getClientIp(req);

        const resetPasswordAttemptCheck = await this.resetPasswordAttemptService.isBlocked(ipAddress);
        if (resetPasswordAttemptCheck.isBlocked) {
            throw new BadRequestException(resetPasswordAttemptCheck.message || this.i18n.t("auth.error.unexpected"));
        }

        const result = await this.resetPasswordService.resetPassword(data);

        if (!result.success) {
            if (result.recordFailedAttempt) {
                await this.resetPasswordAttemptService.recordFailedAttempt(ipAddress);
            }

            throw new BadRequestException({
                errors: {
                    general: result.generalError,
                    email: result.emailError,
                    newPassword: result.newPasswordError
                }
            });
        }

        try {
            await this.loginAttemptService.resetEmailIpCounters(data.email || "", ipAddress);
        } catch(error) {
            this.logger.error(`Error resetting login attempt counters after successful password reset.`, error);
        }

        return true;
    }
}