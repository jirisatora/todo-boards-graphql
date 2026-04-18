import { Field, InputType } from "@nestjs/graphql";
import { Transform } from "class-transformer";
import { IsEmail, IsNotEmpty } from "class-validator";

@InputType()
export class ForgottenPasswordDto {
    @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
    @IsEmail({}, { message: "auth.error.emailInvalid" })
    @IsNotEmpty({ message: "auth.error.emailEmpty" })
    @Field(() => String)
    email: string;
}