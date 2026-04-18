import { UnauthorizedException, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { Context, Query, Resolver } from "@nestjs/graphql";
import { I18nService } from "nestjs-i18n";
import { JwtAuthGuard } from "src/modules/auth/guards/jwt-auth.guard";
import type { AuthenticatedUser } from "src/modules/auth/types/authenticated-user.type";
import { UserDto } from "../dtos/user.dto";

@Resolver()
export class UserResolver {
    constructor(private readonly i18n: I18nService) {}

    @Query(() => UserDto)
    @UseGuards(JwtAuthGuard)
    public getMe(@Context() context: { req?: Request }): UserDto {
        const user = (context.req as Request & { user?: AuthenticatedUser })?.user;
        if (!user) {
            throw new UnauthorizedException({ errorMessage: this.i18n.t("error.accessDenied") });
        }

        return user;
    }
}