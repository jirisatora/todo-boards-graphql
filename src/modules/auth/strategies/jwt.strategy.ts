import { EntityRepository } from "@mikro-orm/core";
import { InjectRepository } from "@mikro-orm/nestjs";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { I18nService } from "nestjs-i18n";
import { HashIdUtil } from "src/common/utils/hash-id.util";
import { User } from "src/modules/user/entities/user.entity";
import { JwtPayload } from "../types/jwt-payload.type";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, "jwt") {
    constructor(
        configService: ConfigService,
        private readonly i18n: I18nService,
        @InjectRepository(User) private readonly userRepository: EntityRepository<User>,
    ) {
        const secret = configService.get<string>("JWT_ACCESS_SECRET");

        if (!secret) {
            throw new Error("Environment variable JWT_ACCESS_SECRET is not set.");
        }

        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: secret,
        });
    }

    public async validate(payload: JwtPayload): Promise<{ id: string; userName: string; emailVerified: boolean }> {
        if (!payload?.sub) {
            throw new UnauthorizedException({ errorMessage: this.i18n.t("error.accessDenied") });
        }

        const userId = HashIdUtil.decode(payload.sub);
        if (userId === null) {
            throw new UnauthorizedException({ errorMessage: this.i18n.t("error.accessDenied") });
        }

        const user = await this.userRepository.findOne({ id: userId });
        if (!user) {
            throw new UnauthorizedException({ errorMessage: this.i18n.t("error.accessDenied") });
        }

        if (!user.emailVerified) {
            throw new UnauthorizedException({ errorMessage: this.i18n.t("auth.error.emailNotVerified") });
        }

        return {
            id: user.getHashedId(),
            userName: user.userName,
            emailVerified: user.emailVerified,
        };
    }
}