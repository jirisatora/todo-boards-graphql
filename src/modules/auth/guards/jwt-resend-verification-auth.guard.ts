import { ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { GqlExecutionContext } from "@nestjs/graphql";
import { AuthGuard } from "@nestjs/passport";
import type { Request } from "express";
import { I18nService } from "nestjs-i18n";

@Injectable()
export class JwtResendVerificationAuthGuard extends AuthGuard("jwt-resend-verification") {
    constructor(private readonly i18n: I18nService) {
        super();
    }

    getRequest(context: ExecutionContext): Request {
        const gqlContext = GqlExecutionContext.create(context).getContext<{ req?: Request }>();
        if (gqlContext?.req) {
            return gqlContext.req;
        }

        return context.switchToHttp().getRequest<Request>();
    }

    handleRequest<TUser = any>(err: any, user: any, info: any, context: ExecutionContext, status?: any): TUser {
        if (err) {
            if (err instanceof UnauthorizedException) {
                const response = err.getResponse();
                if (
                    typeof response === "object" &&
                    response !== null &&
                    typeof response["errorMessage"] === "string"
                ) {
                    throw err;
                }
            }

            throw new UnauthorizedException({ errorMessage: this.i18n.t("error.accessDenied") });
        }

        if (!user) {
            throw new UnauthorizedException({ errorMessage: this.i18n.t("error.accessDenied") });
        }

        return user;
    }
}