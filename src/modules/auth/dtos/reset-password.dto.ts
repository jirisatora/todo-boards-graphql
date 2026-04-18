import { Field, InputType } from "@nestjs/graphql";
import { Allow } from "class-validator";

@InputType()
export class ResetPasswordDto {
    @Allow()
    @Field(() => String)
    token: string;

    @Allow()
    @Field(() => String)
    userId: string;

    @Allow()
    @Field(() => String)
    email: string;

    @Allow()
    @Field(() => String)
    newPassword: string;
}