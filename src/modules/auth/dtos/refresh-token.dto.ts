import { Field, InputType } from "@nestjs/graphql";
import { IsNotEmpty } from "class-validator";

@InputType()
export class RefreshTokenDto {
    @IsNotEmpty({ message: "auth.error.refreshTokenRequired" })
    @Field(() => String)
    refreshToken: string;
};
