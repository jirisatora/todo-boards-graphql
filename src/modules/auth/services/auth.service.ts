import { BadRequestException, Inject, Injectable, InternalServerErrorException } from "@nestjs/common";
import { APP_LOGGER, type AppLogger, ContextLogger } from "src/common/logger/app-logger.interface";
import { LoginResultDto } from "../dtos/login-result.dto";
import { RegisterDto } from "../dtos/register.dto";
import { RegisterResultDto } from "../dtos/register-result.dto";
import { AuthValidator } from "../validation/auth.validator";
import { I18nService } from "nestjs-i18n";
import { AuthUtil } from "../utils/auth.util";
import { GeneratorUtil } from "src/common/utils/generator.util";
import { EntityManager } from "@mikro-orm/postgresql";
import { EntityRepository } from "@mikro-orm/core";
import { InjectRepository } from "@mikro-orm/nestjs";
import { User } from "src/modules/user/entities/user.entity";
import { EmailVerificationToken } from "src/modules/user/entities/email-verification-token.entity";
import { EmailService } from "src/modules/email/services/email.service";
import { HashIdUtil } from "src/common/utils/hash-id.util";
import { ResetPasswordDto } from "../dtos/reset-password.dto";
import { ResetPasswordResultDto } from "../dtos/reset-password-result.dto";
import { ValidationUtil } from "src/common/utils/validation.util";
import { PasswordResetToken } from "src/modules/user/entities/password-reset-token.entity";
import { JwtService } from "@nestjs/jwt";
import { AuthenticatedUser } from "../types/authenticated-user.type";
import { JwtPayload } from "../types/jwt-payload.type";
import { RefreshToken } from "../entities/refresh-token.entity";
import { ConfigService } from "@nestjs/config";
import { RefreshTokenResultDto } from "../dtos/refresh-token-result.dto";
import { EMAIL_VERIFICATION_TOKEN_EXPIRATION_TIME, PASSWORD_RESET_TOKEN_EXPIRATION_TIME } from "../constants/auth.constrants";

@Injectable()
export class AuthService {
    private readonly logger: ContextLogger;

    constructor(
        private readonly authValidator: AuthValidator,
        private readonly i18n: I18nService,
        private readonly emailService: EmailService,
        private readonly jwtService: JwtService,
        private readonly configService: ConfigService,
        private readonly em: EntityManager,
        @InjectRepository(User) private readonly userRepository: EntityRepository<User>,
        @InjectRepository(RefreshToken) private readonly refreshTokenRepository: EntityRepository<RefreshToken>,
        @Inject(APP_LOGGER) appLogger: AppLogger
    ) {
        this.logger = appLogger.createContextLogger(AuthService.name);
    }

    public async registerUser(data: RegisterDto): Promise<RegisterResultDto> {
        await this.validateRegisterData(data);

        try {
            const passwordHash = await AuthUtil.hashPassword(data.password!);

            const emailVerificationToken = GeneratorUtil.generateRandomToken();

            const user = await this.em.transactional(async em => {
                const userRepository = em.getRepository(User);
                const emailVerificationTokenRepository = em.getRepository(EmailVerificationToken);

                const user = userRepository.create({
                    userName: data.userName!,
                    email: data.email!,
                    passwordHash: passwordHash,
                    emailVerified: false,
                });
                await em.persist(user).flush();

                const token = emailVerificationTokenRepository.create({
                    user: user,
                    token: emailVerificationToken,
                    expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TOKEN_EXPIRATION_TIME),
                });
                await em.persist(token).flush();

                return user;
            });

            void this.emailService
                .sendEmailVerification(user.email, user.getHashedId(), emailVerificationToken)
                .catch(error => {
                    this.logger.error(`Failed to send email verification to ${user.email}`, error);
                });

            this.logger.log(`User registered successfully with email: ${user.email}`);

            return {
                userId: user.getHashedId()
            }
        } catch(error) {
            this.logger.error("Error during user registration", error);
            throw new InternalServerErrorException();
        }
    }

    public async validateLocalUser(email: string, password: string): Promise<AuthenticatedUser | null> {
        const user = await this.userRepository.findOne({ email: email.trim() });
        if (!user) {
            this.logger.log(`Failed login attempt with non-existing email: ${email}`);
            return null;
        }

        const isPasswordValid = await AuthUtil.verifyPassword(user.passwordHash, password);
        if (!isPasswordValid) {
            this.logger.log(`Failed login attempt with invalid password for email: ${email}`);
            return null;
        }

        this.logger.log(`Successful login for email: ${email}`);
        return {
            id: user.getHashedId(),
            userName: user.userName,
            emailVerified: user.emailVerified
        };
    }
    
    public async login(user: AuthenticatedUser): Promise<LoginResultDto> {
        const payload: JwtPayload = {
            sub: user.id,
        }

        const accessToken = this.jwtService.sign(payload);
        const refreshToken = this.jwtService.sign(payload, {
            secret: this.getRefreshSecret(),
            expiresIn: `${this.getRefreshExpiresInMinutes()}m`,
        });

        await this.storeRefreshToken(user.id, refreshToken);

        return {
            accessToken,
            refreshToken,
        };
    }

    public async refreshTokens(refreshToken: string): Promise<RefreshTokenResultDto> {
        const payload = this.verifyRefreshToken(refreshToken);
        if (!payload) {
            throw new BadRequestException(this.i18n.t("auth.error.invalidRefreshToken"));
        }

        const decodedUserId = HashIdUtil.decode(payload.sub);
        if (decodedUserId === null) {
            throw new BadRequestException(this.i18n.t("auth.error.invalidRefreshToken"));
        }

        const storedRefreshToken = await this.refreshTokenRepository.findOne(
            { user: { id: decodedUserId } },
            { populate: ["user"] }
        );

        if (!storedRefreshToken) {
            throw new BadRequestException(this.i18n.t("auth.error.invalidRefreshToken"));
        }

        if (storedRefreshToken.expiresAt.getTime() < Date.now()) {
            await this.em.remove(storedRefreshToken).flush();
            throw new BadRequestException(this.i18n.t("auth.error.invalidRefreshToken"));
        }

        const isTokenValid = await AuthUtil.verifyPassword(storedRefreshToken.tokenHash, refreshToken);
        if (!isTokenValid) {
            throw new BadRequestException(this.i18n.t("auth.error.invalidRefreshToken"));
        }

        const user = storedRefreshToken.user;
        const authenticatedUser: AuthenticatedUser = {
            id: user.getHashedId(),
            userName: user.userName,
            emailVerified: user.emailVerified,
        };

        const newAccessToken = this.jwtService.sign({
            sub: authenticatedUser.id,
            userName: authenticatedUser.userName,
            emailVerified: authenticatedUser.emailVerified,
        });

        const newRefreshToken = this.jwtService.sign({
            sub: authenticatedUser.id,
            userName: authenticatedUser.userName,
            emailVerified: authenticatedUser.emailVerified,
        }, {
            secret: this.getRefreshSecret(),
            expiresIn: `${this.getRefreshExpiresInMinutes()}m`,
        });

        storedRefreshToken.tokenHash = await AuthUtil.hashPassword(newRefreshToken);
        storedRefreshToken.expiresAt = new Date(Date.now() + this.getRefreshExpiresInMinutes() * 60 * 1000);
        await this.em.persist(storedRefreshToken).flush();

        return {
            accessToken: newAccessToken,
            refreshToken: newRefreshToken,
        };
    }

    public async revokeRefreshToken(refreshToken: string): Promise<void> {
        const payload = this.verifyRefreshToken(refreshToken);
        if (!payload) {
            throw new BadRequestException(this.i18n.t("auth.error.invalidRefreshToken"));
        }

        const decodedUserId = HashIdUtil.decode(payload.sub);
        if (decodedUserId === null) {
            throw new BadRequestException(this.i18n.t("auth.error.invalidRefreshToken"));
        }

        const storedRefreshToken = await this.refreshTokenRepository.findOne({ user: { id: decodedUserId } });
        if (!storedRefreshToken) return;

        const isTokenValid = await AuthUtil.verifyPassword(storedRefreshToken.tokenHash, refreshToken);
        if (!isTokenValid) {
            throw new BadRequestException(this.i18n.t("auth.error.invalidRefreshToken"));
        }

        await this.em.remove(storedRefreshToken).flush();
    }

    private async validateRegisterData(data: RegisterDto): Promise<void> {
        const userNameError = await this.authValidator.validateUserName(data.userName);
        const emailError = await this.authValidator.validateEmail(data.email);
        const passwordError = this.authValidator.validatePassword(data.password);

        if (
            userNameError
            || emailError
            || passwordError
        ) {
            throw new BadRequestException({
                errors: {
                    userName: userNameError,
                    email: emailError,
                    password: passwordError
                }
            });
        }
    }

    private async storeRefreshToken(userId: string, refreshToken: string): Promise<void> {
        const decodedUserId = HashIdUtil.decode(userId);
        if (decodedUserId === null) {
            throw new Error(`Invalid user ID for refresh token storage: ${userId}`);
        }

        const user = await this.userRepository.findOne({ id: decodedUserId });
        if (!user) {
            throw new Error(`User not found while storing refresh token: ${decodedUserId}`);
        }

        const tokenHash = await AuthUtil.hashPassword(refreshToken);
        const expiresAt = new Date(Date.now() + this.getRefreshExpiresInMinutes() * 60 * 1000);

        let refreshTokenEntity = await this.refreshTokenRepository.findOne({ user: { id: decodedUserId } });

        if (!refreshTokenEntity) {
            refreshTokenEntity = this.refreshTokenRepository.create({
                tokenHash,
                expiresAt,
                user,
            });
        } else {
            refreshTokenEntity.tokenHash = tokenHash;
            refreshTokenEntity.expiresAt = expiresAt;
        }

        await this.em.persist(refreshTokenEntity).flush();
    }

    private verifyRefreshToken(refreshToken: string): JwtPayload | null {
        try {
            return this.jwtService.verify<JwtPayload>(refreshToken, {
                secret: this.getRefreshSecret(),
            });
        } catch {
            return null;
        }
    }

    private getRefreshSecret(): string {
        const secret = this.configService.get<string>("JWT_REFRESH_SECRET");

        if (!secret) {
            throw new Error("Environment variable JWT_REFRESH_SECRET must be set.");
        }

        return secret;
    }

    private getRefreshExpiresInMinutes(): number {
        const raw = this.configService.get<string>("JWT_REFRESH_EXPIRES_IN") ?? "10080"; // 7 days in minutes
        const parsed = Number.parseInt(raw, 10);

        if (Number.isNaN(parsed) || parsed <= 0) {
            return 10080;
        }

        return parsed;
    }
}